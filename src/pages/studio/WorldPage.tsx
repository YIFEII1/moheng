import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router";
import { Check, Edit3, LoaderCircle, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, FieldLabel, PageHeader, StatusBadge } from "@/components/studio/common";
import type { NovelDetail } from "./novel-types";

type Rule = NovelDetail["rules"][number];
export default function WorldPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const invalidate = async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); await utils.system.tasks.invalidate(); };
  const generate = trpc.novel.generateBible.useMutation({ onSuccess: async (result) => { await invalidate(); toast.success(`新增 ${result.ruleCount} 条规则候选和 ${result.characterCount} 个人物候选`); }, onError: (error) => toast.error(error.message) });
  const save = trpc.novel.saveRule.useMutation({ onSuccess: async () => { await invalidate(); setOpen(false); setEditing(null); toast.success("世界规则已保存"); }, onError: (error) => toast.error(error.message) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    save.mutate({ novelId: data.novel.id, id: editing?.id, title: String(form.get("title")), category: String(form.get("category")), content: String(form.get("content")), status: String(form.get("status")) as "candidate" | "confirmed" });
  }
  function confirm(rule: Rule) { save.mutate({ novelId: data.novel.id, id: rule.id, title: rule.title, category: rule.category, content: rule.content, status: "confirmed" }); }
  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="WORLD & RULES" title="把世界写成可检验的规则" description="避免只有氛围没有约束。规则经确认后进入章节上下文，正史审批也可补充新规则。" actions={<><Button variant="outline" disabled={generate.isPending} onClick={() => generate.mutate({ novelId: data.novel.id })}>{generate.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}生成设定候选</Button><Button onClick={() => { setEditing(null); setOpen(true); }}><Plus />新建规则</Button></>} />
    {data.rules.length ? <div className="border-t">{data.rules.map((rule) => <article key={rule.id} className="grid gap-4 border-b py-6 md:grid-cols-[220px_minmax(0,1fr)_auto] md:items-start"><div><div className="flex flex-wrap items-center gap-2"><h2 className="font-literary text-xl font-semibold">{rule.title}</h2><StatusBadge status={rule.status} /></div><p className="mt-2 text-xs text-muted-foreground">{rule.category}</p></div><p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{rule.content}</p><div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => { setEditing(rule); setOpen(true); }}><Edit3 />编辑</Button>{rule.status === "candidate" && <Button size="sm" onClick={() => confirm(rule)}><Check />确认</Button>}</div></article>)}</div> : <EmptyState title="还没有世界规则" description="从历史、地理、势力、能力代价或社会运行方式开始。候选规则需要人工确认。" action={<Button onClick={() => setOpen(true)}>添加第一条规则</Button>} />}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle className="font-literary text-2xl">{editing ? "编辑世界规则" : "新建世界规则"}</DialogTitle></DialogHeader><form key={editing?.id ?? "new"} onSubmit={submit} className="space-y-4"><input type="hidden" name="status" value={editing?.status ?? "confirmed"} /><div><FieldLabel htmlFor="studio-field-62">规则名称</FieldLabel><Input id="studio-field-62" name="title" defaultValue={editing?.title} required /></div><div><FieldLabel htmlFor="studio-field-63">分类</FieldLabel><Input id="studio-field-63" name="category" defaultValue={editing?.category ?? "世界运行"} required /></div><div><FieldLabel htmlFor="studio-field-64">规则内容与例外</FieldLabel><Textarea id="studio-field-64" name="content" defaultValue={editing?.content} required rows={7} /></div><Button className="w-full" disabled={save.isPending}>保存规则</Button></form></DialogContent></Dialog>
  </div>;
}
