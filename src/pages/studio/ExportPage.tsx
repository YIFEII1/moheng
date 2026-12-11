import { useState } from "react";
import { useOutletContext } from "react-router";
import { Braces, Download, FileText, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/studio/common";
import { downloadFromUrl } from "@/lib/utils-app";
import type { NovelDetail } from "./novel-types";

export default function ExportPage() {
  const data = useOutletContext<NovelDetail>();
  const [format, setFormat] = useState<"md" | "docx" | "json" | null>(null);
  const exportNovel = trpc.system.exportNovel.useMutation({ onSuccess: (result) => { downloadFromUrl(result.url, result.name); toast.success(`${result.name} 已生成`); setFormat(null); }, onError: (error) => { toast.error(error.message); setFormat(null); } });
  function run(value: "md" | "docx" | "json") { setFormat(value); exportNovel.mutate({ novelId: data.novel.id, format: value }); }
  const approved = data.chapters.filter((c) => c.status === "approved");
  return <div className="panel-enter space-y-8">
    <PageHeader eyebrow="DELIVERY & BACKUP" title="把作品和创作过程一起带走" description="导出在服务端生成并保存到私有对象存储，再提供限时下载地址。正文文件只收录已审批章节，避免把候选草稿混入正式作品。" />
    <section className="grid grid-cols-3 divide-x border-y text-center"><div className="py-5"><div className="font-literary text-3xl">{approved.length}</div><div className="text-xs text-muted-foreground">正式章节</div></div><div className="py-5"><div className="font-literary text-3xl">{data.facts.length}</div><div className="text-xs text-muted-foreground">正史事实</div></div><div className="py-5"><div className="font-literary text-3xl">{data.visuals.filter((v) => v.status === "approved").length}</div><div className="text-xs text-muted-foreground">正式视觉资产</div></div></section>
    <div className="grid gap-px border bg-border md:grid-cols-3">
      <ExportOption title="小说 Markdown" description="创作定位、人物档案与已审批正文，适合继续编辑和版本管理。" icon={<FileText />} onClick={() => run("md")} loading={format === "md"} />
      <ExportOption title="小说 DOCX" description="标题层级、人物档案与正式正文，适合交付、审阅和打印。" icon={<Download />} onClick={() => run("docx")} loading={format === "docx"} />
      <ExportOption title="项目备份 JSON" description="包含设定、章节版本当前状态、正史、审批记录和视觉元数据，不含密钥或图片二进制。" icon={<Braces />} onClick={() => run("json")} loading={format === "json"} />
    </div>
    {!approved.length && <EmptyState title="还没有正式正文可交付" description="你仍可导出项目备份。小说 Markdown 与 DOCX 会明确标记“尚未审批任何正式章节”。" />}
    <p className="border-t pt-5 text-xs leading-5 text-muted-foreground">下载地址约 10 分钟内有效；过期后重新导出即可。首版备份不包含对象存储中的原始导入文件与图片二进制。</p>
  </div>;
}

function ExportOption({ title, description, icon, onClick, loading }: { title: string; description: string; icon: React.ReactNode; onClick: () => void; loading: boolean }) {
  return <div className="flex min-h-64 flex-col bg-background p-6"><div className="text-muted-foreground">{icon}</div><h2 className="mt-5 font-literary text-xl font-semibold">{title}</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p><Button variant="outline" className="mt-auto w-full" onClick={onClick} disabled={loading}>{loading ? <LoaderCircle className="animate-spin" /> : <Download />}{loading ? "正在生成…" : "生成并下载"}</Button></div>;
}
