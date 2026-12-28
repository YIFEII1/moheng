import { useState, type FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { ArrowRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, FieldLabel, PageHeader, StatusBadge } from "@/components/studio/common";
import type { NovelDetail } from "./novel-types";

const foreshadowingLabels: Record<string, string> = {
  planted: "已埋设",
  developing: "发展中",
  reinforced: "已强化",
  ready: "待回收",
  paid_off: "已回收",
  abandoned: "已废弃",
};

export default function PlotPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [chapterId, setChapterId] = useState("none");
  const [foreshadowingOpen, setForeshadowingOpen] = useState(false);
  const [editing, setEditing] = useState<NovelDetail["foreshadowings"][number] | null>(null);
  const [sourceChapterId, setSourceChapterId] = useState("none");
  const [payoffChapterId, setPayoffChapterId] = useState("none");
  const [foreshadowingStatus, setForeshadowingStatus] = useState("planted");
  const latestApprovedChapterNumber = Math.max(0, ...data.chapters.filter((chapter) => chapter.status === "approved").map((chapter) => chapter.number));
  const authorCanonForeshadowings = data.facts.filter((fact) =>
    fact.kind === "foreshadowing" &&
    (fact.sourceType === "author_entry" || fact.sourceType === "author_revision") &&
    fact.changeStatus === "approved" &&
    fact.approvedAt != null &&
    fact.approvedBy != null &&
    fact.validFrom != null &&
    fact.validUntil == null &&
    !data.facts.some((other) => other.supersedesFactId === fact.id)
  );
  const timelineEvents = [
    ...data.events.map((event) => ({
      id: `plot-${event.id}`,
      title: event.title,
      storyTime: event.storyTime,
      cause: event.cause,
      outcome: event.outcome,
      chapterId: event.chapterId,
      storyChapter: event.chapterId == null ? null : data.chapters.find((chapter) => chapter.id === event.chapterId)?.number ?? null,
      sourceLabel: "章节事件",
      revisionReason: null as string | null,
    })),
    ...data.facts.filter((fact) =>
      fact.kind === "event" &&
      (fact.sourceType === "author_entry" || fact.sourceType === "author_revision") &&
      fact.changeStatus === "approved" &&
      fact.approvedAt != null &&
      fact.approvedBy != null &&
      fact.validFrom != null &&
      fact.validUntil == null &&
      !data.facts.some((other) => other.supersedesFactId === fact.id)
    ).map((fact) => ({
      id: `canon-${fact.id}`,
      title: fact.title,
      storyTime: `第 ${fact.validFrom} 章起`,
      cause: "作者维护的正式事件",
      outcome: fact.content,
      chapterId: null,
      storyChapter: fact.validFrom,
      sourceLabel: "作者正史",
      revisionReason: fact.revisionReason,
    })),
  ].sort((a, b) => (a.storyChapter ?? Number.MAX_SAFE_INTEGER) - (b.storyChapter ?? Number.MAX_SAFE_INTEGER));
  const add = trpc.novel.addEvent.useMutation({ onSuccess: async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); setOpen(false); toast.success("剧情事件已保存"); }, onError: (error) => toast.error(error.message) });
  const addForeshadowing = trpc.novel.addForeshadowing.useMutation({ onSuccess: async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); setForeshadowingOpen(false); toast.success("伏笔已建立"); }, onError: (error) => toast.error(error.message) });
  const updateForeshadowing = trpc.novel.updateForeshadowing.useMutation({ onSuccess: async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); setForeshadowingOpen(false); setEditing(null); toast.success("伏笔状态已更新"); }, onError: (error) => toast.error(error.message) });

  function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    add.mutate({ novelId: data.novel.id, chapterId: chapterId === "none" ? null : Number(chapterId), title: String(form.get("title")), storyTime: String(form.get("storyTime")), cause: String(form.get("cause")), outcome: String(form.get("outcome")) });
  }
  function openNewForeshadowing() {
    setEditing(null); setSourceChapterId("none"); setPayoffChapterId("none"); setForeshadowingStatus("planted"); setForeshadowingOpen(true);
  }
  function openEditForeshadowing(item: NovelDetail["foreshadowings"][number]) {
    setEditing(item); setSourceChapterId(item.sourceChapterId ? String(item.sourceChapterId) : "none");
    setPayoffChapterId(item.payoffChapterId ? String(item.payoffChapterId) : "none");
    setForeshadowingStatus(item.status); setForeshadowingOpen(true);
  }
  function submitForeshadowing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const target = String(form.get("targetChapterNumber") || "").trim();
    if (editing) {
      updateForeshadowing.mutate({
        id: editing.id,
        sourceChapterId: sourceChapterId === "none" ? null : Number(sourceChapterId),
        status: foreshadowingStatus as typeof editing.status,
        targetChapterNumber: target ? Number(target) : null,
        payoffChapterId: payoffChapterId === "none" ? null : Number(payoffChapterId),
        payoffCondition: String(form.get("payoffCondition") || ""),
        payoffNote: String(form.get("payoffNote") || ""),
      });
    } else {
      addForeshadowing.mutate({
        novelId: data.novel.id,
        sourceChapterId: sourceChapterId === "none" ? null : Number(sourceChapterId),
        targetChapterNumber: target ? Number(target) : null,
        title: String(form.get("title")),
        description: String(form.get("description")),
        payoffCondition: String(form.get("payoffCondition") || ""),
      });
    }
  }

  return <div className="panel-enter space-y-9">
    <PageHeader eyebrow="PLOT & CAUSALITY" title="让事件有前因，也有代价" description="章节顺序是叙事时间；事件的故事时间单独记录。正史审批通过的事件会自动进入这里。" actions={<Button onClick={() => setOpen(true)}><Plus />记录事件</Button>} />
    <section><div className="mb-4 flex items-center justify-between"><h2 className="font-literary text-2xl font-semibold">卷章骨架</h2><Link to={`/novels/${data.novel.id}/chapters`} className="text-sm text-muted-foreground underline-offset-4 hover:underline">进入正文工作台</Link></div>
      {data.chapters.length ? <div className="border-t">{data.chapters.map((chapter) => <Link key={chapter.id} to={`/novels/${data.novel.id}/chapters?chapter=${chapter.id}`} className="group grid gap-2 border-b py-4 md:grid-cols-[80px_200px_minmax(0,1fr)_100px] md:items-center"><span className="font-literary text-lg text-muted-foreground">{String(chapter.number).padStart(2, "0")}</span><span className="font-medium group-hover:text-primary">{chapter.title}</span><span className="line-clamp-1 text-sm text-muted-foreground">{chapter.summary || chapter.plan || "尚未填写章节合同"}</span><StatusBadge status={chapter.status} /></Link>)}</div> : <EmptyState title="还没有章节" description="先创建第一章，再生成章节合同和候选正文。" action={<Link to={`/novels/${data.novel.id}/chapters`}><Button>创建第一章<ArrowRight /></Button></Link>} />}
    </section>
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-literary text-2xl font-semibold">伏笔生命周期</h2><p className="mt-1 text-sm text-muted-foreground">追踪埋设、强化、待回收、正式回收与废弃，避免长篇伏笔失踪。</p></div><Button variant="outline" onClick={openNewForeshadowing}><Plus />建立伏笔</Button></div>
      {data.foreshadowings.length || authorCanonForeshadowings.length ? <div className="space-y-3">{data.foreshadowings.map((item) => {
        const source = data.chapters.find((chapter) => chapter.id === item.sourceChapterId);
        const payoff = data.chapters.find((chapter) => chapter.id === item.payoffChapterId);
        return <article key={item.id} className="rounded-xl border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-literary text-xl font-semibold">{item.title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.description}</p></div><Button size="sm" variant="outline" onClick={() => openEditForeshadowing(item)}>更新进度</Button></div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="rounded-full bg-muted px-2 py-1">{foreshadowingLabels[item.status] ?? item.status}</span>{item.targetChapterNumber && item.targetChapterNumber < latestApprovedChapterNumber && !["paid_off", "abandoned"].includes(item.status) && <span className="rounded-full bg-destructive/10 px-2 py-1 text-destructive">超过预期回收章节</span>}{source && <Link className="underline" to={`/novels/${data.novel.id}/chapters?chapter=${source.id}`}>埋设：第 {source.number} 章</Link>}{item.targetChapterNumber && <span>预期回收：第 {item.targetChapterNumber} 章</span>}{payoff && <Link className="underline" to={`/novels/${data.novel.id}/chapters?chapter=${payoff.id}`}>实际回收：第 {payoff.number} 章</Link>}</div>
          {item.payoffCondition && <p className="mt-3 text-sm"><span className="text-muted-foreground">回收条件：</span>{item.payoffCondition}</p>}
          {item.payoffNote && <p className="mt-2 text-sm"><span className="text-muted-foreground">回收结果：</span>{item.payoffNote}</p>}
        </article>;
      })}
        {authorCanonForeshadowings.map((fact) => <article key={`author-foreshadowing-${fact.id}`} className="rounded-xl border border-dashed p-4">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-literary text-xl font-semibold">{fact.title}</h3><span className="rounded-full bg-muted px-2 py-1 text-xs">作者正史伏笔</span><span className="text-xs text-muted-foreground">第 {fact.validFrom} 章起生效 · r{fact.revision ?? "—"}</span></div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{fact.content}</p>
          {fact.revisionReason && <p className="mt-2 text-xs text-muted-foreground">修订原因：{fact.revisionReason}</p>}
          <p className="mt-2 text-xs text-muted-foreground">此条由 Canon 审批管理；如需修订，请前往正史页面创建修订候选。</p>
        </article>)}
      </div> : <EmptyState title="还没有伏笔" description="把重要悬念单独登记，记录埋设位置、预期回收章节和回收条件。" action={<Button variant="outline" onClick={openNewForeshadowing}>建立第一条伏笔</Button>} />}
    </section>
    <section><div className="mb-4"><h2 className="font-literary text-2xl font-semibold">事件因果记录</h2><p className="mt-1 text-sm text-muted-foreground">故事时间不代表叙述顺序，可用于插叙、多视角与伏笔回收。</p></div>
      {timelineEvents.length ? <div className="border-l">{timelineEvents.map((event) => <article key={event.id} className="relative border-b py-5 pl-6"><span className="absolute -left-[4px] top-7 h-2 w-2 rounded-full bg-primary" /><div className="flex flex-wrap items-center gap-3"><h3 className="font-literary text-xl font-semibold">{event.title}</h3><span className="text-xs text-muted-foreground">{event.storyTime}</span><span className="rounded-full bg-muted px-2 py-1 text-xs">{event.sourceLabel}</span>{event.chapterId && <Link className="text-xs text-primary underline-offset-4 hover:underline" to={`/novels/${data.novel.id}/chapters?chapter=${event.chapterId}`}>定位章节</Link>}</div><div className="mt-3 grid gap-3 text-sm leading-6 md:grid-cols-2"><p><span className="text-muted-foreground">前置与触发：</span>{event.cause || "待补充"}</p><p><span className="text-muted-foreground">结果与代价：</span>{event.outcome || "待补充"}</p></div>{event.revisionReason && <p className="mt-2 text-xs text-muted-foreground">修订原因：{event.revisionReason}</p>}</article>)}</div> : <EmptyState title="还没有剧情事件" description="记录触发条件、角色行动、结果与代价，避免剧情只有“接下来发生了什么”。" action={<Button variant="outline" onClick={() => setOpen(true)}>记录事件</Button>} />}
    </section>
    <Dialog open={foreshadowingOpen} onOpenChange={setForeshadowingOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle className="font-literary text-2xl">{editing ? "更新伏笔进度" : "建立伏笔"}</DialogTitle></DialogHeader><form onSubmit={submitForeshadowing} className="space-y-4">
      {!editing ? <><div><FieldLabel htmlFor="foreshadowing-title">伏笔名称</FieldLabel><Input id="foreshadowing-title" name="title" required minLength={2} /></div><div><FieldLabel htmlFor="foreshadowing-description">埋设内容与读者当前认知</FieldLabel><Textarea id="foreshadowing-description" name="description" required rows={3} /></div></> : <div className="rounded-lg bg-muted p-3"><p className="font-medium">{editing.title}</p><p className="mt-1 text-sm text-muted-foreground">{editing.description}</p></div>}
      <div><FieldLabel>埋设章节</FieldLabel><Select value={sourceChapterId} onValueChange={setSourceChapterId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">尚未绑定</SelectItem>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 {c.title}</SelectItem>)}</SelectContent></Select></div>
      <div><FieldLabel htmlFor="foreshadowing-target">预期回收章节（可选）</FieldLabel><Input id="foreshadowing-target" name="targetChapterNumber" type="number" min="1" defaultValue={editing?.targetChapterNumber ?? ""} /></div>
      <div><FieldLabel htmlFor="foreshadowing-condition">回收条件</FieldLabel><Textarea id="foreshadowing-condition" name="payoffCondition" rows={2} defaultValue={editing?.payoffCondition ?? ""} /></div>
      {editing && <><div><FieldLabel>生命周期状态</FieldLabel><Select value={foreshadowingStatus} onValueChange={setForeshadowingStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(foreshadowingLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div><div><FieldLabel>实际回收章节</FieldLabel><Select value={payoffChapterId} onValueChange={setPayoffChapterId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">尚未回收</SelectItem>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 {c.title}（{c.status}）</SelectItem>)}</SelectContent></Select></div><div><FieldLabel htmlFor="foreshadowing-note">回收结果与兑现内容</FieldLabel><Textarea id="foreshadowing-note" name="payoffNote" rows={3} defaultValue={editing.payoffNote} /></div></>}
      <Button className="w-full" disabled={addForeshadowing.isPending || updateForeshadowing.isPending}>{editing ? "保存伏笔进度" : "创建伏笔"}</Button>
    </form></DialogContent></Dialog>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle className="font-literary text-2xl">记录剧情事件</DialogTitle></DialogHeader><form onSubmit={submitEvent} className="space-y-4"><div><FieldLabel htmlFor="studio-field-34">事件名称</FieldLabel><Input id="studio-field-34" name="title" required minLength={2} /></div><div className="grid gap-4 sm:grid-cols-2"><div><FieldLabel htmlFor="studio-field-35">故事时间</FieldLabel><Input id="studio-field-35" name="storyTime" required placeholder="景和十七年·雨夜" /></div><div><FieldLabel>对应章节</FieldLabel><Select value={chapterId} onValueChange={setChapterId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">尚未绑定</SelectItem>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 {c.title}</SelectItem>)}</SelectContent></Select></div></div><div><FieldLabel htmlFor="studio-field-36">前置条件与触发</FieldLabel><Textarea id="studio-field-36" name="cause" rows={3} /></div><div><FieldLabel htmlFor="studio-field-37">结果、代价与后续影响</FieldLabel><Textarea id="studio-field-37" name="outcome" rows={3} /></div><Button className="w-full" disabled={add.isPending}>保存事件</Button></form></DialogContent></Dialog>
  </div>;
}
