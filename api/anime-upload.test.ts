import { describe, expect, it } from "vitest";
import { detectSource, safeName } from "./anime-upload";

describe("anime source validation", () => {
  it("recognizes supported image signatures instead of trusting extensions", () => {
    expect(detectSource("page.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({
      kind: "comic_image", contentType: "image/png",
    });
    expect(detectSource("page.png", new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });

  it("recognizes PDF, ZIP and video container signatures", () => {
    expect(detectSource("book.pdf", new TextEncoder().encode("%PDF-1.7"))?.kind).toBe("comic_pdf");
    expect(detectSource("book.cbz", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))?.kind).toBe("comic_archive");
    expect(detectSource("clip.mp4", new TextEncoder().encode("\u0000\u0000\u0000\u0018ftypisom"))?.kind).toBe("video");
    expect(detectSource("clip.webm", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))?.kind).toBe("video");
  });

  it("rejects unsupported or mismatched source formats", () => {
    expect(detectSource("script.exe", new Uint8Array([0x4d, 0x5a]))).toBeNull();
    expect(detectSource("image.jpg", new TextEncoder().encode("not an image"))).toBeNull();
  });

  it("normalizes user supplied file names without path traversal", () => {
    expect(safeName("../../my page.png")).toBe("my page.png");
    expect(safeName("..")).toBe("source");
  });
});
