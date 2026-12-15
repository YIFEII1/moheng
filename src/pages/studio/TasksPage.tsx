import { useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, Ban } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";

export default function TasksPage() {
  const utils = trpc.useUtils();
  const query = trpc.system.tasks.useQuery(undefined, { refetchInterval: (q) => q.state.data?.some((r) => r.status === "running" || r.status === "queued") ? 5000 : false });
  const cancelTask = trpc.system.cancelTask.useMutation({
    onSuccess: async () => { await utils.system.tasks.invalidate(); await utils.system.dashboard.invalidate(); toast.success("任务已取消"); },
    onError: error => toast.error(error.message),
  });
  const [filter, setFilter] = useState("all");
  const rows = query.data?.filter((run) => filter === "all" || run.status === filter) ?? [];
  return <div className="panel-enter space-y-7">
    <PageHeader eyebrow="PERSISTENT WORKFLOW" title="任务与审批中心" description="每次研究分析、学习简报、设定生成、章节写作、正史提取和视觉 Brief 都有持久化记录。这里展示任务摘要，不展示模型隐藏思维链。" />
    <div className="flex flex-wrap gap-1 border-b pb-3">{[["all", "全部"], ["running", "运行中"], ["queued", "排队中"], ["waiting_approval", "等待审批"], ["failed", "失败"], ["succeeded", "已完成"], ["canceled", "已取消"]].map(([value, label]) => <Button key={value} size="sm" variant={filter === value ? "default" : "ghost"} onClick={() => setFilter(value)}>{label}</Button>)}</div>
    {query.isLoading && <LoadingState label="正在读取任务记录" />}{query.error && <ErrorState error={query.error} retry={() => query.refetch()} />}
    {query.data && (rows.length ? <div className="border-t">{rows.map((run) => <article key={run.id} className="grid gap-4 border-b py-5 md:grid-cols-[minmax(0,1fr)_180px_140px] md:items-start">
      <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-medium">{run.title}</h2><StatusBadge status={run.status} /></div><p className="mt-2 text-sm text-muted-foreground">{run.currentStep} · {run.summary}</p>{run.error && <p className="mt-2 text-sm text-destructive">{run.error}</p>}<div className="mt-3 flex items-center gap-3"><Progress value={run.progress} className="h-1 max-w-72" /><span className="text-xs text-muted-foreground">{run.progress}%</span></div></div>
      <div className="text-xs leading-5 text-muted-foreground">
        {run.type}<br />创建于 {formatDate(run.createdAt)}
        {run.status === "running" && <><br />最近心跳 {run.heartbeatAt ? formatDate(run.heartbeatAt) : "尚未上报"}</>}
      </div>
      <div className="flex flex-wrap items-center gap-3">{run.novelId ? <Link to={run.status === "waiting_approval" && run.type === "canon_extraction" ? `/novels/${run.novelId}/canon` : `/novels/${run.novelId}/overview`} className="inline-flex min-h-11 items-center gap-1 text-sm text-primary">打开项目<ArrowUpRight className="h-4 w-4" /></Link> : run.researchId ? <Link to={`/research/${run.researchId}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-primary">打开研究<ArrowUpRight className="h-4 w-4" /></Link> : null}{(run.status === "running" || run.status === "queued") && <Button size="sm" variant="outline" disabled={cancelTask.isPending} onClick={() => cancelTask.mutate({ runId: run.id })}><Ban className="mr-1 h-3.5 w-3.5" />取消任务</Button>}</div>
    </article>)}</div> : <EmptyState title={query.data.length ? "当前筛选没有任务" : "还没有工作流记录"} description={query.data.length ? "切换状态筛选查看其他任务。" : "运行一次 AI 分析或章节任务后，状态、进度、产物摘要与错误会保存在这里。"} />)}
  </div>;
}
