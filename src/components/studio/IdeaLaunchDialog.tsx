import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight, Check, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

type Stage = "idle" | "research" | "blueprint" | "chapters";

export function IdeaLaunchDialog({
  triggerLabel = "创意自动建档",
  variant = "default",
  className,
}: {
  triggerLabel?: string;
  variant?: "default" | "outline" | "ghost";
  className?: string;
}) {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [stage, setStage] = useState<Stage>("idle");
  const [researchId, setResearchId] = useState<number | null>(null);
  const [briefId, setBriefId] = useState<number | null>(null);
  const [novelId, setNovelId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const createProject = trpc.research.createFromIdea.useMutation();
  const develop = trpc.research.developIdea.useMutation();
  const createBlueprint = trpc.novel.createFullProject.useMutation();
  const completeBlueprint = trpc.novel.completeFullProject.useMutation();
  const busy = stage !== "idle";

  async function launch() {
    if (idea.trim().length < 10 || busy) return;
    setError("");
    setStage("research");
    try {
      let currentResearchId = researchId;
      if (!currentResearchId) {
        const created = await createProject.mutateAsync({ idea: idea.trim() });
        currentResearchId = created.id;
        setResearchId(created.id);
      }
      let currentBriefId = briefId;
      if (!currentBriefId) {
        const researched = await develop.mutateAsync({
          researchId: currentResearchId,
        });
        currentBriefId = researched.briefId;
        setBriefId(researched.briefId);
      }
      let currentNovelId = novelId;
      if (!currentNovelId) {
        setStage("blueprint");
        const novel = await createBlueprint.mutateAsync({
          learningBriefId: currentBriefId,
        });
        currentNovelId = novel.id;
        setNovelId(novel.id);
      }
      setStage("chapters");
      await completeBlueprint.mutateAsync({ novelId: currentNovelId });
      await Promise.all([
        utils.research.list.invalidate(),
        utils.novel.list.invalidate(),
        utils.system.dashboard.invalidate(),
        utils.system.tasks.invalidate(),
      ]);
      toast.success("研究和整套候选档案已生成，请总审批后开始写正文");
      setOpen(false);
      setStage("idle");
      setResearchId(null);
      setBriefId(null);
      setNovelId(null);
      navigate(`/novels/${currentNovelId}/overview`);
    } catch (cause) {
      setStage("idle");
      setError(
        cause instanceof Error ? cause.message : "自动工作流中断，可从断点继续"
      );
      await Promise.all([
        utils.research.list.invalidate(),
        utils.system.tasks.invalidate(),
      ]);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!busy) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant} className={className}>
          <Sparkles />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-literary text-2xl">
            一段创意，自动研究并生成整套档案
          </DialogTitle>
          <DialogDescription>
            无需逐页填表。AI
            自动提出书名、创作总档、人物与马甲、世界规则、剧情事件和首批章节合同；全部生成后由你统一审批。
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 border-y py-4 text-xs sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border">
              1
            </span>
            <span>研究创意与长期冲突</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border">
              2
            </span>
            <span>自动创建全部候选档案</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border">
              3
            </span>
            <span>你总审批，随后写正文</span>
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <label htmlFor="idea-launch-seed" className="text-sm font-medium">
              你的故事创意
            </label>
            <span className="text-xs text-muted-foreground">只需这一项</span>
          </div>
          <Textarea
            id="idea-launch-seed"
            rows={7}
            minLength={10}
            maxLength={6000}
            value={idea}
            disabled={busy}
            onChange={event => {
              setIdea(event.target.value);
              setError("");
            }}
            placeholder="例如：我穿越到艺术水平落后的蓝星，用不同身份在音乐、文学、影视等行业创建马甲，一边发展事业，一边隐藏本体，最终拉高整个世界的水准……"
          />
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            AI
            会补足候选细节，不会把未经你审批的内容写成正史。生成通常需要几分钟，请勿重复提交。
          </p>
        </div>
        {stage !== "idle" && (
          <div
            className="flex items-start gap-3 border bg-accent/35 p-4 text-sm leading-6"
            role="status"
          >
            <LoaderCircle className="mt-1 h-4 w-4 shrink-0 animate-spin text-primary" />
            <div>
              <p className="font-medium">
                {stage === "research"
                  ? "正在研究创意，研判题材、卖点与可持续冲突"
                  : stage === "blueprint"
                    ? "研究已完成，正在创建总档、人物/马甲、世界规则与剧情事件"
                    : "基础档案已保存，正在生成首批六章完整合同"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                每一步都会保存，失败后可从断点继续，不会自动重复计费。
              </p>
            </div>
          </div>
        )}
        {error && (
          <div
            className="space-y-3 border border-destructive/30 bg-destructive/5 p-4 text-sm"
            role="alert"
          >
            <p className="text-destructive">{error}</p>
            <div className="flex flex-wrap gap-4">
              {researchId && (
                <Link
                  to={`/research/${researchId}`}
                  className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                  onClick={() => setOpen(false)}
                >
                  查看已保存的研究与任务记录
                  <ArrowRight className="h-3 w-3" />
                </Link>
              )}
              {novelId && (
                <Link
                  to={`/novels/${novelId}/overview`}
                  className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                  onClick={() => setOpen(false)}
                >
                  查看已保存的基础档案
                  <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          </div>
        )}
        <Button
          className="min-h-12 w-full"
          size="lg"
          disabled={idea.trim().length < 10 || busy}
          onClick={launch}
        >
          {busy ? (
            <LoaderCircle className="animate-spin" />
          ) : researchId ? (
            <ArrowRight />
          ) : (
            <Check />
          )}
          {busy
            ? "自动工作流运行中…"
            : researchId
              ? "从已保存的断点继续"
              : "开始研究并自动建档"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
