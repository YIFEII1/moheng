import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Clapperboard, Plus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState, FieldLabel, LoadingState, PageHeader, StatusBadge } from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";

export default function AnimeProjectsPage() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const query = trpc.anime.listProjects.useQuery();
  const [open, setOpen] = useState(false);
  const create = trpc.anime.createProject.useMutation({
    onSuccess: async result => {
      await utils.anime.listProjects.invalidate();
      toast.success("动漫项目已创建");
      navigate(`/anime/${result.id}`);
    },
    onError: error => toast.error(error.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      title: String(form.get("title")),
      description: String(form.get("description") ?? ""),
      aspectRatio: String(form.get("aspectRatio")) as "16:9" | "9:16" | "1:1" | "4:3" | "21:9",
      frameRate: Number(form.get("frameRate")),
      language: String(form.get("language")),
      targetDurationSeconds: Number(form.get("targetDurationSeconds")),
      visualStyle: String(form.get("visualStyle") ?? ""),
    });
  }

  return (
    <div className="panel-enter space-y-8">
      <PageHeader
        eyebrow="ANIME PRODUCTION"
        title="动漫制作工作区"
        description="从漫画页面和视频参考素材出发，逐步整理故事圣经、角色设定、场景、分镜与可交付给 AI 视频模型的镜头制作包。"
        actions={<Button onClick={() => setOpen(true)}><Plus />新建动漫项目</Button>}
      />
      <section className="grid gap-4 border-y py-5 sm:grid-cols-3">
        <div><p className="font-literary text-3xl font-semibold">{query.data?.length ?? "—"}</p><p className="mt-1 text-xs text-muted-foreground">动漫项目</p></div>
        <div><p className="font-literary text-3xl font-semibold">漫画 / 视频</p><p className="mt-1 text-xs text-muted-foreground">首期素材入口</p></div>
        <div><p className="font-literary text-3xl font-semibold">镜头包</p><p className="mt-1 text-xs text-muted-foreground">目标生产交付物</p></div>
      </section>
      {query.isLoading && <LoadingState label="正在读取动漫项目" />}
      {query.error && <ErrorState error={query.error} retry={() => query.refetch()} />}
      {query.data && (query.data.length ? (
        <div className="border-t">
          {query.data.map(project => (
            <Link key={project.id} to={`/anime/${project.id}`} className="group grid gap-4 border-b py-6 md:grid-cols-[minmax(0,1fr)_150px_110px_24px] md:items-center">
              <div>
                <h2 className="font-literary text-2xl font-semibold group-hover:text-primary">{project.title}</h2>
                <p className="mt-2 line-clamp-2 max-w-2xl text-sm leading-6 text-muted-foreground">{project.description || "尚未填写项目说明"}</p>
                <p className="mt-2 text-xs text-muted-foreground">{project.aspectRatio} · {project.frameRate} FPS · {project.targetDurationSeconds} 秒目标时长</p>
              </div>
              <div className="text-sm text-muted-foreground">创建于<br />{formatDate(project.createdAt)}</div>
              <div><StatusBadge status={project.status} /><p className="mt-2 text-xs text-muted-foreground">更新于 {formatDate(project.updatedAt)}</p></div>
              <ArrowUpRight className="hidden h-4 w-4 md:block" />
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          title="创建第一个动漫项目"
          description="先建立独立项目，再导入漫画页或视频参考。素材解析、故事圣经、分镜和镜头提示词会在后续制作阶段逐步接入。"
          action={<Button onClick={() => setOpen(true)}><Clapperboard />创建动漫项目</Button>}
        />
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">创建动漫项目</DialogTitle>
            <DialogDescription>先定义制作规格；这些参数会成为后续分镜与镜头提示词的默认约束。</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div><FieldLabel htmlFor="anime-title">项目名称</FieldLabel><Input id="anime-title" name="title" required minLength={1} maxLength={180} placeholder="例如：第一季 · 序章" /></div>
            <div><FieldLabel htmlFor="anime-description">项目说明</FieldLabel><Textarea id="anime-description" name="description" rows={3} placeholder="故事简介、改编范围或制作目标" /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><FieldLabel htmlFor="anime-aspect">画面比例</FieldLabel><select id="anime-aspect" name="aspectRatio" defaultValue="16:9" className="h-10 w-full border bg-background px-3 text-sm"><option value="16:9">16:9 横屏</option><option value="9:16">9:16 竖屏</option><option value="1:1">1:1 方形</option><option value="4:3">4:3</option><option value="21:9">21:9 宽银幕</option></select></div>
              <div><FieldLabel htmlFor="anime-fps">帧率</FieldLabel><select id="anime-fps" name="frameRate" defaultValue="24" className="h-10 w-full border bg-background px-3 text-sm"><option value="12">12 FPS</option><option value="24">24 FPS</option><option value="25">25 FPS</option><option value="30">30 FPS</option><option value="60">60 FPS</option></select></div>
              <div><FieldLabel htmlFor="anime-duration">目标时长（秒）</FieldLabel><Input id="anime-duration" name="targetDurationSeconds" type="number" min={1} max={86400} defaultValue={60} required /></div>
              <div><FieldLabel htmlFor="anime-language">主要语言</FieldLabel><Input id="anime-language" name="language" defaultValue="zh-CN" required maxLength={32} /></div>
            </div>
            <div><FieldLabel htmlFor="anime-style">视觉风格约束</FieldLabel><Textarea id="anime-style" name="visualStyle" rows={3} placeholder="例如：二维赛璐璐、线条粗细、色彩倾向、光影规则；可后续修改" /></div>
            <Button className="w-full" type="submit" disabled={create.isPending}>{create.isPending ? "正在创建…" : "创建项目并进入工作区"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
