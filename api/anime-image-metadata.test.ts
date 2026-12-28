import { describe, expect, it } from "vitest";
import { readImageDimensions } from "./anime-image-metadata";

describe("comic image metadata", () => {
  it("reads PNG dimensions from the IHDR header", () => {
    const bytes = new Uint8Array(24);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(bytes.buffer).setUint32(16, 1280);
    new DataView(bytes.buffer).setUint32(20, 720);
    expect(readImageDimensions(bytes, "image/png")).toEqual({ width: 1280, height: 720 });
  });

  it("walks JPEG markers and reads a supported SOF segment", () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x07, 0x08, 0x02, 0xd0, 0x05, 0x00]);
    expect(readImageDimensions(bytes, "image/jpeg")).toEqual({ width: 1280, height: 720 });
  });

  it("reads WebP VP8X canvas dimensions", () => {
    const bytes = new Uint8Array(30);
    bytes.set(new TextEncoder().encode("RIFF"), 0);
    bytes.set(new TextEncoder().encode("WEBP"), 8);
    bytes.set(new TextEncoder().encode("VP8X"), 12);
    bytes[24] = 0xff; bytes[25] = 0x04; bytes[26] = 0x00;
    bytes[27] = 0xcf; bytes[28] = 0x02; bytes[29] = 0x00;
    expect(readImageDimensions(bytes, "image/webp")).toEqual({ width: 1280, height: 720 });
  });

  it("returns null for truncated or mismatched data", () => {
    expect(readImageDimensions(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "image/png")).toBeNull();
    expect(readImageDimensions(new TextEncoder().encode("not jpeg"), "image/jpeg")).toBeNull();
  });
});
