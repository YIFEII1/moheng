import { z } from "zod";

const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const ideaResearchSchema = z.object({
  suggestedTitle: z.string().trim().min(2).max(160),
  genre: z.string().trim().min(1).max(80),
  audience: z.string().trim().min(2).max(160),
  report: z.string().trim().min(100).max(30_000),
  principles: z.array(z.string().trim().min(5).max(3000)).min(4).max(8),
  avoidances: z.array(z.string().trim().min(5).max(3000)).min(3).max(8),
  findings: z
    .array(
      z.object({
        type: z.enum(["inference", "advice"]),
        title: z.string().trim().min(2).max(255),
        content: z.string().trim().min(10).max(6000),
        evidence: z.string().trim().min(2).max(1000),
        confidence: z.enum(["高", "中", "低"]),
      })
    )
    .min(5)
    .max(8),
});

export const storyFoundationSchema = z.object({
  title: z.string().trim().min(2).max(180),
  genre: z.string().trim().min(1).max(80),
  audience: z.string().trim().min(2).max(180),
  logline: requiredText(2000),
  promise: requiredText(4000),
  conflict: requiredText(4000),
  style: requiredText(4000),
  originalityBoundary: requiredText(4000),
  characters: z
    .array(
      z.object({
        name: requiredText(120),
        role: requiredText(120),
        goal: requiredText(3000),
        fear: requiredText(3000),
        secret: requiredText(3000),
        personality: requiredText(3000),
        appearance: requiredText(5000),
        knowledge: requiredText(5000),
        state: requiredText(5000),
      })
    )
    .min(5)
    .max(8),
  worldRules: z
    .array(
      z.object({
        title: requiredText(180),
        category: requiredText(100),
        content: z.string().trim().min(20).max(6000),
      })
    )
    .min(6)
    .max(8),
  plotEvents: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        storyTime: requiredText(160),
        cause: z.string().trim().min(5).max(3000),
        outcome: z.string().trim().min(5).max(3000),
      })
    )
    .min(6)
    .max(10),
});

export const chapterBlueprintSchema = z.object({
  chapters: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        summary: z.string().trim().min(20).max(5000),
        plan: z.string().trim().min(80).max(20_000),
        pov: requiredText(120),
        hook: z.string().trim().min(10).max(5000),
        wordTarget: z.number().int().min(1800).max(5000),
      })
    )
    .length(6),
});

export function approvalBlockReason(input: {
  characterCount: number;
  ruleCount: number;
  chapterCount: number;
  chaptersWithPlan: number;
}): string | null {
  if (!input.characterCount)
    return "自动档案缺少人物，请先恢复或重新生成完整档案";
  if (!input.ruleCount)
    return "自动档案缺少世界规则，请先恢复或重新生成完整档案";
  if (!input.chapterCount)
    return "自动档案缺少章节规划，请先恢复或重新生成完整档案";
  if (input.chaptersWithPlan !== input.chapterCount)
    return "仍有章节缺少合同，补齐章节规划后再总审批";
  return null;
}

export function draftBlockReason(input: {
  novelStatus: string;
  candidateCharacters: number;
  candidateRules: number;
  briefStatus?: string | null;
}): string | null {
  if (input.novelStatus === "planning")
    return "整套档案仍在策划审批中，请先在创作定位页完成总审批";
  if (input.candidateCharacters || input.candidateRules)
    return "仍有未确认的人物或世界规则，请先完成总审批";
  if (input.briefStatus === "draft")
    return "研究简报仍与整套档案一起待审批，请先完成总审批";
  return null;
}
