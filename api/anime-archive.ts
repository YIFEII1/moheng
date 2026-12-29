import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";

export const COMIC_ARCHIVE_LIMITS = {
  maxEntries: 300,
  maxEntryBytes: 24 * 1024 * 1024,
  maxTotalBytes: 180 * 1024 * 1024,
  maxCompressionRatio: 100,
} as const;

export type ComicArchivePage = {
  name: string;
  contentType: "image/png" | "image/jpeg" | "image/webp";
  bytes: Uint8Array;
  sha256: string;
};

export type ComicArchiveResult = {
  pages: ComicArchivePage[];
  ignoredEntries: number;
  duplicatePages: number;
};

export class ComicArchiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ComicArchiveError";
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function assertRange(bytes: Uint8Array, offset: number, length: number, label: string) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > bytes.length) {
    throw new ComicArchiveError(`ZIP ${label} 超出文件边界`);
  }
}

function readName(bytes: Uint8Array, start: number, length: number): string {
  assertRange(bytes, start, length, "文件名");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start, start + length));
  } catch {
    throw new ComicArchiveError("ZIP 文件名不是有效 UTF-8");
  }
}

function validateEntryName(name: string): { directory: boolean; normalized: string } {
  const hasControlCharacter = Array.from(name).some(character => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
  if (!name || name.includes("\\") || name.startsWith("/") || /^[a-zA-Z]:/.test(name) ||
      name.includes(":") || hasControlCharacter) {
    throw new ComicArchiveError("ZIP 包含不安全的文件路径");
  }
  const directory = name.endsWith("/");
  const parts = name.split("/");
  if (directory) parts.pop();
  if (!parts.length || parts.some(part => !part || part === "." || part === "..")) {
    throw new ComicArchiveError("ZIP 包含路径穿越或空路径片段");
  }
  return { directory, normalized: parts.join("/") };
}

function imageType(name: string): ComicArchivePage["contentType"] | null {
  const extension = name.toLowerCase().split(".").pop();
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  return null;
}

function validateImageSignature(bytes: Uint8Array, contentType: ComicArchivePage["contentType"]): boolean {
  if (contentType === "image/png") {
    return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v);
  }
  if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const minimum = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= minimum; offset--) {
    if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b &&
        bytes[offset + 2] === 0x05 && bytes[offset + 3] === 0x06) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.length - offset);
      const commentLength = view.getUint16(20, true);
      if (offset + 22 + commentLength === bytes.length) return offset;
    }
  }
  throw new ComicArchiveError("ZIP 中央目录结束记录缺失或损坏");
}

/**
 * Reads CBZ/ZIP without extracting to disk. It validates the central directory,
 * local headers, paths, compression limits, CRCs and image signatures before
 * returning bounded image payloads.
 */
export function readComicArchive(input: Uint8Array): ComicArchiveResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 22) throw new ComicArchiveError("ZIP 文件过短");
  const eocdOffset = findEndOfCentralDirectory(bytes);
  const eocd = new DataView(bytes.buffer, bytes.byteOffset + eocdOffset, bytes.length - eocdOffset);
  const diskNumber = eocd.getUint16(4, true);
  const centralDisk = eocd.getUint16(6, true);
  const entriesOnDisk = eocd.getUint16(8, true);
  const entryCount = eocd.getUint16(10, true);
  const centralSize = eocd.getUint32(12, true);
  const centralOffset = eocd.getUint32(16, true);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new ComicArchiveError("不支持分卷 ZIP");
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new ComicArchiveError("暂不支持 ZIP64 压缩包");
  }
  if (entryCount > COMIC_ARCHIVE_LIMITS.maxEntries) throw new ComicArchiveError("ZIP 文件条目数量超过限制");
  assertRange(bytes, centralOffset, centralSize, "中央目录");
  if (centralOffset + centralSize !== eocdOffset) throw new ComicArchiveError("ZIP 中央目录边界不一致");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const seenNames = new Set<string>();
  const entries: Array<{
    name: string; normalized: string; directory: boolean; method: number; flags: number;
    crc: number; compressedSize: number; uncompressedSize: number; localOffset: number;
    contentType: ComicArchivePage["contentType"] | null;
  }> = [];
  let cursor = centralOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < entryCount; index++) {
    assertRange(bytes, cursor, 46, "中央目录条目");
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new ComicArchiveError("ZIP 中央目录条目标识无效");
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const diskStart = view.getUint16(cursor + 34, true);
    const externalAttributes = view.getUint32(cursor + 38, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    assertRange(bytes, cursor, recordLength, "中央目录记录");
    if (diskStart !== 0 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new ComicArchiveError("不支持 ZIP64 或跨磁盘条目");
    }
    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0 || (flags & 0x2000) !== 0) {
      throw new ComicArchiveError("不支持加密或受保护的 ZIP 条目");
    }
    if (method !== 0 && method !== 8) throw new ComicArchiveError("ZIP 使用了不支持的压缩算法");
    const name = readName(bytes, cursor + 46, nameLength);
    const path = validateEntryName(name);
    const mode = (externalAttributes >>> 16) & 0xffff;
    if ((mode & 0xf000) === 0xa000) throw new ComicArchiveError("ZIP 不允许包含符号链接");
    const nameKey = path.normalized.toLocaleLowerCase("en-US");
    if (seenNames.has(nameKey)) throw new ComicArchiveError("ZIP 包含重复文件路径");
    seenNames.add(nameKey);
    if (path.directory && uncompressedSize !== 0) throw new ComicArchiveError("ZIP 目录条目包含异常数据");
    if (uncompressedSize > COMIC_ARCHIVE_LIMITS.maxEntryBytes) throw new ComicArchiveError("ZIP 单个条目解压后超过限制");
    totalUncompressed += uncompressedSize;
    if (!Number.isSafeInteger(totalUncompressed) || totalUncompressed > COMIC_ARCHIVE_LIMITS.maxTotalBytes) {
      throw new ComicArchiveError("ZIP 总解压大小超过限制");
    }
    if (uncompressedSize > 0 && (compressedSize === 0 || uncompressedSize / compressedSize > COMIC_ARCHIVE_LIMITS.maxCompressionRatio)) {
      throw new ComicArchiveError("ZIP 压缩比超过安全限制");
    }
    entries.push({
      name, normalized: path.normalized, directory: path.directory, method, flags, crc,
      compressedSize, uncompressedSize, localOffset, contentType: path.directory ? null : imageType(path.normalized),
    });
    cursor += recordLength;
  }
  if (cursor !== centralOffset + centralSize) throw new ComicArchiveError("ZIP 中央目录条目数量与长度不一致");

  // Validate the complete local-record layout before deciding which entries are images.
  // Non-image entries are ignored as content, never as untrusted ZIP structure.
  const localRecords = new Map<typeof entries[number], { dataOffset: number }>();
  const localRanges: Array<{ start: number; end: number; name: string }> = [];
  for (const entry of entries) {
    if (entry.localOffset >= centralOffset) throw new ComicArchiveError("ZIP 本地文件头位于中央目录之后");
    assertRange(bytes, entry.localOffset, 30, "本地文件头");
    if (view.getUint32(entry.localOffset, true) !== 0x04034b50) throw new ComicArchiveError("ZIP 本地文件头无效");
    const localFlags = view.getUint16(entry.localOffset + 6, true);
    const localMethod = view.getUint16(entry.localOffset + 8, true);
    const localCrc = view.getUint32(entry.localOffset + 14, true);
    const localCompressedSize = view.getUint32(entry.localOffset + 18, true);
    const localUncompressedSize = view.getUint32(entry.localOffset + 22, true);
    const localNameLength = view.getUint16(entry.localOffset + 26, true);
    const localExtraLength = view.getUint16(entry.localOffset + 28, true);
    const localName = readName(bytes, entry.localOffset + 30, localNameLength);
    if (localName !== entry.name || localFlags !== entry.flags || localMethod !== entry.method) {
      throw new ComicArchiveError("ZIP 本地文件头与中央目录不一致");
    }

    const dataOffset = entry.localOffset + 30 + localNameLength + localExtraLength;
    assertRange(bytes, entry.localOffset + 30 + localNameLength, localExtraLength, "本地扩展字段");
    assertRange(bytes, dataOffset, entry.compressedSize, "压缩数据");
    const dataEnd = dataOffset + entry.compressedSize;
    if (dataEnd > centralOffset) throw new ComicArchiveError("ZIP 本地文件数据与中央目录重叠");

    const hasDataDescriptor = (entry.flags & 0x0008) !== 0;
    let recordEnd = dataEnd;
    if (hasDataDescriptor) {
      // With bit 3 set, local sizes may be zero or repeat the central-directory values.
      if ((localCrc !== 0 && localCrc !== entry.crc) ||
          (localCompressedSize !== 0 && localCompressedSize !== entry.compressedSize) ||
          (localUncompressedSize !== 0 && localUncompressedSize !== entry.uncompressedSize)) {
        throw new ComicArchiveError("ZIP 本地文件头与数据描述符标志不一致");
      }
      let descriptorOffset = dataEnd;
      assertRange(bytes, descriptorOffset, 4, "数据描述符");
      if (view.getUint32(descriptorOffset, true) === 0x08074b50) descriptorOffset += 4;
      assertRange(bytes, descriptorOffset, 12, "数据描述符");
      const descriptorCrc = view.getUint32(descriptorOffset, true);
      const descriptorCompressedSize = view.getUint32(descriptorOffset + 4, true);
      const descriptorUncompressedSize = view.getUint32(descriptorOffset + 8, true);
      if (descriptorCrc !== entry.crc || descriptorCompressedSize !== entry.compressedSize ||
          descriptorUncompressedSize !== entry.uncompressedSize) {
        throw new ComicArchiveError("ZIP 数据描述符与中央目录不一致");
      }
      recordEnd = descriptorOffset + 12;
    } else if (localCrc !== entry.crc || localCompressedSize !== entry.compressedSize ||
        localUncompressedSize !== entry.uncompressedSize) {
      throw new ComicArchiveError("ZIP 本地文件头长度或 CRC 与中央目录不一致");
    }

    if (recordEnd > centralOffset) throw new ComicArchiveError("ZIP 本地记录与中央目录重叠");
    localRanges.push({ start: entry.localOffset, end: recordEnd, name: entry.name });
    localRecords.set(entry, { dataOffset });
  }

  localRanges.sort((a, b) => a.start - b.start);
  for (let index = 1; index < localRanges.length; index++) {
    if (localRanges[index].start < localRanges[index - 1].end) {
      throw new ComicArchiveError("ZIP 本地文件记录区间重叠");
    }
  }

  const pages: ComicArchivePage[] = [];
  const seenHashes = new Set<string>();
  let ignoredEntries = 0;
  let duplicatePages = 0;

  for (const entry of entries) {
    if (entry.directory || !entry.contentType) {
      if (!entry.directory) ignoredEntries++;
      continue;
    }
    const localRecord = localRecords.get(entry);
    if (!localRecord) throw new ComicArchiveError("ZIP 本地文件记录缺失");
    const compressed = bytes.subarray(localRecord.dataOffset, localRecord.dataOffset + entry.compressedSize);
    let payload: Uint8Array;
    try {
      payload = entry.method === 0
        ? new Uint8Array(compressed)
        : new Uint8Array(inflateRawSync(compressed, { maxOutputLength: COMIC_ARCHIVE_LIMITS.maxEntryBytes }));
    } catch {
      throw new ComicArchiveError("ZIP 图片解压失败或超过单文件资源限制");
    }
    if (payload.length !== entry.uncompressedSize || crc32(payload) !== entry.crc) {
      throw new ComicArchiveError("ZIP 图片长度或 CRC 校验失败");
    }
    if (!validateImageSignature(payload, entry.contentType)) throw new ComicArchiveError("ZIP 图片扩展名与实际文件签名不匹配");
    const sha256 = createHash("sha256").update(payload).digest("hex");
    if (seenHashes.has(sha256)) {
      duplicatePages++;
      continue;
    }
    seenHashes.add(sha256);
    pages.push({ name: entry.normalized, contentType: entry.contentType, bytes: payload, sha256 });
  }

  pages.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
  if (pages.length === 0) throw new ComicArchiveError("压缩包中没有可用的 PNG/JPG/WebP 漫画页");
  return { pages, ignoredEntries, duplicatePages };
}
