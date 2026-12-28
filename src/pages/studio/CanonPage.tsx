import { useState, type FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { Check, Plus, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, FieldLabel, PageHeader, StatusBadge } from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";
import type { NovelDetail } from "./novel-types";

const kindNames: Record<string, string> = { fact: "事实", character_state: "人物状态", knowledge: "人物知识", event: "剧情事件", foreshadowing: "伏笔", world_rule: "世界规则" };
const authorEntryKinds = ["fact", "character_state", "knowledge", "event", "foreshadowing", "world_rule"] as const;

export default function CanonPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"pending" | "history" | "facts">("pending");
  const [entryOpen, setEntryOpen] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [targetFactId, setTargetFactId] = useState("");
  const [entryKind, setEntryKind] = useState<(typeof authorEntryKinds)[number]>("fact");
  const [characterId, setCharacterId] = useState("none");
  const review = trpc.chapter.reviewCanon.useMutation({ onSuccess: async (_, input) => { await utils.novel.detail.invalidate({ id: data.novel.id }); await utils.system.dashboard.invalidate(); toast.success(input.decision === "approved" ? "变更已提交正史" : "变更已拒绝，正式正史未改变"); }, onError: (error) => toast.error(error.message) });
  const createEntry = trpc.chapter.createCanonEntry.useMutation({ onSuccess: async (result) => { await utils.novel.detail.invalidate({ id: data.novel.id }); setEntryOpen(false); setEntryKind("fact"); setCharacterId("none"); toast.success(`已创建待审批候选 #${result.id}；批准前不会进入正式正史`); }, onError: (error) => toast.error(error.message) });
  const createRevision = trpc.chapter.createCanonRevision.useMutation({ onSuccess: async (result) => { await utils.novel.detail.invalidate({ id: data.novel.id }); setRevisionOpen(false); setTargetFactId(""); toast.success(`已创建修订候选 #${result.id}（目标版本 ${result.revision}）；批准前旧事实保持有效`); }, onError: (error) => toast.error(error.message) });
  const pending = data.changes.filter((c) => c.status === "pending");
  const history = data.changes.filter((c) => c.status !== "pending");
  const confirmedPeople = data.people.filter((person) => person.status === "confirmed");

  function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    createEntry.mutate({
      novelId: data.novel.id,
      title: String(form.get("title") ?? ""),
      content: String(form.get("content") ?? ""),
      kind: entryKind,
      validFrom: Number(form.get("validFrom")),
      characterId: entryKind === "character_state" || entryKind === "knowledge" ? Number(characterId) : null,
    });
  }

  function submitRevision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    createRevision.mutate({
      novelId: data.novel.id,
      targetFactId: Number(targetFactId),
      title: String(form.get("title") ?? ""),
      content: String(form.get("content") ?? ""),
      revisionReason: String(form.get("revisionReason") ?? ""),
    });
  }

  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="CANON COMMIT" title="正史审批与长期记忆" description="AI 提取与作者补充都先形成候选；只有作者批准后才会写入正史。作者新增必须指定故事生效章节，不能用当前章节或系统时间代替。" actions={<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { setRevisionOpen(value => !value); setEntryOpen(false); setTab("facts"); }}><Plus />修订正式事实</Button><Button onClick={() => { setEntryOpen(value => !value); setRevisionOpen(false); setTab("pending"); }}><Plus />作者新增事实</Button></div>} />
    {entryOpen && <section className="rounded-xl border p-5">
      <div className="mb-4"><h2 className="font-literary text-xl font-semibold">新增作者正史候选</h2><p className="mt-1 text-sm text-muted-foreground">提交后进入待审批列表；此操作不会直接修改正式正史或递增 Canon 版本。作者来源事实的写作上下文接入将在 002E-5 完成，在此之前请勿将已批准作者事实视为已自动注入 AI 写作上下文。</p></div>
      <form onSubmit={submitEntry} className="grid gap-4 md:grid-cols-2">
        <div><FieldLabel htmlFor="canon-entry-title">事实标题</FieldLabel><Input id="canon-entry-title" name="title" required maxLength={255} /></div>
        <div><FieldLabel htmlFor="canon-entry-kind">事实类型</FieldLabel><select id="canon-entry-kind" value={entryKind} onChange={event => { setEntryKind(event.target.value as typeof entryKind); setCharacterId("none"); }} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
          {authorEntryKinds.map(kind => <option key={kind} value={kind}>{kindNames[kind]}</option>)}
        </select></div>
        <div><FieldLabel htmlFor="canon-entry-valid-from">生效章节</FieldLabel><Input id="canon-entry-valid-from" name="validFrom" type="number" min={1} step={1} required placeholder="明确填写正整数章节号" /></div>
        {(entryKind === "character_state" || entryKind === "knowledge") && <div><FieldLabel htmlFor="canon-entry-character">关联人物（仅已确认人物）</FieldLabel><select id="canon-entry-character" value={characterId} onChange={event => setCharacterId(event.target.value)} required className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="none">请选择人物</option>{confirmedPeople.map(person => <option key={person.id} value={person.id}>{person.name}（#{person.id}）</option>)}</select></div>}
        <div className="md:col-span-2"><FieldLabel htmlFor="canon-entry-content">事实内容</FieldLabel><Textarea id="canon-entry-content" name="content" required minLength={1} maxLength={10000} rows={5} placeholder="描述可被后续章节引用的明确事实、状态、知识或规则。" /></div>
        <div className="flex flex-wrap gap-2 md:col-span-2"><Button type="submit" disabled={createEntry.isPending || ((entryKind === "character_state" || entryKind === "knowledge") && characterId === "none")}>{createEntry.isPending ? "正在提交…" : "提交为待审批候选"}</Button><Button type="button" variant="outline" onClick={() => setEntryOpen(false)}>取消</Button></div>
      </form>
    </section>}
    {revisionOpen && <section className="rounded-xl border p-5">
      <div className="mb-4"><h2 className="font-literary text-xl font-semibold">修订已发布正史</h2><p className="mt-1 text-sm text-muted-foreground">只能选择尚未被替代的正式事实。类型、人物绑定、factKey、版本号和生效章节均由系统继承；新版本经你批准后才会替代旧事实。</p></div>
      <form onSubmit={submitRevision} className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><FieldLabel htmlFor="canon-revision-target">修订目标</FieldLabel><select id="canon-revision-target" value={targetFactId} onChange={event => setTargetFactId(event.target.value)} required className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="">请选择当前正式事实</option>{data.facts.filter(fact => fact.validUntil == null && !data.facts.some(other => other.supersedesFactId === fact.id)).map(fact => <option key={fact.id} value={fact.id}>{fact.title} · {kindNames[fact.kind] ?? fact.kind} · 第 {fact.validFrom ?? "—"} 章起 · #{fact.id}</option>)}</select></div>
        <div><FieldLabel htmlFor="canon-revision-title">修订后标题</FieldLabel><Input id="canon-revision-title" name="title" required maxLength={255} /></div>
        <div className="md:col-span-2"><FieldLabel htmlFor="canon-revision-content">修订后事实内容</FieldLabel><Textarea id="canon-revision-content" name="content" required minLength={1} maxLength={10000} rows={5} /></div>
        <div className="md:col-span-2"><FieldLabel htmlFor="canon-revision-reason">修订原因（必填）</FieldLabel><Textarea id="canon-revision-reason" name="revisionReason" required minLength={1} maxLength={2000} rows={3} placeholder="说明原事实哪里有误、为什么需要修订，以及本次修改的依据。" /></div>
        <div className="flex flex-wrap gap-2 md:col-span-2"><Button type="submit" disabled={createRevision.isPending || !targetFactId}>{createRevision.isPending ? "正在提交…" : "提交为待审批修订"}</Button><Button type="button" variant="outline" onClick={() => setRevisionOpen(false)}>取消</Button></div>
      </form>
    </section>}
    <div className="flex gap-1 border-b">{(["pending", "history", "facts"] as const).map((value) => <button key={value} onClick={() => setTab(value)} className={`min-h-11 border-b-2 px-4 text-sm ${tab === value ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>{value === "pending" ? `待审批 ${pending.length}` : value === "history" ? "审批记录" : `正史事实 ${data.facts.length}`}</button>)}</div>
    {tab === "pending" && (pending.length ? <div className="space-y-5">{pending.map((change) => {
      const chapter = data.chapters.find((c) => c.id === change.chapterId);
      const isAuthorSource = change.sourceType === "author_entry" || change.sourceType === "author_revision";
      const stale = isAuthorSource
        ? change.baseCanonVersion !== data.novel.canonVersion
        : chapter?.version !== change.baseVersion;
      return <article key={change.id} className="border-y py-6">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={change.risk} /><span className="text-xs font-medium text-muted-foreground">{kindNames[change.kind]}</span><span className="text-xs text-muted-foreground">{isAuthorSource ? `作者来源 · 生效于第 ${change.validFrom} 章 · Canon v${change.baseCanonVersion}` : `第 ${chapter?.number ?? "—"} 章 · 正文 v${change.baseVersion}`}</span>{stale && <StatusBadge status="failed" />}</div>
        <h2 className="mt-3 font-literary text-2xl font-semibold">{change.title}</h2><p className="mt-3 max-w-[75ch] whitespace-pre-wrap text-sm leading-7">{change.content}</p>
        {change.revisionReason && <p className="mt-2 text-sm text-muted-foreground">修订原因：{change.revisionReason}</p>}
        {change.risk === "high" && <p className="mt-4 flex items-start gap-2 text-sm text-destructive"><ShieldAlert className="mt-1 h-4 w-4 shrink-0" />高风险变更：可能改变核心秘密、人物命运或世界硬规则，请审慎确认。</p>}
        {stale && <p className="mt-4 text-sm text-destructive">{isAuthorSource ? `作品正史已更新至 v${data.novel.canonVersion}，该候选基于 v${change.baseCanonVersion}；请拒绝旧候选并重新提交。` : `正文已更新到版本 ${chapter?.version}，请拒绝此旧记录并重新提取。`}</p>}
        <div className="mt-5 flex flex-wrap gap-2"><Button onClick={() => review.mutate({ id: change.id, decision: "approved" })} disabled={review.isPending || stale}><Check />批准并写入正史</Button><Button variant="outline" onClick={() => review.mutate({ id: change.id, decision: "rejected" })} disabled={review.isPending}><X />拒绝变更</Button>{!isAuthorSource && <Link to={`/novels/${data.novel.id}/chapters?chapter=${change.chapterId}`}><Button variant="ghost">对照正文</Button></Link>}</div>
      </article>;
    })}</div> : <EmptyState title="没有待审批的正史变更" description="章节审查提取的事实和作者手工补充的候选都会在这里等待你决定。" action={<Link to={`/novels/${data.novel.id}/chapters`}><Button>返回正文工作台</Button></Link>} />)}
    {tab === "history" && (history.length ? <div className="border-t">{history.map((change) => <div key={change.id} className="grid gap-3 border-b py-4 md:grid-cols-[140px_minmax(0,1fr)_180px]"><StatusBadge status={change.status} /><div><p className="font-medium">{change.title}</p><p className="mt-1 text-sm text-muted-foreground">{change.content}</p></div><p className="text-xs text-muted-foreground">{formatDate(change.reviewedAt)}<br />{kindNames[change.kind]} · {change.risk}风险</p></div>)}</div> : <EmptyState title="还没有审批记录" description="每次批准或拒绝都会保留时间、类型、风险与来源。" />)}
    {tab === "facts" && (data.facts.length ? <div className="border-t">{data.facts.map((fact) => { const chapter = data.chapters.find((c) => c.id === fact.chapterId); return <article key={fact.id} className="border-b py-5"><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{kindNames[fact.kind] ?? fact.kind}</span><span>·</span><span>来源：{fact.sourceType === "author_entry" ? "作者新增" : fact.sourceType === "author_revision" ? "作者修订" : `第 ${chapter?.number ?? "—"} 章`}</span><span>·</span><span>生效于第 {fact.validFrom ?? "—"} 章</span><span>·</span><span>版本 r{fact.revision ?? "—"}</span><span>·</span><span>{formatDate(fact.createdAt)}</span></div><h3 className="mt-2 font-literary text-xl font-semibold">{fact.title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{fact.content}</p>{fact.revisionReason && <p className="mt-2 text-sm text-muted-foreground">修订原因：{fact.revisionReason}</p>}</article>; })}</div> : <EmptyState title="正史库还是空的" description="作者新增或章节候选审批通过后，这里会展示权威事实。" />)}
  </div>;
}
