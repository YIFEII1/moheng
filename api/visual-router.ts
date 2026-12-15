import { and, eq, gt } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { chapters, storedFiles, visualAssets, workflowRuns } from "../db/schema";
import { failRun, ownChapter, ownNovel, startOwnedRun, stopRunHeartbeat } from "./studio-helpers";
import { structured } from "./ai/provider";
import { buildNovelContext, contextText } from "./novel-context";
import { storage } from "./lib/storage";

const briefFields = {
  title: z.string().trim().min(2).max(200),
  kind: z.enum(["character", "location", "scene", "prop"]),
  description: z.string().default(""), appearanceVersion: z.string().trim().max(120).default("基础版本"),
  outfit: z.string().default(""), composition: z.string().default(""), lighting: z.string().default(""),
  prompt: z.string().default(""), negativePrompt: z.string().default(""),
};

export const visualRouter = createRouter({
  save: authedQuery.input(z.object({
    novelId: z.number().int().positive(), id: z.number().int().positive().optional(),
    chapterId: z.number().int().positive().nullable(), characterId: z.number().int().positive().nullable(),
    ...briefFields,
  })).mutation(async ({ ctx, input }) => {
    await ownNovel(input.novelId, ctx.user.id);
    const { id, ...values } = input;
    if (id) {
      const existing = await getDb().query.visualAssets.findFirst({ where: and(eq(visualAssets.id, id), eq(visualAssets.userId, ctx.user.id)) });
      if (!existing || existing.novelId !== input.novelId) throw new TRPCError({ code: "NOT_FOUND" });
      await getDb().update(visualAssets).set(values).where(eq(visualAssets.id, id));
      return { id };
    }
    const [created] = await getDb().insert(visualAssets).values({ ...values, userId: ctx.user.id, status: "brief" }).$returningId();
    return created;
  }),

  generateBrief: authedQuery.input(z.object({
    novelId: z.number().int().positive(), chapterId: z.number().int().positive(),
    kind: z.enum(["character", "location", "scene", "prop"]).default("scene"),
  })).mutation(async ({ ctx, input }) => {
    const chapter = await ownChapter(input.chapterId, ctx.user.id);
    if (chapter.novelId !== input.novelId) throw new TRPCError({ code: "BAD_REQUEST", message: "章节不属于当前小说" });
    const context = await buildNovelContext(input.novelId, ctx.user.id);
    const chapterVersion = chapter.version;
    const { id: runId, workerId, fencingToken } = await startOwnedRun({
      userId: ctx.user.id,
      researchId: context.novel.researchId ?? undefined,
      novelId: input.novelId,
      type: "illustration_brief",
      title: `生成第 ${chapter.number} 章插图 Brief`,
      step: "绑定人物版本并生成构图与提示词",
    });
    try {
      const result = await structured(
        "你是视觉导演。只生成插图 Brief 与提示词，不调用图像生成。固定人物外貌锚点，明确服装、站位、构图、光线和不可改变约束。title 不超过 80 字；appearanceVersion 只是简短版本名（例如“沈恪·夜值·第一章”），不得超过 60 字，完整人物描述放入 description，不要塞进版本名。不得声称已生成图片。",
        `目标类型：${input.kind}\n章节：${JSON.stringify({ number: chapter.number, title: chapter.title, summary: chapter.summary, plan: chapter.plan, content: chapter.content.slice(-12000) })}\n项目设定：${contextText(context, chapter.id)}`,
        z.object({ title: z.string().max(200), description: z.string(), appearanceVersion: z.string().max(120), outfit: z.string(), composition: z.string(), lighting: z.string(), prompt: z.string(), negativePrompt: z.string() }),
      );
      const createdId = await getDb().transaction(async tx => {
        const [ownedRun] = await tx.select({ id: workflowRuns.id })
          .from(workflowRuns)
          .where(and(
            eq(workflowRuns.id, runId),
            eq(workflowRuns.status, "running"),
            eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
          ))
          .for("update");
        if (!ownedRun) throw new TRPCError({ code: "CONFLICT", message: "插图 Brief 任务已失去执行权，结果未保存" });
        const [lockedChapter] = await tx.select()
          .from(chapters)
          .where(and(
            eq(chapters.id, chapter.id),
            eq(chapters.userId, ctx.user.id),
            eq(chapters.novelId, input.novelId)
          ))
          .for("update");
        if (!lockedChapter || lockedChapter.version !== chapterVersion) {
          throw new TRPCError({ code: "CONFLICT", message: "章节内容已变化，请重新生成插图 Brief" });
        }
        const [created] = await tx.insert(visualAssets).values({
          ...result,
          novelId: input.novelId,
          chapterId: input.chapterId,
          characterId: null,
          userId: ctx.user.id,
          kind: input.kind,
          status: "brief",
        }).$returningId();
        await tx.update(workflowRuns).set({
          status: "succeeded",
          currentStep: "已完成",
          progress: 100,
          summary: "插图 Brief 与提示词已保存；未调用生图服务",
          error: null,
          workerId: null,
          leaseExpiresAt: null,
        }).where(and(
          eq(workflowRuns.id, runId),
          eq(workflowRuns.status, "running"),
          eq(workflowRuns.workerId, workerId),
              eq(workflowRuns.fencingToken, fencingToken),
              gt(workflowRuns.leaseExpiresAt, new Date())
        ));
        return created.id;
      });
      stopRunHeartbeat(runId, workerId, fencingToken);
      return { id: createdId, runId };
    } catch (error) {
      const message = await failRun(runId, error, workerId, fencingToken);
      throw new TRPCError({
        code: error instanceof TRPCError ? error.code : "INTERNAL_SERVER_ERROR",
        message,
      });
    }
  }),

  uploadImage: authedQuery.input(z.object({
    assetId: z.number().int().positive(), name: z.string().trim().min(1).max(240),
    contentBase64: z.string().min(1), contentType: z.string().max(160),
  })).mutation(async ({ ctx, input }) => {
    const asset = await getDb().query.visualAssets.findFirst({ where: and(eq(visualAssets.id, input.assetId), eq(visualAssets.userId, ctx.user.id)) });
    if (!asset) throw new TRPCError({ code: "NOT_FOUND" });
    if (!/^image\/(png|jpeg|webp|gif)$/.test(input.contentType)) throw new TRPCError({ code: "BAD_REQUEST", message: "仅支持 PNG、JPG、WebP、GIF 图片" });
    const bytes = Buffer.from(input.contentBase64, "base64");
    if (!bytes.length || bytes.length > 8_000_000) throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "图片需小于 8 MB" });
    const ext = input.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "") || "png";
    const saved = await storage.uploadFile({ fileContent: bytes, fileName: `u/${ctx.user.id}/visual/${asset.novelId}/${Date.now()}-asset.${ext}`, contentType: input.contentType });
    await getDb().insert(storedFiles).values({ key: saved.key, ownerId: ctx.user.id, name: input.name, size: saved.size, contentType: input.contentType, purpose: "visual_asset" });
    await getDb().update(visualAssets).set({ fileKey: saved.key, status: "ready" }).where(eq(visualAssets.id, asset.id));
    return { key: saved.key };
  }),

  approve: authedQuery.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const asset = await getDb().query.visualAssets.findFirst({ where: and(eq(visualAssets.id, input.id), eq(visualAssets.userId, ctx.user.id)) });
    if (!asset) throw new TRPCError({ code: "NOT_FOUND" });
    if (!asset.fileKey) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "请先上传并绑定候选图片；系统未调用生图" });
    await getDb().update(visualAssets).set({ status: "approved" }).where(eq(visualAssets.id, asset.id));
    return { ok: true };
  }),

  imageUrl: authedQuery.input(z.object({ id: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const asset = await getDb().query.visualAssets.findFirst({ where: and(eq(visualAssets.id, input.id), eq(visualAssets.userId, ctx.user.id)) });
    if (!asset?.fileKey) throw new TRPCError({ code: "NOT_FOUND", message: "资产尚未绑定图片" });
    return { url: (await storage.getPresignedUrl({ key: asset.fileKey })).url };
  }),
});
