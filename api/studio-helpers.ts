import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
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

const RUN_LEASE_MS = 2 * 60 * 1000;
const RUN_HEARTBEAT_MS = 30 * 1000;
const runHeartbeatTimers = new Map<number, { timer: ReturnType<typeof setInterval>; workerId: string; fencingToken: number }>();

export function isRunLeaseExpired(leaseExpiresAt: Date | null | undefined, now = new Date()) {
  return !leaseExpiresAt || leaseExpiresAt.getTime() <= now.getTime();
}

export function stopRunHeartbeat(id: number, expectedWorkerId?: string, expectedFencingToken?: number) {
  const active = runHeartbeatTimers.get(id);
  if (!active || (expectedWorkerId && active.workerId !== expectedWorkerId) || (expectedFencingToken !== undefined && active.fencingToken !== expectedFencingToken)) return;
  clearInterval(active.timer);
  runHeartbeatTimers.delete(id);
}

export function isRunWorkerOwner(currentWorkerId: string | null | undefined, workerId: string) {
  return currentWorkerId === workerId;
}

export function isRunFenceOwner(
  currentWorkerId: string | null | undefined,
  currentFencingToken: number | null | undefined,
  workerId: string,
  fencingToken: number
) {
  return currentWorkerId === workerId && currentFencingToken === fencingToken;
}

export async function activateRunHeartbeat(id: number) {
  if (runHeartbeatTimers.has(id)) {
    throw new TRPCError({ code: "CONFLICT", message: "该任务已在当前进程执行，不能重复激活" });
  }
  const workerId = randomUUID();
  // Claim only an unowned running record. A second activation must never replace
  // the first worker's identity or leave two competing heartbeat timers behind.
  await getDb().update(workflowRuns).set({
    workerId,
    fencingToken: sql`${workflowRuns.fencingToken} + 1`,
    heartbeatAt: new Date(),
    leaseExpiresAt: new Date(Date.now() + RUN_LEASE_MS),
  }).where(and(
    eq(workflowRuns.id, id),
    eq(workflowRuns.status, "running"),
    isNull(workflowRuns.workerId)
  ));

  const ownedRun = await getDb().query.workflowRuns.findFirst({
    where: and(eq(workflowRuns.id, id), eq(workflowRuns.status, "running")),
    columns: { workerId: true, fencingToken: true },
  });
  if (!ownedRun || !isRunWorkerOwner(ownedRun.workerId, workerId) || ownedRun.fencingToken < 1) {
    throw new TRPCError({ code: "CONFLICT", message: "任务已被其他执行者接管，当前执行已停止" });
  }

  const fencingToken = ownedRun.fencingToken;
  let heartbeatInFlight = false;
  const touch = async () => {
    if (heartbeatInFlight) return true;
    heartbeatInFlight = true;
    try {
      const now = new Date();
      const leaseExpiresAt = new Date(now.getTime() + RUN_LEASE_MS);
      // An expired worker must never resurrect its lease. Recovery or a new
      // attempt owns the run as soon as the previous lease has elapsed.
      await getDb().update(workflowRuns).set({
        heartbeatAt: now,
        leaseExpiresAt,
      }).where(and(
        eq(workflowRuns.id, id),
        eq(workflowRuns.status, "running"),
        eq(workflowRuns.workerId, workerId),
        eq(workflowRuns.fencingToken, fencingToken),
        gt(workflowRuns.leaseExpiresAt, now)
      ));
      const stillOwned = await getDb().query.workflowRuns.findFirst({
        where: and(
          eq(workflowRuns.id, id),
          eq(workflowRuns.status, "running"),
          eq(workflowRuns.workerId, workerId),
          eq(workflowRuns.fencingToken, fencingToken),
          gt(workflowRuns.leaseExpiresAt, now)
        ),
        columns: { id: true },
      });
      if (!stillOwned) {
        stopRunHeartbeat(id, workerId, fencingToken);
        return false;
      }
      // Keep the chapter reservation deadline in sync only while this worker
      // still owns a live lease.
      await getDb().update(chapters).set({ reservationExpiresAt: leaseExpiresAt }).where(and(
        eq(chapters.reservationRunId, id),
        eq(chapters.reservationWorkerId, workerId),
        eq(chapters.reservationFencingToken, fencingToken)
      ));
      return true;
    } finally {
      heartbeatInFlight = false;
    }
  };
  const timer = setInterval(() => {
    void touch().catch(error => {
      stopRunHeartbeat(id, workerId, fencingToken);
      log.error("workflow heartbeat failed", {
        runId: id,
        workerId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }, RUN_HEARTBEAT_MS);
  (timer as NodeJS.Timeout).unref?.();
  runHeartbeatTimers.set(id, { timer, workerId, fencingToken });
  return { workerId, fencingToken };
}

export function startWorkflowRecoveryLoop(intervalMs = 30 * 1000) {
  const timer = setInterval(() => {
    void recoverExpiredRuns().catch(error => log.error("workflow periodic recovery scan failed", {
      error: error instanceof Error ? error.message : String(error),
    }));
  }, intervalMs);
  (timer as NodeJS.Timeout).unref?.();
  return () => clearInterval(timer);
}

export async function recoverExpiredRuns() {
  const now = new Date();
  // Discover candidates without holding a batch-wide lock. Each run is then
  // revalidated under its own row lock so one corrupt reservation cannot
  // roll back unrelated recoveries.
  const candidates = await getDb().select({ id: workflowRuns.id }).from(workflowRuns).where(and(
    eq(workflowRuns.status, "running"),
    or(isNull(workflowRuns.leaseExpiresAt), lt(workflowRuns.leaseExpiresAt, now))
  ));

  let recoveredCount = 0;
  let skippedCount = 0;
  for (const candidate of candidates) {
    try {
      const recovered = await getDb().transaction(async tx => {
        // A claim/heartbeat may have renewed the lease after candidate scan.
        // Lock and re-check the current row before touching its reservation.
        const [run] = await tx.select().from(workflowRuns).where(and(
          eq(workflowRuns.id, candidate.id),
          eq(workflowRuns.status, "running"),
          or(isNull(workflowRuns.leaseExpiresAt), lt(workflowRuns.leaseExpiresAt, now))
        )).for("update");
        if (!run) return false;

        // Keep the global lock order run -> chapter. Query by run id first so
        // orphaned or mismatched reservations are detected, never silently left.
        if (run.type === "canon_extraction") {
          const reservedChapters = await tx.select().from(chapters)
            .where(eq(chapters.reservationRunId, run.id))
            .for("update");
          if (reservedChapters.length > 1) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "同一正史任务关联了多个章节预留，拒绝自动恢复并保留现场以供核查",
            });
          }
          const reservedChapter = reservedChapters[0];

          if (reservedChapter) {
            const reservationOwnedByExpiredWorker = Boolean(run.workerId) &&
              reservedChapter.reservationWorkerId === run.workerId &&
              (reservedChapter.reservationFencingToken === null ||
                reservedChapter.reservationFencingToken === run.fencingToken);
            if (!reservationOwnedByExpiredWorker) {
              throw new TRPCError({
                code: "CONFLICT",
                message: "章节预留已属于其他 worker generation，拒绝恢复并保留任务状态以供核查",
              });
            }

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
              eq(chapters.reservationWorkerId, run.workerId!),
              or(eq(chapters.reservationFencingToken, run.fencingToken), isNull(chapters.reservationFencingToken)),
              reservedChapter.reservedChapterVersion === null
                ? isNull(chapters.reservedChapterVersion)
                : eq(chapters.reservedChapterVersion, reservedChapter.reservedChapterVersion)
            ));

            const [stillReserved] = await tx.select({ id: chapters.id }).from(chapters).where(and(
              eq(chapters.id, reservedChapter.id),
              eq(chapters.reservationRunId, run.id)
            ));
            if (stillReserved) {
              throw new TRPCError({
                code: "CONFLICT",
                message: "章节预留未能安全释放，过期恢复事务已回滚",
              });
            }
          }
        }

        await tx.update(workflowRuns).set({
          status: "failed",
          currentStep: "执行进程中断",
          summary: "检测到执行租约过期，任务未自动重放以避免重复写入；请检查任务产物后人工重试",
          error: "执行进程已退出或心跳超时。系统已安全终止该运行记录。",
          workerId: null,
          leaseExpiresAt: null,
          fencingToken: sql`${workflowRuns.fencingToken} + 1`,
        }).where(and(
          eq(workflowRuns.id, run.id),
          eq(workflowRuns.status, "running"),
          eq(workflowRuns.fencingToken, run.fencingToken),
          or(isNull(workflowRuns.leaseExpiresAt), lt(workflowRuns.leaseExpiresAt, now))
        ));

        const [recoveredRun] = await tx.select({ id: workflowRuns.id }).from(workflowRuns).where(and(
          eq(workflowRuns.id, run.id),
          eq(workflowRuns.status, "failed"),
          eq(workflowRuns.fencingToken, run.fencingToken + 1),
          isNull(workflowRuns.workerId),
          isNull(workflowRuns.leaseExpiresAt)
        ));
        if (!recoveredRun) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "过期任务状态迁移未能确认，恢复事务已回滚",
          });
        }
        return true;
      });
      if (recovered) recoveredCount += 1;
    } catch (error) {
      if (error instanceof TRPCError && error.code === "CONFLICT") {
        skippedCount += 1;
        log.warn("workflow recovery skipped a conflicting run", {
          runId: candidate.id,
          error: error.message,
        });
        continue;
      }
      throw error;
    }
  }

  log.info("workflow recovery scan completed", {
    recoveredAt: now.toISOString(),
    recoveredCount,
    skippedCount,
  });
  return recoveredCount;
}


export async function cancelWorkflowRun(runId: number, userId: number) {
  const canceled = await getDb().transaction(async tx => {
    const [run] = await tx.select().from(workflowRuns).where(and(
      eq(workflowRuns.id, runId),
      eq(workflowRuns.userId, userId)
    )).for("update");
    if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "任务不存在或无权访问" });
    if (run.status !== "running" && run.status !== "queued") {
      throw new TRPCError({ code: "CONFLICT", message: "只有排队中或运行中的任务可以取消" });
    }

    // Keep the global lock order run -> chapter, matching extraction cleanup
    // and recovery. The reservation release and run invalidation are one commit.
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

        // Verify the reservation was actually released before committing the
        // run cancellation. A predicate/schema drift must roll back both writes.
        const [stillReserved] = await tx.select({ id: chapters.id }).from(chapters).where(and(
          eq(chapters.id, reservedChapter.id),
          eq(chapters.reservationRunId, run.id),
          eq(chapters.reservationWorkerId, run.workerId)
        ));
        if (stillReserved) {
          throw new TRPCError({ code: "CONFLICT", message: "章节预留状态未能安全释放，取消操作已回滚" });
        }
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
      eq(workflowRuns.userId, userId),
      eq(workflowRuns.status, run.status),
      eq(workflowRuns.fencingToken, run.fencingToken)
    ));

    // Do not report success if the guarded state transition did not persist.
    const [updatedRun] = await tx.select({
      id: workflowRuns.id,
      status: workflowRuns.status,
      workerId: workflowRuns.workerId,
      leaseExpiresAt: workflowRuns.leaseExpiresAt,
      fencingToken: workflowRuns.fencingToken,
    }).from(workflowRuns).where(and(
      eq(workflowRuns.id, run.id),
      eq(workflowRuns.userId, userId),
      eq(workflowRuns.status, "canceled"),
      eq(workflowRuns.fencingToken, run.fencingToken + 1),
      isNull(workflowRuns.workerId),
      isNull(workflowRuns.leaseExpiresAt)
    ));
    if (!updatedRun) {
      throw new TRPCError({ code: "CONFLICT", message: "任务状态已变化，取消操作未提交" });
    }
    return { workerId: run.workerId, fencingToken: run.fencingToken };
  });

  if (canceled.workerId) stopRunHeartbeat(runId, canceled.workerId, canceled.fencingToken);
  return { ok: true as const };
}

export async function startOwnedRun(input: {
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
    workerId: null,
    heartbeatAt: null,
    leaseExpiresAt: null,
  }).$returningId();
  const { workerId, fencingToken } = await activateRunHeartbeat(created.id);
  return { id: created.id, workerId, fencingToken };
}

async function transitionOwnedRun(
  id: number,
  summary: string,
  expectedWorkerId: string,
  expectedFencingToken: number,
  terminal: "succeeded" | "waiting_approval" | "failed",
  errorMessage: string | null = null
) {
  if (!expectedWorkerId || !Number.isSafeInteger(expectedFencingToken) || expectedFencingToken < 1) {
    throw new TRPCError({ code: "CONFLICT", message: "任务执行凭据无效，拒绝提交结果" });
  }
  const nextFencingToken = expectedFencingToken + 1;
  await getDb().transaction(async tx => {
    // Lock first: ownership and lease are evaluated against the current row,
    // then the terminal transition and generation invalidation commit atomically.
    const [run] = await tx.select({
      id: workflowRuns.id,
      status: workflowRuns.status,
      workerId: workflowRuns.workerId,
      fencingToken: workflowRuns.fencingToken,
      leaseExpiresAt: workflowRuns.leaseExpiresAt,
    }).from(workflowRuns).where(and(
      eq(workflowRuns.id, id),
      eq(workflowRuns.status, "running"),
      eq(workflowRuns.workerId, expectedWorkerId),
      eq(workflowRuns.fencingToken, expectedFencingToken),
      gt(workflowRuns.leaseExpiresAt, new Date())
    )).for("update");

    if (!run) {
      throw new TRPCError({ code: "CONFLICT", message: "任务执行权已失效或租约已过期，拒绝提交旧 worker 结果" });
    }

    await tx.update(workflowRuns).set({
      status: terminal,
      currentStep: terminal === "failed" ? "任务失败" : terminal === "waiting_approval" ? "等待作者审批" : "已完成",
      progress: terminal === "failed" ? undefined : 100,
      summary,
      error: errorMessage,
      workerId: null,
      leaseExpiresAt: null,
      fencingToken: sql`${workflowRuns.fencingToken} + 1`,
    }).where(and(
      eq(workflowRuns.id, id),
      eq(workflowRuns.status, "running"),
      eq(workflowRuns.workerId, expectedWorkerId),
      eq(workflowRuns.fencingToken, expectedFencingToken)
    ));

    const [updated] = await tx.select({ id: workflowRuns.id }).from(workflowRuns).where(and(
      eq(workflowRuns.id, id),
      eq(workflowRuns.status, terminal),
      eq(workflowRuns.fencingToken, nextFencingToken),
      isNull(workflowRuns.workerId),
      isNull(workflowRuns.leaseExpiresAt)
    ));
    if (!updated) {
      throw new TRPCError({ code: "CONFLICT", message: "任务终态迁移未能确认，事务已回滚" });
    }
  });
  stopRunHeartbeat(id, expectedWorkerId, expectedFencingToken);
}

export async function finishRun(id: number, summary: string, expectedWorkerId: string, expectedFencingToken: number, waiting = false) {
  await transitionOwnedRun(
    id,
    summary,
    expectedWorkerId,
    expectedFencingToken,
    waiting ? "waiting_approval" : "succeeded"
  );
}

export async function failRun(id: number, error: unknown, expectedWorkerId: string, expectedFencingToken: number, safeMessage?: string) {
  const message = safeMessage ?? aiMessage(error);
  log.error("workflow task failed", {
    runId: id,
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  await transitionOwnedRun(
    id,
    "未覆盖任何正式内容，可检查原因后人工重试",
    expectedWorkerId,
    expectedFencingToken,
    "failed",
    message
  );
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
