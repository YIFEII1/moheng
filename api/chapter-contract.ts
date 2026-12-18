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
