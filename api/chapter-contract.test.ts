import { describe, expect, it } from "vitest";
import {
  canApproveCanonRetcon,
  canonExtractionSchema,
  chapterContractLimits,
  chapterPlanSchema,
  hasCurrentCanonApprovalBase,
  hasValidCanonSourceShape,
  hasValidCanonCharacterBindings,
} from "./chapter-contract";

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


describe("Canon approval concurrency contract", () => {
  it("accepts only candidates based on the exact current Canon version", () => {
    expect(hasCurrentCanonApprovalBase(4, 4)).toBe(true);
    expect(hasCurrentCanonApprovalBase(3, 4)).toBe(false);
    expect(hasCurrentCanonApprovalBase(5, 4)).toBe(false);
    expect(hasCurrentCanonApprovalBase(null, 0)).toBe(false);
  });

  const target = {
    id: 91,
    factKey: "character:17:state",
    revision: 2,
    sourceType: "author_revision",
    validFrom: 8,
    kind: "character_state",
    characterId: 17,
  };
  const candidate = {
    sourceType: "author_revision",
    targetFactId: 91,
    revisionReason: "修正此前误记的受伤部位",
    validFrom: 8,
    kind: "character_state",
    characterId: 17,
  };

  it("accepts a Retcon only when its target is the approved current fact", () => {
    expect(canApproveCanonRetcon(candidate, target, "approved", true, false)).toBe(true);
  });

  it.each([
    ["wrong source", { ...candidate, sourceType: "chapter_extraction" }, target, "approved", true, false],
    ["wrong target ID", { ...candidate, targetFactId: 92 }, target, "approved", true, false],
    ["missing reason", { ...candidate, revisionReason: "  " }, target, "approved", true, false],
    ["unapproved source", candidate, target, "pending", true, false],
    ["unpublished target source", candidate, target, "approved", false, false],
    ["missing source", candidate, target, null, true, false],
    ["missing fact key", candidate, { ...target, factKey: null }, "approved", true, false],
    ["missing revision", candidate, { ...target, revision: null }, "approved", true, false],
    ["missing source type", candidate, { ...target, sourceType: null }, "approved", true, false],
    ["missing story time", candidate, { ...target, validFrom: null }, "approved", true, false],
    ["invalid story-time anchor", candidate, { ...target, validFrom: 0 }, "approved", true, false],
    ["different fact kind", candidate, { ...target, kind: "world_rule" }, "approved", true, false],
    ["different character", candidate, { ...target, characterId: 18 }, "approved", true, false],
    ["changed story-time anchor", { ...candidate, validFrom: 9 }, target, "approved", true, false],
    ["already superseded", candidate, target, "approved", true, true],
  ] as const)(
    "rejects Retcon with %s",
    (_case, invalidCandidate, invalidTarget, sourceStatus, targetChapterApproved, hasReplacement) => {
      expect(
        canApproveCanonRetcon(
          invalidCandidate,
          invalidTarget,
          sourceStatus,
          targetChapterApproved,
          hasReplacement,
        ),
      ).toBe(false);
    },
  );
});


describe("Canon source branch contract", () => {
  const base = {
    sourceType: "chapter_extraction",
    chapterId: 12,
    baseVersion: 4,
    baseCanonVersion: 3,
    validFrom: 12,
    workflowRunId: 77,
    targetFactId: null,
    revisionReason: null,
  };

  it("accepts chapter extraction only with chapter and manuscript version provenance", () => {
    expect(hasValidCanonSourceShape(base)).toBe(true);
    expect(hasValidCanonSourceShape({ ...base, chapterId: null })).toBe(false);
    expect(hasValidCanonSourceShape({ ...base, baseVersion: null })).toBe(false);
    expect(hasValidCanonSourceShape({ ...base, targetFactId: 91 })).toBe(false);
    expect(hasValidCanonSourceShape({ ...base, workflowRunId: -1 })).toBe(false);
  });

  it("accepts author entry only without fabricated chapter, version, workflow or Retcon fields", () => {
    const authorEntry = {
      ...base,
      sourceType: "author_entry",
      chapterId: null,
      baseVersion: null,
      workflowRunId: null,
    };
    expect(hasValidCanonSourceShape(authorEntry)).toBe(true);
    expect(hasValidCanonSourceShape({ ...authorEntry, chapterId: 12 })).toBe(false);
    expect(hasValidCanonSourceShape({ ...authorEntry, baseVersion: 1 })).toBe(false);
    expect(hasValidCanonSourceShape({ ...authorEntry, workflowRunId: 77 })).toBe(false);
    expect(hasValidCanonSourceShape({ ...authorEntry, targetFactId: 91 })).toBe(false);
  });

  it("accepts author revision only with a target and non-empty reason", () => {
    const revision = {
      ...base,
      sourceType: "author_revision",
      chapterId: null,
      baseVersion: null,
      workflowRunId: null,
      targetFactId: 91,
      revisionReason: "纠正旧事实",
    };
    expect(hasValidCanonSourceShape(revision)).toBe(true);
    expect(hasValidCanonSourceShape({ ...revision, targetFactId: null })).toBe(false);
    expect(hasValidCanonSourceShape({ ...revision, revisionReason: " " })).toBe(false);
    expect(hasValidCanonSourceShape({ ...revision, validFrom: 11 })).toBe(true);
  });

  it("rejects unknown sources and missing Canon/time baselines", () => {
    expect(hasValidCanonSourceShape({ ...base, sourceType: "migration" })).toBe(false);
    expect(hasValidCanonSourceShape({ ...base, baseCanonVersion: null })).toBe(false);
    expect(hasValidCanonSourceShape({ ...base, validFrom: null })).toBe(false);
  });
});


describe("authorCanonEntrySchema", () => {
  const base = {
    novelId: 7,
    title: "作者补充事实",
    content: "这条事实从指定章节开始生效。",
    kind: "fact" as const,
    validFrom: 4,
  };

  it("requires an explicit positive story-time anchor and non-empty text", () => {
    expect(authorCanonEntrySchema.safeParse(base).success).toBe(true);
    expect(authorCanonEntrySchema.safeParse({ ...base, validFrom: 0 }).success).toBe(false);
    expect(authorCanonEntrySchema.safeParse({ ...base, title: "  " }).success).toBe(false);
    expect(authorCanonEntrySchema.safeParse({ ...base, content: "  " }).success).toBe(false);
  });

  it("requires a character binding only for character state and knowledge", () => {
    expect(authorCanonEntrySchema.safeParse({ ...base, kind: "character_state" }).success).toBe(false);
    expect(authorCanonEntrySchema.safeParse({ ...base, kind: "character_state", characterId: 17 }).success).toBe(true);
    expect(authorCanonEntrySchema.safeParse({ ...base, kind: "knowledge", characterId: 17 }).success).toBe(true);
    expect(authorCanonEntrySchema.safeParse({ ...base, characterId: 17 }).success).toBe(false);
  });

  it("does not expose event entry before event timeline projection is supported", () => {
    expect(authorCanonEntrySchema.safeParse({ ...base, kind: "event" }).success).toBe(false);
  });
});


describe("authorCanonRevisionSchema", () => {
  const base = {
    novelId: 7,
    targetFactId: 91,
    title: "修订后的事实",
    content: "修订后的正式事实内容。",
    revisionReason: "纠正此前设定中的时间矛盾。",
  };

  it("requires a positive target and non-empty revision reason", () => {
    expect(authorCanonRevisionSchema.safeParse(base).success).toBe(true);
    expect(authorCanonRevisionSchema.safeParse({ ...base, targetFactId: 0 }).success).toBe(false);
    expect(authorCanonRevisionSchema.safeParse({ ...base, revisionReason: "  " }).success).toBe(false);
    expect(authorCanonRevisionSchema.safeParse({ ...base, title: " " }).success).toBe(false);
    expect(authorCanonRevisionSchema.safeParse({ ...base, content: " " }).success).toBe(false);
  });

  it("does not accept client-supplied fact identity or inherited fields", () => {
    const result = authorCanonRevisionSchema.safeParse({
      ...base,
      factKey: "forged-key",
      revision: 99,
      validFrom: 1,
      kind: "world_rule",
      characterId: 17,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("factKey");
      expect(result.data).not.toHaveProperty("revision");
      expect(result.data).not.toHaveProperty("validFrom");
      expect(result.data).not.toHaveProperty("kind");
      expect(result.data).not.toHaveProperty("characterId");
    }
  });
});
