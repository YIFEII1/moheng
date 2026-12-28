import { z } from "zod";
import { chapterContractLimits } from "@contracts/chapter";

export { chapterContractLimits };

export const chapterPlanSchema = z.object({
  summary: z.string().trim().max(chapterContractLimits.summary),
  plan: z.string().trim().min(1).max(chapterContractLimits.plan),
  pov: z.string().trim().min(1).max(chapterContractLimits.pov),
  hook: z.string().trim().max(chapterContractLimits.hook),
});

export const chapterPlanLengthPrompt = `输出长度限制：summary 不超过 ${chapterContractLimits.summary} 字，plan 不超过 ${chapterContractLimits.plan} 字，pov 不超过 ${chapterContractLimits.pov} 字，hook 不超过 ${chapterContractLimits.hook} 字。pov 只写视角人物、叙述人称和必要知识边界，不要写创作说明或自我评价。`;


export const canonExtractionSchema = z.object({
  chapterSummary: z.string().max(chapterContractLimits.summary),
  changes: z.array(z.object({
    kind: z.enum(["fact", "character_state", "knowledge", "event", "foreshadowing", "world_rule"]),
    title: z.string().max(255),
    content: z.string().max(10_000),
    risk: z.enum(["low", "medium", "high"]),
    characterId: z.number().int().positive().nullable(),
  })).max(20),
});

type CanonExtractionChange = z.infer<typeof canonExtractionSchema>["changes"][number];

/**
 * Character-scoped Canon facts must bind to exactly one confirmed character ID.
 * Non-character facts must not carry a character binding. This avoids ambiguous
 * name resolution (duplicate names, renames, or model paraphrasing).
 */
export function hasValidCanonCharacterBindings(
  changes: readonly CanonExtractionChange[],
  confirmedCharacterIds: readonly number[],
): boolean {
  const confirmedIds = new Set(confirmedCharacterIds);
  return changes.every((change) => {
    const requiresCharacter = change.kind === "character_state" || change.kind === "knowledge";
    return requiresCharacter
      ? change.characterId !== null && confirmedIds.has(change.characterId)
      : change.characterId === null;
  });
}


export function hasCurrentCanonApprovalBase(
  candidateBaseCanonVersion: number | null,
  currentCanonVersion: number,
): boolean {
  return candidateBaseCanonVersion !== null &&
    candidateBaseCanonVersion === currentCanonVersion;
}

export type CanonSourceType = "chapter_extraction" | "author_entry" | "author_revision";

export interface CanonSourceShape {
  sourceType: string | null;
  chapterId: number | null;
  baseVersion: number | null;
  baseCanonVersion: number | null;
  validFrom: number | null;
  workflowRunId: number | null;
  targetFactId: number | null;
  revisionReason: string | null;
}

/** Fail-closed validation for the two supported Canon provenance branches. */
export function hasValidCanonSourceShape(candidate: CanonSourceShape): boolean {
  if (
    candidate.baseCanonVersion === null ||
    !Number.isInteger(candidate.baseCanonVersion) ||
    candidate.baseCanonVersion < 1 ||
    candidate.validFrom === null ||
    !Number.isInteger(candidate.validFrom) ||
    candidate.validFrom < 1
  ) return false;

  if (candidate.sourceType === "chapter_extraction") {
    return candidate.chapterId !== null &&
      Number.isInteger(candidate.chapterId) && candidate.chapterId > 0 &&
      candidate.baseVersion !== null &&
      Number.isInteger(candidate.baseVersion) && candidate.baseVersion > 0 &&
      (candidate.workflowRunId === null ||
        (Number.isInteger(candidate.workflowRunId) && candidate.workflowRunId > 0)) &&
      candidate.targetFactId === null &&
      (candidate.revisionReason === null || candidate.revisionReason.trim().length === 0);
  }

  if (candidate.sourceType === "author_entry") {
    return candidate.chapterId === null &&
      candidate.baseVersion === null &&
      candidate.workflowRunId === null &&
      candidate.targetFactId === null &&
      (candidate.revisionReason === null || candidate.revisionReason.trim().length === 0);
  }

  if (candidate.sourceType === "author_revision") {
    return candidate.chapterId === null &&
      candidate.baseVersion === null &&
      candidate.workflowRunId === null &&
      candidate.targetFactId !== null &&
      Number.isInteger(candidate.targetFactId) &&
      candidate.targetFactId > 0 &&
      Boolean(candidate.revisionReason?.trim());
  }

  return false;
}

export interface CanonRetconCandidate {
  sourceType: string | null;
  targetFactId: number | null;
  revisionReason: string | null;
  validFrom: number | null;
  kind: string;
  characterId: number | null;
}

export interface CanonRetconTarget {
  id: number;
  factKey: string | null;
  revision: number | null;
  sourceType: string | null;
  validFrom: number | null;
  kind: string;
  characterId: number | null;
}

/** Pure approval policy shared by the transaction handler and contract tests. */
export function canApproveCanonRetcon(
  candidate: CanonRetconCandidate,
  target: CanonRetconTarget,
  targetSourceStatus: string | null,
  targetSourcePublished: boolean,
  hasReplacement: boolean,
): boolean {
  return candidate.sourceType === "author_revision" &&
    candidate.targetFactId === target.id &&
    Boolean(candidate.revisionReason?.trim()) &&
    targetSourceStatus === "approved" &&
    targetSourcePublished &&
    target.factKey !== null &&
    target.factKey.trim().length > 0 &&
    target.revision !== null &&
    target.revision > 0 &&
    target.sourceType !== null &&
    target.validFrom !== null &&
    Number.isInteger(target.validFrom) &&
    target.validFrom > 0 &&
    candidate.validFrom === target.validFrom &&
    target.kind === candidate.kind &&
    target.characterId === candidate.characterId &&
    !hasReplacement;
}


export const authorCanonEntrySchema = z.object({
  novelId: z.number().int().positive(),
  title: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(10_000),
  kind: z.enum(["fact", "character_state", "knowledge", "event", "foreshadowing", "world_rule"]),
  risk: z.enum(["low", "medium", "high"]).default("medium"),
  characterId: z.number().int().positive().nullable().default(null),
  validFrom: z.number().int().positive(),
}).superRefine((entry, ctx) => {
  const requiresCharacter = entry.kind === "character_state" || entry.kind === "knowledge";
  if (requiresCharacter && entry.characterId === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["characterId"],
      message: "人物状态与人物知识必须绑定已确认人物",
    });
  }
  if (!requiresCharacter && entry.characterId !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["characterId"],
      message: "非人物类正史不得绑定人物",
    });
  }
});


export const authorCanonRevisionSchema = z.object({
  novelId: z.number().int().positive(),
  targetFactId: z.number().int().positive(),
  title: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(10_000),
  revisionReason: z.string().trim().min(1).max(2_000),
});
