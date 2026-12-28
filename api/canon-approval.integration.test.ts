import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool } from "mysql2/promise";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { chapterRouter } from "./chapter-router";
import type { TrpcContext } from "./context";

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("MySQL Canon approval concurrency integration", () => {
  let pool: Pool;
  const novelIds: number[] = [];
  const workflowRunIds: number[] = [];

  beforeAll(() => {
    pool = createPool(process.env.DATABASE_URL!);
  });

  afterAll(async () => {
    if (novelIds.length) {
      const placeholders = novelIds.map(() => "?").join(",");
      await pool.execute(`DELETE FROM canon_facts WHERE novelId IN (${placeholders})`, novelIds);
      await pool.execute(`DELETE FROM canon_changes WHERE novelId IN (${placeholders})`, novelIds);
      await pool.execute(`DELETE FROM plot_events WHERE novelId IN (${placeholders})`, novelIds);
      if (workflowRunIds.length) {
        const runPlaceholders = workflowRunIds.map(() => "?").join(",");
        await pool.execute(`DELETE FROM workflow_runs WHERE id IN (${runPlaceholders})`, workflowRunIds);
      }
      await pool.execute(`DELETE FROM chapters WHERE novelId IN (${placeholders})`, novelIds);
      await pool.execute(`DELETE FROM novels WHERE id IN (${placeholders})`, novelIds);
    }
    await pool.end();
  });

  function createCaller() {
    const context = {
      req: new Request("http://localhost"),
      resHeaders: new Headers(),
      user: { id: 1 } as unknown as NonNullable<TrpcContext["user"]>,
    } satisfies TrpcContext;
    return chapterRouter.createCaller(context);
  }


  async function createNovel(titlePrefix = "canon-integration", canonVersion = 1) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO novels
        (userId,title,genre,logline,audience,promise,conflict,style,originalityBoundary,status,canonVersion,createdAt,updatedAt)
       VALUES (1,?,'integration','','','','','','','writing',?,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [`${titlePrefix}-${Date.now()}-${novelIds.length}`, canonVersion],
    );
    novelIds.push(result.insertId);
    return result.insertId;
  }

  async function createChapter(novelId: number, number: number, status = "review") {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO chapters
        (novelId,userId,number,title,summary,plan,content,pov,hook,status,version,createdAt,updatedAt)
       VALUES (?,1,?,?,'','','','','',?,1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId, number, `集成测试章节 ${number}`, status],
    );
    return result.insertId;
  }

  async function createWorkflowRun(novelId: number) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO workflow_runs
        (userId,novelId,type,title,status,currentStep,progress,summary,createdAt,updatedAt)
       VALUES (1,?,'canon_extraction','Canon 集成测试','waiting_approval','等待审批',100,'集成测试',UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId],
    );
    workflowRunIds.push(result.insertId);
    return result.insertId;
  }

  async function createCandidate(input: {
    novelId: number;
    chapterId: number;
    title: string;
    kind?: "fact" | "event";
    workflowRunId?: number | null;
    baseCanonVersion?: number;
    sourceType?: "chapter_extraction" | "author_revision";
    targetFactId?: number | null;
    revisionReason?: string | null;
  }) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,workflowRunId)
       VALUES (?,?,1,1,?,?,1,?,?,?,?,'集成测试事实内容','pending',UTC_TIMESTAMP(),?)`,
      [
        input.novelId,
        input.chapterId,
        input.sourceType ?? "chapter_extraction",
        input.baseCanonVersion ?? 1,
        input.targetFactId ?? null,
        input.revisionReason ?? null,
        input.kind ?? "fact",
        input.title,
        input.workflowRunId ?? null,
      ],
    );
    return result.insertId;
  }

  async function createNovelWithCandidates() {
    const [novelInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO novels
        (userId,title,genre,logline,audience,promise,conflict,style,originalityBoundary,status,canonVersion,createdAt,updatedAt)
       VALUES (1,?,'integration','','','','','','','writing',1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [`canon-concurrency-${Date.now()}-${novelIds.length}`],
    );
    const novelId = novelInsert.insertId;
    novelIds.push(novelId);

    const candidates: Array<{ id: number; chapterId: number }> = [];
    for (const number of [1, 2]) {
      const [chapterInsert] = await pool.execute<ResultSetHeader>(
        `INSERT INTO chapters
          (novelId,userId,number,title,summary,plan,content,pov,hook,status,version,createdAt,updatedAt)
         VALUES (?,1,?,?,'','','','','','review',1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
        [novelId, number, `并发审批章节 ${number}`],
      );
      const chapterId = chapterInsert.insertId;

      const [changeInsert] = await pool.execute<ResultSetHeader>(
        `INSERT INTO canon_changes
          (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,kind,title,content,status,createdAt)
         VALUES (?,?,1,1,'chapter_extraction',1,?,'fact',?,'并发审批测试事实','pending',UTC_TIMESTAMP())`,
        [novelId, chapterId, number, `候选事实 ${number}`],
      );
      const id = changeInsert.insertId;
      candidates.push({ id, chapterId });
    }
    return { novelId, candidates };
  }


  it("rejects a Retcon whose target fact source chapter has not been approved", async () => {
    const [novelInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO novels
        (userId,title,genre,logline,audience,promise,conflict,style,originalityBoundary,status,canonVersion,createdAt,updatedAt)
       VALUES (1,?,'integration','','','','','','','writing',1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [`canon-retcon-source-gate-${Date.now()}-${novelIds.length}`],
    );
    const novelId = novelInsert.insertId;
    novelIds.push(novelId);

    const [targetChapterInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO chapters
        (novelId,userId,number,title,summary,plan,content,pov,hook,status,version,createdAt,updatedAt)
       VALUES (?,1,1,'旧事实来源','','','','','','review',1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId],
    );
    const [revisionChapterInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO chapters
        (novelId,userId,number,title,summary,plan,content,pov,hook,status,version,createdAt,updatedAt)
       VALUES (?,1,2,'修订候选来源','','','','','','review',1,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId],
    );

    const [targetChangeInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,kind,title,content,status,createdAt,reviewedAt)
       VALUES (?,?,1,1,'chapter_extraction',1,1,'fact','旧事实','旧事实内容','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId, targetChapterInsert.insertId],
    );
    const [targetFactInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,?,?,1,'fact','旧事实','旧事实内容','retcon-source-gate',1,'chapter_extraction',1,'chapter:source',UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, targetChapterInsert.insertId, targetChangeInsert.insertId],
    );
    const [revisionChangeInsert] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt)
       VALUES (?,?,1,1,'author_revision',1,1,?,'修正原因','fact','修订候选','修订后的内容','pending',UTC_TIMESTAMP())`,
      [novelId, revisionChapterInsert.insertId, targetFactInsert.insertId],
    );

    await expect(createCaller().reviewCanon({
      id: revisionChangeInsert.insertId,
      decision: "approved",
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );
    const [candidateRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status FROM canon_changes WHERE id = ?",
      [revisionChangeInsert.insertId],
    );
    const [factRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    expect(Number(novelRows[0].canonVersion)).toBe(1);
    expect(candidateRows[0].status).toBe("pending");
    expect(factRows).toHaveLength(1);
  });


  it("rebases only sibling candidates from the same extraction run", async () => {
    const novelId = await createNovel("canon-sibling-rebase");
    const chapterId = await createChapter(novelId, 1);
    const workflowRunId = await createWorkflowRun(novelId);
    const otherWorkflowRunId = await createWorkflowRun(novelId);
    const firstId = await createCandidate({
      novelId, chapterId, title: "同批候选一", workflowRunId,
    });
    const secondId = await createCandidate({
      novelId, chapterId, title: "同批候选二", workflowRunId,
    });
    const unrelatedId = await createCandidate({
      novelId, chapterId, title: "其他批次候选", workflowRunId: otherWorkflowRunId,
    });
    const caller = createCaller();

    await caller.reviewCanon({ id: firstId, decision: "approved" });
    const [rebasedRows] = await pool.execute<RowDataPacket[]>(
      "SELECT baseCanonVersion,status FROM canon_changes WHERE id = ?",
      [secondId],
    );
    expect(Number(rebasedRows[0].baseCanonVersion)).toBe(2);
    expect(rebasedRows[0].status).toBe("pending");
    const [unrelatedRows] = await pool.execute<RowDataPacket[]>(
      "SELECT baseCanonVersion,status FROM canon_changes WHERE id = ?",
      [unrelatedId],
    );
    expect(Number(unrelatedRows[0].baseCanonVersion)).toBe(1);
    expect(unrelatedRows[0].status).toBe("pending");

    await caller.reviewCanon({ id: secondId, decision: "approved" });
    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );
    const [factRows] = await pool.execute<RowDataPacket[]>(
      "SELECT changeId FROM canon_facts WHERE novelId = ? ORDER BY id",
      [novelId],
    );
    const [runRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status FROM workflow_runs WHERE id = ?",
      [workflowRunId],
    );
    expect(Number(novelRows[0].canonVersion)).toBe(3);
    expect(factRows.map((row) => Number(row.changeId))).toEqual([firstId, secondId]);
    expect(runRows[0].status).toBe("succeeded");
    await caller.reviewCanon({ id: unrelatedId, decision: "rejected" });
  });

  it("rolls back the fact and Canon version when a later event projection write fails", async () => {
    const novelId = await createNovel("canon-rollback");
    const chapterId = await createChapter(novelId, 1);
    // canon_changes/canon_facts.title allow 255 chars; plot_events.title allows
    // only 200. Strict MySQL mode makes the later plot event insert fail after
    // the fact insert and Canon version update have already been attempted.
    const oversizedEventTitle = "E".repeat(220);
    const candidateId = await createCandidate({
      novelId,
      chapterId,
      title: oversizedEventTitle,
      kind: "event",
    });
    const [modeRows] = await pool.query<RowDataPacket[]>(
      "SELECT @@GLOBAL.sql_mode AS sqlMode",
    );
    expect(String(modeRows[0].sqlMode)).toMatch(/STRICT/);

    await expect(createCaller().reviewCanon({
      id: candidateId,
      decision: "approved",
    })).rejects.toBeDefined();

    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );
    const [candidateRows] = await pool.execute<RowDataPacket[]>(
      "SELECT status FROM canon_changes WHERE id = ?",
      [candidateId],
    );
    const [factRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    const [eventRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM plot_events WHERE novelId = ?",
      [novelId],
    );
    expect(Number(novelRows[0].canonVersion)).toBe(1);
    expect(candidateRows[0].status).toBe("pending");
    expect(factRows).toHaveLength(0);
    expect(eventRows).toHaveLength(0);
  });

  it("allows only one of two concurrent Retcons targeting the same published fact", async () => {
    const novelId = await createNovel("canon-retcon-race");
    const targetChapterId = await createChapter(novelId, 1, "approved");
    const firstRevisionChapterId = await createChapter(novelId, 2);
    const secondRevisionChapterId = await createChapter(novelId, 3);
    const [targetChange] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,kind,title,content,status,createdAt,reviewedAt)
       VALUES (?,?,1,1,'chapter_extraction',1,1,'fact','原始事实','原始事实内容','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
      [novelId, targetChapterId],
    );
    const [targetFact] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,?,?,1,'fact','原始事实','原始事实内容','retcon-race-key',1,'chapter_extraction',1,'chapter:source',UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, targetChapterId, targetChange.insertId],
    );
    const firstId = await createCandidate({
      novelId,
      chapterId: firstRevisionChapterId,
      title: "修订候选一",
      sourceType: "author_revision",
      targetFactId: targetFact.insertId,
      revisionReason: "纠正旧事实",
    });
    const secondId = await createCandidate({
      novelId,
      chapterId: secondRevisionChapterId,
      title: "修订候选二",
      sourceType: "author_revision",
      targetFactId: targetFact.insertId,
      revisionReason: "再次纠正旧事实",
    });

    const outcomes = await Promise.allSettled([
      createCaller().reviewCanon({ id: firstId, decision: "approved" }),
      createCaller().reviewCanon({ id: secondId, decision: "approved" }),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === "rejected") as PromiseRejectedResult | undefined;
    expect(rejected?.reason).toMatchObject({ code: "CONFLICT" });

    const [revisionRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id,status FROM canon_changes WHERE id IN (?,?) ORDER BY id",
      [firstId, secondId],
    );
    expect(revisionRows.filter((row) => row.status === "approved")).toHaveLength(1);
    expect(revisionRows.filter((row) => row.status === "pending")).toHaveLength(1);
    const [factRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id,supersedesFactId,revision FROM canon_facts WHERE novelId = ? ORDER BY id",
      [novelId],
    );
    expect(factRows).toHaveLength(2);
    expect(Number(factRows[1].supersedesFactId)).toBe(Number(targetFact.insertId));
    expect(Number(factRows[1].revision)).toBe(2);
  });

  it("allows only one concurrent approval against the same novel Canon version", async () => {
    const { novelId, candidates } = await createNovelWithCandidates();
    const caller = createCaller();

    const outcomes = await Promise.allSettled(
      candidates.map(({ id }) => caller.reviewCanon({ id, decision: "approved" })),
    );

    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" });

    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );
    expect(Number(novelRows[0].canonVersion)).toBe(2);

    const [candidateRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id,status FROM canon_changes WHERE novelId = ? ORDER BY id",
      [novelId],
    );
    expect(candidateRows.filter((row) => row.status === "approved")).toHaveLength(1);
    expect(candidateRows.filter((row) => row.status === "pending")).toHaveLength(1);

    const [factRows] = await pool.execute<RowDataPacket[]>(
      "SELECT changeId FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    expect(factRows).toHaveLength(1);
    expect(Number(factRows[0].changeId)).toBe(Number(candidateRows.find((row) => row.status === "approved")?.id));
  });
});
