import { describe, expect, it } from "vitest";
import { approvalBlockReason, draftBlockReason } from "./blueprint-contract";

describe("complete blueprint approval", () => {
  it("requires every generated archive before allowing bulk approval", () => {
    expect(
      approvalBlockReason({
        characterCount: 0,
        ruleCount: 6,
        chapterCount: 6,
        chaptersWithPlan: 6,
      })
    ).toContain("人物");
    expect(
      approvalBlockReason({
        characterCount: 6,
        ruleCount: 0,
        chapterCount: 6,
        chaptersWithPlan: 6,
      })
    ).toContain("世界规则");
    expect(
      approvalBlockReason({
        characterCount: 6,
        ruleCount: 6,
        chapterCount: 0,
        chaptersWithPlan: 0,
      })
    ).toContain("章节规划");
    expect(
      approvalBlockReason({
        characterCount: 6,
        ruleCount: 6,
        chapterCount: 6,
        chaptersWithPlan: 5,
      })
    ).toContain("缺少合同");
  });

  it("allows approval when all archive sections are present", () => {
    expect(
      approvalBlockReason({
        characterCount: 6,
        ruleCount: 6,
        chapterCount: 6,
        chaptersWithPlan: 6,
      })
    ).toBeNull();
  });
});

describe("draft approval gate", () => {
  const approved = {
    novelStatus: "writing",
    candidateCharacters: 0,
    candidateRules: 0,
    briefStatus: "confirmed",
  };

  it("blocks drafting while the project is still planning", () => {
    expect(
      draftBlockReason({ ...approved, novelStatus: "planning" })
    ).toContain("总审批");
  });

  it("blocks drafting if manual status changes bypass candidate approval", () => {
    expect(draftBlockReason({ ...approved, candidateCharacters: 1 })).toContain(
      "总审批"
    );
    expect(draftBlockReason({ ...approved, candidateRules: 1 })).toContain(
      "总审批"
    );
    expect(draftBlockReason({ ...approved, briefStatus: "draft" })).toContain(
      "总审批"
    );
  });

  it("unlocks drafting only after the complete blueprint is approved", () => {
    expect(draftBlockReason(approved)).toBeNull();
  });
});
