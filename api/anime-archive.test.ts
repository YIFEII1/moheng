import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ComicArchiveError, readComicArchive } from "./anime-archive";

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries: Array<{ name: string; data: Uint8Array; method?: 0 | 8; externalAttributes?: number }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const method = entry.method ?? 0;
    const compressed = method === 8 ? new Uint8Array(deflateRawSync(entry.data)) : entry.data;
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length + compressed.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(compressed, 30 + name.length);
    localParts.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 0x0314, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(38, entry.externalAttributes ?? 0, true);
    cv.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  const all = [...localParts, ...centralParts, end];
  const output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of all) { output.set(part, offset); offset += part.length; }
  return output;
}

const png = (marker: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, marker]);

describe("readComicArchive", () => {
  it("reads stored and deflated images in natural page order", () => {
    const archive = makeZip([
      { name: "page10.png", data: png(10), method: 8 },
      { name: "page2.png", data: png(2) },
      { name: "notes.xml", data: new TextEncoder().encode("<ComicInfo/>") },
    ]);
    const result = readComicArchive(archive);
    expect(result.pages.map(page => page.name)).toEqual(["page2.png", "page10.png"]);
    expect(result.ignoredEntries).toBe(1);
    expect(result.pages[0].contentType).toBe("image/png");
  });

  it("rejects path traversal before reading payloads", () => {
    const archive = makeZip([{ name: "../escape.png", data: png(1) }]);
    expect(() => readComicArchive(archive)).toThrow(ComicArchiveError);
  });

  it("rejects absolute paths, backslashes and symlinks", () => {
    for (const name of ["/root.png", "folder\\escape.png"]) {
      expect(() => readComicArchive(makeZip([{ name, data: png(1) }]))).toThrow(ComicArchiveError);
    }
    expect(() => readComicArchive(makeZip([
      { name: "link.png", data: png(1), externalAttributes: (0xa000 << 16) >>> 0 },
    ]))).toThrow(ComicArchiveError);
  });

  it("deduplicates identical image content and verifies CRC", () => {
    const result = readComicArchive(makeZip([
      { name: "1.png", data: png(1) },
      { name: "2.png", data: png(1) },
    ]));
    expect(result.pages).toHaveLength(1);
    expect(result.duplicatePages).toBe(1);
    const corrupted = makeZip([{ name: "1.png", data: png(1) }]);
    corrupted[30 + new TextEncoder().encode("1.png").length + 8] ^= 0xff;
    expect(() => readComicArchive(corrupted)).toThrow(ComicArchiveError);
  });

  it("rejects unsupported archive formats and archives without image pages", () => {
    expect(() => readComicArchive(new Uint8Array([1, 2, 3]))).toThrow(ComicArchiveError);
    expect(() => readComicArchive(makeZip([{ name: "readme.txt", data: new Uint8Array([1]) }]))).toThrow(ComicArchiveError);
  });
});
