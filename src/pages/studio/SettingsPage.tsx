import { CheckCircle2, Database, KeyRound, ShieldCheck } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "@/components/studio/common";

export default function SettingsPage() {
  const { user } = useAuth();
  const models = trpc.system.models.useQuery();
  return <div className="panel-enter space-y-8">
    <PageHeader eyebrow="SYSTEM & PROVIDERS" title="系统与模型" description="文本模型通过服务端平台网关调用，密钥不会进入浏览器。图像引擎首版未接入，视觉模块只生成可编辑的生产 Brief。" />
    <div className="grid gap-10 lg:grid-cols-2">
      <section><div className="mb-4 flex items-center gap-2"><KeyRound className="h-4 w-4" /><h2 className="font-literary text-2xl font-semibold">文本模型连接</h2></div>
        {models.isLoading && <LoadingState label="正在读取可用模型" />}{models.error && <ErrorState error={models.error} retry={() => models.refetch()} />}
        {models.data && <div><p className="flex items-center gap-2 border-y py-4 text-sm"><CheckCircle2 className="h-4 w-4 text-primary" />模型网关可用 · 默认模型 {models.data.defaultModelId}</p><div className="hairline-list">{models.data.models.map((model) => <div key={model.id} className="flex items-center justify-between gap-4 py-4"><div><p className="text-sm font-medium">{model.displayName || model.id}</p><p className="text-xs text-muted-foreground">{model.id}{model.contextLength ? ` · 上下文 ${model.contextLength}` : ""}</p></div>{model.id === models.data.defaultModelId && <StatusBadge status="confirmed" />}</div>)}</div></div>}
      </section>
      <section><div className="mb-4 flex items-center gap-2"><Database className="h-4 w-4" /><h2 className="font-literary text-2xl font-semibold">云端工作区</h2></div><dl className="border-t text-sm"><div className="grid grid-cols-[100px_1fr] border-b py-4"><dt className="text-muted-foreground">当前账户</dt><dd>{user?.name || "作者"}</dd></div><div className="grid grid-cols-[100px_1fr] border-b py-4"><dt className="text-muted-foreground">工作区模式</dt><dd>单人云端 · 项目级数据隔离</dd></div><div className="grid grid-cols-[100px_1fr] border-b py-4"><dt className="text-muted-foreground">持久化</dt><dd>业务数据库 + 私有对象存储</dd></div><div className="grid grid-cols-[100px_1fr] border-b py-4"><dt className="text-muted-foreground">部署状态</dt><dd>预览与发布版本共用持久化业务数据</dd></div></dl></section>
    </div>
    <section className="border-t pt-6"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /><h2 className="font-literary text-2xl font-semibold">数据与内容边界</h2></div><div className="mt-4 grid gap-6 text-sm leading-7 text-muted-foreground md:grid-cols-3"><p><strong className="block font-medium text-foreground">研究合规</strong>手动与文件导入要求权利确认；公开采集检查 robots.txt，不绕过登录、付费墙、验证码或其他访问控制。</p><p><strong className="block font-medium text-foreground">作者控制</strong>AI 只能生成研究候选、正文候选、设定候选与正史变更。正式正文和正史需要人工操作。</p><p><strong className="block font-medium text-foreground">使用计费</strong>模型调用、对象存储和发布后的网站运行会根据实际云服务与 API 使用产生计费。</p></div></section>
  </div>;
}
