import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Check,
  Download,
  FileUp,
  Link2,
  LoaderCircle,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import {
  EmptyState,
  ErrorState,
  FieldLabel,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "@/components/studio/common";
import { downloadFromUrl, fileToBase64, formatDate } from "@/lib/utils-app";

const typeNames = {
  fact: "事实",
  inference: "模型推断",
  advice: "创作建议",
} as const;

export default function ResearchDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const detail = trpc.research.detail.useQuery({ id });
  const [sourceOpen, setSourceOpen] = useState(false);
  const [method, setMethod] = useState("manual");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [filter, setFilter] = useState("all");
  const invalidate = async () => {
    await utils.research.detail.invalidate({ id });
    await utils.research.list.invalidate();
    await utils.novel.list.invalidate();
    await utils.system.tasks.invalidate();
    await utils.system.dashboard.invalidate();
  };
  const mutationOptions = {
    onSuccess: invalidate,
    onError: (error: { message: string }) => {
      toast.error(error.message);
      void invalidate();
    },
  };
  const analyze = trpc.research.analyze.useMutation(mutationOptions);
  const review = trpc.research.reviewFinding.useMutation(mutationOptions);
  const synthesize = trpc.research.synthesize.useMutation({
    ...mutationOptions,
    onSuccess: async () => {
      await invalidate();
      toast.success("研究报告与学习简报已生成");
    },
  });
  const exportReport = trpc.system.exportResearch.useMutation({
    onSuccess: result => {
      downloadFromUrl(result.url, result.name);
      toast.success("研究报告已生成");
    },
    onError: error => toast.error(error.message),
  });
  const completeNovel = trpc.novel.completeFullProject.useMutation({
    onSuccess: async result => {
      await invalidate();
      toast.success("总档、人物、规则、剧情和六章合同已全部生成，请总审批");
      navigate(`/novels/${result.id}/overview`);
    },
    onError: error => {
      toast.error(error.message);
      void invalidate();
    },
  });
  const createNovel = trpc.novel.createFullProject.useMutation({
    onSuccess: result => {
      toast.success("基础档案已保存，正在自动生成六章合同");
      completeNovel.mutate({ novelId: result.id });
    },
    onError: error => {
      toast.error(error.message);
      void invalidate();
    },
  });
  const developIdea = trpc.research.developIdea.useMutation({
    onSuccess: result => {
      toast.success("创意研究已完成，正在自动创建完整档案");
      createNovel.mutate({ learningBriefId: result.briefId });
    },
    onError: error => {
      toast.error(error.message);
      void invalidate();
    },
  });

  const addManual = trpc.research.addManual.useMutation({
    ...mutationOptions,
    onSuccess: async () => {
      await invalidate();
      setSourceOpen(false);
      setRightsConfirmed(false);
      toast.success("手动样本已保存");
    },
  });
  const importFile = trpc.research.importFile.useMutation({
    ...mutationOptions,
    onSuccess: async () => {
      await invalidate();
      setSourceOpen(false);
      setFile(null);
      setRightsConfirmed(false);
      toast.success("文件已解析并保存");
    },
  });
  const fetchPublic = trpc.research.fetchPublic.useMutation({
    ...mutationOptions,
    onSuccess: async () => {
      await invalidate();
      setSourceOpen(false);
      setRightsConfirmed(false);
      toast.success("公开页面已采集");
    },
  });

  function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    addManual.mutate({
      researchId: id,
      title: String(form.get("title")),
      author: String(form.get("author")),
      platform: String(form.get("platform")),
      url: String(form.get("url")),
      rawText: String(form.get("rawText")),
      rightsConfirmed: true,
    });
  }
  async function submitFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return toast.error("请选择文件");
    importFile.mutate({
      researchId: id,
      name: file.name,
      contentType: file.type || "application/octet-stream",
      contentBase64: await fileToBase64(file),
      rightsConfirmed: true,
    });
  }
  function submitUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    fetchPublic.mutate({
      researchId: id,
      url: String(form.get("url")),
      rightsConfirmed: true,
    });
  }
  if (detail.isLoading) return <LoadingState label="正在打开研究项目" />;
  if (detail.error || !detail.data)
    return <ErrorState error={detail.error} retry={() => detail.refetch()} />;
  const { project, sources, findings, briefs } = detail.data;
  const confirmedCount = findings.filter(
    f => f.reviewStatus === "confirmed"
  ).length;
  const visibleFindings = findings.filter(
    f => filter === "all" || f.reviewStatus === filter
  );
  const isIdeaProject = sources.some(
    source => source.permissionStatus === "original_idea"
  );
  const automaticPending =
    developIdea.isPending || createNovel.isPending || completeNovel.isPending;
  const startAutomatic = () => {
    if (briefs[0]) createNovel.mutate({ learningBriefId: briefs[0].id });
    else developIdea.mutate({ researchId: id });
  };

  return (
    <div className="panel-enter space-y-8">
      <PageHeader
        eyebrow={`${project.genre} / ${project.audience}`}
        title={project.title}
        description={project.goal}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => exportReport.mutate({ researchId: id })}
              disabled={exportReport.isPending}
            >
              <Download />
              {exportReport.isPending ? "正在导出" : "导出报告"}
            </Button>
            {isIdeaProject ? (
              <Button onClick={startAutomatic} disabled={automaticPending}>
                {automaticPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Sparkles />
                )}
                {automaticPending
                  ? "自动建档中…"
                  : briefs.length
                    ? "自动创建全部档案"
                    : "继续研究并自动建档"}
              </Button>
            ) : (
              <Button onClick={() => setSourceOpen(true)}>
                <Plus />
                添加样本
              </Button>
            )}
          </>
        }
      />
      <section className="grid grid-cols-3 divide-x border-y text-center md:text-left">
        <div className="py-4 md:pl-0">
          <span className="font-literary text-3xl">{sources.length}</span>
          <span className="ml-2 text-xs text-muted-foreground">样本</span>
        </div>
        <div className="py-4">
          <span className="font-literary text-3xl">{findings.length}</span>
          <span className="ml-2 text-xs text-muted-foreground">候选结论</span>
        </div>
        <div className="py-4">
          <span className="font-literary text-3xl">{confirmedCount}</span>
          <span className="ml-2 text-xs text-muted-foreground">已确认</span>
        </div>
      </section>

      <section>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-literary text-2xl font-semibold">
              01 · {isIdeaProject ? "原创创意种子" : "样本与来源"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {isIdeaProject
                ? "你的原文已保存，AI 研究只形成候选，不会伪装成外部市场事实。"
                : "先保存来源和权限记录，再运行单份样本分析。"}
            </p>
          </div>
          {!isIdeaProject && sources.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSourceOpen(true)}
            >
              <Plus />
              继续添加
            </Button>
          )}
        </div>
        {sources.length ? (
          <div className="border-t">
            {sources.map(source => (
              <div
                key={source.id}
                className="grid gap-4 border-b py-5 lg:grid-cols-[minmax(0,1fr)_180px_130px] lg:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{source.title}</h3>
                    <StatusBadge status={source.status} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                    {source.textPreview}
                  </p>
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="min-h-8 cursor-pointer">
                      来源与权限记录
                    </summary>
                    <div className="mt-2 space-y-1 border-l pl-3">
                      <p>
                        方式：
                        {source.kind === "manual"
                          ? "手动录入"
                          : source.kind === "file"
                            ? "文件导入"
                            : "公开页面"}
                      </p>
                      <p>{source.rightsNote}</p>
                      {source.url && (
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block min-h-8 underline underline-offset-4"
                        >
                          访问原始来源
                        </a>
                      )}
                      <p>
                        哈希：{source.contentHash.slice(0, 12)}… · 解析器：
                        {source.parserVersion}
                      </p>
                    </div>
                  </details>
                  {source.error && (
                    <p className="mt-2 text-sm text-destructive">
                      {source.error}
                    </p>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {source.platform ||
                    source.author ||
                    (source.kind === "url"
                      ? new URL(source.url!).hostname
                      : "本地授权资料")}
                  <br />
                  {formatDate(source.createdAt)}
                </div>
                {source.permissionStatus === "original_idea" ? (
                  <span className="text-xs text-muted-foreground">
                    由创意自动工作流研究
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      analyze.isPending ||
                      source.status === "analyzing" ||
                      source.status === "failed"
                    }
                    onClick={() => analyze.mutate({ sourceId: source.id })}
                  >
                    {analyze.isPending &&
                    analyze.variables?.sourceId === source.id ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Sparkles />
                    )}
                    {source.status === "failed"
                      ? "采集失败"
                      : source.status === "analyzed"
                        ? "重新拆解"
                        : "AI 拆解"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="先添加一份真实样本"
            description="可以录入授权片段与评论，也可以导入 TXT、MD、CSV、JSON、DOCX，或读取允许采集的公开页面。"
            action={
              <Button onClick={() => setSourceOpen(true)}>添加样本</Button>
            }
          />
        )}
      </section>

      <section>
        <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-literary text-2xl font-semibold">
              02 · {isIdeaProject ? "研究候选" : "证据复核"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {isIdeaProject
                ? "这些推断会随整套档案一起总审批，无需在这里逐条处理；你也可以提前拒绝不准确的方向。"
                : "拒绝不准确的推断；只有“已确认”结论参与跨样本综合。"}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              ["all", "全部"],
              ["pending", "待复核"],
              ["confirmed", "已确认"],
              ["rejected", "已拒绝"],
            ].map(([value, label]) => (
              <Button
                key={value}
                variant={filter === value ? "default" : "ghost"}
                size="sm"
                onClick={() => setFilter(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        {visibleFindings.length ? (
          <div className="border-t">
            {visibleFindings.map(finding => (
              <article key={finding.id} className="border-b py-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-primary">
                    {typeNames[finding.type]}
                  </span>
                  <StatusBadge status={finding.reviewStatus} />
                  <span className="text-xs text-muted-foreground">
                    置信度 {finding.confidence}
                  </span>
                </div>
                <h3 className="mt-3 font-literary text-xl font-semibold">
                  {finding.title}
                </h3>
                <p className="mt-2 text-sm leading-7">{finding.content}</p>
                <blockquote className="mt-4 border-l-2 border-line pl-4 text-sm leading-6 text-muted-foreground">
                  证据：{finding.evidence}
                </blockquote>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={
                      finding.reviewStatus === "confirmed"
                        ? "default"
                        : "outline"
                    }
                    disabled={review.isPending}
                    onClick={() =>
                      review.mutate({ id: finding.id, status: "confirmed" })
                    }
                  >
                    <Check />
                    确认
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={review.isPending}
                    onClick={() =>
                      review.mutate({ id: finding.id, status: "rejected" })
                    }
                  >
                    <X />
                    拒绝
                  </Button>
                  {finding.reviewStatus !== "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        review.mutate({ id: finding.id, status: "pending" })
                      }
                    >
                      恢复待复核
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title={findings.length ? "当前筛选下没有结论" : "还没有分析结论"}
            description={
              findings.length
                ? "切换筛选条件查看其他结论。"
                : "对一份样本运行 AI 拆解后，结论和原文证据会出现在这里。"
            }
          />
        )}
        {!isIdeaProject && (
          <div className="mt-6 flex justify-end">
            <Button
              onClick={() => synthesize.mutate({ researchId: id })}
              disabled={!confirmedCount || synthesize.isPending}
            >
              {synthesize.isPending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Sparkles />
              )}
              {synthesize.isPending ? "正在综合…" : "生成研究报告与学习简报"}
            </Button>
          </div>
        )}
      </section>

      <section>
        <div className="mb-5">
          <h2 className="font-literary text-2xl font-semibold">
            03 · {isIdeaProject ? "自动创建完整档案" : "学习与创作流转"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isIdeaProject
              ? "研究之后不再逐页填表：自动创建小说总档、人物与马甲、世界规则、剧情事件和首批章节合同，最后由你统一审批。"
              : "研究只提炼机制。进入原创项目时，仍会保留明确的原创边界。"}
          </p>
        </div>
        {briefs.length ? (
          <div className="border-y py-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div>
                <StatusBadge status={briefs[0].status} />
                <h3 className="mt-3 font-literary text-2xl font-semibold">
                  {briefs[0].title}
                </h3>
              </div>
              <Button onClick={startAutomatic} disabled={automaticPending}>
                {automaticPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Sparkles />
                )}
                {automaticPending ? "正在创建完整档案…" : "自动创建全部档案"}
              </Button>
            </div>
            <div className="mt-6 grid gap-8 lg:grid-cols-2">
              <div>
                <h4 className="text-sm font-medium">可采用原则</h4>
                <p className="prose-novel mt-3 text-sm text-muted-foreground">
                  {briefs[0].principles}
                </p>
              </div>
              <div>
                <h4 className="text-sm font-medium">禁区与风险</h4>
                <p className="prose-novel mt-3 text-sm text-muted-foreground">
                  {briefs[0].avoidances}
                </p>
              </div>
            </div>
            <details className="mt-6 border-t pt-4">
              <summary className="min-h-11 cursor-pointer text-sm font-medium">
                查看完整研究报告
              </summary>
              <p className="prose-novel mt-4 max-w-[75ch] text-sm leading-7 text-muted-foreground">
                {briefs[0].report}
              </p>
            </details>
          </div>
        ) : isIdeaProject ? (
          <EmptyState
            title="创意已保存，继续自动研究"
            description="研究会自动接续完整建档，不需要你填写人物或章节表。"
            action={
              <Button onClick={startAutomatic} disabled={automaticPending}>
                {automaticPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Sparkles />
                )}
                继续研究并自动建档
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="学习简报尚未生成"
            description={`当前有 ${confirmedCount} 条已确认结论。完成证据复核后，即可生成研究报告与学习简报。`}
          />
        )}
      </section>

      <Dialog open={sourceOpen} onOpenChange={setSourceOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">
              添加研究样本
            </DialogTitle>
            <DialogDescription>
              只处理你有权使用的内容。原始文本不会进入小说正史。
            </DialogDescription>
          </DialogHeader>
          <Tabs value={method} onValueChange={setMethod}>
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="manual">手动粘贴</TabsTrigger>
              <TabsTrigger value="file">
                <FileUp />
                文件导入
              </TabsTrigger>
              <TabsTrigger value="url">
                <Link2 />
                公开页面
              </TabsTrigger>
            </TabsList>
            <TabsContent value="manual">
              <form onSubmit={submitManual} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="studio-field-38">样本标题</FieldLabel>
                  <Input
                    id="studio-field-38"
                    name="title"
                    required
                    minLength={2}
                    placeholder="作品名、章节或评论批次"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="studio-field-39">
                      作者 / 笔名
                    </FieldLabel>
                    <Input id="studio-field-39" name="author" />
                  </div>
                  <div>
                    <FieldLabel htmlFor="studio-field-40">
                      平台 / 来源
                    </FieldLabel>
                    <Input id="studio-field-40" name="platform" />
                  </div>
                </div>
                <div>
                  <FieldLabel htmlFor="studio-field-41">
                    来源链接（可选）
                  </FieldLabel>
                  <Input
                    id="studio-field-41"
                    name="url"
                    type="url"
                    placeholder="https://"
                  />
                </div>
                <div>
                  <FieldLabel hint="至少 20 字" htmlFor="studio-field-42">
                    授权文本或评论
                  </FieldLabel>
                  <Textarea
                    id="studio-field-42"
                    name="rawText"
                    required
                    minLength={20}
                    rows={8}
                    placeholder="粘贴作品片段、评论导出文本或人工整理资料…"
                  />
                </div>
                <RightsCheck
                  checked={rightsConfirmed}
                  onChange={setRightsConfirmed}
                />
                <Button
                  className="w-full"
                  disabled={!rightsConfirmed || addManual.isPending}
                >
                  {addManual.isPending ? "正在保存…" : "保存样本"}
                </Button>
              </form>
            </TabsContent>
            <TabsContent value="file">
              <form onSubmit={submitFile} className="space-y-4">
                <div>
                  <FieldLabel hint="最大 5 MB" htmlFor="studio-field-43">
                    选择文件
                  </FieldLabel>
                  <Input
                    id="studio-field-43"
                    type="file"
                    required
                    accept=".txt,.md,.csv,.json,.docx"
                    onChange={e => setFile(e.target.files?.[0] ?? null)}
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    支持
                    TXT、Markdown、CSV、JSON、DOCX。原件存入私有对象存储，解析文本用于研究。
                  </p>
                </div>
                <RightsCheck
                  checked={rightsConfirmed}
                  onChange={setRightsConfirmed}
                />
                <Button
                  className="w-full"
                  disabled={!rightsConfirmed || !file || importFile.isPending}
                >
                  {importFile.isPending ? "正在上传与解析…" : "导入并保存"}
                </Button>
              </form>
            </TabsContent>
            <TabsContent value="url">
              <form onSubmit={submitUrl} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="studio-field-44">
                    公开页面地址
                  </FieldLabel>
                  <Input
                    id="studio-field-44"
                    name="url"
                    type="url"
                    required
                    placeholder="https://example.com/public-work"
                  />
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    系统先检查
                    robots.txt，仅读取无需登录的公开网页；遇到访问控制、超限或解析失败会明确停止。
                  </p>
                </div>
                <RightsCheck
                  checked={rightsConfirmed}
                  onChange={setRightsConfirmed}
                />
                <Button
                  className="w-full"
                  disabled={!rightsConfirmed || fetchPublic.isPending}
                >
                  {fetchPublic.isPending ? "正在检查并采集…" : "检查并采集"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RightsCheck({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 border-y py-3 text-sm leading-6">
      <Checkbox
        checked={checked}
        onCheckedChange={value => onChange(value === true)}
        className="mt-1"
      />
      <span>我确认有权处理这些内容，并同意仅将其用于本项目的研究与分析。</span>
    </label>
  );
}
