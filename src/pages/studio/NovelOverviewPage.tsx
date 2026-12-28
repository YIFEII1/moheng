import type { FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { ArrowRight, CheckCheck, LoaderCircle, Save } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FieldLabel,
  PageHeader,
  Stat,
  StatusBadge,
} from "@/components/studio/common";
import type { NovelDetail } from "./novel-types";

export default function NovelOverviewPage() {
  const data = useOutletContext<NovelDetail>();
  const novel = data.novel;
  const utils = trpc.useUtils();
  const update = trpc.novel.update.useMutation({
    onSuccess: async () => {
      await utils.novel.detail.invalidate({ id: novel.id });
      await utils.novel.list.invalidate();
      toast.success("创作定位已保存");
    },
    onError: error => toast.error(error.message),
  });
  const approve = trpc.novel.approveBlueprint.useMutation({
    onSuccess: async result => {
      await Promise.all([
        utils.novel.detail.invalidate({ id: novel.id }),
        utils.novel.list.invalidate(),
        utils.system.tasks.invalidate(),
        utils.system.dashboard.invalidate(),
        novel.researchId
          ? utils.research.detail.invalidate({ id: novel.researchId })
          : Promise.resolve(),
      ]);
      toast.success(
        result.alreadyApproved
          ? "整套档案已经批准，可以创作正文"
          : "整套档案已批准，AI 候选正文生产已解锁"
      );
    },
    onError: error => toast.error(error.message),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    update.mutate({
      id: novel.id,
      expectedUpdatedAt: novel.updatedAt,
      title: String(form.get("title")),
      genre: String(form.get("genre")),
      logline: String(form.get("logline")),
      audience: String(form.get("audience")),
      promise: String(form.get("promise")),
      conflict: String(form.get("conflict")),
      style: String(form.get("style")),
      originalityBoundary: String(form.get("originalityBoundary")),
      status: String(form.get("status")) as
        "planning" | "writing" | "completed" | "archived",
    });
  }
  const isAutoBlueprint =
    data.brief?.status === "draft" ||
    data.versions.some(
      version => version.changeNote === "AI 完整章节规划候选，等待总审批"
    );
  const needsApproval =
    isAutoBlueprint &&
    (novel.status === "planning" ||
      data.brief?.status === "draft" ||
      data.people.some(person => person.status === "candidate") ||
      data.rules.some(rule => rule.status === "candidate"));
  const archivesComplete =
    data.people.length > 0 &&
    data.rules.length > 0 &&
    data.chapters.length > 0 &&
    data.chapters.every(chapter => chapter.plan.trim());
  const next = needsApproval
    ? { path: "characters", label: "逐项检查候选档案" }
    : !data.people.length
      ? { path: "characters", label: "建立人物档案" }
      : !data.rules.length
        ? { path: "world", label: "明确世界规则" }
        : !data.chapters.length
          ? { path: "chapters", label: "规划第一章" }
          : { path: "chapters", label: "继续正文创作" };
  const currentAuthorEventCount = data.facts.filter(fact =>
    fact.kind === "event" &&
    (fact.sourceType === "author_entry" || fact.sourceType === "author_revision") &&
    fact.changeStatus === "approved" &&
    fact.approvedAt != null &&
    fact.approvedBy != null &&
    fact.validFrom != null &&
    fact.validUntil == null &&
    !data.facts.some(other => other.supersedesFactId === fact.id)
  ).length;
  const reviewLinks = [
    { path: "characters", label: "人物与马甲", count: data.people.length },
    { path: "world", label: "世界规则", count: data.rules.length },
    { path: "plot", label: "剧情事件", count: data.events.length + currentAuthorEventCount },
    { path: "chapters", label: "章节合同", count: data.chapters.length },
  ];
  return (
    <div className="panel-enter space-y-8">
      <PageHeader
        eyebrow="CREATIVE CONTRACT"
        title="创作定位与原创边界"
        description="这份合同会进入后续设定、章节计划和正文上下文。修改只影响之后的生成，不会暗改已确认正史。"
        actions={
          <Link to={`/novels/${novel.id}/${next.path}`}>
            <Button variant={needsApproval ? "outline" : "default"}>
              {next.label}
              <ArrowRight />
            </Button>
          </Link>
        }
      />
      {needsApproval && (
        <section
          id="blueprint-approval"
          className="scroll-mt-6 border-y bg-accent/20 py-6"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status="waiting_approval" />
                <span className="text-xs text-muted-foreground">
                  研究、总档与首批规划只需审批一次
                </span>
              </div>
              <h2 className="mt-3 font-literary text-2xl font-semibold">
                {archivesComplete
                  ? "整套候选档案已生成，等待你的总审批"
                  : "基础档案已保存，继续生成章节合同后即可审批"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">
                先进入下方各区检查或修改。确认方向无误后一次批准，人物、马甲、世界规则与研究简报会统一生效，AI
                候选正文随即解锁。
              </p>
            </div>
            {archivesComplete ? (
              <Button
                size="lg"
                className="min-h-12 shrink-0"
                disabled={approve.isPending}
                onClick={() => approve.mutate({ novelId: novel.id, expectedUpdatedAt: novel.updatedAt })}
              >
                {approve.isPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <CheckCheck />
                )}
                {approve.isPending ? "正在批准整套档案…" : "批准档案并开始创作"}
              </Button>
            ) : novel.researchId ? (
              <Link to={`/research/${novel.researchId}`}>
                <Button size="lg" variant="outline" className="min-h-12">
                  返回研究详情续跑
                  <ArrowRight />
                </Button>
              </Link>
            ) : (
              <Button size="lg" className="min-h-12" disabled>
                档案尚未补齐
              </Button>
            )}
          </div>
          <div className="mt-6 grid grid-cols-2 border-t md:grid-cols-4">
            {reviewLinks.map(item => (
              <Link
                key={item.path}
                to={`/novels/${novel.id}/${item.path}`}
                className="group flex min-h-20 items-center justify-between gap-2 border-b px-3 py-4 text-sm transition-colors hover:bg-accent/40 md:border-b-0"
              >
                <span>
                  {item.label}
                  <span className="ml-2 font-literary text-xl">
                    {item.count}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
          <p className="mt-4 text-xs leading-6 text-muted-foreground">
            总审批不会接受任何 AI
            正文或正史变更；已拒绝的研究结论不会被恢复。审批前仍可手工写作和修改档案。
          </p>
        </section>
      )}
      <section className="grid grid-cols-2 divide-x border-y md:grid-cols-4">
        <Stat value={data.people.length} label="人物档案" />
        <Stat value={data.rules.length} label="世界规则" />
        <Stat value={data.chapters.length} label="章节" />
        <Stat value={data.facts.length} label="正史事实" />
      </section>
      <form
        key={novel.updatedAt.toString()}
        onSubmit={submit}
        className="grid gap-x-8 gap-y-5 lg:grid-cols-2"
      >
        <div>
          <FieldLabel htmlFor="studio-field-26">书名</FieldLabel>
          <Input
            id="studio-field-26"
            name="title"
            defaultValue={novel.title}
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="studio-field-27">题材</FieldLabel>
            <Input
              id="studio-field-27"
              name="genre"
              defaultValue={novel.genre}
              required
            />
          </div>
          <div>
            <FieldLabel>项目状态</FieldLabel>
            <Select name="status" defaultValue={novel.status}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="planning">策划中</SelectItem>
                <SelectItem value="writing">连载中</SelectItem>
                <SelectItem value="completed">已完成</SelectItem>
                <SelectItem value="archived">已归档</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="lg:col-span-2">
          <FieldLabel htmlFor="studio-field-28">一句话故事</FieldLabel>
          <Textarea
            id="studio-field-28"
            name="logline"
            defaultValue={novel.logline}
            rows={3}
          />
        </div>
        <div>
          <FieldLabel htmlFor="studio-field-29">目标读者</FieldLabel>
          <Input
            id="studio-field-29"
            name="audience"
            defaultValue={novel.audience}
          />
        </div>
        <div>
          <FieldLabel htmlFor="studio-field-30">文风与情绪基调</FieldLabel>
          <Textarea
            id="studio-field-30"
            name="style"
            defaultValue={novel.style}
            rows={3}
          />
        </div>
        <div>
          <FieldLabel htmlFor="studio-field-31">读者承诺 / 核心卖点</FieldLabel>
          <Textarea
            id="studio-field-31"
            name="promise"
            defaultValue={novel.promise}
            rows={5}
          />
        </div>
        <div>
          <FieldLabel htmlFor="studio-field-32">核心冲突与悬念</FieldLabel>
          <Textarea
            id="studio-field-32"
            name="conflict"
            defaultValue={novel.conflict}
            rows={5}
          />
        </div>
        <div className="lg:col-span-2">
          <FieldLabel hint="生成时必须遵守" htmlFor="studio-field-33">
            原创边界与创作禁区
          </FieldLabel>
          <Textarea
            id="studio-field-33"
            name="originalityBoundary"
            defaultValue={novel.originalityBoundary}
            rows={4}
          />
        </div>
        <div className="lg:col-span-2">
          <Button type="submit" disabled={update.isPending}>
            <Save />
            {update.isPending ? "正在保存…" : "保存创作合同"}
          </Button>
        </div>
      </form>
      {data.brief && (
        <section className="border-t pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-literary text-xl font-semibold">
              关联研究学习简报
            </h2>
            <Link
              to={`/research/${novel.researchId}`}
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              返回研究证据
            </Link>
          </div>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-medium">采用原则</h3>
              <p className="prose-novel mt-2 text-sm text-muted-foreground">
                {data.brief.principles}
              </p>
            </div>
            <div>
              <h3 className="text-sm font-medium">需要避免</h3>
              <p className="prose-novel mt-2 text-sm text-muted-foreground">
                {data.brief.avoidances}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
