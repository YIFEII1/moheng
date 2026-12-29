import { and, asc, desc, eq, inArray } from "drizzle-orm";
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
  const [facts, events, foreshadowingRows] = await Promise.all([
    // Read the complete novel-scoped fact set before applying the 240-item
    // context cap. Filtering/limiting in SQL first hid exclusion reasons and
    // made multi-successor Retcon joins capable of multiplying rows.
    getDb().select({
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
      revisionReason: canonFacts.revisionReason,
      recordedAt: canonFacts.recordedAt,
      approvedAt: canonFacts.approvedAt,
      approvedBy: canonFacts.approvedBy,
      createdAt: canonFacts.createdAt,
      characterId: canonChanges.characterId,
      changeStatus: canonChanges.status,
      changeSourceType: canonChanges.sourceType,
      changeChapterId: canonChanges.chapterId,
      changeValidFrom: canonChanges.validFrom,
      changeBaseVersion: canonChanges.baseVersion,
      changeBaseCanonVersion: canonChanges.baseCanonVersion,
      changeWorkflowRunId: canonChanges.workflowRunId,
      novelId: canonFacts.novelId,
      userId: canonFacts.userId,
      changeNovelId: canonChanges.novelId,
      changeUserId: canonChanges.userId,
    }).from(canonFacts)
      .leftJoin(canonChanges, eq(canonFacts.changeId, canonChanges.id))
      .where(and(
        eq(canonFacts.novelId, novelId),
        eq(canonFacts.userId, userId)
      ))
      .orderBy(desc(canonFacts.createdAt), desc(canonFacts.id)),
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
    beforeChapterNumber == null
      ? getDb().select().from(foreshadowings)
          .where(and(
            eq(foreshadowings.novelId, novelId),
            eq(foreshadowings.userId, userId),
            inArray(foreshadowings.status, ["planted", "developing", "reinforced", "ready"])
          ))
          .orderBy(desc(foreshadowings.updatedAt), desc(foreshadowings.id))
          .limit(120)
      : priorApprovedChapterIds.length
        ? getDb().select().from(foreshadowings)
            .where(and(
              eq(foreshadowings.novelId, novelId),
              eq(foreshadowings.userId, userId),
              inArray(foreshadowings.status, ["planted", "developing", "reinforced", "ready"]),
              // Apply the story-time boundary before the 120-row cap. Otherwise
              // recent future/irrelevant threads can evict older threads that
              // are valid for this chapter from the model context.
              inArray(foreshadowings.sourceChapterId, priorApprovedChapterIds)
            ))
            .orderBy(desc(foreshadowings.updatedAt), desc(foreshadowings.id))
            .limit(120)
        : Promise.resolve([]),
  ]);
  const orderedFacts = facts.reverse();
  const canonProjection = projectCanonFacts(orderedFacts, chapterRows, beforeChapterNumber);
  return {
    novel,
    brief: briefRows[0] ?? null,
    people,
    rules,
    facts: orderedFacts,
    canonProjection,
    events: events.reverse(),
    foreshadowings: foreshadowingRows,
    foreshadowingProjection: buildForeshadowingProjection(foreshadowingRows, canonProjection.facts, chapterRows, beforeChapterNumber),
    chapters: chapterRows,
  };
}

export type CanonProjectionFact = {
  id: number;
  chapterId: number | null;
  title?: string;
  content?: string;
  revisionReason?: string | null;
  changeId?: number;
  kind?: string;
  validFrom?: number | null;
  validUntil?: number | null;
  factKey?: string | null;
  revision?: number | null;
  sourceType?: string | null;
  supersedesFactId?: number | null;
  changeStatus?: string | null;
  changeSourceType?: string | null;
  changeChapterId?: number | null;
  changeValidFrom?: number | null;
  changeBaseVersion?: number | null;
  changeBaseCanonVersion?: number | null;
  changeWorkflowRunId?: number | null;
  changeNovelId?: number | null;
  changeUserId?: number | null;
  novelId?: number;
  userId?: number;
  approvedAt?: unknown | null;
  approvedBy?: number | null;
};

export type CanonProjectionDecision = {
  factId: number;
  outcome: "included" | "excluded";
  reason: string;
  sourceChapterId: number | null;
  sourceChangeId: number | null;
  targetChapterNumber: number | null;
  factKey: string | null;
  revision: number | null;
  sourceType: string | null;
  supersedesFactId: number | null;
  integrityError: boolean;
};


export type UnifiedForeshadowing = {
  identity: string;
  logicalKey: string | null;
  sourceType: string;
  sourceRecordId: number;
  title: string;
  content: string;
  plantedAtChapter: number | null;
  expectedPayoffChapter: number | null;
  actualPayoffChapter: number | null;
  payoffCondition: string | null;
  payoffNote: string | null;
  lifecycleModel: "managed" | "canon_projection";
  managedStatus: string | null;
  projectionStatus: "current";
  revision: number | null;
  provenance: {
    sourceChapterId: number | null;
    sourceChangeId: number | null;
    approvedAt: unknown | null;
    approvedBy: number | null;
    revisionReason: string | null;
  };
  priority: number;
};

export type ForeshadowingRecallDecision = {
  identity: string;
  outcome: "included" | "excluded";
  reason: string;
  serializedChars: number;
};

const ACTIVE_FORESHADOWING_STATUSES = ["planted", "developing", "reinforced", "ready"] as const;
const FORESHADOWING_CONTEXT_BUDGET = 12_000;

function foreshadowingPriority(
  status: string | null,
  expectedPayoffChapter: number | null,
  targetChapterNumber?: number,
) {
  if (status === "ready") return 0;
  if (expectedPayoffChapter != null && targetChapterNumber != null) {
    if (expectedPayoffChapter <= targetChapterNumber) return 1;
    return 2 + Math.min(expectedPayoffChapter - targetChapterNumber, 1000) / 1000;
  }
  if (status === "developing" || status === "reinforced") return 3;
  if (status === "planted") return 4;
  return 5;
}

/**
 * Read-only compatibility projection. Source tables remain authoritative:
 * legacy lifecycle fields are never inferred for Canon facts.
 */
export function buildForeshadowingProjection(
  legacyRows: Array<typeof foreshadowings.$inferSelect>,
  canonFacts: Array<CanonProjectionFact & {
    title?: string;
    content?: string;
    revisionReason?: string | null;
    approvedAt?: unknown | null;
    approvedBy?: number | null;
  }>,
  chapters: Array<{ id: number; number: number; status: string }>,
  targetChapterNumber?: number,
  maxChars = FORESHADOWING_CONTEXT_BUDGET,
  includeClosed = false,
) {
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const candidates: UnifiedForeshadowing[] = [];
  const ledger: ForeshadowingRecallDecision[] = [];

  for (const row of legacyRows) {
    if (!includeClosed && !ACTIVE_FORESHADOWING_STATUSES.includes(row.status as typeof ACTIVE_FORESHADOWING_STATUSES[number])) continue;
    const sourceChapter = row.sourceChapterId == null ? undefined : chapterById.get(row.sourceChapterId);
    if (targetChapterNumber != null &&
      (!sourceChapter || sourceChapter.status !== "approved" || sourceChapter.number >= targetChapterNumber)) {
      ledger.push({ identity: `legacy:${row.id}`, outcome: "excluded", reason: "source_chapter_not_before_target", serializedChars: 0 });
      continue;
    }
    candidates.push({
      identity: `legacy:${row.id}`,
      logicalKey: null,
      sourceType: "legacy_foreshadowing",
      sourceRecordId: row.id,
      title: row.title,
      content: row.description,
      plantedAtChapter: sourceChapter?.number ?? null,
      expectedPayoffChapter: row.targetChapterNumber,
      actualPayoffChapter: row.payoffChapterId == null ? null : chapterById.get(row.payoffChapterId)?.number ?? null,
      payoffCondition: row.payoffCondition || null,
      payoffNote: row.payoffNote || null,
      lifecycleModel: "managed",
      managedStatus: row.status,
      projectionStatus: "current",
      revision: null,
      provenance: {
        sourceChapterId: row.sourceChapterId,
        sourceChangeId: null,
        approvedAt: null,
        approvedBy: null,
        revisionReason: null,
      },
      priority: foreshadowingPriority(row.status, row.targetChapterNumber, targetChapterNumber),
    });
  }

  for (const fact of canonFacts) {
    if (fact.kind !== "foreshadowing" ||
      (fact.sourceType !== "author_entry" && fact.sourceType !== "author_revision") ||
      fact.validFrom == null || (targetChapterNumber != null && fact.validFrom > targetChapterNumber)) continue;
    candidates.push({
      identity: `canon:${fact.id}`,
      logicalKey: fact.factKey ?? null,
      sourceType: fact.sourceType,
      sourceRecordId: fact.id,
      title: fact.title ?? "",
      content: fact.content ?? "",
      plantedAtChapter: fact.validFrom,
      expectedPayoffChapter: null,
      actualPayoffChapter: null,
      payoffCondition: null,
      payoffNote: null,
      lifecycleModel: "canon_projection",
      managedStatus: null,
      projectionStatus: "current",
      revision: fact.revision ?? null,
      provenance: {
        sourceChapterId: null,
        sourceChangeId: fact.changeId ?? null,
        approvedAt: fact.approvedAt ?? null,
        approvedBy: fact.approvedBy ?? null,
        revisionReason: fact.revisionReason ?? null,
      },
      priority: 5,
    });
  }

  // Stable, explainable ordering: explicit lifecycle urgency first, then
  // story anchor, source namespace, and immutable record identity.
  candidates.sort((a, b) =>
    a.priority - b.priority ||
    (a.plantedAtChapter ?? Number.MAX_SAFE_INTEGER) - (b.plantedAtChapter ?? Number.MAX_SAFE_INTEGER) ||
    a.identity.localeCompare(b.identity)
  );

  const selectedIds = new Set<string>();
  let usedChars = 0;
  const addWithinBudget = (items: UnifiedForeshadowing[], sourceBudget: number) => {
    let sourceUsed = 0;
    for (const item of items) {
      const serializedChars = JSON.stringify(item).length;
      if (sourceUsed + serializedChars > sourceBudget || usedChars + serializedChars > maxChars) continue;
      selectedIds.add(item.identity);
      sourceUsed += serializedChars;
      usedChars += serializedChars;
    }
  };
  const legacyCandidates = candidates.filter((item) => item.lifecycleModel === "managed");
  const canonCandidates = candidates.filter((item) => item.lifecycleModel === "canon_projection");
  // Reserve an initial share for each source so a large legacy backlog cannot
  // erase all author Canon threads (or vice versa). A second pass reuses any
  // unspent capacity without changing the deterministic priority order.
  addWithinBudget(legacyCandidates, Math.floor(maxChars / 2));
  addWithinBudget(canonCandidates, Math.floor(maxChars / 2));
  addWithinBudget(candidates, maxChars);

  const selected = candidates.filter((item) => selectedIds.has(item.identity));
  for (const item of candidates) {
    const serializedChars = JSON.stringify(item).length;
    ledger.push({
      identity: item.identity,
      outcome: selectedIds.has(item.identity) ? "included" : "excluded",
      reason: selectedIds.has(item.identity) ? "priority_and_source_balanced_budget" : "foreshadowing_context_budget_reached",
      serializedChars,
    });
  }
  return { items: selected, ledger, usedChars, maxChars };
}

export function projectCanonFacts<T extends CanonProjectionFact>(
  facts: T[],
  chapters: Array<{ id: number; number: number; status: string }>,
  targetChapterNumber?: number,
) {
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const factById = new Map(facts.map((fact) => [fact.id, fact]));
  const successors = new Map<number, T[]>();
  for (const fact of facts) {
    if (typeof fact.supersedesFactId !== "number") continue;
    const rows = successors.get(fact.supersedesFactId) ?? [];
    rows.push(fact);
    successors.set(fact.supersedesFactId, rows);
  }
  const decisions = new Map<number, CanonProjectionDecision>();
  const baseEligible = new Set<number>();
  const chainEligible = new Set<number>();
  const chainVisiting = new Set<number>();
  const chainResolved = new Set<number>();
  const chainErrors = new Set<number>();
  const blockedByUnpublishedAncestor = new Set<number>();
  const branchConflicts = new Set<number>();

  for (const [parentId, children] of successors) {
    if (children.length > 1) {
      branchConflicts.add(parentId);
      for (const child of children) branchConflicts.add(child.id);
    }
  }

  const exclude = (fact: T, reason: string, integrityError: boolean) => {
    decisions.set(fact.id, {
      factId: fact.id, outcome: "excluded", reason,
      sourceChapterId: fact.chapterId ?? null,
      sourceChangeId: fact.changeId ?? null,
      targetChapterNumber: targetChapterNumber ?? null,
      factKey: fact.factKey ?? null, revision: fact.revision ?? null,
      sourceType: fact.sourceType ?? fact.changeSourceType ?? null,
      supersedesFactId: fact.supersedesFactId ?? null, integrityError,
    });
  };

  for (const fact of facts) {
    const sourceType = fact.sourceType ?? fact.changeSourceType ?? null;
    const sourceChapter = fact.chapterId == null ? undefined : chapterById.get(fact.chapterId);
    let reason: string | null = null;
    let integrityError = false;

    if ("changeStatus" in fact && fact.changeStatus !== "approved") {
      reason = fact.changeStatus == null ? "source_change_missing" : "source_change_not_approved";
      integrityError = fact.changeStatus == null;
    } else if (
      (fact.changeNovelId !== undefined && fact.changeNovelId !== fact.novelId) ||
      (fact.changeUserId !== undefined && fact.changeUserId !== fact.userId)
    ) {
      reason = "source_change_owner_or_novel_mismatch";
      integrityError = true;
    } else if (
      (fact.approvedAt !== undefined && fact.approvedAt === null) ||
      (fact.approvedBy !== undefined && fact.approvedBy == null)
    ) {
      reason = "fact_approval_metadata_missing";
      integrityError = true;
    } else if (fact.changeSourceType !== undefined &&
      fact.changeSourceType !== fact.sourceType) {
      reason = "source_type_mismatch";
      integrityError = true;
    } else if (fact.changeValidFrom !== undefined && fact.changeValidFrom !== fact.validFrom) {
      reason = "source_valid_from_mismatch";
      integrityError = true;
    } else if (fact.changeBaseCanonVersion !== undefined &&
      (!Number.isInteger(fact.changeBaseCanonVersion) || (fact.changeBaseCanonVersion ?? -1) < 0)) {
      reason = "source_canon_baseline_missing";
      integrityError = true;
    } else if (!Number.isInteger(fact.validFrom) || (fact.validFrom ?? 0) < 1 ||
      (fact.validUntil != null && (!Number.isInteger(fact.validUntil) || fact.validUntil <= (fact.validFrom as number)))) {
      reason = "invalid_or_missing_temporal_metadata";
      integrityError = true;
    } else if (sourceType === "author_entry" || sourceType === "author_revision") {
      if (fact.chapterId !== null ||
        (fact.changeChapterId !== undefined && fact.changeChapterId !== null) ||
        (fact.changeBaseVersion !== undefined && fact.changeBaseVersion !== null) ||
        (fact.changeWorkflowRunId !== undefined && fact.changeWorkflowRunId !== null) ||
        (fact.changeBaseCanonVersion !== undefined &&
          (!Number.isInteger(fact.changeBaseCanonVersion) || (fact.changeBaseCanonVersion ?? 0) < 0)) ||
        (fact.approvedAt !== undefined && fact.approvedAt === null) ||
        (fact.approvedBy !== undefined && fact.approvedBy == null)) {
        reason = "invalid_author_source_metadata";
        integrityError = true;
      }
    } else if (sourceType === "chapter_extraction" || sourceType === "migration" ||
      (sourceType == null && fact.chapterId != null)) {
      if (!sourceChapter) { reason = "source_chapter_missing"; integrityError = true; }
      else if (sourceChapter.status !== "approved") reason = "source_chapter_not_approved";
      else if (fact.changeChapterId !== undefined && fact.changeChapterId !== fact.chapterId) {
        reason = "source_chapter_mismatch"; integrityError = true;
      } else if (fact.changeBaseVersion !== undefined && fact.changeBaseVersion == null) {
        reason = "source_chapter_version_missing"; integrityError = true;
      } else if (targetChapterNumber != null && sourceChapter.number >= targetChapterNumber) {
        reason = "source_chapter_after_target";
      }
    } else {
      reason = "unsupported_or_missing_source_type";
      integrityError = true;
    }

    if (!reason && targetChapterNumber != null && (fact.validFrom as number) > targetChapterNumber) {
      reason = "valid_from_after_target";
    }
    if (reason) exclude(fact, reason, integrityError);
    else baseEligible.add(fact.id);
  }

  const validateChain = (factId: number): boolean => {
    if (chainResolved.has(factId)) return chainEligible.has(factId);
    if (chainVisiting.has(factId)) { chainErrors.add(factId); return false; }
    const fact = factById.get(factId);
    if (!fact || !baseEligible.has(factId) || branchConflicts.has(factId)) return false;
    chainVisiting.add(factId);
    let valid = true;
    if (fact.supersedesFactId == null && fact.revision != null && fact.revision !== 1) {
      chainErrors.add(factId); valid = false;
    }
    if (typeof fact.supersedesFactId === "number") {
      const parent = factById.get(fact.supersedesFactId);
      if (!parent) { chainErrors.add(factId); valid = false; }
      else if (parent.id === fact.id || fact.sourceType !== "author_revision" ||
        parent.factKey == null || fact.factKey == null || parent.factKey !== fact.factKey ||
        !Number.isInteger(parent.revision) || !Number.isInteger(fact.revision) ||
        fact.revision !== (parent.revision as number) + 1) {
        chainErrors.add(factId); valid = false;
      } else if (!validateChain(parent.id)) {
        if (!baseEligible.has(parent.id) || blockedByUnpublishedAncestor.has(parent.id)) {
          blockedByUnpublishedAncestor.add(factId);
        } else chainErrors.add(factId);
        valid = false;
      }
    }
    chainVisiting.delete(factId);
    chainResolved.add(factId);
    if (valid) chainEligible.add(factId);
    return valid;
  };
  for (const fact of facts) validateChain(fact.id);

  const currentAtTarget = (fact: T) => targetChapterNumber == null ||
    ((fact.validFrom as number) <= targetChapterNumber &&
      (fact.validUntil == null || (Number.isInteger(fact.validUntil) && fact.validUntil > targetChapterNumber)));

  const included: T[] = [];
  for (const fact of facts) {
    const children = successors.get(fact.id) ?? [];
    let outcome: "included" | "excluded" = "excluded";
    let reason = decisions.get(fact.id)?.reason ?? "approved_source_and_valid_time";
    let integrityError = decisions.get(fact.id)?.integrityError ?? false;
    if (!baseEligible.has(fact.id)) {
      // Keep the precise source/time exclusion reason.
    } else if (branchConflicts.has(fact.id)) {
      reason = "retcon_branch_conflict"; integrityError = true;
      if (children.length > 0 && fact.supersedesFactId == null) {
        outcome = "included"; reason = "retcon_branch_conflict_preserved_predecessor";
      }
    } else if (blockedByUnpublishedAncestor.has(fact.id)) {
      reason = "superseded_predecessor_not_published";
    } else if (chainErrors.has(fact.id) || !chainEligible.has(fact.id)) {
      reason = "retcon_chain_integrity_error"; integrityError = true;
    } else if (!currentAtTarget(fact)) {
      reason = fact.validUntil != null && targetChapterNumber != null && fact.validUntil <= targetChapterNumber
        ? "valid_until_reached" : "valid_from_after_target";
    } else {
      const publishedSuccessors = children.filter((child) => chainEligible.has(child.id) && currentAtTarget(child));
      if (publishedSuccessors.length > 1) {
        outcome = "included"; reason = "retcon_branch_conflict_preserved_predecessor"; integrityError = true;
      } else if (publishedSuccessors.length === 1) reason = "superseded_by_published_fact";
      else outcome = "included";
    }
    if (outcome === "included") included.push(fact);
    decisions.set(fact.id, {
      factId: fact.id, outcome, reason,
      sourceChapterId: fact.chapterId ?? null,
      sourceChangeId: fact.changeId ?? null,
      targetChapterNumber: targetChapterNumber ?? null,
      factKey: fact.factKey ?? null, revision: fact.revision ?? null,
      sourceType: fact.sourceType ?? fact.changeSourceType ?? null,
      supersedesFactId: fact.supersedesFactId ?? null, integrityError,
    });
  }

  const selectedFacts = included.slice(-240);
  const selectedIds = new Set(selectedFacts.map((fact) => fact.id));
  for (const fact of included) {
    if (selectedIds.has(fact.id)) continue;
    const decision = decisions.get(fact.id)!;
    decision.outcome = "excluded";
    decision.reason = "context_fact_limit_reached";
  }
  const ledger = facts.map((fact) => decisions.get(fact.id)!).filter(Boolean);
  return {
    targetChapterNumber: targetChapterNumber ?? null,
    facts: selectedFacts,
    ledger,
    integrityErrors: ledger.filter((entry) => entry.integrityError),
  };
}

export function contextText(context: Awaited<ReturnType<typeof buildNovelContext>>, chapterId?: number) {
  const target = chapterId != null
    ? context.chapters.find((chapter) => chapter.id === chapterId)
    : undefined;
  // A chapter-scoped caller must never silently fall back to an unbounded
  // project context when its target chapter is missing from the snapshot.
  if (chapterId != null && !target) {
    throw new Error("目标章节不在当前小说上下文快照中，已拒绝生成以避免未来正史泄露");
  }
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
  const projection = context.canonProjection?.targetChapterNumber === (target?.number ?? null)
    ? context.canonProjection
    : projectCanonFacts(
        context.facts as CanonProjectionFact[],
        context.chapters,
        target?.number,
      );
  // Context payload receives only the effective facts. The full include/exclude
  // ledger remains available to diagnostics without leaking filtering noise
  // into the model prompt.
  const facts = projection.facts;
  const events = context.events.filter((event) =>
    target ? event.chapterId != null && priorChapterIds.has(event.chapterId) : true
  );
  const foreshadowingProjection = buildForeshadowingProjection(
    context.foreshadowings,
    facts as Array<CanonProjectionFact & { title?: string; content?: string; revisionReason?: string | null; approvedAt?: unknown | null; approvedBy?: number | null }>,
    context.chapters,
    target?.number,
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
    人物知识边界说明: "作者保密设定仅供编剧掌握，不代表角色知情。角色只能使用人物知识变更记录中明确归属于自己的信息；没有记录即视为未知。人物状态与知识必须来自已批准的 Canon 事实，并同时满足其来源类型和故事生效时间约束。",
    人物知识变更记录: facts.filter((fact) => fact.kind === "knowledge").map((fact) => ({
      characterId: fact.characterId,
      chapterId: fact.chapterId,
      storyChapter: fact.validFrom,
      sourceType: fact.sourceType,
      title: fact.title,
      content: fact.content,
    })),
    截至本章之前已发生剧情事件: events,
    作者维护的正史事件: facts
      .filter((fact) => fact.kind === "event" && (fact.sourceType === "author_entry" || fact.sourceType === "author_revision"))
      .map((fact) => ({
        storyChapter: fact.validFrom,
        title: fact.title,
        content: fact.content,
        revision: fact.revision,
        revisionReason: fact.revisionReason,
      })),
    作者维护的正史伏笔: facts
      .filter((fact) => fact.kind === "foreshadowing" && (fact.sourceType === "author_entry" || fact.sourceType === "author_revision"))
      .map((fact) => ({
        storyChapter: fact.validFrom,
        title: fact.title,
        description: fact.content,
        revision: fact.revision,
      })),
    统一伏笔上下文: foreshadowingProjection.items.map(({ priority: _priority, ...item }) => item),
    最近正式章节: previous.map((chapter) => ({
      number: chapter.number,
      title: chapter.title,
      summary: chapter.summary,
      content: chapter.content.slice(-5000),
    })),
  }, null, 2), 55_000);
}
