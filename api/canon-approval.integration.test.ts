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
    chapterId?: number | null;
    baseVersion?: number | null;
    validFrom?: number;
    title: string;
    kind?: "fact" | "event";
    workflowRunId?: number | null;
    baseCanonVersion?: number;
    sourceType?: "chapter_extraction" | "author_entry" | "author_revision";
    targetFactId?: number | null;
    revisionReason?: string | null;
  }) {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,workflowRunId)
       VALUES (?,?,1,?,?,?, ?,?,?,?,?,'集成测试事实内容','pending',UTC_TIMESTAMP(),?)`,
      [
        input.novelId,
        input.chapterId ?? null,
        input.baseVersion !== undefined
          ? input.baseVersion
          : (input.sourceType === "author_revision" || input.sourceType === "author_entry" ? null : 1),
        input.sourceType ?? "chapter_extraction",
        input.baseCanonVersion ?? 1,
        input.validFrom ?? 1,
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
       VALUES (?,NULL,1,NULL,'author_revision',1,1,?,'修正原因','fact','修订候选','修订后的内容','pending',UTC_TIMESTAMP())`,
      [novelId, targetFactInsert.insertId],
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
      chapterId: null,
      baseVersion: null,
      title: "修订候选一",
      sourceType: "author_revision",
      targetFactId: targetFact.insertId,
      revisionReason: "纠正旧事实",
    });
    const secondId = await createCandidate({
      novelId,
      chapterId: null,
      baseVersion: null,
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


  it("creates an author-entry candidate against the locked current Canon version without publishing it", async () => {
    const novelId = await createNovel("canon-author-entry-create", 4);
    const result = await createCaller().createCanonEntry({
      novelId,
      title: "作者补充设定",
      content: "从第四章起，旧城区的钟声每晚都会提前一分钟。",
      kind: "fact",
      validFrom: 4,
    });

    const [changes] = await pool.execute<RowDataPacket[]>(
      "SELECT chapterId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,workflowRunId,status FROM canon_changes WHERE id = ?",
      [result.id],
    );
    const [facts] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_facts WHERE changeId = ?",
      [result.id],
    );
    const [novelsRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );

    expect(result).toMatchObject({ baseCanonVersion: 4, status: "pending" });
    expect(changes).toHaveLength(1);
    expect(changes[0].chapterId).toBeNull();
    expect(changes[0].baseVersion).toBeNull();
    expect(changes[0].sourceType).toBe("author_entry");
    expect(Number(changes[0].baseCanonVersion)).toBe(4);
    expect(Number(changes[0].validFrom)).toBe(4);
    expect(changes[0].targetFactId).toBeNull();
    expect(changes[0].revisionReason).toBeNull();
    expect(changes[0].workflowRunId).toBeNull();
    expect(changes[0].status).toBe("pending");
    expect(facts).toHaveLength(0);
    expect(Number(novelsRows[0].canonVersion)).toBe(4);
  });

  it("creates and approves an author event without fabricating a plot-event chapter", async () => {
    const novelId = await createNovel("canon-author-event");
    const candidate = await createCaller().createCanonEntry({
      novelId,
      title: "作者时间线事件",
      content: "主角在第二章发现了密信。",
      kind: "event",
      validFrom: 2,
    });
    const [pendingFacts] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    expect(pendingFacts).toHaveLength(0);

    await createCaller().reviewCanon({ id: candidate.id, decision: "approved" });
    const [facts] = await pool.execute<RowDataPacket[]>(
      "SELECT chapterId,kind,sourceType,validFrom,approvedAt,approvedBy FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    const [events] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM plot_events WHERE novelId = ?",
      [novelId],
    );
    expect(facts).toHaveLength(1);
    expect(facts[0].chapterId).toBeNull();
    expect(facts[0].kind).toBe("event");
    expect(facts[0].sourceType).toBe("author_entry");
    expect(Number(facts[0].validFrom)).toBe(2);
    expect(facts[0].approvedAt).not.toBeNull();
    expect(Number(facts[0].approvedBy)).toBe(1);
    expect(events).toHaveLength(0);
  });

  it("approves an author-entry candidate without a fabricated chapter or workflow", async () => {
    const novelId = await createNovel("canon-author-entry");
    const [candidate] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_entry',1,3,NULL,NULL,'fact','作者补充事实','作者明确设定的事实','pending',UTC_TIMESTAMP(),NULL)`,
      [novelId],
    );

    await createCaller().reviewCanon({ id: candidate.insertId, decision: "approved" });

    const [facts] = await pool.execute<RowDataPacket[]>(
      "SELECT chapterId,sourceType,validFrom,sourceAnchor,approvedAt,approvedBy FROM canon_facts WHERE changeId = ?",
      [candidate.insertId],
    );
    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );
    expect(facts).toHaveLength(1);
    expect(facts[0].chapterId).toBeNull();
    expect(facts[0].sourceType).toBe("author_entry");
    expect(Number(facts[0].validFrom)).toBe(3);
    expect(facts[0].sourceAnchor).toBe(`author:change:${candidate.insertId}`);
    expect(facts[0].approvedAt).not.toBeNull();
    expect(Number(facts[0].approvedBy)).toBe(1);
    expect(Number(novelRows[0].canonVersion)).toBe(2);
  });

  it("approves an author Retcon against an approved author-source fact", async () => {
    const novelId = await createNovel("canon-author-retcon");
    const [targetChange] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,reviewedAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_entry',1,4,NULL,NULL,'fact','原作者事实','旧事实','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP(),NULL)`,
      [novelId],
    );
    const [targetFact] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,NULL,?,1,'fact','原作者事实','旧事实','author-retcon-key',1,'author_entry',4,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, targetChange.insertId, `author:change:${targetChange.insertId}`],
    );
    const [revision] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_revision',1,4,?,'纠正作者设定','fact','修订事实','新事实','pending',UTC_TIMESTAMP(),NULL)`,
      [novelId, targetFact.insertId],
    );

    await createCaller().reviewCanon({ id: revision.insertId, decision: "approved" });

    const [facts] = await pool.execute<RowDataPacket[]>(
      "SELECT chapterId,sourceType,validFrom,revision,supersedesFactId FROM canon_facts WHERE novelId = ? ORDER BY id",
      [novelId],
    );
    expect(facts).toHaveLength(2);
    expect(facts[1].chapterId).toBeNull();
    expect(facts[1].sourceType).toBe("author_revision");
    expect(Number(facts[1].validFrom)).toBe(4);
    expect(Number(facts[1].revision)).toBe(2);
    expect(Number(facts[1].supersedesFactId)).toBe(Number(targetFact.insertId));
  });

  it("creates an author revision candidate by inheriting immutable target metadata", async () => {
    const novelId = await createNovel("canon-author-revision-create", 6);
    const [targetChange] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,reviewedAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_entry',5,7,NULL,NULL,'fact','原始事实','原始事实内容','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP(),NULL)`,
      [novelId],
    );
    const [targetFact] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,NULL,?,1,'fact','原始事实','原始事实内容','author-revision-create-key',3,'author_entry',7,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, targetChange.insertId, `author:change:${targetChange.insertId}`],
    );

    const result = await createCaller().createCanonRevision({
      novelId,
      targetFactId: targetFact.insertId,
      title: "修订后的事实",
      content: "修订后的正式事实内容。",
      revisionReason: "纠正此前事实中的时间矛盾。",
    });
    await expect(createCaller().createCanonRevision({
      novelId,
      targetFactId: targetFact.insertId,
      title: "重复修订",
      content: "不应生成第二个并行候选。",
      revisionReason: "重复提交",
    })).rejects.toMatchObject({ code: "CONFLICT" });

    const [changes] = await pool.execute<RowDataPacket[]>(
      "SELECT chapterId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,characterId,workflowRunId,status,risk FROM canon_changes WHERE id = ?",
      [result.id],
    );
    const [facts] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM canon_facts WHERE novelId = ?",
      [novelId],
    );
    const [novelRows] = await pool.execute<RowDataPacket[]>(
      "SELECT canonVersion FROM novels WHERE id = ?",
      [novelId],
    );

    expect(result).toMatchObject({
      targetFactId: targetFact.insertId,
      factKey: "author-revision-create-key",
      revision: 4,
      validFrom: 7,
      baseCanonVersion: 6,
      status: "pending",
    });
    expect(changes).toHaveLength(1);
    expect(changes[0].chapterId).toBeNull();
    expect(changes[0].baseVersion).toBeNull();
    expect(changes[0].sourceType).toBe("author_revision");
    expect(Number(changes[0].baseCanonVersion)).toBe(6);
    expect(Number(changes[0].validFrom)).toBe(7);
    expect(Number(changes[0].targetFactId)).toBe(Number(targetFact.insertId));
    expect(changes[0].revisionReason).toBe("纠正此前事实中的时间矛盾。");
    expect(changes[0].kind).toBe("fact");
    expect(changes[0].characterId).toBeNull();
    expect(changes[0].workflowRunId).toBeNull();
    expect(changes[0].status).toBe("pending");
    expect(changes[0].risk).toBe("medium");
    expect(facts).toHaveLength(1);
    expect(Number(novelRows[0].canonVersion)).toBe(6);
  });

  it("rejects creating a second author revision for an already superseded fact", async () => {
    const novelId = await createNovel("canon-author-revision-replaced");
    const [targetChange] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,kind,title,content,status,createdAt,reviewedAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_entry',1,2,'fact','旧事实','旧内容','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP(),NULL)`,
      [novelId],
    );
    const [targetFact] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,NULL,?,1,'fact','旧事实','旧内容','author-revision-replaced-key',1,'author_entry',2,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, targetChange.insertId, `author:change:${targetChange.insertId}`],
    );
    const [replacementChange] = await pool.execute<ResultSetHeader>(
      `INSERT INTO canon_changes
        (novelId,chapterId,userId,baseVersion,sourceType,baseCanonVersion,validFrom,targetFactId,revisionReason,kind,title,content,status,createdAt,reviewedAt,workflowRunId)
       VALUES (?,NULL,1,NULL,'author_revision',1,2,?,'已替代','fact','后继事实','后继内容','approved',UTC_TIMESTAMP(),UTC_TIMESTAMP(),NULL)`,
      [novelId, targetFact.insertId],
    );
    await pool.execute(
      `INSERT INTO canon_facts
        (novelId,chapterId,changeId,userId,kind,title,content,factKey,revision,sourceType,validFrom,sourceAnchor,supersedesFactId,revisionReason,recordedAt,approvedAt,approvedBy,createdAt)
       VALUES (?,NULL,?,1,'fact','后继事实','后继内容','author-revision-replaced-key',2,'author_revision',2,?,?,'已替代',UTC_TIMESTAMP(),UTC_TIMESTAMP(),1,UTC_TIMESTAMP())`,
      [novelId, replacementChange.insertId, `author:change:${replacementChange.insertId}`, targetFact.insertId],
    );

    await expect(createCaller().createCanonRevision({
      novelId,
      targetFactId: targetFact.insertId,
      title: "不应创建",
      content: "目标已被替代",
      revisionReason: "再次修订",
    })).rejects.toMatchObject({ code: "CONFLICT" });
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
