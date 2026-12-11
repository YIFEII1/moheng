import { describe, expect, it } from "vitest";
import { normalizeBasePath } from "../app-path";

describe("normalizeBasePath", () => {
  it("defaults to the root path", () => {
    expect(normalizeBasePath()).toBe("/");
    expect(normalizeBasePath("")).toBe("/");
    expect(normalizeBasePath("/")).toBe("/");
  });

  it("normalizes the production subpath exactly once", () => {
    for (const value of ["moheng", "/moheng", "moheng/", "/moheng/", "//moheng//"]) {
      expect(normalizeBasePath(value)).toBe("/moheng/");
    }
  });

  it("preserves nested deployment segments", () => {
    expect(normalizeBasePath("/studio/moheng/")).toBe("/studio/moheng/");
  });
});
