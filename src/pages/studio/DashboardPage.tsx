import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, BookOpenText, FlaskConical, Plus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyState,
  ErrorState,
  FieldLabel,
  LoadingState,
  PageHeader,
  Stat,
  StatusBadge,
} from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";
import { IdeaLaunchDialog } from "@/components/studio/IdeaLaunchDialog";

export default function DashboardPage() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const data = trpc.system.dashboard.useQuery();
  const [researchOpen, setResearchOpen] = useState(false);
  const [novelOpen, setNovelOpen] = useState(false);
  const createResearch = trpc.research.create.useMutation({
    onSuccess: async result => {
      await utils.research.list.invalidate();
      await utils.system.dashboard.invalidate();
      toast.success("研究项目已创建");
      navigate(`/research/${result.id}`);
    },
    onError: error => toast.error(error.message),
  });
  const createNovel = trpc.novel.createBlank.useMutation({
    onSuccess: async result => {
      await utils.novel.list.invalidate();
      await utils.system.dashboard.invalidate();
      toast.success("小说项目已创建");
      navigate(`/novels/${result.id}/overview`);
    },
    onError: error => toast.error(error.message),
  });

  function submitResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    createResearch.mutate({
      title: String(form.get("title")),
      genre: String(form.get("genre")),
      audience: String(form.get("audience")),
      goal: String(form.get("goal")),
    });
  }
  function submitNovel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    createNovel.mutate({
      title: String(form.get("title")),
      genre: String(form.get("genre")),
      logline: String(form.get("logline")),
      audience: String(form.get("audience")),
    });
  }

  return (
    <div className="panel-enter space-y-10">
      <PageHeader
        eyebrow="YOUR CREATIVE WORKSPACE"
        title="让研究、写作与记忆，保持在同一条线上。"
        description="输入一段创意即可自动研究并生成整套候选档案；你统一审批后，AI 才开始起草正文。"
        actions={
          <>
            <IdeaLaunchDialog />
            <Button variant="outline" onClick={() => setResearchOpen(true)}>
              <FlaskConical />
              样本研究
            </Button>
            <Button variant="ghost" onClick={() => setNovelOpen(true)}>
              <BookOpenText />
              手动创建
            </Button>
          </>
        }
      />
      {data.isLoading && <LoadingState />}
      {data.error && (
        <ErrorState error={data.error} retry={() => data.refetch()} />
      )}
      {data.data && (
        <>
          <section className="grid grid-cols-2 divide-x border-y md:grid-cols-4">
            <Stat value={data.data.research.length} label="研究项目" />
            <Stat value={data.data.novels.length} label="小说项目" />
            <Stat value={data.data.pending.length} label="待审批变更" />
            <Stat
              value={data.data.runs.filter(r => r.status === "running").length}
              label="正在运行"
            />
          </section>
          <div className="grid gap-10 lg:grid-cols-2">
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-literary text-2xl font-semibold">
                  继续创作
                </h2>
                {!!data.data.novels.length && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setNovelOpen(true)}
                  >
                    <Plus />
                    新建
                  </Button>
                )}
              </div>
              {data.data.novels.length ? (
                <div className="hairline-list border-t">
                  {data.data.novels.map(novel => (
                    <Link
                      key={novel.id}
                      to={`/novels/${novel.id}/overview`}
                      className="group block py-5"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="font-literary text-xl font-semibold group-hover:text-primary">
                            {novel.title}
                          </h3>
                          <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">
                            {novel.logline}
                          </p>
                        </div>
                        <ArrowRight className="mt-1 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
                      </div>
                      <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                        <StatusBadge status={novel.status} />
                        <span>{novel.genre}</span>
                        <span>更新于 {formatDate(novel.updatedAt)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="还没有小说项目"
                  description="只需输入创意，AI 会自动研究并创建总档、人物、马甲、规则和首批章节，等待你的总审批。"
                  action={
                    <IdeaLaunchDialog
                      triggerLabel="输入创意，自动建档"
                      variant="outline"
                    />
                  }
                />
              )}
            </section>
            <section>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-literary text-2xl font-semibold">
                  研究进行中
                </h2>
                <Link
                  to="/research"
                  className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                >
                  全部研究
                </Link>
              </div>
              {data.data.research.length ? (
                <div className="hairline-list border-t">
                  {data.data.research.map(item => (
                    <Link
                      key={item.id}
                      to={`/research/${item.id}`}
                      className="group block py-5"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <h3 className="font-medium group-hover:text-primary">
                          {item.title}
                        </h3>
                        <StatusBadge status={item.status} />
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                        {item.goal}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {item.genre} · {item.audience}
                      </p>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="从第一个研究问题开始"
                  description="导入参考作品、授权片段或评论，保留证据，再让 AI 辅助拆解。"
                  action={
                    <Button
                      variant="outline"
                      onClick={() => setResearchOpen(true)}
                    >
                      <FlaskConical />
                      创建研究
                    </Button>
                  }
                />
              )}
            </section>
          </div>
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-literary text-2xl font-semibold">
                最近工作流
              </h2>
              <Link
                to="/tasks"
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                任务中心
              </Link>
            </div>
            {data.data.runs.length ? (
              <div className="overflow-x-auto border-y">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="py-3 font-normal">任务</th>
                      <th className="font-normal">步骤</th>
                      <th className="font-normal">状态</th>
                      <th className="text-right font-normal">时间</th>
                    </tr>
                  </thead>
                  <tbody className="hairline-list">
                    {data.data.runs.map(run => (
                      <tr key={run.id}>
                        <td className="py-4 pr-4 font-medium">{run.title}</td>
                        <td className="pr-4 text-muted-foreground">
                          {run.currentStep}
                        </td>
                        <td>
                          <StatusBadge status={run.status} />
                        </td>
                        <td className="text-right text-xs text-muted-foreground">
                          {formatDate(run.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="border-y py-6 text-sm text-muted-foreground">
                暂无运行记录。每次 AI 分析、写作和审查都会在这里留下可追溯记录。
              </p>
            )}
          </section>
        </>
      )}

      <Dialog open={researchOpen} onOpenChange={setResearchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">
              创建题材研究
            </DialogTitle>
            <DialogDescription>
              先定义研究问题。样本不足时，系统会明确显示限制，不补造数据。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitResearch} className="space-y-4">
            <div>
              <FieldLabel htmlFor="studio-field-18">研究名称</FieldLabel>
              <Input
                id="studio-field-18"
                name="title"
                required
                minLength={2}
                placeholder="例如：东方玄幻开局与人物反馈研究"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="studio-field-19">题材</FieldLabel>
                <Input
                  id="studio-field-19"
                  name="genre"
                  required
                  placeholder="东方玄幻"
                />
              </div>
              <div>
                <FieldLabel htmlFor="studio-field-20">目标读者</FieldLabel>
                <Input
                  id="studio-field-20"
                  name="audience"
                  required
                  placeholder="偏好成长与群像的连载读者"
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="studio-field-21">研究问题</FieldLabel>
              <Textarea
                id="studio-field-21"
                name="goal"
                required
                minLength={5}
                rows={4}
                placeholder="希望了解哪些人物、事件、叙事机制和负面反馈？"
              />
            </div>
            <Button className="w-full" disabled={createResearch.isPending}>
              {createResearch.isPending ? "正在创建…" : "创建并添加样本"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={novelOpen} onOpenChange={setNovelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">
              从一句话创意开始
            </DialogTitle>
            <DialogDescription>
              无需研究也可创建。之后仍可随时关联研究学习简报。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitNovel} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="studio-field-22">书名</FieldLabel>
                <Input
                  id="studio-field-22"
                  name="title"
                  required
                  minLength={2}
                  placeholder="未命名也可以先取工作名"
                />
              </div>
              <div>
                <FieldLabel htmlFor="studio-field-23">题材</FieldLabel>
                <Input
                  id="studio-field-23"
                  name="genre"
                  required
                  placeholder="悬疑 / 科幻 / 仙侠"
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="studio-field-24">一句话故事</FieldLabel>
              <Textarea
                id="studio-field-24"
                name="logline"
                required
                minLength={5}
                rows={4}
                placeholder="谁，在什么困境中，必须完成什么？"
              />
            </div>
            <div>
              <FieldLabel htmlFor="studio-field-25">目标读者</FieldLabel>
              <Input
                id="studio-field-25"
                name="audience"
                defaultValue="中文类型小说读者"
                required
              />
            </div>
            <Button className="w-full" disabled={createNovel.isPending}>
              {createNovel.isPending ? "正在创建…" : "创建小说工作区"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
