import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "./queries/connection";
import { canonFacts, chapters, characters, learningBriefs, worldRules } from "../db/schema";
import { clip, ownNovel } from "./studio-helpers";

export async function buildNovelContext(novelId: number, userId: number) {
  const novel = await ownNovel(novelId, userId);
  const [briefRows, people, rules, facts, chapterRows] = await Promise.all([
    novel.learningBriefId ? getDb().select().from(learningBriefs).where(and(eq(learningBriefs.id, novel.learningBriefId), eq(learningBriefs.userId, userId))).limit(1) : Promise.resolve([]),
    getDb().select().from(characters).where(and(eq(characters.novelId, novelId), eq(characters.userId, userId))).orderBy(asc(characters.id)),
    getDb().select().from(worldRules).where(and(eq(worldRules.novelId, novelId), eq(worldRules.userId, userId))).orderBy(asc(worldRules.id)),
    getDb().select().from(canonFacts).where(and(eq(canonFacts.novelId, novelId), eq(canonFacts.userId, userId))).orderBy(desc(canonFacts.id)).limit(120),
    getDb().select().from(chapters).where(and(eq(chapters.novelId, novelId), eq(chapters.userId, userId))).orderBy(asc(chapters.number)),
  ]);
  return { novel, brief: briefRows[0] ?? null, people, rules, facts: facts.reverse(), chapters: chapterRows };
}

export function contextText(context: Awaited<ReturnType<typeof buildNovelContext>>, chapterId?: number) {
  const previous = context.chapters.filter((c) => c.status === "approved" && c.id !== chapterId).slice(-4);
  return clip(JSON.stringify({
    创作定位: context.novel,
    学习简报: context.brief ? { principles: context.brief.principles, avoidances: context.brief.avoidances } : null,
    人物档案与当前状态: context.people.filter((p) => p.status === "confirmed"),
    世界规则: context.rules.filter((r) => r.status === "confirmed"),
    已确认正史: context.facts,
    最近正式章节: previous.map((c) => ({ number: c.number, title: c.title, summary: c.summary, content: c.content.slice(-5000) })),
  }, null, 2), 55_000);
}
