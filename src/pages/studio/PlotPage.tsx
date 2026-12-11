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

export default function PlotPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [chapterId, setChapterId] = useState("none");
  const add = trpc.novel.addEvent.useMutation({ onSuccess: async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); setOpen(false); toast.success("剧情事件已保存"); }, onError: (error) => toast.error(error.message) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    add.mutate({ novelId: data.novel.id, chapterId: chapterId === "none" ? null : Number(chapterId), title: String(form.get("title")), storyTime: String(form.get("storyTime")), cause: String(form.get("cause")), outcome: String(form.get("outcome")) });
  }
  return <div className="panel-enter space-y-9">
    <PageHeader eyebrow="PLOT & CAUSALITY" title="让事件有前因，也有代价" description="章节顺序是叙事时间；事件的故事时间单独记录。正史审批通过的事件会自动进入这里。" actions={<Button onClick={() => setOpen(true)}><Plus />记录事件</Button>} />
    <section><div className="mb-4 flex items-center justify-between"><h2 className="font-literary text-2xl font-semibold">卷章骨架</h2><Link to={`/novels/${data.novel.id}/chapters`} className="text-sm text-muted-foreground underline-offset-4 hover:underline">进入正文工作台</Link></div>
      {data.chapters.length ? <div className="border-t">{data.chapters.map((chapter) => <Link key={chapter.id} to={`/novels/${data.novel.id}/chapters?chapter=${chapter.id}`} className="group grid gap-2 border-b py-4 md:grid-cols-[80px_200px_minmax(0,1fr)_100px] md:items-center"><span className="font-literary text-lg text-muted-foreground">{String(chapter.number).padStart(2, "0")}</span><span className="font-medium group-hover:text-primary">{chapter.title}</span><span className="line-clamp-1 text-sm text-muted-foreground">{chapter.summary || chapter.plan || "尚未填写章节合同"}</span><StatusBadge status={chapter.status} /></Link>)}</div> : <EmptyState title="还没有章节" description="先创建第一章，再生成章节合同和候选正文。" action={<Link to={`/novels/${data.novel.id}/chapters`}><Button>创建第一章<ArrowRight /></Button></Link>} />}
    </section>
    <section><div className="mb-4"><h2 className="font-literary text-2xl font-semibold">事件因果记录</h2><p className="mt-1 text-sm text-muted-foreground">故事时间不代表叙述顺序，可用于插叙、多视角与伏笔回收。</p></div>
      {data.events.length ? <div className="border-l">{data.events.map((event) => <article key={event.id} className="relative border-b py-5 pl-6"><span className="absolute -left-[4px] top-7 h-2 w-2 rounded-full bg-primary" /><div className="flex flex-wrap items-center gap-3"><h3 className="font-literary text-xl font-semibold">{event.title}</h3><span className="text-xs text-muted-foreground">{event.storyTime}</span>{event.chapterId && <Link className="text-xs text-primary underline-offset-4 hover:underline" to={`/novels/${data.novel.id}/chapters?chapter=${event.chapterId}`}>定位章节</Link>}</div><div className="mt-3 grid gap-3 text-sm leading-6 md:grid-cols-2"><p><span className="text-muted-foreground">前置与触发：</span>{event.cause || "待补充"}</p><p><span className="text-muted-foreground">结果与代价：</span>{event.outcome || "待补充"}</p></div></article>)}</div> : <EmptyState title="还没有剧情事件" description="记录触发条件、角色行动、结果与代价，避免剧情只有“接下来发生了什么”。" action={<Button variant="outline" onClick={() => setOpen(true)}>记录事件</Button>} />}
    </section>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle className="font-literary text-2xl">记录剧情事件</DialogTitle></DialogHeader><form onSubmit={submit} className="space-y-4"><div><FieldLabel htmlFor="studio-field-34">事件名称</FieldLabel><Input id="studio-field-34" name="title" required minLength={2} /></div><div className="grid gap-4 sm:grid-cols-2"><div><FieldLabel htmlFor="studio-field-35">故事时间</FieldLabel><Input id="studio-field-35" name="storyTime" required placeholder="景和十七年·雨夜" /></div><div><FieldLabel>对应章节</FieldLabel><Select value={chapterId} onValueChange={setChapterId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">尚未绑定</SelectItem>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 {c.title}</SelectItem>)}</SelectContent></Select></div></div><div><FieldLabel htmlFor="studio-field-36">前置条件与触发</FieldLabel><Textarea id="studio-field-36" name="cause" rows={3} /></div><div><FieldLabel htmlFor="studio-field-37">结果、代价与后续影响</FieldLabel><Textarea id="studio-field-37" name="outcome" rows={3} /></div><Button className="w-full" disabled={add.isPending}>保存事件</Button></form></DialogContent></Dialog>
  </div>;
}
