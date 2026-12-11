import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import { Check, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, StatusBadge } from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";
import type { NovelDetail } from "./novel-types";

const kindNames: Record<string, string> = { fact: "事实", character_state: "人物状态", knowledge: "人物知识", event: "剧情事件", foreshadowing: "伏笔", world_rule: "世界规则" };

export default function CanonPage() {
  const data = useOutletContext<NovelDetail>();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"pending" | "history" | "facts">("pending");
  const review = trpc.chapter.reviewCanon.useMutation({ onSuccess: async (_, input) => { await utils.novel.detail.invalidate({ id: data.novel.id }); await utils.system.dashboard.invalidate(); toast.success(input.decision === "approved" ? "变更已提交正史，相关人物状态与事件已同步" : "变更已拒绝，正式正文与正史未采用该内容"); }, onError: (error) => toast.error(error.message) });
  const pending = data.changes.filter((c) => c.status === "pending");
  const history = data.changes.filter((c) => c.status !== "pending");
  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="CANON COMMIT" title="正史审批与长期记忆" description="审批通过才会写入正史；人物状态和知识变化会同步追加，事件进入剧情记录。正文版本不一致时，旧变更不能被误提交。" />
    <div className="flex gap-1 border-b">{(["pending", "history", "facts"] as const).map((value) => <button key={value} onClick={() => setTab(value)} className={`min-h-11 border-b-2 px-4 text-sm ${tab === value ? "border-primary font-medium" : "border-transparent text-muted-foreground"}`}>{value === "pending" ? `待审批 ${pending.length}` : value === "history" ? "审批记录" : `正史事实 ${data.facts.length}`}</button>)}</div>
    {tab === "pending" && (pending.length ? <div className="space-y-5">{pending.map((change) => {
      const chapter = data.chapters.find((c) => c.id === change.chapterId);
      const stale = chapter?.version !== change.baseVersion;
      return <article key={change.id} className="border-y py-6">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={change.risk} /><span className="text-xs font-medium text-muted-foreground">{kindNames[change.kind]}</span><span className="text-xs text-muted-foreground">第 {chapter?.number ?? "—"} 章 · 基于版本 {change.baseVersion}</span>{stale && <StatusBadge status="failed" />}</div>
        <h2 className="mt-3 font-literary text-2xl font-semibold">{change.title}</h2><p className="mt-3 max-w-[75ch] whitespace-pre-wrap text-sm leading-7">{change.content}</p>
        {change.risk === "high" && <p className="mt-4 flex items-start gap-2 text-sm text-destructive"><ShieldAlert className="mt-1 h-4 w-4 shrink-0" />高风险变更：可能改变核心秘密、人物命运或世界硬规则，请对照正文后决定。</p>}
        {stale && <p className="mt-4 text-sm text-destructive">正文已更新到版本 {chapter?.version}，请拒绝此旧记录并重新提取。</p>}
        <div className="mt-5 flex flex-wrap gap-2"><Button onClick={() => review.mutate({ id: change.id, decision: "approved" })} disabled={review.isPending || stale}><Check />批准并写入正史</Button><Button variant="outline" onClick={() => review.mutate({ id: change.id, decision: "rejected" })} disabled={review.isPending}><X />拒绝变更</Button><Link to={`/novels/${data.novel.id}/chapters?chapter=${change.chapterId}`}><Button variant="ghost">对照正文</Button></Link></div>
      </article>;
    })}</div> : <EmptyState title="没有待审批的正史变更" description="在正文工作台提交章节审查后，AI 提取的事实、状态、知识、事件与规则变更会在这里等待你决定。" action={<Link to={`/novels/${data.novel.id}/chapters`}><Button>返回正文工作台</Button></Link>} />)}
    {tab === "history" && (history.length ? <div className="border-t">{history.map((change) => <div key={change.id} className="grid gap-3 border-b py-4 md:grid-cols-[140px_minmax(0,1fr)_180px]"><StatusBadge status={change.status} /><div><p className="font-medium">{change.title}</p><p className="mt-1 text-sm text-muted-foreground">{change.content}</p></div><p className="text-xs text-muted-foreground">{formatDate(change.reviewedAt)}<br />{kindNames[change.kind]} · {change.risk}风险</p></div>)}</div> : <EmptyState title="还没有审批记录" description="每次批准或拒绝都会保留时间、类型、风险与正文版本。" />)}
    {tab === "facts" && (data.facts.length ? <div className="border-t">{data.facts.map((fact) => { const chapter = data.chapters.find((c) => c.id === fact.chapterId); return <article key={fact.id} className="border-b py-5"><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{kindNames[fact.kind] ?? fact.kind}</span><span>·</span><span>来源：第 {chapter?.number ?? fact.chapterId} 章</span><span>·</span><span>{formatDate(fact.createdAt)}</span></div><h3 className="mt-2 font-literary text-xl font-semibold">{fact.title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{fact.content}</p></article>; })}</div> : <EmptyState title="正史库还是空的" description="首批章节变更审批通过后，这里会成为后续写作的权威事实来源。" />)}
  </div>;
}
