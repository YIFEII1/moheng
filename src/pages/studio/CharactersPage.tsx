import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router";
import { Check, Edit3, LoaderCircle, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, FieldLabel, PageHeader, StatusBadge } from "@/components/studio/common";
import type { NovelCharacter, NovelDetail } from "./novel-types";

export default function CharactersPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState<NovelCharacter | null>(null);
  const [open, setOpen] = useState(false);
  const invalidate = async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); await utils.system.tasks.invalidate(); await utils.system.dashboard.invalidate(); };
  const generate = trpc.novel.generateBible.useMutation({ onSuccess: async (result) => { await invalidate(); toast.success(`已生成 ${result.characterCount} 个人物候选和 ${result.ruleCount} 条世界规则候选`); }, onError: (error) => toast.error(error.message) });
  const save = trpc.novel.saveCharacter.useMutation({ onSuccess: async () => { await invalidate(); setOpen(false); setEditing(null); toast.success("人物档案已保存"); }, onError: (error) => toast.error(error.message) });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    save.mutate({ novelId: data.novel.id, id: editing?.id,
      name: String(form.get("name")), role: String(form.get("role")), goal: String(form.get("goal")), fear: String(form.get("fear")), secret: String(form.get("secret")),
      personality: String(form.get("personality")), appearance: String(form.get("appearance")), knowledge: String(form.get("knowledge")), state: String(form.get("state")),
      status: String(form.get("status")) as "candidate" | "confirmed" });
  }
  function confirm(person: NovelCharacter) {
    save.mutate({ novelId: data.novel.id, id: person.id, name: person.name, role: person.role, goal: person.goal, fear: person.fear, secret: person.secret, personality: person.personality, appearance: person.appearance, knowledge: person.knowledge, state: person.state, status: "confirmed" });
  }
  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="CHARACTER & KNOWLEDGE" title="人物不是一张静态名片" description="目标、恐惧、性格和外貌构成人物稳定设定；动态状态与角色认知以已批准章节的正史事实为准。AI 新人物先进入候选，不会直接成为正式设定。" actions={<><Button variant="outline" onClick={() => generate.mutate({ novelId: data.novel.id })} disabled={generate.isPending}>{generate.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}生成设定候选</Button><Button onClick={() => { setEditing(null); setOpen(true); }}><Plus />新建人物</Button></>} />
    {data.people.length ? <div className="grid gap-px border bg-border md:grid-cols-2 xl:grid-cols-3">{data.people.map((person) => <article key={person.id} className="flex min-h-72 flex-col bg-background p-5">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-literary text-2xl font-semibold">{person.name}</h2><p className="mt-1 text-sm text-muted-foreground">{person.role}</p></div><StatusBadge status={person.status} /></div>
      <p className="mt-4 line-clamp-3 text-sm leading-6"><span className="text-muted-foreground">行动目标：</span>{person.goal || "待补充"}</p><p className="mt-2 line-clamp-2 text-sm leading-6"><span className="text-muted-foreground">核心秘密：</span>{person.secret || "待补充"}</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-5"><Button size="sm" variant="outline" onClick={() => { setEditing(person); setOpen(true); }}><Edit3 />编辑档案</Button>{person.status === "candidate" && <Button size="sm" onClick={() => confirm(person)} disabled={save.isPending}><Check />确认为设定</Button>}</div>
    </article>)}</div> : <EmptyState title="先建立主要人物" description="可以手动创建，也可以根据当前创作定位生成人物与世界规则候选。" action={<Button onClick={() => setOpen(true)}><Plus />创建人物</Button>} />}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle className="font-literary text-2xl">{editing ? `编辑 ${editing.name}` : "新建人物"}</DialogTitle><DialogDescription>这里维护人物稳定设定与作者备注。正式动态状态和角色已知信息来自已批准章节的正史事实；作者秘密不代表角色知情。</DialogDescription></DialogHeader>
      <form key={editing?.id ?? "new"} onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <input type="hidden" name="status" value={editing?.status ?? "confirmed"} />
        <div><FieldLabel htmlFor="studio-field-9">姓名</FieldLabel><Input id="studio-field-9" name="name" defaultValue={editing?.name} required /></div><div><FieldLabel htmlFor="studio-field-10">叙事定位</FieldLabel><Input id="studio-field-10" name="role" defaultValue={editing?.role} required placeholder="主角 / 对手 / 导师" /></div>
        <div><FieldLabel htmlFor="studio-field-11">外在目标</FieldLabel><Textarea id="studio-field-11" name="goal" defaultValue={editing?.goal} rows={3} /></div><div><FieldLabel htmlFor="studio-field-12">恐惧与内在需求</FieldLabel><Textarea id="studio-field-12" name="fear" defaultValue={editing?.fear} rows={3} /></div>
        <div><FieldLabel htmlFor="studio-field-13">秘密</FieldLabel><Textarea id="studio-field-13" name="secret" defaultValue={editing?.secret} rows={3} /></div><div><FieldLabel htmlFor="studio-field-14">性格与行为模式</FieldLabel><Textarea id="studio-field-14" name="personality" defaultValue={editing?.personality} rows={3} /></div>
        <div className="md:col-span-2"><FieldLabel hint="脸型、五官、发型、标志物、服装轮廓" htmlFor="studio-field-15">人物外貌卡</FieldLabel><Textarea id="studio-field-15" name="appearance" defaultValue={editing?.appearance} rows={5} placeholder="固定辨识特征与可变服装分开描述，为后续插图 Brief 提供约束。" /></div>
        <div><FieldLabel hint="作者补充备注；不直接作为角色已知信息" htmlFor="studio-field-16">知识备注</FieldLabel><Textarea id="studio-field-16" name="knowledge" defaultValue={editing?.knowledge} rows={5} /></div><div><FieldLabel hint="作者补充备注；正式状态以已批准章节正史为准" htmlFor="studio-field-17">状态备注</FieldLabel><Textarea id="studio-field-17" name="state" defaultValue={editing?.state} rows={5} /></div>
        <div className="md:col-span-2"><Button className="w-full" disabled={save.isPending}>{save.isPending ? "正在保存…" : "保存人物档案"}</Button></div>
      </form>
    </DialogContent></Dialog>
  </div>;
}
