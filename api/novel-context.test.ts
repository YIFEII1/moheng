import { describe, expect, it } from "vitest";
import { buildForeshadowingProjection, contextText, projectCanonFacts } from "./novel-context";

describe("contextText chapter timeline", () => {
  it("fails closed when a requested chapter is absent from the context snapshot", () => {
    const context = {
      novel: { title: "章节快照边界" },
      brief: null,
      people: [],
      rules: [],
      facts: [{ id: 1, chapterId: null, validFrom: 1, title: "不应泄露的未来正史", content: "未来内容" }],
      events: [{ id: 1, chapterId: null, title: "不应泄露的未锚定事件" }],
      foreshadowings: [],
      chapters: [],
    } as unknown as Parameters<typeof contextText>[0];

    expect(() => contextText(context, 99)).toThrow("目标章节不在当前小说上下文快照中");
  });

  it("does not expose canon facts, events, or chapter summaries from later chapters", () => {
    const context = {
      novel: { title: "测试小说" },
      brief: null,
      people: [],
      rules: [],
      facts: [
        { id: 1, chapterId: 1, validFrom: 1, title: "第一章事实", content: "已发生" },
        { id: 2, chapterId: 4, validFrom: 4, title: "第四章事实", content: "未来事实" },
      ],
      events: [
        { id: 1, chapterId: 1, title: "第一章事件", storyTime: "第一日" },
        { id: 2, chapterId: 4, title: "第四章事件", storyTime: "第四日" },
        { id: 3, chapterId: null, title: "未锚定事件", storyTime: "未知" },
      ],
      foreshadowings: [],
      chapters: [
        { id: 1, number: 1, title: "第一章", summary: "第一章摘要", content: "第一章正文", status: "approved" },
        { id: 2, number: 2, title: "第二章", summary: "第二章摘要", content: "第二章正文", status: "approved" },
        { id: 3, number: 3, title: "第三章", summary: "当前章节", content: "", status: "draft" },
        { id: 4, number: 4, title: "第四章", summary: "未来摘要", content: "未来正文", status: "approved" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 3);

    expect(promptContext).toContain("第一章事实");
    expect(promptContext).toContain("第一章事件");
    expect(promptContext).toContain("第二章摘要");
    expect(promptContext).not.toContain("第四章事实");
    expect(promptContext).not.toContain("第四章事件");
    expect(promptContext).not.toContain("第四章摘要");
    expect(promptContext).not.toContain("未锚定事件");
  });

  it("keeps a future chapter out even when generating an earlier chapter", () => {
    const context = {
      novel: { title: "测试小说" },
      brief: null,
      people: [],
      rules: [],
      facts: [{ id: 1, chapterId: 3, validFrom: 3, title: "未来事实", content: "不可提前知道" }],
      events: [{ id: 1, chapterId: 3, title: "未来事件", storyTime: "未来" }],
      foreshadowings: [],
      chapters: [
        { id: 1, number: 1, title: "第一章", summary: "摘要", content: "正文", status: "approved" },
        { id: 2, number: 2, title: "第二章", summary: "摘要", content: "正文", status: "draft" },
        { id: 3, number: 3, title: "第三章", summary: "未来", content: "未来", status: "approved" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 2);

    expect(promptContext).not.toContain("未来事实");
    expect(promptContext).not.toContain("未来事件");
    expect(promptContext).not.toContain("第三章");
  });

  it("excludes timeless character state and legacy future world-rule aggregates", () => {
    const context = {
      novel: { title: "测试小说" },
      brief: null,
      people: [{
        id: 7, name: "林", role: "主角", goal: "寻找真相", fear: "失去同伴",
        secret: "身世秘密", personality: "谨慎", appearance: "黑发",
        state: "第九章才受伤", knowledge: "第八章才知道真相", status: "confirmed",
      }],
      rules: [
        { id: 1, title: "基础规则", category: "物理", content: "魔法需要代价", status: "confirmed" },
        { id: 2, title: "未来规则", category: "正史补充", content: "第九章才出现的规则", status: "confirmed" },
      ],
      facts: [
        { id: 1, chapterId: 1, validFrom: 1, kind: "character_state", characterId: 7, title: "第一章人物变化", content: "林获得一把钥匙" },
        { id: 3, chapterId: 1, validFrom: 1, kind: "knowledge", characterId: 7, title: "林已知情报", content: "林知道钥匙可以开启旧门" },
        { id: 2, chapterId: 9, validFrom: 9, title: "未来人物变化", content: "林失去左臂" },
      ],
      events: [],
      foreshadowings: [
        { id: 1, sourceChapterId: 1, title: "钥匙的来历", description: "钥匙来自失踪的守门人", status: "developing" },
        { id: 2, sourceChapterId: 9, title: "未来的黑匣子", description: "第九章才埋设", status: "planted" },
        { id: 3, sourceChapterId: 1, title: "已回收的旧债", description: "已经揭晓", status: "paid_off" },
        { id: 4, sourceChapterId: null, title: "未锚定的线索", description: "尚未确定埋设章节", status: "planted" },
      ],
      chapters: [
        { id: 1, number: 1, title: "第一章", summary: "摘要", content: "正文", status: "approved" },
        { id: 2, number: 2, title: "第二章", summary: "当前", content: "", status: "draft" },
        { id: 9, number: 9, title: "第九章", summary: "未来", content: "未来", status: "approved" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 2);

    expect(promptContext).toContain("第一章人物变化");
    expect(promptContext).toContain("钥匙的来历");
    expect(promptContext).not.toContain("未来的黑匣子");
    expect(promptContext).not.toContain("已回收的旧债");
    expect(promptContext).not.toContain("未锚定的线索");
    expect(promptContext).toContain("林已知情报");
    expect(promptContext).toContain("林知道钥匙可以开启旧门");
    expect(promptContext).toContain("谨慎");
    expect(promptContext).toContain("魔法需要代价");
    expect(promptContext).toContain("作者保密设定");
    expect(promptContext).toContain("身世秘密");
    expect(promptContext).toContain("林已知情报");
    expect(promptContext).not.toContain("第九章才受伤");
    expect(promptContext).not.toContain("第八章才知道真相");
    expect(promptContext).not.toContain("未来人物变化");
    expect(promptContext).not.toContain("第九章才出现的规则");
  });
});


describe("Canon fact temporal and Retcon projection", () => {
  const baseContext = {
    novel: { title: "时间线测试" },
    brief: null,
    people: [],
    rules: [],
    events: [],
    foreshadowings: [],
    chapters: [
      { id: 1, number: 1, title: "第一章", summary: "一", content: "一", status: "approved" },
      { id: 2, number: 2, title: "第二章", summary: "二", content: "二", status: "approved" },
      { id: 3, number: 3, title: "第三章", summary: "三", content: "三", status: "draft" },
      { id: 4, number: 4, title: "第四章", summary: "当前", content: "", status: "draft" },
    ],
  };

  it("keeps the old fact until the Retcon replacement source chapter is approved", () => {
    const context = {
      ...baseContext,
      facts: [
        { id: 10, chapterId: 1, validFrom: 1, factKey: "fact-a", revision: 1, title: "旧事实", content: "旧内容" },
        { id: 11, chapterId: 3, validFrom: 1, factKey: "fact-a", revision: 2, sourceType: "author_revision", supersedesFactId: 10, title: "修订事实", content: "新内容" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 4);
    expect(promptContext).toContain("旧事实");
    expect(promptContext).not.toContain("修订事实");
  });

  it("retires the old fact only after the replacement source chapter is approved", () => {
    const context = {
      ...baseContext,
      chapters: baseContext.chapters.map((chapter) =>
        chapter.id === 3 ? { ...chapter, status: "approved" } : chapter
      ),
      facts: [
        { id: 10, chapterId: 1, validFrom: 1, factKey: "fact-a", revision: 1, title: "旧事实", content: "旧内容" },
        { id: 11, chapterId: 3, validFrom: 1, factKey: "fact-a", revision: 2, sourceType: "author_revision", supersedesFactId: 10, title: "修订事实", content: "新内容" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 4);
    expect(promptContext).not.toContain("旧事实");
    expect(promptContext).toContain("修订事实");
  });

  it("filters facts outside their story-validity interval", () => {
    const context = {
      ...baseContext,
      facts: [
        { id: 20, chapterId: 1, validFrom: 1, validUntil: 3, title: "已失效事实", content: "不再有效" },
        { id: 21, chapterId: 2, validFrom: 2, validUntil: null, title: "持续有效事实", content: "仍然有效" },
        { id: 22, chapterId: 3, validFrom: 5, validUntil: null, title: "尚未生效事实", content: "未来生效" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 4);
    expect(promptContext).not.toContain("已失效事实");
    expect(promptContext).toContain("持续有效事实");
    expect(promptContext).not.toContain("尚未生效事实");
  });
});


describe("Canon projection decision ledger and Retcon chain integrity", () => {
  const chapters = [
    { id: 1, number: 1, status: "approved" },
    { id: 2, number: 2, status: "approved" },
    { id: 3, number: 3, status: "draft" },
    { id: 4, number: 4, status: "approved" },
    { id: 5, number: 5, status: "approved" },
  ];

  it("records source, timeline, and metadata exclusion reasons", () => {
    const result = projectCanonFacts([
      { id: 1, chapterId: 99, validFrom: 1 },
      { id: 2, chapterId: 3, validFrom: 1 },
      { id: 3, chapterId: 5, validFrom: 1 },
      { id: 4, chapterId: 1, validFrom: 6 },
      { id: 5, chapterId: 1, validFrom: 1, validUntil: 4 },
      { id: 6, chapterId: 1, validFrom: null },
    ], chapters, 4);

    const reasons = new Map(result.ledger.map((entry) => [entry.factId, entry.reason]));
    expect(reasons.get(1)).toBe("source_chapter_missing");
    expect(reasons.get(2)).toBe("source_chapter_not_approved");
    expect(reasons.get(3)).toBe("source_chapter_after_target");
    expect(reasons.get(4)).toBe("valid_from_after_target");
    expect(reasons.get(5)).toBe("valid_until_reached");
    expect(reasons.get(6)).toBe("invalid_or_missing_temporal_metadata");
  });

  it("does not let an approved descendant leapfrog an unpublished predecessor", () => {
    const result = projectCanonFacts([
      { id: 10, chapterId: 1, validFrom: 1, factKey: "chain", revision: 1, title: "A" },
      { id: 11, chapterId: 3, validFrom: 1, factKey: "chain", revision: 2, sourceType: "author_revision", supersedesFactId: 10, title: "B" },
      { id: 12, chapterId: 4, validFrom: 1, factKey: "chain", revision: 3, sourceType: "author_revision", supersedesFactId: 11, title: "C" },
    ], chapters, 5);

    expect(result.facts.map((fact) => fact.id)).toEqual([10]);
    expect(result.ledger.find((entry) => entry.factId === 11)?.reason).toBe("source_chapter_not_approved");
    expect(result.ledger.find((entry) => entry.factId === 12)?.reason).toBe("superseded_predecessor_not_published");
  });

  it("publishes a complete A-to-B-to-C chain only at its latest approved revision", () => {
    const approvedChapters = chapters.map((chapter) =>
      chapter.id === 3 ? { ...chapter, status: "approved" } : chapter
    );
    const result = projectCanonFacts([
      { id: 10, chapterId: 1, validFrom: 1, factKey: "chain", revision: 1, title: "A" },
      { id: 11, chapterId: 3, validFrom: 1, factKey: "chain", revision: 2, supersedesFactId: 10, title: "B" },
      { id: 12, chapterId: 4, validFrom: 1, factKey: "chain", revision: 3, supersedesFactId: 11, title: "C" },
    ], approvedChapters, 5);

    expect(result.facts.map((fact) => fact.id)).toEqual([12]);
    expect(result.ledger.find((entry) => entry.factId === 10)?.reason).toBe("superseded_by_published_fact");
    expect(result.ledger.find((entry) => entry.factId === 11)?.reason).toBe("superseded_by_published_fact");
  });

  it("preserves the last unambiguous predecessor and flags multiple successors", () => {
    const result = projectCanonFacts([
      { id: 20, chapterId: 1, validFrom: 1, factKey: "branch", revision: 1, title: "原事实" },
      { id: 21, chapterId: 2, validFrom: 1, factKey: "branch", revision: 2, sourceType: "author_revision", supersedesFactId: 20, title: "后继一" },
      { id: 22, chapterId: 4, validFrom: 1, factKey: "branch", revision: 2, sourceType: "author_revision", supersedesFactId: 20, title: "后继二" },
    ], chapters, 5);

    expect(result.facts.map((fact) => fact.id)).toEqual([20]);
    expect(result.ledger.find((entry) => entry.factId === 20)?.reason).toBe("retcon_branch_conflict_preserved_predecessor");
    expect(result.integrityErrors.map((entry) => entry.factId).sort()).toEqual([20, 21, 22]);
  });

  it("rejects a Retcon with a self-cycle or inconsistent fact revision", () => {
    const result = projectCanonFacts([
      { id: 30, chapterId: 1, validFrom: 1, factKey: "cycle", revision: 1, sourceType: "author_revision", supersedesFactId: 30 },
      { id: 31, chapterId: 1, validFrom: 1, factKey: "revision", revision: 1, title: "父版本" },
      { id: 32, chapterId: 2, validFrom: 1, factKey: "revision", revision: 3, sourceType: "author_revision", supersedesFactId: 31, title: "错误后继" },
    ], chapters, 5);

    expect(result.facts.map((fact) => fact.id)).toEqual([31]);
    expect(result.ledger.find((entry) => entry.factId === 30)?.reason).toBe("retcon_chain_integrity_error");
    expect(result.ledger.find((entry) => entry.factId === 32)?.reason).toBe("retcon_chain_integrity_error");
  });


  it("rejects multi-node cycles, dangling targets, and cross-factKey links", () => {
    const result = projectCanonFacts([
      { id: 40, chapterId: 1, validFrom: 1, factKey: "cycle", revision: 1, sourceType: "author_revision", supersedesFactId: 41 },
      { id: 41, chapterId: 2, validFrom: 1, factKey: "cycle", revision: 2, sourceType: "author_revision", supersedesFactId: 40 },
      { id: 42, chapterId: 1, validFrom: 1, factKey: "parent", revision: 1, title: "保留父版本" },
      { id: 43, chapterId: 2, validFrom: 1, factKey: "different-key", revision: 2, sourceType: "author_revision", supersedesFactId: 42 },
      { id: 44, chapterId: 2, validFrom: 1, factKey: "missing", revision: 2, sourceType: "author_revision", supersedesFactId: 999 },
    ], chapters, 5);

    expect(result.facts.map((fact) => fact.id)).toEqual([42]);
    expect(result.integrityErrors.map((entry) => entry.factId).sort()).toEqual([40, 41, 43, 44]);
  });

  it("applies the 240-fact context cap after projection and records omitted eligible facts", () => {
    const manyFacts = Array.from({ length: 241 }, (_, index) => ({
      id: index + 1, chapterId: 1, validFrom: 1, title: `事实${index + 1}`,
    }));
    const result = projectCanonFacts(manyFacts, chapters, 5);

    expect(result.facts).toHaveLength(240);
    expect(result.ledger.filter((entry) => entry.reason === "context_fact_limit_reached")).toHaveLength(1);
  });
});


describe("author-source Canon context projection", () => {
  const chapters = [
    { id: 1, number: 1, status: "approved" },
    { id: 2, number: 2, status: "approved" },
    { id: 3, number: 3, status: "draft" },
    { id: 4, number: 4, status: "approved" },
  ];
  const authorSource = {
    chapterId: null,
    changeId: 700,
    sourceType: "author_entry",
    changeStatus: "approved",
    changeSourceType: "author_entry",
    changeChapterId: null,
    changeValidFrom: 2,
    changeBaseVersion: null,
    changeBaseCanonVersion: 1,
    changeWorkflowRunId: null,
    approvedAt: new Date("2026-12-28T00:00:00Z"),
    approvedBy: 1,
    novelId: 9,
    userId: 1,
    changeNovelId: 9,
    changeUserId: 1,
    validFrom: 2,
    validUntil: null,
    factKey: "author-fact",
    revision: 1,
  };

  it("includes approved chapter-free author facts at their story-time anchor", () => {
    const result = projectCanonFacts([
      { id: 70, ...authorSource, title: "作者设定", content: "第二章起生效" },
    ], chapters, 3);
    expect(result.facts.map((fact) => fact.id)).toEqual([70]);
    expect(result.ledger[0]).toMatchObject({
      factId: 70,
      outcome: "included",
      sourceChapterId: null,
      sourceChangeId: 700,
      sourceType: "author_entry",
    });
  });

  it("excludes pending, malformed, and cross-owner author sources", () => {
    const result = projectCanonFacts([
      { id: 71, ...authorSource, changeStatus: "pending", title: "待审批" },
      { id: 72, ...authorSource, changeChapterId: 2, title: "伪造章节" },
      { id: 73, ...authorSource, changeUserId: 2, title: "跨用户来源" },
      { id: 74, ...authorSource, approvedAt: null, title: "缺少审批时间" },
    ], chapters, 3);
    expect(result.facts).toHaveLength(0);
    const reasons = new Map(result.ledger.map((item) => [item.factId, item.reason]));
    expect(reasons.get(71)).toBe("source_change_not_approved");
    expect(reasons.get(72)).toBe("invalid_author_source_metadata");
    expect(reasons.get(73)).toBe("source_change_owner_or_novel_mismatch");
    expect(reasons.get(74)).toBe("fact_approval_metadata_missing");
    expect(result.integrityErrors.map((item) => item.factId)).toEqual([72, 73, 74]);
  });

  it("applies inclusive validFrom and exclusive validUntil to author facts", () => {
    const result = projectCanonFacts([
      { id: 75, ...authorSource, validFrom: 3, changeValidFrom: 3, title: "本章开始生效" },
      { id: 76, ...authorSource, validFrom: 1, validUntil: 3, changeValidFrom: 1, title: "本章已失效" },
      { id: 77, ...authorSource, validFrom: 4, changeValidFrom: 4, title: "未来才生效" },
    ], chapters, 3);
    expect(result.facts.map((fact) => fact.id)).toEqual([75]);
    const reasons = new Map(result.ledger.map((item) => [item.factId, item.reason]));
    expect(reasons.get(76)).toBe("valid_until_reached");
    expect(reasons.get(77)).toBe("valid_from_after_target");
  });

  it("publishes an author Retcon only after every predecessor is published", () => {
    const result = projectCanonFacts([
      { id: 78, ...authorSource, title: "旧作者事实", revision: 1 },
      { id: 79, ...authorSource, changeId: 701, sourceType: "author_revision",
        changeSourceType: "author_revision", changeValidFrom: 2, targetFactId: 78,
        factKey: "author-fact", revision: 2, supersedesFactId: 78,
        title: "新作者事实" },
    ], chapters, 3);
    expect(result.facts.map((fact) => fact.id)).toEqual([79]);
    expect(result.ledger.find((item) => item.factId === 78)?.reason).toBe("superseded_by_published_fact");
  });
});


describe("author Canon event prompt projection", () => {
  const chapter = {
    id: 3, number: 3, title: "第三章", summary: "当前章节", content: "", status: "draft",
  };
  const authorEvent = {
    id: 90,
    chapterId: null,
    changeId: 900,
    kind: "event",
    title: "密信被发现",
    content: "主角在第二章发现密信。",
    sourceType: "author_entry",
    validFrom: 2,
    validUntil: null,
    factKey: "author-event-90",
    revision: 1,
    changeStatus: "approved",
    changeSourceType: "author_entry",
    changeChapterId: null,
    changeValidFrom: 2,
    changeBaseVersion: null,
    changeBaseCanonVersion: 1,
    changeWorkflowRunId: null,
    approvedAt: new Date("2026-12-28T00:00:00Z"),
    approvedBy: 1,
    novelId: 9,
    userId: 1,
    changeNovelId: 9,
    changeUserId: 1,
  };

  const makeContext = (facts: Array<typeof authorEvent>) => ({
    novel: { title: "作者事件时间线" },
    brief: null,
    people: [],
    rules: [],
    facts,
    events: [],
    foreshadowings: [],
    chapters: [
      { id: 1, number: 1, title: "第一章", summary: "一", content: "一", status: "approved" },
      { id: 2, number: 2, title: "第二章", summary: "二", content: "二", status: "approved" },
      chapter,
    ],
  }) as unknown as Parameters<typeof contextText>[0];

  it("exposes approved author events from their validFrom chapter onward", () => {
    const context = makeContext([authorEvent]);
    const prompt = contextText(context, 3);
    expect(prompt).toContain("作者维护的正史事件");
    expect(prompt).toContain("密信被发现");
    expect(prompt).toContain("主角在第二章发现密信");
    expect(prompt).toContain('"storyChapter": 2');
  });

  it("does not expose author events before their validFrom chapter", () => {
    const context = {
      ...makeContext([{ ...authorEvent, validFrom: 4, changeValidFrom: 4 }]),
      chapters: [
        { id: 1, number: 1, title: "第一章", summary: "一", content: "一", status: "approved" },
        chapter,
      ],
    } as unknown as Parameters<typeof contextText>[0];
    const prompt = contextText(context, 3);
    expect(prompt).not.toContain("密信被发现");
  });
});

describe("author-source knowledge and foreshadowing context", () => {
  const source = {
    chapterId: null,
    changeId: 990,
    sourceType: "author_entry",
    changeStatus: "approved",
    changeSourceType: "author_entry",
    changeChapterId: null,
    changeValidFrom: 2,
    changeBaseVersion: null,
    changeBaseCanonVersion: 1,
    changeWorkflowRunId: null,
    approvedAt: new Date("2026-12-28T00:00:00Z"),
    approvedBy: 1,
    novelId: 9,
    userId: 1,
    changeNovelId: 9,
    changeUserId: 1,
    validFrom: 2,
    validUntil: null,
    factKey: "author-knowledge",
    revision: 1,
    characterId: 8,
  };
  const chapters = [
    { id: 1, number: 1, title: "第一章", summary: "一", content: "一", status: "approved" },
    { id: 2, number: 2, title: "第二章", summary: "二", content: "二", status: "approved" },
    { id: 3, number: 3, title: "第三章", summary: "三", content: "", status: "draft" },
  ];

  it("includes story-time anchors for author-sourced character knowledge", () => {
    const context = {
      novel: { title: "知识边界" }, brief: null,
      people: [{ id: 8, name: "林", role: "主角", goal: "", fear: "", personality: "", appearance: "", secret: "", status: "confirmed" }],
      rules: [],
      facts: [{ ...source, id: 991, kind: "knowledge", title: "林知道密信密码", content: "密码是月光。" }],
      events: [], foreshadowings: [], chapters,
    } as unknown as Parameters<typeof contextText>[0];
    const prompt = contextText(context, 3);
    expect(prompt).toContain("人物知识变更记录");
    expect(prompt).toContain('"storyChapter": 2');
    expect(prompt).toContain("林知道密信密码");
  });

  it("exposes author-sourced foreshadowings in the active foreshadowing context", () => {
    const context = {
      novel: { title: "伏笔边界" }, brief: null, people: [], rules: [],
      facts: [{ ...source, id: 992, kind: "foreshadowing", title: "门后的敲击声", content: "每到午夜，旧门后都会传来三声敲击。" }],
      events: [], foreshadowings: [], chapters,
    } as unknown as Parameters<typeof contextText>[0];
    const prompt = contextText(context, 3);
    expect(prompt).toContain("作者维护的正史伏笔");
    expect(prompt).toContain("门后的敲击声");
    expect(prompt).toContain('"storyChapter": 2');
  });
});


describe("unified foreshadowing projection", () => {
  it("uses namespaced identities and does not infer a Canon lifecycle", () => {
    const legacyRows = [{
      id: 12, sourceChapterId: 1, targetChapterNumber: 6, payoffChapterId: null,
      title: "旧钟的秘密", description: "钟声会在无人触碰时响起", payoffCondition: "找到钟芯",
      payoffNote: "", status: "ready", createdAt: new Date(0), updatedAt: new Date(0),
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[0];
    const canonFacts = [{
      id: 91, chapterId: null, changeId: 31, kind: "foreshadowing",
      title: "海底来信", content: "海底收到来自未来的信件",
      factKey: "author-thread-1", revision: 2, sourceType: "author_revision",
      validFrom: 2, validUntil: null, revisionReason: "补充来源",
      approvedAt: new Date(0), approvedBy: 7,
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[1];

    const projection = buildForeshadowingProjection(
      legacyRows,
      canonFacts,
      [{ id: 1, number: 1, status: "approved" }, { id: 2, number: 2, status: "approved" }],
      3,
    );

    expect(projection.items.map((item) => item.identity)).toEqual(["legacy:12", "canon:91"]);
    expect(projection.items[0].managedStatus).toBe("ready");
    expect(projection.items[0].lifecycleModel).toBe("managed");
    expect(projection.items[1].managedStatus).toBeNull();
    expect(projection.items[1].lifecycleModel).toBe("canon_projection");
    expect(projection.items[1].logicalKey).toBe("author-thread-1");
    expect(projection.items[1].expectedPayoffChapter).toBeNull();
  });

  it("records budget exclusions instead of silently dropping lower-priority entries", () => {
    const legacyRows = [{
      id: 13, sourceChapterId: 1, targetChapterNumber: null, payoffChapterId: null,
      title: "预算外伏笔", description: "较长的伏笔内容", payoffCondition: "",
      payoffNote: "", status: "planted", createdAt: new Date(0), updatedAt: new Date(0),
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[0];
    const projection = buildForeshadowingProjection(
      legacyRows,
      [],
      [{ id: 1, number: 1, status: "approved" }],
      2,
      1,
    );

    expect(projection.items).toHaveLength(0);
    expect(projection.ledger).toEqual([expect.objectContaining({
      identity: "legacy:13",
      outcome: "excluded",
      reason: "foreshadowing_context_budget_reached",
    })]);
  });

  it("excludes an unanchored legacy thread from chapter-scoped context", () => {
    const legacyRows = [{
      id: 14, sourceChapterId: null, targetChapterNumber: null, payoffChapterId: null,
      title: "无埋设章节", description: "不可猜测时间锚点", payoffCondition: "",
      payoffNote: "", status: "planted", createdAt: new Date(0), updatedAt: new Date(0),
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[0];
    const projection = buildForeshadowingProjection(
      legacyRows, [], [{ id: 1, number: 1, status: "approved" }], 2,
    );

    expect(projection.items).toHaveLength(0);
    expect(projection.ledger[0].reason).toBe("source_chapter_not_before_target");
  });
});


describe("foreshadowing source budget fairness", () => {
  it("reserves context capacity for Canon facts when legacy threads are numerous", () => {
    const legacyRows = Array.from({ length: 12 }, (_, index) => ({
      id: index + 100, sourceChapterId: 1, targetChapterNumber: null, payoffChapterId: null,
      title: `传统伏笔${index}`, description: "传统伏笔内容".repeat(10), payoffCondition: "",
      payoffNote: "", status: "planted", createdAt: new Date(0), updatedAt: new Date(0),
    })) as unknown as Parameters<typeof buildForeshadowingProjection>[0];
    const canonFacts = [{
      id: 199, chapterId: null, changeId: 9, kind: "foreshadowing", title: "作者伏笔",
      content: "作者维护的正史线索", factKey: "canon-fairness", revision: 1,
      sourceType: "author_entry", validFrom: 1, validUntil: null,
      approvedAt: new Date(0), approvedBy: 1,
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[1];
    const projection = buildForeshadowingProjection(
      legacyRows, canonFacts, [{ id: 1, number: 1, status: "approved" }], undefined, 1800,
    );

    expect(projection.items.some((item) => item.identity === "canon:199")).toBe(true);
    expect(projection.usedChars).toBeLessThanOrEqual(1800);
    expect(projection.ledger).toHaveLength(13);
  });
});


describe("foreshadowing management projection", () => {
  it("keeps terminal legacy states visible in management mode only", () => {
    const legacyRows = [{
      id: 15, sourceChapterId: 1, targetChapterNumber: 2, payoffChapterId: 2,
      title: "已兑现的承诺", description: "兑现内容", payoffCondition: "找到证据",
      payoffNote: "证据已公开", status: "paid_off", createdAt: new Date(0), updatedAt: new Date(0),
    }] as unknown as Parameters<typeof buildForeshadowingProjection>[0];
    const chapters = [{ id: 1, number: 1, status: "approved" }, { id: 2, number: 2, status: "approved" }];

    const modelProjection = buildForeshadowingProjection(legacyRows, [], chapters, 3);
    const managementProjection = buildForeshadowingProjection(
      legacyRows, [], chapters, undefined, Number.MAX_SAFE_INTEGER, true,
    );

    expect(modelProjection.items).toHaveLength(0);
    expect(managementProjection.items[0]).toMatchObject({
      identity: "legacy:15",
      managedStatus: "paid_off",
      actualPayoffChapter: 2,
      payoffNote: "证据已公开",
    });
  });
});
