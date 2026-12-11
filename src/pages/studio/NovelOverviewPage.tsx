import type { FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { ArrowRight, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldLabel, PageHeader, Stat } from "@/components/studio/common";
import type { NovelDetail } from "./novel-types";

export default function NovelOverviewPage() {
  const data = useOutletContext<NovelDetail>();
  const novel = data.novel;
  const utils = trpc.useUtils();
  const update = trpc.novel.update.useMutation({ onSuccess: async () => { await utils.novel.detail.invalidate({ id: novel.id }); await utils.novel.list.invalidate(); toast.success("创作定位已保存"); }, onError: (error) => toast.error(error.message) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    update.mutate({
      id: novel.id, title: String(form.get("title")), genre: String(form.get("genre")), logline: String(form.get("logline")),
      audience: String(form.get("audience")), promise: String(form.get("promise")), conflict: String(form.get("conflict")),
      style: String(form.get("style")), originalityBoundary: String(form.get("originalityBoundary")),
      status: String(form.get("status")) as "planning" | "writing" | "completed" | "archived",
    });
  }
  const next = !data.people.length ? { path: "characters", label: "建立人物档案" } : !data.rules.length ? { path: "world", label: "明确世界规则" } : !data.chapters.length ? { path: "chapters", label: "规划第一章" } : { path: "chapters", label: "继续正文创作" };
  return <div className="panel-enter space-y-8">
    <PageHeader eyebrow="CREATIVE CONTRACT" title="创作定位与原创边界" description="这份合同会进入后续设定、章节计划和正文上下文。修改只影响之后的生成，不会暗改已确认正史。" actions={<Link to={`/novels/${novel.id}/${next.path}`}><Button>{next.label}<ArrowRight /></Button></Link>} />
    <section className="grid grid-cols-2 divide-x border-y md:grid-cols-4"><Stat value={data.people.length} label="人物档案" /><Stat value={data.rules.length} label="世界规则" /><Stat value={data.chapters.length} label="章节" /><Stat value={data.facts.length} label="正史事实" /></section>
    <form key={novel.updatedAt.toString()} onSubmit={submit} className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
      <div><FieldLabel htmlFor="studio-field-26">书名</FieldLabel><Input id="studio-field-26" name="title" defaultValue={novel.title} required /></div>
      <div className="grid grid-cols-2 gap-4"><div><FieldLabel htmlFor="studio-field-27">题材</FieldLabel><Input id="studio-field-27" name="genre" defaultValue={novel.genre} required /></div><div><FieldLabel>项目状态</FieldLabel><Select name="status" defaultValue={novel.status}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="planning">策划中</SelectItem><SelectItem value="writing">连载中</SelectItem><SelectItem value="completed">已完成</SelectItem><SelectItem value="archived">已归档</SelectItem></SelectContent></Select></div></div>
      <div className="lg:col-span-2"><FieldLabel htmlFor="studio-field-28">一句话故事</FieldLabel><Textarea id="studio-field-28" name="logline" defaultValue={novel.logline} rows={3} /></div>
      <div><FieldLabel htmlFor="studio-field-29">目标读者</FieldLabel><Input id="studio-field-29" name="audience" defaultValue={novel.audience} /></div><div><FieldLabel htmlFor="studio-field-30">文风与情绪基调</FieldLabel><Textarea id="studio-field-30" name="style" defaultValue={novel.style} rows={3} /></div>
      <div><FieldLabel htmlFor="studio-field-31">读者承诺 / 核心卖点</FieldLabel><Textarea id="studio-field-31" name="promise" defaultValue={novel.promise} rows={5} /></div><div><FieldLabel htmlFor="studio-field-32">核心冲突与悬念</FieldLabel><Textarea id="studio-field-32" name="conflict" defaultValue={novel.conflict} rows={5} /></div>
      <div className="lg:col-span-2"><FieldLabel hint="生成时必须遵守" htmlFor="studio-field-33">原创边界与创作禁区</FieldLabel><Textarea id="studio-field-33" name="originalityBoundary" defaultValue={novel.originalityBoundary} rows={4} /></div>
      <div className="lg:col-span-2"><Button type="submit" disabled={update.isPending}><Save />{update.isPending ? "正在保存…" : "保存创作合同"}</Button></div>
    </form>
    {data.brief && <section className="border-t pt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-literary text-xl font-semibold">关联研究学习简报</h2><Link to={`/research/${novel.researchId}`} className="text-sm text-muted-foreground underline-offset-4 hover:underline">返回研究证据</Link></div><div className="mt-4 grid gap-6 md:grid-cols-2"><div><h3 className="text-sm font-medium">采用原则</h3><p className="prose-novel mt-2 text-sm text-muted-foreground">{data.brief.principles}</p></div><div><h3 className="text-sm font-medium">需要避免</h3><p className="prose-novel mt-2 text-sm text-muted-foreground">{data.brief.avoidances}</p></div></div></section>}
  </div>;
}
