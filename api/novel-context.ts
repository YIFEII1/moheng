import { and, asc, desc, eq, gt, inArray, isNull, lte, lt, ne, or, alias } from "drizzle-orm";
import { getDb } from "./queries/connection";
import { canonChanges, canonFacts, chapters, characters, foreshadowings, learningBriefs, plotEvents, worldRules } from "../db/schema";
import { clip, ownNovel } from "./studio-helpers";

export async function buildNovelContext(novelId: number, userId: number, beforeChapterNumber?: number) {
  const novel = await ownNovel(novelId, userId);
  const [briefRows, people, rules, chapterRows] = await Promise.all([
    novel.learningBriefId ? getDb().select().from(learningBriefs).where(and(eq(learningBriefs.id, novel.learningBriefId), eq(learningBriefs.userId, userId))).limit(1) : Promise.resolve([]),
    getDb().select().from(characters).where(and(eq(characters.novelId, novelId), eq(characters.userId, userId))).orderBy(asc(characters.id)),
    getDb().select().from(worldRules).where(and(eq(worldRules.novelId, novelId), eq(worldRules.userId, userId))).orderBy(asc(worldRules.id)),
    getDb().select().from(chapters).where(and(eq(chapters.novelId, novelId), eq(chapters.userId, userId))).orderBy(asc(chapters.number)),
  ]);
  const priorApprovedChapterIds = chapterRows
    .filter((chapter) =>
      chapter.status === "approved" &&
      (beforeChapterNumber == null || chapter.number < beforeChapterNumber)
    )
    .map((chapter) => chapter.id);
  const supersedingFact = alias(canonFacts, "superseding_fact");
  const supersedingChapter = alias(chapters, "superseding_chapter");
  const [facts, events, foreshadowingRows] = await Promise.all([
    priorApprovedChapterIds.length
      ? getDb().select({
          id: canonFacts.id,
          chapterId: canonFacts.chapterId,
          changeId: canonFacts.changeId,
          kind: canonFacts.kind,
          title: canonFacts.title,
          content: canonFacts.content,
          factKey: canonFacts.factKey,
          revision: canonFacts.revision,
          sourceType: canonFacts.sourceType,
          validFrom: canonFacts.validFrom,
          validUntil: canonFacts.validUntil,
          sourceAnchor: canonFacts.sourceAnchor,
          supersedesFactId: canonFacts.supersedesFactId,
          recordedAt: canonFacts.recordedAt,
          approvedAt: canonFacts.approvedAt,
          approvedBy: canonFacts.approvedBy,
          createdAt: canonFacts.createdAt,
          characterId: canonChanges.characterId,
        }).from(canonFacts)
          .leftJoin(canonChanges, eq(canonFacts.changeId, canonChanges.id))
          .leftJoin(supersedingFact, and(
            eq(supersedingFact.supersedesFactId, canonFacts.id),
            eq(supersedingFact.novelId, novelId),
            eq(supersedingFact.userId, userId)
          ))
          .leftJoin(supersedingChapter, and(
            eq(supersedingChapter.id, supersedingFact.chapterId),
            eq(supersedingChapter.novelId, novelId),
            eq(supersedingChapter.userId, userId)
          ))
          .where(and(
            eq(canonFacts.novelId, novelId),
            eq(canonFacts.userId, userId),
            inArray(canonFacts.chapterId, priorApprovedChapterIds),
            // A Retcon only retires its target from context after the
            // replacement's source chapter itself becomes approved.
            or(
              isNull(supersedingFact.id),
              isNull(supersedingChapter.id),
              ne(supersedingChapter.status, "approved")
            ),
            ...(beforeChapterNumber == null ? [] : [
              lte(canonFacts.validFrom, beforeChapterNumber),
              or(
                isNull(canonFacts.validUntil),
                gt(canonFacts.validUntil, beforeChapterNumber)
              )
            ])
          ))
          .orderBy(desc(canonFacts.createdAt), desc(canonFacts.id)).limit(240)
      : Promise.resolve([]),
    beforeChapterNumber == null
      ? getDb().select().from(plotEvents)
          .where(and(eq(plotEvents.novelId, novelId), eq(plotEvents.userId, userId)))
          .orderBy(desc(plotEvents.createdAt), desc(plotEvents.id)).limit(160)
      : priorApprovedChapterIds.length
        ? getDb().select().from(plotEvents)
            .where(and(
              eq(plotEvents.novelId, novelId),
              eq(plotEvents.userId, userId),
              inArray(plotEvents.chapterId, priorApprovedChapterIds)
            ))
            .orderBy(desc(plotEvents.createdAt), desc(plotEvents.id)).limit(160)
        : Promise.resolve([]),
    getDb().select().from(foreshadowings)
      .where(and(
        eq(foreshadowings.novelId, novelId),
        eq(foreshadowings.userId, userId),
        inArray(foreshadowings.status, ["planted", "developing", "reinforced", "ready"])
      ))
      // Prefer recently updated active threads; oldest-first ordering caused
      // newly planted or recently advanced foreshadowings to be starved by the cap.
      .orderBy(desc(foreshadowings.updatedAt), desc(foreshadowings.id))
      .limit(120),
  ]);
  return {
    novel,
    brief: briefRows[0] ?? null,
    people,
    rules,
    facts: facts.reverse(),
    events: events.reverse(),
    foreshadowings: foreshadowingRows,
    chapters: chapterRows,
  };
}

export function contextText(context: Awaited<ReturnType<typeof buildNovelContext>>, chapterId?: number) {
  const target = chapterId
    ? context.chapters.find((chapter) => chapter.id === chapterId)
    : undefined;
  // Never expose later approved chapters to an earlier chapter's generation context.
  const previous = context.chapters.filter((chapter) =>
    chapter.status === "approved" &&
    (target ? chapter.number < target.number : chapter.id !== chapterId)
  ).slice(-4);
  const priorChapterIds = new Set(
    context.chapters
      .filter((chapter) => chapter.status === "approved" && (!target || chapter.number < target.number))
      .map((chapter) => chapter.id)
  );
  const timeEligibleFacts = context.facts.filter((fact) =>
    priorChapterIds.has(fact.chapterId) &&
    (!target || (
      typeof fact.validFrom === "number" &&
      fact.validFrom <= target.number &&
      (fact.validUntil == null || fact.validUntil > target.number)
    ))
  );
  // Only a replacement already eligible for this target timeline may retire
  // its predecessor. Pending/unpublished source chapters must not hide the old fact.
  const supersededFactIds = new Set(
    timeEligibleFacts
      .map((fact) => fact.supersedesFactId)
      .filter((factId): factId is number => typeof factId === "number")
  );
  const facts = timeEligibleFacts.filter((fact) => !supersededFactIds.has(fact.id));
  const events = context.events.filter((event) =>
    target ? event.chapterId != null && priorChapterIds.has(event.chapterId) : true
  );
  const activeForeshadowings = context.foreshadowings.filter((item) =>
    !["paid_off", "abandoned"].includes(item.status) &&
    (!target || (item.sourceChapterId != null && priorChapterIds.has(item.sourceChapterId)))
  );
  return clip(JSON.stringify({
    创作定位: context.novel,
    学习简报: context.brief ? { principles: context.brief.principles, avoidances: context.brief.avoidances } : null,
    人物基础档案: context.people
      .filter((person) => person.status === "confirmed")
      .map(({ id, name, role, goal, fear, personality, appearance }) => ({
        id, name, role, goal, fear, personality, appearance,
      })),
    作者保密设定: context.people
      .filter((person) => person.status === "confirmed" && person.secret.trim())
      .map(({ id, name, secret }) => ({ characterId: id, characterName: name, secret })),
    // Secrets are explicitly labeled author-only; never treat them as character knowledge.
    // Dynamic state and knowledge are represented only by chapter-scoped
    // canon facts below, never by mutable aggregate columns.
    世界基础规则: context.rules.filter((rule) => rule.status === "confirmed" && rule.category !== "正史补充"),
    截至本章之前已确认正史: facts,
    人物知识边界说明: "作者保密设定仅供编剧掌握，不代表角色知情。角色只能使用人物知识变更记录中明确归属于自己的信息；没有记录即视为未知。人物状态变化也必须以已批准章节正史为准。",
    人物知识变更记录: facts.filter((fact) => fact.kind === "knowledge").map((fact) => ({ characterId: fact.characterId, chapterId: fact.chapterId, title: fact.title, content: fact.content })),
    截至本章之前已发生剧情事件: events,
    已埋设且尚未回收的伏笔: activeForeshadowings,
    最近正式章节: previous.map((chapter) => ({
      number: chapter.number,
      title: chapter.title,
      summary: chapter.summary,
      content: chapter.content.slice(-5000),
    })),
  }, null, 2), 55_000);
}
