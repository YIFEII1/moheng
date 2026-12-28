import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, FileImage, FileVideo, FileArchive, FileText, Save, Upload, ScanSearch } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, FieldLabel, LoadingState, PageHeader, StatusBadge } from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";

const sourceLabels: Record<string, string> = {
  comic_image: "漫画图片", comic_pdf: "漫画 PDF", comic_archive: "漫画压缩包", video: "视频参考",
};
const sourceIcons: Record<string, typeof FileImage> = {
  comic_image: FileImage, comic_pdf: FileText, comic_archive: FileArchive, video: FileVideo,
};
function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AnimeProjectPage() {
  const id = Number(useParams().id);
  const utils = trpc.useUtils();
  const query = trpc.anime.getProject.useQuery({ id }, { enabled: Number.isSafeInteger(id) && id > 0 });
  const sources = trpc.anime.listSources.useQuery({ id }, { enabled: Number.isSafeInteger(id) && id > 0 });
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analyzingSourceId, setAnalyzingSourceId] = useState<number | null>(null);
  const [rightsStatus, setRightsStatus] = useState("unknown");
  const [rightsNote, setRightsNote] = useState("");
  const update = trpc.anime.updateProject.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.anime.getProject.invalidate({ id }), utils.anime.listProjects.invalidate()]);
      setEditing(false);
      toast.success("制作规格已保存");
    },
    onError: error => toast.error(error.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.data) return;
    const form = new FormData(event.currentTarget);
    update.mutate({
      id,
      title: String(form.get("title")),
      description: String(form.get("description") ?? ""),
      aspectRatio: String(form.get("aspectRatio")) as "16:9" | "9:16" | "1:1" | "4:3" | "21:9",
      frameRate: Number(form.get("frameRate")),
      language: String(form.get("language")),
      targetDurationSeconds: Number(form.get("targetDurationSeconds")),
      visualStyle: String(form.get("visualStyle") ?? ""),
    });
  }

  async function analyzeSource(sourceId: number) {
    setAnalyzingSourceId(sourceId);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}api/anime/sources/${sourceId}/analyze`, { method: "POST", credentials: "include" });
      const result = await response.json() as { result?: { pageCount: number; width: number; height: number }; error?: string };
      if (!response.ok) throw new Error(result.error || "素材解析失败");
      await utils.anime.listSources.invalidate({ id });
      toast.success(`已建立 ${result.result?.pageCount ?? 1} 个漫画页索引（${result.result?.width} × ${result.result?.height}）`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "素材解析失败");
      await utils.anime.listSources.invalidate({ id });
    } finally {
      setAnalyzingSourceId(null);
    }
  }

  async function uploadSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    setUploading(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        if (file.size > 90 * 1024 * 1024) {
          toast.error(`${file.name} 超过 90 MB，已跳过`);
          continue;
        }
        const form = new FormData();
        form.append("projectId", String(id));
        form.append("file", file);
        form.append("rightsStatus", rightsStatus);
        form.append("rightsNote", rightsNote);
        const response = await fetch(`${import.meta.env.BASE_URL}api/anime/sources`, {
          method: "POST",
          credentials: "include",
          body: form,
        });
        const result = await response.json() as { source?: { id: number }; error?: string };
        if (!response.ok) throw new Error(result.error || `${file.name} 上传失败`);
        uploaded += 1;
      }
      if (uploaded) {
        await Promise.all([
          utils.anime.listSources.invalidate({ id }),
          utils.anime.getProject.invalidate({ id }),
          utils.anime.listProjects.invalidate(),
        ]);
        toast.success(`已导入 ${uploaded} 个素材`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "素材上传失败");
      await utils.anime.listSources.invalidate({ id });
    } finally {
      setUploading(false);
    }
  }

  if (query.isLoading) return <LoadingState label="正在读取动漫项目" />;
  if (query.error) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  if (!query.data) return null;
  const project = query.data;

  return (
    <div className="panel-enter space-y-8">
      <Link to="/anime" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />返回动漫项目</Link>
      <PageHeader
        eyebrow={`ANIME PROJECT · #${project.id}`}
        title={project.title}
        description={project.description || "为这个项目导入漫画和视频参考，逐步构建可供视频模型执行的镜头制作资料。"}
        actions={<><StatusBadge status={project.status} /><Button variant="outline" onClick={() => setEditing(value => !value)}>{editing ? "取消编辑" : "编辑制作规格"}</Button></>}
      />
      <section className="grid gap-4 border-y py-5 sm:grid-cols-4">
        <div><p className="font-literary text-2xl font-semibold">{project.aspectRatio}</p><p className="text-xs text-muted-foreground">画面比例</p></div>
        <div><p className="font-literary text-2xl font-semibold">{project.frameRate} FPS</p><p className="text-xs text-muted-foreground">目标帧率</p></div>
        <div><p className="font-literary text-2xl font-semibold">{project.targetDurationSeconds}s</p><p className="text-xs text-muted-foreground">目标时长</p></div>
        <div><p className="font-literary text-2xl font-semibold">{project.language}</p><p className="text-xs text-muted-foreground">主要语言</p></div>
      </section>

      {editing && <form onSubmit={submit} className="grid gap-5 border-b pb-8 lg:grid-cols-2">
        <div><FieldLabel htmlFor="anime-edit-title">项目名称</FieldLabel><Input id="anime-edit-title" name="title" defaultValue={project.title} required maxLength={180} /></div>
        <div><FieldLabel htmlFor="anime-edit-language">主要语言</FieldLabel><Input id="anime-edit-language" name="language" defaultValue={project.language} required maxLength={32} /></div>
        <div className="lg:col-span-2"><FieldLabel htmlFor="anime-edit-description">项目说明</FieldLabel><Textarea id="anime-edit-description" name="description" rows={3} defaultValue={project.description} /></div>
        <div><FieldLabel htmlFor="anime-edit-aspect">画面比例</FieldLabel><select id="anime-edit-aspect" name="aspectRatio" defaultValue={project.aspectRatio} className="h-10 w-full border bg-background px-3 text-sm"><option value="16:9">16:9</option><option value="9:16">9:16</option><option value="1:1">1:1</option><option value="4:3">4:3</option><option value="21:9">21:9</option></select></div>
        <div><FieldLabel htmlFor="anime-edit-fps">帧率</FieldLabel><Input id="anime-edit-fps" name="frameRate" type="number" min={1} max={120} defaultValue={project.frameRate} required /></div>
        <div><FieldLabel htmlFor="anime-edit-duration">目标时长（秒）</FieldLabel><Input id="anime-edit-duration" name="targetDurationSeconds" type="number" min={1} max={86400} defaultValue={project.targetDurationSeconds} required /></div>
        <div className="lg:col-span-2"><FieldLabel htmlFor="anime-edit-style">视觉风格约束</FieldLabel><Textarea id="anime-edit-style" name="visualStyle" rows={4} defaultValue={project.visualStyle} /></div>
        <div className="lg:col-span-2"><Button type="submit" disabled={update.isPending}><Save />{update.isPending ? "正在保存…" : "保存制作规格"}</Button></div>
      </form>}

      <section className="space-y-5">
        <div><h2 className="font-literary text-2xl font-semibold">素材库</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">支持 PNG/JPG/WebP、PDF、CBZ/ZIP、MP4/MOV/WebM。上传会校验文件签名、记录 SHA-256 和授权声明；目前只完成安全入库，解析与抽帧在下一批实现。</p></div>
        <div className="grid gap-4 border p-4 lg:grid-cols-[1fr_1fr]">
          <div><FieldLabel htmlFor="anime-rights">素材授权状态</FieldLabel><select id="anime-rights" value={rightsStatus} onChange={event => setRightsStatus(event.target.value)} className="h-10 w-full border bg-background px-3 text-sm"><option value="unknown">未知 / 尚未确认</option><option value="self_owned">本人拥有</option><option value="licensed">已获得授权</option><option value="permission_pending">授权申请中</option><option value="restricted">仅限受限用途</option></select></div>
          <div><FieldLabel htmlFor="anime-rights-note">授权说明（可选）</FieldLabel><Input id="anime-rights-note" value={rightsNote} onChange={event => setRightsNote(event.target.value)} maxLength={4000} placeholder="来源、许可范围、禁止用途等" /></div>
          <div className="lg:col-span-2">
            <label htmlFor="anime-source-files" className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 border border-dashed bg-accent/20 px-4 py-6 text-center transition-colors hover:bg-accent/40">
              <Upload className="h-5 w-5" />
              <span className="text-sm font-medium">{uploading ? "正在上传素材…" : "选择漫画图片、漫画包或视频参考"}</span>
              <span className="text-xs text-muted-foreground">可多选，单文件最大 90 MB；上传完成后可对单张漫画图片建立页面索引；PDF、压缩包和视频解析仍在开发中</span>
              <input id="anime-source-files" type="file" className="sr-only" multiple disabled={uploading} accept=".png,.jpg,.jpeg,.webp,.pdf,.cbz,.zip,.mp4,.mov,.webm" onChange={uploadSelected} />
            </label>
          </div>
        </div>
        {sources.isLoading && <LoadingState label="正在读取素材列表" />}
        {sources.error && <ErrorState error={sources.error} retry={() => sources.refetch()} />}
        {sources.data && (sources.data.length ? <div className="border-t">
          {sources.data.map(source => {
            const Icon = sourceIcons[source.kind] ?? FileText;
            return <div key={source.id} className="flex flex-wrap items-center gap-3 border-b py-4">
              <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{source.name}</p><p className="mt-1 text-xs text-muted-foreground">{sourceLabels[source.kind] ?? source.kind} · {formatBytes(source.sizeBytes)} · {formatDate(source.createdAt)}</p></div>
              <StatusBadge status={source.status} />
              <StatusBadge status={source.rightsStatus} />\n              {source.kind === "comic_image" && <Button size="sm" variant="outline" disabled={analyzingSourceId !== null} onClick={() => analyzeSource(source.id)}><ScanSearch className="h-4 w-4" />{analyzingSourceId === source.id ? "解析中…" : "建立页面索引"}</Button>}
            </div>;
          })}
        </div> : <p className="border-t py-8 text-center text-sm text-muted-foreground">还没有导入素材。</p>)}
      </section>

      <section className="space-y-4">
        <div><h2 className="font-literary text-2xl font-semibold">制作流程</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">工作区按生产阶段逐项接通；不会把未完成的步骤显示成已完成。</p></div>
        <div className="grid gap-3 md:grid-cols-2">
          {[
            ["01", "素材导入", "漫画图片、PDF、CBZ/ZIP 与视频参考", "已支持上传"],
            ["02", "素材解析", "漫画页面/分格、视频元数据/关键帧", "待实现"],
            ["03", "故事圣经与资产", "角色、场景、道具与视觉一致性锚点", "待分析能力"],
            ["04", "剧本与分镜", "场景拆分、动作节拍与镜头设计", "待分析能力"],
            ["05", "镜头制作包", "提示词、负面约束、引用素材、关键帧需求", "待镜头规划"],
            ["06", "生产包导出", "结构化 JSON 与 Markdown 交付", "待制作包能力"],
          ].map(([number, title, description, status]) => <div key={number} className="border p-4">
            <div className="flex items-center justify-between"><span className="text-xs tracking-widest text-muted-foreground">{number}</span><span className="text-xs text-muted-foreground">{status}</span></div>
            <h3 className="mt-3 font-medium">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
          </div>)}
        </div>
      </section>
    </div>
  );
}
