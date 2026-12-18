import { describe, expect, it } from "vitest";
import { canonExtractionSchema, chapterContractLimits, chapterPlanSchema, hasValidCanonCharacterBindings } from "./chapter-contract";

const valid = {
  summary: "值班员在雨夜核对一张来自未来的登记单。",
  plan: "建立场景；核对证据；人物作出选择并承担代价；留下自然钩子。",
  pov: "第三人称限知，锁定值班员，不进入来客内心。",
  hook: "登记簿上出现下一行尚未发生的签名。",
};

describe("chapterPlanSchema", () => {
  it("accepts an executable contract within database and editor limits", () => {
    expect(chapterPlanSchema.parse(valid)).toEqual(valid);
  });

  it.each([
    ["summary", chapterContractLimits.summary],
    ["plan", chapterContractLimits.plan],
    ["pov", chapterContractLimits.pov],
    ["hook", chapterContractLimits.hook],
  ] as const)("rejects %s above its shared limit", (field, limit) => {
    const result = chapterPlanSchema.safeParse({ ...valid, [field]: "长".repeat(limit + 1) });
    expect(result.success).toBe(false);
  });

  it("rejects the previously failing overlong POV before a database write", () => {
    const result = chapterPlanSchema.safeParse({ ...valid, pov: "阮".repeat(189) });
    expect(result.success).toBe(false);
    expect(chapterContractLimits.pov).toBe(120);
  });

  it("trims generated whitespace and requires a plan and POV", () => {
    expect(chapterPlanSchema.parse({ ...valid, pov: `  ${valid.pov}  ` }).pov).toBe(valid.pov);
    expect(chapterPlanSchema.safeParse({ ...valid, plan: "  " }).success).toBe(false);
    expect(chapterPlanSchema.safeParse({ ...valid, pov: "  " }).success).toBe(false);
  });
});


describe("canonExtractionSchema", () => {
  const baseChange = {
    kind: "character_state" as const,
    title: "受伤",
    content: "林岚左臂受伤。",
    risk: "medium" as const,
    characterId: 17,
  };

  it("requires a numeric character ID for character state and knowledge facts", () => {
    expect(canonExtractionSchema.safeParse({
      chapterSummary: "林岚受伤。",
      changes: [baseChange],
    }).success).toBe(true);
    expect(canonExtractionSchema.safeParse({
      chapterSummary: "林岚受伤。",
      changes: [{ ...baseChange, characterId: "17" }],
    }).success).toBe(false);
  });

  it("accepts null character binding for non-character facts", () => {
    expect(canonExtractionSchema.safeParse({
      chapterSummary: "发现一封信。",
      changes: [{ ...baseChange, kind: "fact", characterId: null }],
    }).success).toBe(true);
  });

  it("rejects unknown character IDs and bindings on non-character facts", () => {
    expect(hasValidCanonCharacterBindings([baseChange], [17])).toBe(true);
    expect(hasValidCanonCharacterBindings([{ ...baseChange, kind: "knowledge" as const }], [17])).toBe(true);
    expect(hasValidCanonCharacterBindings([baseChange], [18])).toBe(false);
    expect(hasValidCanonCharacterBindings([{ ...baseChange, characterId: null }], [17])).toBe(false);
    expect(hasValidCanonCharacterBindings([{ ...baseChange, kind: "fact" as const }], [17])).toBe(false);
  });
});
