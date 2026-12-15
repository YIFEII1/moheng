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
        { id: 1, chapterId: 1, title: "第一章事实", content: "已发生" },
        { id: 2, chapterId: 4, title: "第四章事实", content: "未来事实" },
      ],
      events: [
        { id: 1, chapterId: 1, title: "第一章事件", storyTime: "第一日" },
        { id: 2, chapterId: 4, title: "第四章事件", storyTime: "第四日" },
        { id: 3, chapterId: null, title: "未锚定事件", storyTime: "未知" },
      ],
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
      facts: [{ id: 1, chapterId: 3, title: "未来事实", content: "不可提前知道" }],
      events: [{ id: 1, chapterId: 3, title: "未来事件", storyTime: "未来" }],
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
});
