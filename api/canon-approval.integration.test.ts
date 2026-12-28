import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool } from "mysql2/promise";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { chapterRouter } from "./chapter-router";
import type { TrpcContext } from "./context";

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("MySQL Canon approval concurrency integration", () => {
  let pool: Pool;
  const novelIds: number[] = [];

  beforeAll(() => {
    pool = createPool(process.env.DATABASE_URL!);
  });

  afterAll(async () => {
    if (novelIds.length) {
      const placeholders = novelIds.map(() => "?").join(",");
      await pool.execute(`DELETE FROM canon_facts WHERE novelId IN (${placeholders})`, novelIds);
      await pool.execute(`DELETE FROM canon_changes WHERE novelId IN (${placeholders})`, novelIds);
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
