import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./queries/connection";
import { chapters, novels, researchProjects, workflowRuns } from "../db/schema";
import { aiMessage } from "./ai/provider";
import { log } from "./lib/logger";

export async function ownResearch(id: number, userId: number) {
  const row = await getDb().query.researchProjects.findFirst({ where: and(eq(researchProjects.id, id), eq(researchProjects.userId, userId)) });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "研究项目不存在或无权访问" });
  return row;
}

export async function ownNovel(id: number, userId: number) {
  const row = await getDb().query.novels.findFirst({ where: and(eq(novels.id, id), eq(novels.userId, userId)) });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "小说项目不存在或无权访问" });
  return row;
}

export async function ownChapter(id: number, userId: number) {
  const row = await getDb().query.chapters.findFirst({ where: and(eq(chapters.id, id), eq(chapters.userId, userId)) });
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "章节不存在或无权访问" });
  await ownNovel(row.novelId, userId);
  return row;
}

export async function startRun(input: {
  userId: number;
  researchId?: number;
  novelId?: number;
  type: string;
  title: string;
  step: string;
  summary?: string;
}) {
  const [created] = await getDb().insert(workflowRuns).values({
    userId: input.userId,
    researchId: input.researchId ?? null,
    novelId: input.novelId ?? null,
    type: input.type,
    title: input.title,
    status: "running",
    currentStep: input.step,
    progress: 15,
    summary: input.summary ?? "任务已持久化，正在调用模型",
  }).$returningId();
  return created.id;
}

export async function finishRun(id: number, summary: string, waiting = false) {
  await getDb().update(workflowRuns).set({
    status: waiting ? "waiting_approval" : "succeeded",
    currentStep: waiting ? "等待作者审批" : "已完成",
    progress: 100,
    summary,
    error: null,
  }).where(eq(workflowRuns.id, id));
}

export async function failRun(id: number, error: unknown, safeMessage?: string) {
  const message = safeMessage ?? aiMessage(error);
  log.error("workflow task failed", {
    runId: id,
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  await getDb().update(workflowRuns).set({
    status: "failed",
    currentStep: "任务失败",
    summary: "未覆盖任何正式内容，可检查原因后人工重试",
    error: message,
  }).where(eq(workflowRuns.id, id));
  return message;
}

export function clip(value: string, max = 45_000) {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.floor(max * 0.65))}\n\n[中间内容因上下文预算省略]\n\n${value.slice(-Math.floor(max * 0.3))}`;
}

export function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return JSON.stringify(value, null, 2);
}
