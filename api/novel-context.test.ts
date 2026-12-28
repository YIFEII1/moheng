import { describe, expect, it } from "vitest";
import { contextText } from "./novel-context";

describe("contextText chapter timeline", () => {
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
      { id: 3, number: 3, title: "第三章", summary: "三", content: "三", status: "approved" },
      { id: 4, number: 4, title: "第四章", summary: "当前", content: "", status: "draft" },
    ],
  };

  it("keeps the old fact until the Retcon replacement source chapter is approved", () => {
    const context = {
      ...baseContext,
      facts: [
        { id: 10, chapterId: 1, validFrom: 1, title: "旧事实", content: "旧内容" },
        { id: 11, chapterId: 3, validFrom: 1, supersedesFactId: 10, title: "修订事实", content: "新内容" },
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
        { id: 10, chapterId: 1, validFrom: 1, title: "旧事实", content: "旧内容" },
        { id: 11, chapterId: 3, validFrom: 1, supersedesFactId: 10, title: "修订事实", content: "新内容" },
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
        { id: 22, chapterId: 3, validFrom: 4, validUntil: null, title: "尚未生效事实", content: "未来生效" },
      ],
    } as unknown as Parameters<typeof contextText>[0];

    const promptContext = contextText(context, 4);
    expect(promptContext).not.toContain("已失效事实");
    expect(promptContext).toContain("持续有效事实");
    expect(promptContext).not.toContain("尚未生效事实");
  });
});
