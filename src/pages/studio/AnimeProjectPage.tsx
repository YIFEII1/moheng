import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, FieldLabel, LoadingState, PageHeader, StatusBadge } from "@/components/studio/common";

export default function AnimeProjectPage() {
  const id = Number(useParams().id);
  const utils = trpc.useUtils();
  const query = trpc.anime.getProject.useQuery({ id }, { enabled: Number.isSafeInteger(id) && id > 0 });
  const [editing, setEditing] = useState(false);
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
      <section className="space-y-4">
        <div><h2 className="font-literary text-2xl font-semibold">制作流程</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">工作区骨架已建立，下面的生产环节将按阶段逐项接通。当前版本不会把未完成的步骤显示成已完成。</p></div>
        <div className="grid gap-3 md:grid-cols-2">
          {[
            ["01", "素材导入", "漫画图片、PDF、CBZ/ZIP 与视频参考", "下一批实现"],
            ["02", "素材解析", "漫画页面/分格、视频元数据/关键帧", "待素材导入"],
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
