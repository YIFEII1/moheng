import { and, desc, eq, or, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { Document, Packer, Paragraph, HeadingLevel } from "docx";
import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { canonChanges, chapters, learningBriefs, novels, researchFindings, researchProjects, researchSources, storedFiles, visualAssets, workflowRuns } from "../db/schema";
import { ownNovel, ownResearch, stopRunHeartbeat } from "./studio-helpers";
import { buildNovelContext } from "./novel-context";
import { listModels } from "./ai/dashscope";
import { aiMessage } from "./ai/provider";
import { storage } from "./lib/storage";

async function saveExport(userId: number, name: string, bytes: Buffer, contentType: string) {
  const saved = await storage.uploadFile({ fileContent: bytes, fileName: `u/${userId}/exports/${Date.now()}-${name}`, contentType });
  await getDb().insert(storedFiles).values({ key: saved.key, ownerId: userId, name, size: saved.size, contentType, purpose: "export" });
  const url = await storage.getPresignedUrl({ key: saved.key, download: true });
  return { key: saved.key, url: url.url, name };
}

export const systemRouter = createRouter({
  dashboard: authedQuery.query(async ({ ctx }) => {
    const [novelRows, researchRows, pending, runs] = await Promise.all([
      getDb().select().from(novels).where(eq(novels.userId, ctx.user.id)).orderBy(desc(novels.updatedAt)).limit(6),
      getDb().select().from(researchProjects).where(eq(researchProjects.userId, ctx.user.id)).orderBy(desc(researchProjects.updatedAt)).limit(6),
      getDb().select().from(canonChanges).where(and(eq(canonChanges.userId, ctx.user.id), eq(canonChanges.status, "pending"))).orderBy(desc(canonChanges.createdAt)).limit(10),
      getDb().select().from(workflowRuns).where(eq(workflowRuns.userId, ctx.user.id)).orderBy(desc(workflowRuns.createdAt)).limit(8),
    ]);
    return { novels: novelRows, research: researchRows, pending, runs };
  }),

  tasks: authedQuery.query(async ({ ctx }) => getDb().select().from(workflowRuns).where(eq(workflowRuns.userId, ctx.user.id)).orderBy(desc(workflowRuns.createdAt)).limit(100)),

  cancelTask: authedQuery.input(z.object({ runId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const canceled = await getDb().transaction(async tx => {
      const [run] = await tx.select().from(workflowRuns).where(and(
        eq(workflowRuns.id, input.runId),
        eq(workflowRuns.userId, ctx.user.id)
      )).for("update");
      if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "任务不存在或无权访问" });
      if (run.status !== "running" && run.status !== "queued") {
        throw new TRPCError({ code: "CONFLICT", message: "只有排队中或运行中的任务可以取消" });
      }

      // Keep the global lock order run -> chapter, matching extraction failure
      // cleanup and recovery. Cancellation invalidates the worker generation.
      if (run.type === "canon_extraction" && run.workerId) {
        const [reservedChapter] = await tx.select().from(chapters).where(and(
          eq(chapters.reservationRunId, run.id),
          eq(chapters.reservationWorkerId, run.workerId),
          or(eq(chapters.reservationFencingToken, run.fencingToken), isNull(chapters.reservationFencingToken))
        )).for("update");
        if (reservedChapter) {
          await tx.update(chapters).set({
            status: reservedChapter.reservationPreviousStatus ?? "draft",
            reservationRunId: null,
            reservationWorkerId: null,
            reservationFencingToken: null,
            reservedChapterVersion: null,
            reservationExpiresAt: null,
            reservationPreviousStatus: null,
          }).where(and(
            eq(chapters.id, reservedChapter.id),
            eq(chapters.reservationRunId, run.id),
            eq(chapters.reservationWorkerId, run.workerId),
            or(eq(chapters.reservationFencingToken, run.fencingToken), isNull(chapters.reservationFencingToken)),
            reservedChapter.reservedChapterVersion === null
              ? isNull(chapters.reservedChapterVersion)
              : eq(chapters.reservedChapterVersion, reservedChapter.reservedChapterVersion)
          ));
        }
      }

      await tx.update(workflowRuns).set({
        status: "canceled",
        currentStep: "已取消",
        summary: "任务已由作者取消；旧 worker 的执行权已失效",
        error: null,
        workerId: null,
        leaseExpiresAt: null,
        fencingToken: sql`${workflowRuns.fencingToken} + 1`,
      }).where(and(
        eq(workflowRuns.id, run.id),
        eq(workflowRuns.userId, ctx.user.id),
        eq(workflowRuns.status, run.status),
        eq(workflowRuns.fencingToken, run.fencingToken)
      ));
      return { workerId: run.workerId, fencingToken: run.fencingToken };
    });
    if (canceled.workerId) stopRunHeartbeat(input.runId, canceled.workerId, canceled.fencingToken);
    return { ok: true };
  }),

  models: authedQuery.query(async () => {
    try { return await listModels(); }
    catch (error) { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: aiMessage(error) }); }
  }),

  exportNovel: authedQuery.input(z.object({
    novelId: z.number().int().positive(), format: z.enum(["md", "docx", "json"]),
  })).mutation(async ({ ctx, input }) => {
    const context = await buildNovelContext(input.novelId, ctx.user.id);
    await ownNovel(input.novelId, ctx.user.id);
    const [events, visuals] = await Promise.all([
      getDb().select().from(canonChanges).where(and(eq(canonChanges.novelId, input.novelId), eq(canonChanges.userId, ctx.user.id))),
      getDb().select().from(visualAssets).where(and(eq(visualAssets.novelId, input.novelId), eq(visualAssets.userId, ctx.user.id))),
    ]);
    const base = { 项目: context.novel, 学习简报: context.brief, 人物: context.people, 世界规则: context.rules, 章节: context.chapters, 正史: context.facts, 正史变更记录: events, 视觉资产: visuals.map((v) => ({ ...v, fileKey: v.fileKey ? "已绑定私有文件" : null })) };
    if (input.format === "json") {
      return saveExport(ctx.user.id, `${context.novel.title}-项目备份.json`, Buffer.from(JSON.stringify(base, null, 2)), "application/json");
    }
    const approved = context.chapters.filter((c) => c.status === "approved");
    const markdown = [
      `# ${context.novel.title}`, "", `> ${context.novel.logline}`, "",
      `题材：${context.novel.genre}｜读者：${context.novel.audience}`, "",
      "## 创作承诺", context.novel.promise, "", "## 核心冲突", context.novel.conflict, "",
      "## 人物档案", ...context.people.filter((p) => p.status === "confirmed").flatMap((p) => [`### ${p.name}｜${p.role}`, p.goal, p.appearance, ""]),
      "## 正式正文", ...(approved.length ? approved.flatMap((c) => [`## 第 ${c.number} 章 ${c.title}`, "", c.content, ""]) : ["尚未审批任何正式章节。"]),
    ].join("\n");
    if (input.format === "md") return saveExport(ctx.user.id, `${context.novel.title}.md`, Buffer.from(markdown), "text/markdown; charset=utf-8");
    const paragraphs = [
      new Paragraph({ text: context.novel.title, heading: HeadingLevel.TITLE }),
      new Paragraph({ text: context.novel.logline }),
      new Paragraph({ text: "人物档案", heading: HeadingLevel.HEADING_1 }),
      ...context.people.filter((p) => p.status === "confirmed").flatMap((p) => [new Paragraph({ text: `${p.name}｜${p.role}`, heading: HeadingLevel.HEADING_2 }), new Paragraph({ text: p.goal }), new Paragraph({ text: p.appearance })]),
      new Paragraph({ text: "正式正文", heading: HeadingLevel.HEADING_1 }),
      ...(approved.length ? approved.flatMap((c) => [new Paragraph({ text: `第 ${c.number} 章 ${c.title}`, heading: HeadingLevel.HEADING_2 }), ...c.content.split(/\n+/).map((line) => new Paragraph({ text: line }))]) : [new Paragraph({ text: "尚未审批任何正式章节。" })]),
    ];
    const buffer = await Packer.toBuffer(new Document({ sections: [{ children: paragraphs }] }));
    return saveExport(ctx.user.id, `${context.novel.title}.docx`, buffer, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  }),

  exportResearch: authedQuery.input(z.object({ researchId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const project = await ownResearch(input.researchId, ctx.user.id);
    const [sources, findings, briefs] = await Promise.all([
      getDb().select().from(researchSources).where(and(eq(researchSources.researchId, input.researchId), eq(researchSources.userId, ctx.user.id))),
      getDb().select().from(researchFindings).where(and(eq(researchFindings.researchId, input.researchId), eq(researchFindings.userId, ctx.user.id))),
      getDb().select().from(learningBriefs).where(and(eq(learningBriefs.researchId, input.researchId), eq(learningBriefs.userId, ctx.user.id))),
    ]);
    const typeName = { fact: "事实", inference: "模型推断", advice: "创作建议" };
    const markdown = [`# ${project.title}｜研究报告`, "", `题材：${project.genre}`, `目标读者：${project.audience}`, "", `样本数：${sources.length}；结论数：${findings.length}。结论仅覆盖当前样本。`, "",
      "## 来源", ...sources.map((s) => `- ${s.title}｜${s.kind}｜${s.url || s.fileKey || "手动录入"}｜${s.permissionStatus}`), "",
      "## 结论与证据", ...findings.flatMap((f) => [`### [${typeName[f.type]}] ${f.title}`, f.content, `> 证据：${f.evidence}`, `置信度：${f.confidence}｜复核：${f.reviewStatus}`, ""]),
      "## 学习简报", ...briefs.flatMap((b) => [b.report, "", "### 可采用原则", b.principles, "", "### 原创禁区", b.avoidances])];
    return saveExport(ctx.user.id, `${project.title}-研究报告.md`, Buffer.from(markdown.join("\n")), "text/markdown; charset=utf-8");
  }),
});
