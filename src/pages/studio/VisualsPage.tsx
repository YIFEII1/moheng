import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router";
import { Check, FileImage, LoaderCircle, Plus, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, FieldLabel, PageHeader, StatusBadge } from "@/components/studio/common";
import { fileToBase64 } from "@/lib/utils-app";
import type { NovelDetail, VisualAsset } from "./novel-types";

const kindNames = { character: "人物", location: "地点", scene: "场景", prop: "道具" } as const;

function AssetImage({ asset }: { asset: VisualAsset }) {
  const query = trpc.visual.imageUrl.useQuery({ id: asset.id }, { enabled: !!asset.fileKey, staleTime: 5 * 60 * 1000 });
  if (!asset.fileKey) return null;
  if (query.isLoading) return <div className="flex h-56 items-center justify-center border bg-secondary text-sm text-muted-foreground"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />读取私有图片</div>;
  if (query.error) return <p className="border p-4 text-sm text-destructive">图片读取失败：{query.error.message}</p>;
  return query.data ? <a href={query.data.url} target="_blank" rel="noreferrer"><img src={query.data.url} alt={asset.title} className="max-h-[560px] w-full border object-contain" /></a> : null;
}

export default function VisualsPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<VisualAsset | null>(null);
  const [chapterId, setChapterId] = useState<string>(String(data.chapters[0]?.id ?? ""));
  const [kind, setKind] = useState<"character" | "location" | "scene" | "prop">("scene");
  const [formKind, setFormKind] = useState<"character" | "location" | "scene" | "prop">("scene");
  const [formChapter, setFormChapter] = useState("none");
  const [formCharacter, setFormCharacter] = useState("none");
  const invalidate = async () => { await utils.novel.detail.invalidate({ id: data.novel.id }); await utils.system.tasks.invalidate(); };
  const generate = trpc.visual.generateBrief.useMutation({ onSuccess: async () => { await invalidate(); toast.success("插图 Brief 与提示词已保存，未调用生图"); }, onError: (error) => toast.error(error.message) });
  const save = trpc.visual.save.useMutation({ onSuccess: async () => { await invalidate(); setOpen(false); setEditing(null); toast.success("视觉档案已保存"); }, onError: (error) => toast.error(error.message) });
  const upload = trpc.visual.uploadImage.useMutation({ onSuccess: async () => { await invalidate(); toast.success("候选图片已绑定，可审核为正式资产"); }, onError: (error) => toast.error(error.message) });
  const approve = trpc.visual.approve.useMutation({ onSuccess: async () => { await invalidate(); toast.success("已确认为正式视觉资产"); }, onError: (error) => toast.error(error.message) });

  function openEditor(asset: VisualAsset | null) {
    setEditing(asset); setFormKind(asset?.kind ?? "scene"); setFormChapter(asset?.chapterId ? String(asset.chapterId) : "none"); setFormCharacter(asset?.characterId ? String(asset.characterId) : "none"); setOpen(true);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    save.mutate({ novelId: data.novel.id, id: editing?.id, chapterId: formChapter === "none" ? null : Number(formChapter), characterId: formCharacter === "none" ? null : Number(formCharacter), kind: formKind,
      title: String(form.get("title")), description: String(form.get("description")), appearanceVersion: String(form.get("appearanceVersion")), outfit: String(form.get("outfit")), composition: String(form.get("composition")), lighting: String(form.get("lighting")), prompt: String(form.get("prompt")), negativePrompt: String(form.get("negativePrompt")) });
  }
  async function uploadImage(assetId: number, file?: File) {
    if (!file) return;
    if (file.size > 8_000_000) return toast.error("图片需小于 8 MB");
    upload.mutate({ assetId, name: file.name, contentType: file.type, contentBase64: await fileToBase64(file) });
  }
  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="VISUAL DIRECTION" title="先把生图所需的细节做好" description="首版不实际调用生图。你可以完善人物外貌卡、服装版本、场景构图、提示词与负面约束，再上传外部候选图，审核后绑定正式资产。" actions={<Button onClick={() => openEditor(null)}><Plus />新建视觉 Brief</Button>} />
    <section className="flex flex-col gap-4 border-y py-5 lg:flex-row lg:items-end"><div><FieldLabel>选择章节 / 场景来源</FieldLabel><Select value={chapterId} onValueChange={setChapterId}><SelectTrigger className="lg:w-72"><SelectValue placeholder="选择章节" /></SelectTrigger><SelectContent>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 · {c.title}</SelectItem>)}</SelectContent></Select></div><div><FieldLabel>资产类型</FieldLabel><Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}><SelectTrigger className="lg:w-40"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(kindNames).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div><Button variant="outline" disabled={!chapterId || generate.isPending} onClick={() => generate.mutate({ novelId: data.novel.id, chapterId: Number(chapterId), kind })}>{generate.isPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}生成 Brief 与提示词</Button><span className="text-xs text-muted-foreground">不会生成或收费调用图片</span></section>
    {data.visuals.length ? <div className="space-y-8">{data.visuals.map((asset) => <article key={asset.id} className="grid gap-6 border-t pt-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div><div className="flex flex-wrap items-center gap-2"><StatusBadge status={asset.status} /><span className="text-xs text-muted-foreground">{kindNames[asset.kind]} · {asset.appearanceVersion}</span></div><h2 className="mt-3 font-literary text-2xl font-semibold">{asset.title}</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{asset.description}</p>
        <div className="mt-5 grid gap-4 text-sm md:grid-cols-2"><div><h3 className="font-medium">服装与版本</h3><p className="mt-1 text-muted-foreground">{asset.outfit || "未指定"}</p></div><div><h3 className="font-medium">构图与光线</h3><p className="mt-1 text-muted-foreground">{[asset.composition, asset.lighting].filter(Boolean).join("；") || "待完善"}</p></div></div>
        <details className="mt-5 border-t pt-3"><summary className="min-h-11 cursor-pointer text-sm font-medium">查看提示词与负面约束</summary><div className="grid gap-4 pt-3 md:grid-cols-2"><div><FieldLabel htmlFor="studio-field-52">Prompt</FieldLabel><Textarea id="studio-field-52" readOnly value={asset.prompt} rows={7} /></div><div><FieldLabel htmlFor="studio-field-53">Negative Prompt</FieldLabel><Textarea id="studio-field-53" readOnly value={asset.negativePrompt} rows={7} /></div></div></details>
        <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => openEditor(asset)}>编辑 Brief</Button><label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent"><Upload className="h-4 w-4" />{asset.fileKey ? "替换候选图" : "上传候选图"}<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,image/gif" disabled={upload.isPending} onChange={(e) => uploadImage(asset.id, e.target.files?.[0])} /></label>{asset.status !== "approved" && <Button size="sm" disabled={!asset.fileKey || approve.isPending} onClick={() => approve.mutate({ id: asset.id })}><Check />确认为正式资产</Button>}</div>
      </div><div>{asset.fileKey ? <AssetImage asset={asset} /> : <div className="flex h-56 flex-col items-center justify-center border border-dashed p-5 text-center"><FileImage className="mb-3 h-6 w-6 text-muted-foreground" /><p className="text-sm text-muted-foreground">尚未绑定图片</p><p className="mt-1 text-xs text-muted-foreground">这不是生图占位结果；请上传你审核过的外部候选图。</p></div>}</div>
    </article>)}</div> : <EmptyState title="先建立一份视觉 Brief" description="选择章节后由 AI 提取场景与构图，或手动创建人物、地点、道具档案。所有内容都可编辑和追溯。" action={<Button onClick={() => openEditor(null)}>新建 Brief</Button>} />}

    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle className="font-literary text-2xl">{editing ? "编辑视觉 Brief" : "新建视觉 Brief"}</DialogTitle><DialogDescription>详细描述会作为以后接入生图引擎时的版本化输入。</DialogDescription></DialogHeader><form key={editing?.id ?? "new"} onSubmit={submit} className="grid gap-4 md:grid-cols-2">
      <div><FieldLabel htmlFor="studio-field-54">标题</FieldLabel><Input id="studio-field-54" name="title" defaultValue={editing?.title} required minLength={2} /></div><div><FieldLabel>类型</FieldLabel><Select value={formKind} onValueChange={(v) => setFormKind(v as typeof formKind)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(kindNames).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
      <div><FieldLabel>绑定章节</FieldLabel><Select value={formChapter} onValueChange={setFormChapter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">不绑定</SelectItem>{data.chapters.map((c) => <SelectItem key={c.id} value={String(c.id)}>第 {c.number} 章 {c.title}</SelectItem>)}</SelectContent></Select></div><div><FieldLabel>绑定人物</FieldLabel><Select value={formCharacter} onValueChange={setFormCharacter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">不绑定</SelectItem>{data.people.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}</SelectContent></Select></div>
      <div><FieldLabel htmlFor="studio-field-55">外貌版本</FieldLabel><Input id="studio-field-55" name="appearanceVersion" defaultValue={editing?.appearanceVersion ?? "基础版本"} /></div><div><FieldLabel htmlFor="studio-field-56">服装版本</FieldLabel><Input id="studio-field-56" name="outfit" defaultValue={editing?.outfit} placeholder="成年 / 日常 / 战斗 / 伪装" /></div>
      <div className="md:col-span-2"><FieldLabel htmlFor="studio-field-57">人物、空间与场景描述</FieldLabel><Textarea id="studio-field-57" name="description" defaultValue={editing?.description} rows={5} /></div><div><FieldLabel htmlFor="studio-field-58">构图、机位与站位</FieldLabel><Textarea id="studio-field-58" name="composition" defaultValue={editing?.composition} rows={4} /></div><div><FieldLabel htmlFor="studio-field-59">光线、色调与气氛</FieldLabel><Textarea id="studio-field-59" name="lighting" defaultValue={editing?.lighting} rows={4} /></div><div><FieldLabel htmlFor="studio-field-60">生成 Prompt</FieldLabel><Textarea id="studio-field-60" name="prompt" defaultValue={editing?.prompt} rows={7} /></div><div><FieldLabel htmlFor="studio-field-61">负面约束</FieldLabel><Textarea id="studio-field-61" name="negativePrompt" defaultValue={editing?.negativePrompt} rows={7} placeholder="不可改变核心辨识特征，不增加未设定人物…" /></div><div className="md:col-span-2"><Button className="w-full" disabled={save.isPending}>保存视觉 Brief</Button></div>
    </form></DialogContent></Dialog>
  </div>;
}
