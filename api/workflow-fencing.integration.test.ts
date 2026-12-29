import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool } from "mysql2/promise";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { failRun, finishRun, recoverExpiredRuns } from "./studio-helpers";

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("MySQL workflow fencing integration", () => {
  let pool: Pool;
  const runIds: number[] = [];
  const chapterIds: number[] = [];

  beforeAll(() => {
    pool = createPool(process.env.DATABASE_URL!);
  });

  afterAll(async () => {
    if (chapterIds.length) await pool.query(`DELETE FROM chapters WHERE id IN (${chapterIds.map(() => "?").join(",")})`, chapterIds);
    if (runIds.length) await pool.query("DELETE FROM chapter_versions WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM draft_candidates WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM characters WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM world_rules WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM plot_events WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM research_findings WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM learning_briefs WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query("DELETE FROM canon_changes WHERE workflowRunId IN (" + runIds.map(() => "?").join(",") + ")", runIds);
    if (runIds.length) await pool.query(`DELETE FROM workflow_runs WHERE id IN (${runIds.map(() => "?").join(",")})`, runIds);
    await pool.end();
  });

  async function createRun(input: { workerId?: string | null; fencingToken?: number; leaseSeconds?: number }) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO workflow_runs
        (userId, type, title, status, currentStep, progress, summary, workerId, fencingToken, heartbeatAt, leaseExpiresAt, attempt, maxAttempts, createdAt, updatedAt)
       VALUES (1, 'integration_test', 'fencing integration', 'running', 'test', 0, 'integration test row', ?, ?, UTC_TIMESTAMP(),
        DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND), 1, 3, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
      [input.workerId ?? null, input.fencingToken ?? 0, input.leaseSeconds ?? 120],
    );
    runIds.push(result.insertId);
    return result.insertId;
  }

  it("allows exactly one concurrent worker to claim an unowned run", async () => {
    const runId = await createRun({});
    const first = await pool.getConnection();
    const second = await pool.getConnection();
    try {
      const claim = (connection: typeof first, workerId: string) =>
        connection.execute<ResultSetHeader>(
          `UPDATE workflow_runs
           SET workerId = ?, fencingToken = fencingToken + 1,
               heartbeatAt = UTC_TIMESTAMP(),
               leaseExpiresAt = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 120 SECOND)
           WHERE id = ? AND status = 'running' AND workerId IS NULL`,
          [workerId, runId],
        ).then(([result]) => result.affectedRows);
      const outcomes = await Promise.all([claim(first, "worker-a"), claim(second, "worker-b")]);
      expect(outcomes.reduce((sum, count) => sum + count, 0)).toBe(1);
      const [rows] = await pool.execute<RowDataPacket[]>(
        "SELECT workerId, fencingToken FROM workflow_runs WHERE id = ?",
        [runId],
      );
      expect(["worker-a", "worker-b"]).toContain(rows[0].workerId);
      expect(Number(rows[0].fencingToken)).toBe(1);
    } finally {
      first.release();
      second.release();
    }
  });

  it("commits finishRun with a row lock and invalidates the completed worker generation", async () => {
    const runId = await createRun({ workerId: "worker-finish", fencingToken: 21 });
    await finishRun(runId, "integration finished", "worker-finish", 21, true);
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status, workerId, fencingToken, leaseExpiresAt FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0].status).toBe("waiting_approval");
    expect(rows[0].workerId).toBeNull();
    expect(Number(rows[0].fencingToken)).toBe(22);
    expect(rows[0].leaseExpiresAt).toBeNull();
    await expect(finishRun(runId, "stale duplicate", "worker-finish", 21))
      .rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("commits failRun only for the current live worker generation", async () => {
    const runId = await createRun({ workerId: "worker-fail", fencingToken: 31 });
    await failRun(runId, new Error("integration failure"), "worker-fail", 31, "safe failure");
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status, workerId, fencingToken, error, leaseExpiresAt FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0].status).toBe("failed");
    expect(rows[0].workerId).toBeNull();
    expect(Number(rows[0].fencingToken)).toBe(32);
    expect(rows[0].error).toBe("safe failure");
    expect(rows[0].leaseExpiresAt).toBeNull();
    await expect(failRun(runId, new Error("stale failure"), "worker-fail", 31))
      .rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects heartbeat and terminal writes from an expired worker generation", async () => {
    const runId = await createRun({ workerId: "worker-old", fencingToken: 7, leaseSeconds: -30 });
    const [takeover] = await pool.execute<ResultSetHeader>(
      `UPDATE workflow_runs
       SET workerId = 'worker-new', fencingToken = fencingToken + 1,
           heartbeatAt = UTC_TIMESTAMP(),
           leaseExpiresAt = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 120 SECOND)
       WHERE id = ? AND status = 'running' AND leaseExpiresAt <= UTC_TIMESTAMP()`,
      [runId],
    );
    expect(takeover.affectedRows).toBe(1);

    const staleWrite = async (status: "running" | "failed") => {
      const [result] = await pool.execute<ResultSetHeader>(
        `UPDATE workflow_runs SET status = ?, summary = 'stale worker write'
         WHERE id = ? AND status = 'running' AND workerId = 'worker-old'
           AND fencingToken = 7 AND leaseExpiresAt > UTC_TIMESTAMP()`,
        [status, runId],
      );
      return result.affectedRows;
    };
    expect(await staleWrite("running")).toBe(0);
    expect(await staleWrite("failed")).toBe(0);

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status, workerId, fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0]).toMatchObject({ status: "running", workerId: "worker-new" });
    expect(Number(rows[0].fencingToken)).toBe(8);
  });

  it("allows an owned transaction to commit its terminal state after lease time passes while holding the run lock", async () => {
    const runId = await createRun({ workerId: "worker-locked", fencingToken: 11, leaseSeconds: 120 });
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [locked] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM workflow_runs
         WHERE id = ? AND status = 'running' AND workerId = 'worker-locked'
           AND fencingToken = 11 AND leaseExpiresAt > UTC_TIMESTAMP()
         FOR UPDATE`,
        [runId],
      );
      expect(locked).toHaveLength(1);

      // Simulate a long-running DB transaction crossing the lease deadline.
      await connection.execute(
        "UPDATE workflow_runs SET leaseExpiresAt = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 SECOND) WHERE id = ?",
        [runId],
      );
      const [terminal] = await connection.execute<ResultSetHeader>(
        `UPDATE workflow_runs SET status = 'waiting_approval', workerId = NULL,
           leaseExpiresAt = NULL, progress = 100
         WHERE id = ? AND status = 'running' AND workerId = 'worker-locked'
           AND fencingToken = 11`,
        [runId],
      );
      expect(terminal.affectedRows).toBe(1);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status, workerId, fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0]).toMatchObject({ status: "waiting_approval", workerId: null });
    expect(Number(rows[0].fencingToken)).toBe(11);
  });

  it("recovers an expired Canon run through recoverExpiredRuns and restores its reservation atomically", async () => {
    const runId = await createRun({ workerId: "worker-expired", fencingToken: 14, leaseSeconds: -30 });
    await pool.execute("UPDATE workflow_runs SET type = ? WHERE id = ?", ["canon_extraction", runId]);
    const [insert] = await pool.execute<ResultSetHeader>(
      "INSERT INTO chapters (novelId,userId,number,title,summary,plan,content,pov,hook,status,reservationRunId,reservationWorkerId,reservationFencingToken,reservedChapterVersion,reservationExpiresAt,reservationPreviousStatus,version,createdAt,updatedAt) VALUES (1,1,987655,?,'','','','','',?,?,?,14,3,DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 SECOND),?,3,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
      ["expired reservation chapter", "review", runId, "worker-expired", "draft"],
    );
    chapterIds.push(insert.insertId);

    await expect(recoverExpiredRuns()).resolves.toBe(1);

    const [runRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken,leaseExpiresAt FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(runRows[0]).toMatchObject({ status: "failed", workerId: null, leaseExpiresAt: null });
    expect(Number(runRows[0].fencingToken)).toBe(15);
    const [chapterRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,reservationRunId,reservationWorkerId,reservationFencingToken,reservedChapterVersion,reservationExpiresAt,reservationPreviousStatus FROM chapters WHERE id = ?",
      [insert.insertId],
    );
    expect(chapterRows[0]).toMatchObject({
      status: "draft",
      reservationRunId: null,
      reservationWorkerId: null,
      reservationFencingToken: null,
      reservedChapterVersion: null,
      reservationExpiresAt: null,
      reservationPreviousStatus: null,
    });
  });

  it("skips recovery and preserves a Canon reservation from a different fencing generation", async () => {
    const runId = await createRun({ workerId: "worker-expired-mismatch", fencingToken: 14, leaseSeconds: -30 });
    await pool.execute("UPDATE workflow_runs SET type = ? WHERE id = ?", ["canon_extraction", runId]);
    const [insert] = await pool.execute<ResultSetHeader>(
      "INSERT INTO chapters (novelId,userId,number,title,summary,plan,content,pov,hook,status,reservationRunId,reservationWorkerId,reservationFencingToken,reservedChapterVersion,reservationExpiresAt,reservationPreviousStatus,version,createdAt,updatedAt) VALUES (1,1,987656,?,'','','','','',?,?,?,15,3,DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 SECOND),?,3,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
      ["mismatched reservation chapter", "review", runId, "worker-expired-mismatch", "draft"],
    );
    chapterIds.push(insert.insertId);

    await recoverExpiredRuns();

    const [runRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(runRows[0]).toMatchObject({ status: "running", workerId: "worker-expired-mismatch" });
    expect(Number(runRows[0].fencingToken)).toBe(14);
    const [chapterRows] = await pool.execute<RowDataPacket[]>(
      "SELECT reservationRunId,reservationWorkerId,reservationFencingToken FROM chapters WHERE id = ?",
      [insert.insertId],
    );
    expect(chapterRows[0]).toMatchObject({
      reservationRunId: runId,
      reservationWorkerId: "worker-expired-mismatch",
      reservationFencingToken: 15,
    });
  });

  it("fails closed when one Canon run is linked to multiple chapter reservations", async () => {
    const runId = await createRun({ workerId: "worker-duplicate-reservation", fencingToken: 70, leaseSeconds: -30 });
    await pool.execute("UPDATE workflow_runs SET type = ? WHERE id = ?", ["canon_extraction", runId]);
    for (const number of [987658, 987659]) {
      const [insert] = await pool.execute<ResultSetHeader>(
        "INSERT INTO chapters (novelId,userId,number,title,summary,plan,content,pov,hook,status,reservationRunId,reservationWorkerId,reservationFencingToken,reservedChapterVersion,reservationExpiresAt,reservationPreviousStatus,version,createdAt,updatedAt) VALUES (1,1,?,?, '', '', '', '', '', 'review', ?, ?, 70, 3, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 SECOND), 'draft', 3, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
        [number, "duplicate reservation chapter", runId, "worker-duplicate-reservation"],
      );
      chapterIds.push(insert.insertId);
    }

    await recoverExpiredRuns();

    const [runRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(runRows[0]).toMatchObject({ status: "running", workerId: "worker-duplicate-reservation" });
    expect(Number(runRows[0].fencingToken)).toBe(70);
    const [reservationRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM chapters WHERE reservationRunId = ?",
      [runId],
    );
    expect(reservationRows).toHaveLength(2);
  });

  it("continues recovering independent runs when one Canon reservation conflicts", async () => {
    const mismatchedRunId = await createRun({ workerId: "worker-bad-generation", fencingToken: 40, leaseSeconds: -30 });
    await pool.execute("UPDATE workflow_runs SET type = ? WHERE id = ?", ["canon_extraction", mismatchedRunId]);
    const [chapter] = await pool.execute<ResultSetHeader>(
      "INSERT INTO chapters (novelId,userId,number,title,summary,plan,content,pov,hook,status,reservationRunId,reservationWorkerId,reservationFencingToken,reservedChapterVersion,reservationExpiresAt,reservationPreviousStatus,version,createdAt,updatedAt) VALUES (1,1,987657,?,'','','','','',?,?,?,41,3,DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 SECOND),?,3,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
      ["conflicting reservation chapter", "review", mismatchedRunId, "worker-bad-generation", "draft"],
    );
    chapterIds.push(chapter.insertId);

    const independentRunId = await createRun({ workerId: "worker-independent", fencingToken: 5, leaseSeconds: -30 });

    await expect(recoverExpiredRuns()).resolves.toBe(1);

    const [badRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [mismatchedRunId],
    );
    expect(badRows[0]).toMatchObject({ status: "running", workerId: "worker-bad-generation" });
    expect(Number(badRows[0].fencingToken)).toBe(40);

    const [goodRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [independentRunId],
    );
    expect(goodRows[0]).toMatchObject({ status: "failed", workerId: null });
    expect(Number(goodRows[0].fencingToken)).toBe(6);
  });

  it("does not recover a run whose lease is renewed by a new worker while recovery waits for its row lock", async () => {
    const runId = await createRun({ workerId: "worker-expired", fencingToken: 50, leaseSeconds: -30 });
    const ownerConnection = await pool.getConnection();
    try {
      await ownerConnection.beginTransaction();
      const [locked] = await ownerConnection.execute<RowDataPacket[]>(
        "SELECT id FROM workflow_runs WHERE id = ? AND status = 'running' FOR UPDATE",
        [runId],
      );
      expect(locked).toHaveLength(1);

      // Recovery discovers the expired id, then blocks on this row lock.
      const recovery = recoverExpiredRuns();
      await new Promise(resolve => setTimeout(resolve, 100));

      await ownerConnection.execute(
        `UPDATE workflow_runs SET workerId = 'worker-renewed',
           fencingToken = fencingToken + 1,
           heartbeatAt = UTC_TIMESTAMP(),
           leaseExpiresAt = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 120 SECOND)
         WHERE id = ? AND status = 'running'`,
        [runId],
      );
      await ownerConnection.commit();

      await expect(recovery).resolves.toBe(0);
    } catch (error) {
      await ownerConnection.rollback();
      throw error;
    } finally {
      ownerConnection.release();
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0]).toMatchObject({ status: "running", workerId: "worker-renewed" });
    expect(Number(rows[0].fencingToken)).toBe(51);
  });

  it("makes cancellation win over a worker transaction that has not acquired the run lock", async () => {
    const runId = await createRun({ workerId: "worker-cancel-race", fencingToken: 21 });
    const cancelConnection = await pool.getConnection();
    const workerConnection = await pool.getConnection();
    try {
      await cancelConnection.beginTransaction();
      const [locked] = await cancelConnection.execute<RowDataPacket[]>(
        "SELECT id,status,workerId,fencingToken FROM workflow_runs WHERE id = ? FOR UPDATE",
        [runId],
      );
      expect(locked).toHaveLength(1);

      // Start the worker's ownership check while cancellation owns the row lock.
      await workerConnection.beginTransaction();
      const workerLock = workerConnection.execute<RowDataPacket[]>(
        `SELECT id FROM workflow_runs
         WHERE id = ? AND status = 'running' AND workerId = 'worker-cancel-race'
           AND fencingToken = 21 AND leaseExpiresAt > UTC_TIMESTAMP()
         FOR UPDATE`,
        [runId],
      );

      await cancelConnection.execute(
        `UPDATE workflow_runs SET status = 'canceled', workerId = NULL,
           leaseExpiresAt = NULL, fencingToken = fencingToken + 1
         WHERE id = ? AND status = 'running' AND fencingToken = 21`,
        [runId],
      );
      await cancelConnection.commit();

      const [workerRows] = await workerLock;
      expect(workerRows).toHaveLength(0);
      await workerConnection.rollback();
    } catch (error) {
      await cancelConnection.rollback();
      await workerConnection.rollback();
      throw error;
    } finally {
      cancelConnection.release();
      workerConnection.release();
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0]).toMatchObject({ status: "canceled", workerId: null });
    expect(Number(rows[0].fencingToken)).toBe(22);
  });

  it("makes a worker transaction that owns the run lock win over a later cancellation", async () => {
    const runId = await createRun({ workerId: "worker-commit-race", fencingToken: 31 });
    const workerConnection = await pool.getConnection();
    const cancelConnection = await pool.getConnection();
    try {
      await workerConnection.beginTransaction();
      const [owned] = await workerConnection.execute<RowDataPacket[]>(
        `SELECT id FROM workflow_runs
         WHERE id = ? AND status = 'running' AND workerId = 'worker-commit-race'
           AND fencingToken = 31 AND leaseExpiresAt > UTC_TIMESTAMP()
         FOR UPDATE`,
        [runId],
      );
      expect(owned).toHaveLength(1);

      // Cancellation blocks on the same row until the worker commits its result.
      await cancelConnection.beginTransaction();
      const cancelLock = cancelConnection.execute<RowDataPacket[]>(
        "SELECT id,status,fencingToken FROM workflow_runs WHERE id = ? FOR UPDATE",
        [runId],
      );

      await workerConnection.execute(
        `UPDATE workflow_runs SET status = 'waiting_approval', workerId = NULL,
           leaseExpiresAt = NULL, progress = 100
         WHERE id = ? AND status = 'running' AND workerId = 'worker-commit-race'
           AND fencingToken = 31`,
        [runId],
      );
      await workerConnection.commit();

      const [cancelRows] = await cancelLock;
      expect(cancelRows).toHaveLength(1);
      expect(cancelRows[0].status).toBe("waiting_approval");
      await cancelConnection.rollback();
    } catch (error) {
      await workerConnection.rollback();
      await cancelConnection.rollback();
      throw error;
    } finally {
      workerConnection.release();
      cancelConnection.release();
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT status,workerId,fencingToken FROM workflow_runs WHERE id = ?",
      [runId],
    );
    expect(rows[0]).toMatchObject({ status: "waiting_approval", workerId: null });
    expect(Number(rows[0].fencingToken)).toBe(31);
  });

  it("does not let an old reservation generation release a newer reservation", async () => {
    const runId = await createRun({ workerId: "worker-new", fencingToken: 2 });
    const [insert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO chapters
        (novelId, userId, number, title, summary, plan, content, pov, hook, status,
         reservationRunId, reservationWorkerId, reservationFencingToken, reservedChapterVersion,
         reservationExpiresAt, reservationPreviousStatus, version, createdAt, updatedAt)
       VALUES (1, 1, 987654, 'integration chapter', '', '', '', '', '', 'review',
         ?, 'worker-new', 2, 1, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 120 SECOND), 'draft', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
      [runId],
    );
    chapterIds.push(insert.insertId);

    const [staleRelease] = await pool.execute<ResultSetHeader>(
      `UPDATE chapters SET reservationRunId = NULL, reservationWorkerId = NULL,
         reservationFencingToken = NULL, reservedChapterVersion = NULL,
         reservationExpiresAt = NULL, reservationPreviousStatus = NULL
       WHERE id = ? AND reservationRunId = ? AND reservationWorkerId = 'worker-old'
         AND reservationFencingToken = 1`,
      [insert.insertId, runId],
    );
    expect(staleRelease.affectedRows).toBe(0);

    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT reservationWorkerId, reservationFencingToken FROM chapters WHERE id = ?",
      [insert.insertId],
    );
    expect(rows[0].reservationWorkerId).toBe("worker-new");
    expect(Number(rows[0].reservationFencingToken)).toBe(2);
  });
  it("keeps Canon review completion scoped to the extraction run that created each change", async () => {
    const firstRunId = await createRun({ workerId: null, fencingToken: 61 });
    const secondRunId = await createRun({ workerId: null, fencingToken: 62 });
    await pool.execute(
      "UPDATE workflow_runs SET status = 'waiting_approval' WHERE id IN (?, ?)",
      [firstRunId, secondRunId],
    );

    await pool.execute<ResultSetHeader>(
      "INSERT INTO canon_changes (novelId, chapterId, userId, baseVersion, kind, title, content, risk, status, workflowRunId, createdAt) VALUES " +
        "(1, 987659, 1, 1, 'fact', 'run A change 1', 'content', 'low', 'pending', ?, UTC_TIMESTAMP()), " +
        "(1, 987659, 1, 1, 'fact', 'run A change 2', 'content', 'low', 'pending', ?, UTC_TIMESTAMP()), " +
        "(1, 987659, 1, 1, 'fact', 'run B change', 'content', 'low', 'pending', ?, UTC_TIMESTAMP())",
      [firstRunId, firstRunId, secondRunId],
    );

    const [changes] = await pool.execute<RowDataPacket[]>(
      "SELECT id, workflowRunId, status, title FROM canon_changes WHERE workflowRunId IN (?, ?) ORDER BY id",
      [firstRunId, secondRunId],
    );
    expect(changes).toHaveLength(3);
    const firstRunChanges = changes.filter((change) => Number(change.workflowRunId) === firstRunId);
    const secondRunChanges = changes.filter((change) => Number(change.workflowRunId) === secondRunId);
    expect(firstRunChanges).toHaveLength(2);
    expect(secondRunChanges).toHaveLength(1);
    expect(changes.every((change) => change.status === "pending")).toBe(true);

    const [singleApproval] = await pool.execute<ResultSetHeader>(
      "UPDATE canon_changes SET status = 'approved', reviewedAt = UTC_TIMESTAMP() WHERE id = ? AND workflowRunId = ? AND status = 'pending'",
      [firstRunChanges[0].id, firstRunId],
    );
    expect(singleApproval.affectedRows).toBe(1);
    const [firstPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_changes WHERE workflowRunId = ? AND status = 'pending'",
      [firstRunId],
    );
    const [secondPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_changes WHERE workflowRunId = ? AND status = 'pending'",
      [secondRunId],
    );
    expect(firstPending).toHaveLength(1);
    expect(secondPending).toHaveLength(1);

    await pool.execute(
      "UPDATE canon_changes SET status = 'approved', reviewedAt = UTC_TIMESTAMP() WHERE workflowRunId = ? AND status = 'pending'",
      [firstRunId],
    );
    const [firstRemaining] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_changes WHERE workflowRunId = ? AND status = 'pending'",
      [firstRunId],
    );
    const [secondRemaining] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_changes WHERE workflowRunId = ? AND status = 'pending'",
      [secondRunId],
    );
    expect(firstRemaining).toHaveLength(0);
    expect(secondRemaining).toHaveLength(1);

    await pool.execute(
      "UPDATE workflow_runs SET status = 'succeeded', workerId = NULL, leaseExpiresAt = NULL WHERE id = ? AND status = 'waiting_approval'",
      [firstRunId],
    );
    const [runRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id, status FROM workflow_runs WHERE id IN (?, ?) ORDER BY id",
      [firstRunId, secondRunId],
    );
    expect(runRows[0].status).toBe("succeeded");
    expect(runRows[1].status).toBe("waiting_approval");
  });

  it("keeps chapter plan versions and draft candidates linked to their source runs", async () => {
    const firstRunId = await createRun({ workerId: null, fencingToken: 71 });
    const secondRunId = await createRun({ workerId: null, fencingToken: 72 });
    await pool.execute(
      "UPDATE workflow_runs SET status = 'waiting_approval' WHERE id IN (?, ?)",
      [firstRunId, secondRunId],
    );

    await pool.execute(
      "INSERT INTO chapter_versions (chapterId, userId, version, plan, content, changeNote, workflowRunId, createdAt) VALUES " +
        "(987660, 1, 1, 'plan A', '', 'AI plan', ?, UTC_TIMESTAMP()), " +
        "(987661, 1, 1, 'plan B', '', 'AI plan', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    const [planA] = await pool.execute<RowDataPacket[]>(
      "SELECT workflowRunId FROM chapter_versions WHERE workflowRunId = ?",
      [firstRunId],
    );
    const [planB] = await pool.execute<RowDataPacket[]>(
      "SELECT workflowRunId FROM chapter_versions WHERE workflowRunId = ?",
      [secondRunId],
    );
    expect(planA).toHaveLength(1);
    expect(planB).toHaveLength(1);

    await pool.execute(
      "INSERT INTO draft_candidates (chapterId, userId, baseVersion, content, status, workflowRunId, createdAt) VALUES " +
        "(987660, 1, 1, 'candidate A', 'pending', ?, UTC_TIMESTAMP()), " +
        "(987661, 1, 1, 'candidate B', 'pending', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    await pool.execute(
      "UPDATE draft_candidates SET status = 'accepted' WHERE workflowRunId = ? AND status = 'pending'",
      [firstRunId],
    );
    const [firstPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM draft_candidates WHERE workflowRunId = ? AND status = 'pending'",
      [firstRunId],
    );
    const [secondPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM draft_candidates WHERE workflowRunId = ? AND status = 'pending'",
      [secondRunId],
    );
    expect(firstPending).toHaveLength(0);
    expect(secondPending).toHaveLength(1);
  });

  it("keeps novel foundation and research artifacts scoped to their source workflow", async () => {
    const firstRunId = await createRun({ workerId: null, fencingToken: 81 });
    const secondRunId = await createRun({ workerId: null, fencingToken: 82 });
    await pool.execute(
      "INSERT INTO characters (novelId, userId, name, role, goal, fear, secret, personality, appearance, knowledge, state, status, workflowRunId, createdAt) VALUES " +
        "(987660, 1, 'A', 'lead', 'goal', 'fear', 'secret', 'personality', 'appearance', 'knowledge', 'state', 'candidate', ?, UTC_TIMESTAMP()), " +
        "(987661, 1, 'B', 'lead', 'goal', 'fear', 'secret', 'personality', 'appearance', 'knowledge', 'state', 'candidate', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    await pool.execute(
      "INSERT INTO world_rules (novelId, userId, title, category, content, status, workflowRunId, createdAt) VALUES " +
        "(987660, 1, 'Rule A', 'world', 'content', 'candidate', ?, UTC_TIMESTAMP()), " +
        "(987661, 1, 'Rule B', 'world', 'content', 'candidate', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    await pool.execute(
      "INSERT INTO plot_events (novelId, chapterId, userId, workflowRunId, title, storyTime, cause, outcome, createdAt) VALUES " +
        "(987660, NULL, 1, ?, 'Event A', 'day 1', 'cause', 'outcome', UTC_TIMESTAMP()), " +
        "(987661, NULL, 1, ?, 'Event B', 'day 1', 'cause', 'outcome', UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    await pool.execute(
      "INSERT INTO research_findings (researchId, sourceId, userId, type, title, content, evidence, confidence, sampleSize, reviewStatus, workflowRunId, createdAt) VALUES " +
        "(987660, 987660, 1, 'fact', 'Finding A', 'content', 'evidence', '高', 1, 'pending', ?, UTC_TIMESTAMP()), " +
        "(987660, 987661, 1, 'fact', 'Finding B', 'content', 'evidence', '高', 1, 'pending', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );
    await pool.execute(
      "INSERT INTO learning_briefs (researchId, userId, title, report, principles, avoidances, status, workflowRunId, createdAt) VALUES " +
        "(987660, 1, 'Brief A', 'report', 'principles', 'avoidances', 'draft', ?, UTC_TIMESTAMP()), " +
        "(987660, 1, 'Brief B', 'report', 'principles', 'avoidances', 'draft', ?, UTC_TIMESTAMP())",
      [firstRunId, secondRunId],
    );

    await pool.execute(
      "UPDATE research_findings SET reviewStatus = 'confirmed' WHERE workflowRunId = ? AND reviewStatus = 'pending'",
      [firstRunId],
    );
    const [firstPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM research_findings WHERE workflowRunId = ? AND reviewStatus = 'pending'",
      [firstRunId],
    );
    const [secondPending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM research_findings WHERE workflowRunId = ? AND reviewStatus = 'pending'",
      [secondRunId],
    );
    expect(firstPending).toHaveLength(0);
    expect(secondPending).toHaveLength(1);

    const [firstArtifacts] = await pool.execute<RowDataPacket[]>(
      "SELECT (SELECT COUNT(*) FROM characters WHERE workflowRunId = ?) AS characters, " +
        "(SELECT COUNT(*) FROM world_rules WHERE workflowRunId = ?) AS rules, " +
        "(SELECT COUNT(*) FROM plot_events WHERE workflowRunId = ?) AS events, " +
        "(SELECT COUNT(*) FROM learning_briefs WHERE workflowRunId = ?) AS briefs",
      [firstRunId, firstRunId, firstRunId, firstRunId],
    );
    const [secondArtifacts] = await pool.execute<RowDataPacket[]>(
      "SELECT (SELECT COUNT(*) FROM characters WHERE workflowRunId = ?) AS characters, " +
        "(SELECT COUNT(*) FROM world_rules WHERE workflowRunId = ?) AS rules, " +
        "(SELECT COUNT(*) FROM plot_events WHERE workflowRunId = ?) AS events, " +
        "(SELECT COUNT(*) FROM learning_briefs WHERE workflowRunId = ?) AS briefs",
      [secondRunId, secondRunId, secondRunId, secondRunId],
    );
    expect(firstArtifacts[0]).toMatchObject({ characters: 1, rules: 1, events: 1, briefs: 1 });
    expect(secondArtifacts[0]).toMatchObject({ characters: 1, rules: 1, events: 1, briefs: 1 });
  });

  it("serializes concurrent reviews for separate findings in one workflow", async () => {
    const runId = await createRun({ workerId: null, fencingToken: 91 });
    await pool.execute(
      "UPDATE workflow_runs SET type = 'research_analysis', status = 'waiting_approval' WHERE id = ?",
      [runId],
    );
    await pool.execute<ResultSetHeader>(
      "INSERT INTO research_findings (researchId, sourceId, userId, type, title, content, evidence, confidence, sampleSize, reviewStatus, workflowRunId, createdAt) VALUES (987670,987670,1,'fact','Concurrent A','content','evidence','high',1,'pending',?,UTC_TIMESTAMP()),(987670,987671,1,'fact','Concurrent B','content','evidence','high',1,'pending',?,UTC_TIMESTAMP())",
      [runId, runId],
    );
    const [findingRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM research_findings WHERE workflowRunId = ? ORDER BY id",
      [runId],
    );
    expect(findingRows).toHaveLength(2);
    const first = await pool.getConnection();
    const second = await pool.getConnection();
    try {
      await first.beginTransaction();
      const [firstRunLock] = await first.execute<RowDataPacket[]>(
        "SELECT id FROM workflow_runs WHERE id = ? FOR UPDATE",
        [runId],
      );
      expect(firstRunLock).toHaveLength(1);

      await second.beginTransaction();
      const secondReview = (async () => {
        await second.execute(
          "SELECT id FROM workflow_runs WHERE id = ? FOR UPDATE",
          [runId],
        );
        await second.execute(
          "UPDATE research_findings SET reviewStatus = 'confirmed' WHERE id = ? AND workflowRunId = ?",
          [findingRows[1].id, runId],
        );
        const [remaining] = await second.execute<RowDataPacket[]>(
          "SELECT id FROM research_findings WHERE workflowRunId = ? AND reviewStatus = 'pending'",
          [runId],
        );
        if (remaining.length === 0) {
          await second.execute(
            "UPDATE workflow_runs SET status = 'succeeded' WHERE id = ? AND status = 'waiting_approval'",
            [runId],
          );
        }
        await second.commit();
        return remaining.length;
      })();

      await first.execute(
        "UPDATE research_findings SET reviewStatus = 'confirmed' WHERE id = ? AND workflowRunId = ?",
        [findingRows[0].id, runId],
      );
      await first.commit();
      expect(await secondReview).toBe(0);
    } catch (error) {
      await first.rollback();
      await second.rollback();
      throw error;
    } finally {
      first.release();
      second.release();
    }
    const [runs] = await pool.execute<RowDataPacket[]>(
      "SELECT status FROM workflow_runs WHERE id = ?",
      [runId],
    );
    const [pending] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM research_findings WHERE workflowRunId = ? AND reviewStatus = 'pending'",
      [runId],
    );
    expect(runs[0].status).toBe("succeeded");
    expect(pending).toHaveLength(0);
  });

  it("does not let blueprint approval confirm findings from unrelated runs in the same research project", async () => {
    const sourceRun = await createRun({ workerId: null, fencingToken: 92 });
    const unrelatedRun = await createRun({ workerId: null, fencingToken: 93 });
    await pool.execute(
      "INSERT INTO research_findings (researchId, sourceId, userId, type, title, content, evidence, confidence, sampleSize, reviewStatus, workflowRunId, createdAt) VALUES (987680,987680,1,'fact','Brief source finding','content','evidence','high',1,'pending',?,UTC_TIMESTAMP()),(987680,987681,1,'fact','Unrelated analysis finding','content','evidence','high',1,'pending',?,UTC_TIMESTAMP())",
      [sourceRun, unrelatedRun],
    );
    await pool.execute(
      "UPDATE research_findings SET reviewStatus = 'confirmed' WHERE researchId = 987680 AND workflowRunId = ? AND reviewStatus = 'pending'",
      [sourceRun],
    );
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT workflowRunId, reviewStatus FROM research_findings WHERE researchId = 987680 ORDER BY id",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].reviewStatus).toBe("confirmed");
    expect(rows[1].reviewStatus).toBe("pending");
  });

});
