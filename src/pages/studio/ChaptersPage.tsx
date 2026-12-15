import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";
import {
  Check,
  CheckCheck,
  FileClock,
  LoaderCircle,
  Plus,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EmptyState,
  FieldLabel,
  PageHeader,
  StatusBadge,
} from "@/components/studio/common";
import { countChars, formatDate } from "@/lib/utils-app";
import type { NovelChapter, NovelDetail } from "./novel-types";
import { chapterContractLimits } from "@contracts/chapter";

type EditorState = {
  title: string;
  summary: string;
  plan: string;
  content: string;
  pov: string;
  hook: string;
  wordTarget: number;
};
const toEditor = (chapter: NovelChapter): EditorState => ({
  title: chapter.title,
  summary: chapter.summary,
  plan: chapter.plan,
  content: chapter.content,
  pov: chapter.pov,
  hook: chapter.hook,
  wordTarget: chapter.wordTarget,
});

export default function ChaptersPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [params, setParams] = useSearchParams();
  const initialId = Number(params.get("chapter")) || data.chapters[0]?.id || 0;
  const [selectedId, setSelectedId] = useState(initialId);
  const selected =
    data.chapters.find(c => c.id === selectedId) ?? data.chapters[0];
  const selectedKey = selected
    ? `${selected.id}:${selected.version}:${selected.updatedAt}`
    : "empty";
  const [localEditor, setLocalEditor] = useState<{
    key: string;
    value: EditorState | null;
    dirty: boolean;
  }>({
    key: selectedKey,
    value: selected ? toEditor(selected) : null,
    dirty: false,
  });
  const editor =
    localEditor.key === selectedKey
      ? localEditor.value
      : selected
        ? toEditor(selected)
        : null;
  const dirty = localEditor.key === selectedKey ? localEditor.dirty : false;
  const setEditor = (
    updater: (old: EditorState | null) => EditorState | null
  ) =>
    setLocalEditor(old => {
      const current =
        old.key === selectedKey
          ? old
          : {
              key: selectedKey,
              value: selected ? toEditor(selected) : null,
              dirty: false,
            };
      return { ...current, value: updater(current.value) };
    });
  const setDirty = (value: boolean) =>
    setLocalEditor(old => {
      const current =
        old.key === selectedKey
          ? old
          : {
              key: selectedKey,
              value: selected ? toEditor(selected) : null,
              dirty: false,
            };
      return { ...current, dirty: value };
    });
  const [tab, setTab] = useState("manuscript");
  const [newOpen, setNewOpen] = useState(false);
  const [instruction, setInstruction] = useState("");

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const invalidate = async () => {
    await utils.novel.detail.invalidate({ id: data.novel.id });
    await utils.novel.list.invalidate();
    await utils.system.tasks.invalidate();
    await utils.system.dashboard.invalidate();
  };
  const onError = (error: { message: string }) => toast.error(error.message);
  const save = trpc.chapter.save.useMutation({
    onSuccess: async () => {
      await invalidate();
      setDirty(false);
      toast.success("正文与章节合同已保存为新版本");
    },
    onError,
  });
  const plan = trpc.chapter.generatePlan.useMutation({
    onSuccess: async () => {
      await invalidate();
      toast.success("章节合同已生成，可继续人工修改");
    },
    onError,
  });
  const draft = trpc.chapter.generateDraft.useMutation({
    onSuccess: async () => {
      await invalidate();
      setTab("candidates");
      toast.success("候选正文已生成，尚未覆盖当前正文");
    },
    onError,
  });
  const resolve = trpc.chapter.resolveDraft.useMutation({
    onSuccess: async (_, input) => {
      await invalidate();
      toast.success(
        input.decision === "accepted"
          ? "候选已接受并保存为新版本"
          : "候选已拒绝，当前正文未变化"
      );
    },
    onError,
  });
  const extract = trpc.chapter.extractCanon.useMutation({
    onSuccess: async result => {
      await invalidate();
      toast.success(`已提取 ${result.count} 条正史变更，请前往审批`);
    },
    onError,
  });
  const approve = trpc.chapter.approve.useMutation({
    onSuccess: async () => {
      await invalidate();
      toast.success("正文已单独批准为正式章节");
    },
    onError,
  });
  const create = trpc.novel.createChapter.useMutation({
    onSuccess: async result => {
      await invalidate();
      setSelectedId(result.id);
      setParams({ chapter: String(result.id) });
      setNewOpen(false);
      toast.success("新章节已创建");
    },
    onError,
  });

  function choose(id: number) {
    if (dirty && !window.confirm("当前章节有未保存修改，确定切换吗？")) return;
    setSelectedId(id);
    setParams({ chapter: String(id) });
    setDirty(false);
  }
  function update<K extends keyof EditorState>(key: K, value: EditorState[K]) {
    setEditor(old => (old ? { ...old, [key]: value } : old));
    setDirty(true);
  }
  function saveCurrent() {
    if (!selected || !editor) return;
    save.mutate({
      chapterId: selected.id,
      expectedVersion: selected.version,
      ...editor,
      changeNote: "作者手动保存",
    });
  }
  function submitNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      novelId: data.novel.id,
      title: String(form.get("title")),
      wordTarget: Number(form.get("wordTarget")),
    });
  }

  const pendingDraft = data.drafts.find(
    d => d.chapterId === selected?.id && d.status === "pending"
  );
  const versions = useMemo(
    () => data.versions.filter(v => v.chapterId === selected?.id),
    [data.versions, selected?.id]
  );
  const pendingCanon = data.changes.filter(
    c => c.chapterId === selected?.id && c.status === "pending"
  );
  const isAutoBlueprint =
    data.brief?.status === "draft" ||
    data.versions.some(
      version => version.changeNote === "AI 完整章节规划候选，等待总审批"
    );
  const hasCandidateArchives =
    data.people.some(person => person.status === "candidate") ||
    data.rules.some(rule => rule.status === "candidate");
  const draftLocked =
    data.novel.status === "planning" ||
    hasCandidateArchives ||
    data.brief?.status === "draft";
  const draftLockReason = isAutoBlueprint
    ? "整套候选档案尚未总审批。首批章节合同已经自动生成，无需逐章重填；批准后即可直接生成候选正文。"
    : data.novel.status === "planning"
      ? "项目仍在策划中。请先在创作定位页检查项目状态，再生成 AI 候选正文。"
      : "仍有未确认的人物或世界规则。请先完成档案确认，再生成 AI 候选正文。";

  return (
    <div className="panel-enter space-y-6">
      <PageHeader
        eyebrow="CHAPTER PRODUCTION"
        title="正文生产工作台"
        description="AI 草稿只进入候选区。接受后生成新版本；提交正史时还会锁定版本，防止审批与正文错位。"
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus />
            新建章节
          </Button>
        }
      />
      {draftLocked && (
        <div
          className="flex flex-col gap-3 border-y bg-accent/20 py-4 text-sm leading-6 sm:flex-row sm:items-center sm:justify-between"
          role="status"
        >
          <p className="max-w-3xl text-muted-foreground">
            {draftLockReason}
            <span className="mt-1 block text-xs">
              手工写作与章节合同编辑不受影响。
            </span>
          </p>
          <Link
            to={`/novels/${data.novel.id}/overview`}
            className="inline-flex min-h-11 shrink-0 items-center text-primary underline underline-offset-4"
          >
            {isAutoBlueprint ? "前往总审批" : "检查创作定位"}
          </Link>
        </div>
      )}
      {!data.chapters.length || !selected || !editor ? (
        <EmptyState
          title="从第一章开始"
          description="创建章节后，先生成章节合同，再基于已确认设定与正史生成候选正文。"
          action={<Button onClick={() => setNewOpen(true)}>创建第一章</Button>}
        />
      ) : (
        <>
          <div className="lg:hidden">
            <Select
              value={String(selected.id)}
              onValueChange={id => choose(Number(id))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.chapters.map(c => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    第 {c.number} 章 · {c.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-6 lg:grid-cols-[190px_minmax(0,1fr)]">
            <aside className="hidden border-r pr-4 lg:block">
              <div className="mb-3 text-xs text-muted-foreground">
                卷一 · {data.chapters.length} 章
              </div>
              <div className="hairline-list">
                {data.chapters.map(chapter => (
                  <button
                    key={chapter.id}
                    onClick={() => choose(chapter.id)}
                    className={`w-full py-3 text-left ${selected.id === chapter.id ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    <div className="flex gap-2">
                      <span className="font-literary text-lg">
                        {String(chapter.number).padStart(2, "0")}
                      </span>
                      <span className="line-clamp-2 text-sm">
                        {chapter.title}
                      </span>
                    </div>
                    <div className="mt-2 pl-8">
                      <StatusBadge status={chapter.status} />
                    </div>
                  </button>
                ))}
              </div>
            </aside>
            <div className="min-w-0">
              <div className="flex flex-col gap-4 border-b pb-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={selected.status} />
                  <span className="text-xs text-muted-foreground">
                    版本 {selected.version} · {countChars(editor.content)} 字{" "}
                    {dirty && <span className="text-primary">· 未保存</span>}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => plan.mutate({ chapterId: selected.id })}
                    disabled={
                      plan.isPending ||
                      selected.status === "approved" ||
                      selected.status === "review" ||
                      dirty
                    }
                  >
                    {plan.isPending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Sparkles />
                    )}
                    生成合同
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      draft.mutate({ chapterId: selected.id, instruction })
                    }
                    disabled={
                      draft.isPending ||
                      selected.status === "approved" ||
                      selected.status === "review" ||
                      dirty ||
                      !selected.plan.trim() ||
                      draftLocked
                    }
                  >
                    {draft.isPending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Sparkles />
                    )}
                    生成候选
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={saveCurrent}
                    disabled={
                      !dirty ||
                      save.isPending ||
                      selected.status === "review" ||
                      selected.status === "approved"
                    }
                  >
                    <Save />
                    保存
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => extract.mutate({ chapterId: selected.id })}
                    disabled={
                      dirty ||
                      extract.isPending ||
                      selected.status === "approved" ||
                      selected.status === "review"
                    }
                  >
                    {extract.isPending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <CheckCheck />
                    )}
                    提交正史审查
                  </Button>
                  {selected.status === "review" && pendingCanon.length === 0 && (
                    <Button
                      size="sm"
                      onClick={() => approve.mutate({ chapterId: selected.id })}
                      disabled={approve.isPending || dirty}
                    >
                      {approve.isPending ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <Check />
                      )}
                      批准正式正文
                    </Button>
                  )}
                </div>
              </div>
              {(plan.isPending || draft.isPending || extract.isPending) && (
                <div className="flex items-center gap-2 border-b bg-accent/40 px-3 py-2 text-xs text-muted-foreground">
                  <LoaderCircle className="h-3 w-3 animate-spin" />
                  AI 任务已持久化，最长等待 240
                  秒。请勿重复点击；失败不会覆盖当前正文。
                </div>
              )}
              {dirty && (
                <p className="border-b py-2 text-xs text-muted-foreground">
                  请先保存当前修改，再生成合同、候选正文或提交正史审查。
                </p>
              )}
              {selected.status === "review" && (
                <p className="border-b py-2 text-xs text-muted-foreground">
                  本章正在进行正史审查，正文与章节合同暂时锁定。所有正史变更处理完成后，可单独批准正文成为正式章节。
                </p>
              )}
              <Tabs value={tab} onValueChange={setTab} className="mt-5">
                <TabsList>
                  <TabsTrigger value="manuscript">正文</TabsTrigger>
                  <TabsTrigger value="contract">章节合同</TabsTrigger>
                  <TabsTrigger value="candidates">
                    候选与版本
                    {pendingDraft && (
                      <span className="ml-1 text-primary">1</span>
                    )}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="manuscript" className="space-y-4">
                  <Input
                    value={editor.title}
                    onChange={e => update("title", e.target.value)}
                    disabled={selected.status === "approved" || selected.status === "review"}
                    className="font-literary h-auto border-0 border-b px-0 py-3 text-2xl font-semibold shadow-none focus-visible:ring-0"
                    aria-label="章节标题"
                  />
                  <Textarea
                    className="manuscript border-0 px-0 shadow-none focus-visible:ring-0"
                    value={editor.content}
                    onChange={e => update("content", e.target.value)}
                    disabled={selected.status === "approved"}
                    placeholder="在这里写作，或通过“生成候选”获得不覆盖原稿的 AI 草稿……"
                    aria-label="章节正文"
                  />
                  {selected.status === "approved" && (
                    <p className="border-t pt-4 text-sm text-muted-foreground">
                      本章已成为正式正文。首版不允许直接覆盖；后续可通过修订流程创建变更。
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="contract" className="space-y-5">
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <FieldLabel
                        htmlFor="studio-field-1"
                        hint={`${editor.pov.length}/${chapterContractLimits.pov} 字`}
                      >
                        POV 视角与知识边界
                      </FieldLabel>
                      <Input
                        id="studio-field-1"
                        maxLength={chapterContractLimits.pov}
                        value={editor.pov}
                        onChange={e => update("pov", e.target.value)}
                        disabled={selected.status === "approved"}
                      />
                    </div>
                    <div>
                      <FieldLabel htmlFor="studio-field-2">目标字数</FieldLabel>
                      <Input
                        id="studio-field-2"
                        type="number"
                        min={300}
                        max={20000}
                        value={editor.wordTarget}
                        onChange={e =>
                          update("wordTarget", Number(e.target.value))
                        }
                        disabled={selected.status === "approved"}
                      />
                    </div>
                    <div>
                      <FieldLabel
                        htmlFor="studio-field-3"
                        hint={`${editor.hook.length}/${chapterContractLimits.hook} 字`}
                      >
                        结尾钩子
                      </FieldLabel>
                      <Input
                        id="studio-field-3"
                        maxLength={chapterContractLimits.hook}
                        value={editor.hook}
                        onChange={e => update("hook", e.target.value)}
                        disabled={selected.status === "approved"}
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel
                      htmlFor="studio-field-4"
                      hint={`${editor.summary.length}/${chapterContractLimits.summary} 字`}
                    >
                      本章摘要 / 读者预期
                    </FieldLabel>
                    <Textarea
                      id="studio-field-4"
                      rows={3}
                      maxLength={chapterContractLimits.summary}
                      value={editor.summary}
                      onChange={e => update("summary", e.target.value)}
                      disabled={selected.status === "approved"}
                    />
                  </div>
                  <div>
                    <FieldLabel
                      hint={`事件、场景、状态变化、伏笔与禁止信息；${editor.plan.length}/${chapterContractLimits.plan} 字`}
                      htmlFor="studio-field-5"
                    >
                      章节合同
                    </FieldLabel>
                    <Textarea
                      id="studio-field-5"
                      rows={12}
                      maxLength={chapterContractLimits.plan}
                      value={editor.plan}
                      onChange={e => update("plan", e.target.value)}
                      disabled={selected.status === "approved"}
                    />
                  </div>
                  <div>
                    <FieldLabel hint="仅本次生成使用" htmlFor="studio-field-6">
                      给 AI 的补充指令
                    </FieldLabel>
                    <Textarea
                      id="studio-field-6"
                      rows={3}
                      value={instruction}
                      onChange={e => setInstruction(e.target.value)}
                      placeholder="例如：强化选择代价，不增加新人物。"
                    />
                  </div>
                </TabsContent>
                <TabsContent value="candidates" className="space-y-7">
                  <section>
                    <h3 className="font-literary text-xl font-semibold">
                      候选正文 Diff
                    </h3>
                    {pendingDraft ? (
                      <div className="mt-4">
                        <p className="text-sm text-muted-foreground">
                          基于版本 {pendingDraft.baseVersion}{" "}
                          生成。只有接受后才会写入正文；若原稿已变化，系统会阻止旧候选覆盖。
                        </p>
                        {pendingDraft.baseVersion !== selected.version && (
                          <p className="mt-3 text-sm text-destructive">
                            当前正文已是版本 {selected.version}
                            ，旧候选只能拒绝，不能覆盖。
                          </p>
                        )}
                        <div className="mt-4 grid gap-px border bg-border xl:grid-cols-2">
                          <div className="bg-background p-4">
                            <h4 className="mb-3 text-sm font-medium">
                              当前正文
                            </h4>
                            <Textarea
                              readOnly
                              value={editor.content}
                              className="min-h-80 text-xs leading-6"
                            />
                          </div>
                          <div className="bg-background p-4">
                            <h4 className="mb-3 text-sm font-medium text-primary">
                              AI 候选
                            </h4>
                            <Textarea
                              readOnly
                              value={pendingDraft.content}
                              className="min-h-80 text-xs leading-6"
                            />
                          </div>
                        </div>
                        <div className="mt-4 flex gap-2">
                          <Button
                            onClick={() =>
                              resolve.mutate({
                                id: pendingDraft.id,
                                decision: "accepted",
                              })
                            }
                            disabled={
                              resolve.isPending ||
                              dirty ||
                              pendingDraft.baseVersion !== selected.version ||
                              selected.status === "review"
                            }
                          >
                            <Check />
                            接受候选
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() =>
                              resolve.mutate({
                                id: pendingDraft.id,
                                decision: "rejected",
                              })
                            }
                            disabled={resolve.isPending}
                          >
                            <X />
                            拒绝
                          </Button>
                          {dirty && (
                            <span className="self-center text-xs text-muted-foreground">
                              先保存当前修改，再处理候选。
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 border-y py-5 text-sm text-muted-foreground">
                        当前没有待处理候选。
                      </p>
                    )}
                  </section>
                  <section>
                    <h3 className="font-literary text-xl font-semibold">
                      版本历史
                    </h3>
                    <div className="mt-3 border-t">
                      {versions.map(version => (
                        <div
                          key={version.id}
                          className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <p className="text-sm font-medium">
                              版本 {version.version} · {version.changeNote}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatDate(version.createdAt)} ·{" "}
                              {countChars(version.content)} 字
                              {version.title == null && (
                                <span className="ml-2 text-amber-600">
                                  旧版本仅保存正文与合同，其他字段无法还原
                                </span>
                              )}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditor(old =>
                                old
                                  ? {
                                      ...old,
                                      title: version.title ?? old.title,
                                      summary: version.summary ?? old.summary,
                                      plan: version.plan,
                                      content: version.content,
                                      pov: version.pov ?? old.pov,
                                      hook: version.hook ?? old.hook,
                                      wordTarget: version.wordTarget ?? old.wordTarget,
                                    }
                                  : old
                              );
                              setDirty(true);
                              setTab("manuscript");
                              toast.info(
                                `已载入版本 ${version.version}，保存后会生成新版本`
                              );
                            }}
                            disabled={selected.status === "approved"}
                          >
                            <FileClock />
                            载入编辑
                          </Button>
                        </div>
                      ))}
                    </div>
                  </section>
                </TabsContent>
              </Tabs>
              {!!pendingCanon.length && (
                <div className="mt-5 border-y py-4 text-sm">
                  <span className="font-medium">
                    本章有 {pendingCanon.length} 条正史变更待审批。
                  </span>
                  <Link
                    to={`/novels/${data.novel.id}/canon`}
                    className="ml-2 text-primary underline underline-offset-4"
                  >
                    前往处理
                  </Link>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">
              创建下一章
            </DialogTitle>
            <DialogDescription>
              章节号自动递增。创建后可生成章节合同。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitNew} className="space-y-4">
            <div>
              <FieldLabel htmlFor="studio-field-7">章节标题</FieldLabel>
              <Input
                id="studio-field-7"
                name="title"
                required
                minLength={2}
                placeholder="例如：雨夜来客"
              />
            </div>
            <div>
              <FieldLabel htmlFor="studio-field-8">目标字数</FieldLabel>
              <Input
                id="studio-field-8"
                name="wordTarget"
                type="number"
                min={300}
                max={20000}
                defaultValue={2500}
                required
              />
            </div>
            <Button className="w-full" disabled={create.isPending}>
              {create.isPending ? "正在创建…" : "创建章节"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
