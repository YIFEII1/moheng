import { describe, expect, it } from "vitest";
import { animeProjectCreateSchema, animeProjectUpdateSchema } from "./anime-contract";

describe("anime project contract", () => {
  it("applies safe production defaults", () => {
    expect(animeProjectCreateSchema.parse({ title: "测试项目" })).toMatchObject({
      title: "测试项目", aspectRatio: "16:9", frameRate: 24, language: "zh-CN",
      targetDurationSeconds: 60, description: "", visualStyle: "",
    });
  });

  it("rejects invalid frame rates and empty titles", () => {
    expect(animeProjectCreateSchema.safeParse({ title: "x", frameRate: 0 }).success).toBe(false);
    expect(animeProjectCreateSchema.safeParse({ title: "  " }).success).toBe(false);
  });

  it("requires a positive project id for updates", () => {
    expect(animeProjectUpdateSchema.safeParse({ id: 0, title: "改名" }).success).toBe(false);
    expect(animeProjectUpdateSchema.safeParse({ id: 2, title: "改名" }).success).toBe(true);
  });
});
