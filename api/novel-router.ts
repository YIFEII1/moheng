import { and, asc, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  canonChanges, chapters, chapterVersions, characters, draftCandidates,
  learningBriefs, novels, plotEvents, visualAssets, worldRules,
} from "../db/schema";
import { failRun, finishRun, ownNovel, ownResearch, startRun } from "./studio-helpers";
import { structured } from "./ai/provider";
import { buildNovelContext, contextText } from "./novel-context";

const characterInput = z.object({
  novelId: z.number().int().positive(), id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(120), role: z.string().trim().min(1).max(120),
  goal: z.string().default(""), fear: z.string().default(""), secret: z.string().default(""),
  personality: z.string().default(""), appearance: z.string().default(""),
  knowledge: z.string().default(""), state: z.string().default(""),
  status: z.enum(["candidate", "confirmed"]).default("confirmed"),
});

export const novelRouter = createRouter({
  list: authedQuery.query(async ({ ctx }) => {
    const [rows, chapterRows] = await Promise.all([
      getDb().select().from(novels).where(eq(novels.userId, ctx.user.id)).orderBy(desc(novels.updatedAt)),
      getDb().select().from(chapters).where(eq(chapters.userId, ctx.user.id)),
    ]);
    return rows.map((novel) => ({ ...novel,
      chapterCount: chapterRows.filter((c) => c.novelId === novel.id).length,
      approvedCount: chapterRows.filter((c) => c.novelId === novel.id && c.status === "approved").length,
    }));
  }),

  detail: authedQuery.input(z.object({ id: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const context = await buildNovelContext(input.id, ctx.user.id);
    const [versions, drafts, changes, events, visuals] = await Promise.all([
      getDb().select().from(chapterVersions).where(eq(chapterVersions.userId, ctx.user.id)).orderBy(desc(chapterVersions.createdAt)),
      getDb().select().from(draftCandidates).where(eq(draftCandidates.userId, ctx.user.id)).orderBy(desc(draftCandidates.createdAt)),
      getDb().select().from(canonChanges).where(and(eq(canonChanges.novelId, input.id), eq(canonChanges.userId, ctx.user.id))).orderBy(desc(canonChanges.createdAt)),
      getDb().select().from(plotEvents).where(and(eq(plotEvents.novelId, input.id), eq(plotEvents.userId, ctx.user.id))).orderBy(asc(plotEvents.id)),
      getDb().select().from(visualAssets).where(and(eq(visualAssets.novelId, input.id), eq(visualAssets.userId, ctx.user.id))).orderBy(desc(visualAssets.updatedAt)),
    ]);
    return { ...context, versions, drafts, changes, events, visuals };
  }),

  createFromBrief: authedQuery.input(z.object({
    learningBriefId: z.number().int().positive(), title: z.string().trim().min(2).max(180),
    genre: z.string().trim().min(1).max(80), audience: z.string().trim().min(2).max(180),
  })).mutation(async ({ ctx, input }) => {
    const brief = await getDb().query.learningBriefs.findFirst({ where: and(eq(learningBriefs.id, input.learningBriefId), eq(learningBriefs.userId, ctx.user.id)) });
    if (!brief) throw new TRPCError({ code: "NOT_FOUND", message: "学习简报不存在" });
    await ownResearch(brief.researchId, ctx.user.id);
    const runId = await startRun({ userId: ctx.user.id, researchId: brief.researchId, type: "creative_positioning", title: `创建《${input.title}》`, step: "研究结论转化为原创创作定位" });
    try {
      const result = await structured(
        "你是小说创意策划。研究简报只提供叙事机制，不得复制参考作品的专名、独特设定、情节组合或表达。输出必须能指导后续人物与章节生产。",
        `书名：${input.title}\n题材：${input.genre}\n目标读者：${input.audience}\n学习原则：\n${brief.principles}\n禁区：\n${brief.avoidances}\n研究报告：\n${brief.report}`,
        z.object({ logline: z.string().max(4000), promise: z.string().max(4000), conflict: z.string().max(4000), style: z.string().max(4000), originalityBoundary: z.string().max(4000) }),
      );
      const [created] = await getDb().insert(novels).values({
        userId: ctx.user.id, researchId: brief.researchId, learningBriefId: brief.id,
        title: input.title, genre: input.genre, audience: input.audience, ...result,
      }).$returningId();
      await finishRun(runId, "原创创作定位已确认到项目，可继续生成设定候选");
      return { id: created.id, runId };
    } catch (error) {
      const message = await failRun(runId, error);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
    }
  }),

  createBlank: authedQuery.input(z.object({
    title: z.string().trim().min(2).max(180), genre: z.string().trim().min(1).max(80),
    logline: z.string().trim().min(5).max(2000), audience: z.string().trim().min(2).max(180).default("中文类型小说读者"),
  })).mutation(async ({ ctx, input }) => {
    const [created] = await getDb().insert(novels).values({
      userId: ctx.user.id, researchId: null, learningBriefId: null, title: input.title, genre: input.genre,
      logline: input.logline, audience: input.audience, promise: "由作者继续明确", conflict: "由作者继续明确",
      style: "清晰、连贯、尊重人物动机", originalityBoundary: "不复制现有作品表达与独特设定",
    }).$returningId();
    return created;
  }),

  update: authedQuery.input(z.object({
    id: z.number().int().positive(), title: z.string().trim().min(2).max(180),
    genre: z.string().trim().min(1).max(80), logline: z.string().max(4000),
    audience: z.string().max(180), promise: z.string().max(4000), conflict: z.string().max(4000),
    style: z.string().max(4000), originalityBoundary: z.string().max(4000),
    status: z.enum(["planning", "writing", "completed", "archived"]),
  })).mutation(async ({ ctx, input }) => {
    await ownNovel(input.id, ctx.user.id);
    const { id, ...values } = input;
    await getDb().update(novels).set(values).where(eq(novels.id, id));
    return { ok: true };
  }),

  generateBible: authedQuery.input(z.object({ novelId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const context = await buildNovelContext(input.novelId, ctx.user.id);
    const runId = await startRun({ userId: ctx.user.id, researchId: context.novel.researchId ?? undefined, novelId: input.novelId, type: "story_bible", title: `设计《${context.novel.title}》设定`, step: "生成人物与世界规则候选" });
    try {
      const result = await structured(
        "你是小说设定设计师。所有输出都是候选，不可视为正史。人物要有可行动目标、恐惧、秘密、知识边界与可复用外貌锚点；世界规则必须可检验。不得模仿具体作品表达。",
        contextText(context),
        z.object({
          characters: z.array(z.object({ name: z.string().max(120), role: z.string().max(120), goal: z.string().max(10_000), fear: z.string().max(10_000), secret: z.string().max(10_000), personality: z.string().max(10_000), appearance: z.string().max(20_000), knowledge: z.string().max(20_000), state: z.string().max(20_000) })).min(2).max(5),
          worldRules: z.array(z.object({ title: z.string().max(180), category: z.string().max(100), content: z.string().max(10_000) })).min(3).max(6),
        }),
      );
      await getDb().transaction(async (tx) => {
        await tx.insert(characters).values(result.characters.map((c) => ({ ...c, novelId: input.novelId, userId: ctx.user.id, status: "candidate" as const })));
        await tx.insert(worldRules).values(result.worldRules.map((r) => ({ ...r, novelId: input.novelId, userId: ctx.user.id, status: "candidate" as const })));
      });
      await finishRun(runId, `生成 ${result.characters.length} 个人物候选、${result.worldRules.length} 条规则候选`, true);
      return { runId, characterCount: result.characters.length, ruleCount: result.worldRules.length };
    } catch (error) {
      const message = await failRun(runId, error);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
    }
  }),

  saveCharacter: authedQuery.input(characterInput).mutation(async ({ ctx, input }) => {
    await ownNovel(input.novelId, ctx.user.id);
    const { id, ...values } = input;
    if (id) {
      const existing = await getDb().query.characters.findFirst({ where: and(eq(characters.id, id), eq(characters.userId, ctx.user.id)) });
      if (!existing || existing.novelId !== input.novelId) throw new TRPCError({ code: "NOT_FOUND" });
      await getDb().update(characters).set(values).where(eq(characters.id, id));
      return { id };
    }
    const [created] = await getDb().insert(characters).values({ ...values, userId: ctx.user.id }).$returningId();
    return created;
  }),

  saveRule: authedQuery.input(z.object({
    novelId: z.number().int().positive(), id: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(180), category: z.string().trim().min(1).max(100),
    content: z.string().min(1), status: z.enum(["candidate", "confirmed"]).default("confirmed"),
  })).mutation(async ({ ctx, input }) => {
    await ownNovel(input.novelId, ctx.user.id);
    const { id, ...values } = input;
    if (id) {
      const existing = await getDb().query.worldRules.findFirst({ where: and(eq(worldRules.id, id), eq(worldRules.userId, ctx.user.id)) });
      if (!existing || existing.novelId !== input.novelId) throw new TRPCError({ code: "NOT_FOUND" });
      await getDb().update(worldRules).set(values).where(eq(worldRules.id, id));
      return { id };
    }
    const [created] = await getDb().insert(worldRules).values({ ...values, userId: ctx.user.id }).$returningId();
    return created;
  }),

  addEvent: authedQuery.input(z.object({
    novelId: z.number().int().positive(), chapterId: z.number().int().positive().nullable(),
    title: z.string().trim().min(2).max(200), storyTime: z.string().trim().min(1).max(160),
    cause: z.string().default(""), outcome: z.string().default(""),
  })).mutation(async ({ ctx, input }) => {
    await ownNovel(input.novelId, ctx.user.id);
    const [created] = await getDb().insert(plotEvents).values({ ...input, userId: ctx.user.id }).$returningId();
    return created;
  }),

  createChapter: authedQuery.input(z.object({
    novelId: z.number().int().positive(), title: z.string().trim().min(2).max(200), wordTarget: z.number().int().min(300).max(20000).default(2500),
  })).mutation(async ({ ctx, input }) => {
    const context = await buildNovelContext(input.novelId, ctx.user.id);
    const number = Math.max(0, ...context.chapters.map((c) => c.number)) + 1;
    const [created] = await getDb().insert(chapters).values({
      novelId: input.novelId, userId: ctx.user.id, number, title: input.title, wordTarget: input.wordTarget,
      summary: "", plan: "", content: "", pov: context.people[0]?.name ?? "待定", hook: "",
    }).$returningId();
    await getDb().insert(chapterVersions).values({ chapterId: created.id, userId: ctx.user.id, version: 1, content: "", plan: "", changeNote: "创建章节" });
    return created;
  }),
});
