import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUpRight, Plus } from "lucide-react";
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
  StatusBadge,
} from "@/components/studio/common";
import { formatDate } from "@/lib/utils-app";
import { IdeaLaunchDialog } from "@/components/studio/IdeaLaunchDialog";

export default function ResearchListPage() {
  const utils = trpc.useUtils();
  const navigate = useNavigate();
  const query = trpc.research.list.useQuery();
  const [open, setOpen] = useState(false);
  const create = trpc.research.create.useMutation({
    onSuccess: async result => {
      await utils.research.list.invalidate();
      toast.success("研究项目已创建");
      navigate(`/research/${result.id}`);
    },
    onError: error => toast.error(error.message),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      title: String(form.get("title")),
      genre: String(form.get("genre")),
      audience: String(form.get("audience")),
      goal: String(form.get("goal")),
    });
  }
  return (
    <div className="panel-enter space-y-8">
      <PageHeader
        eyebrow="RESEARCH & EVIDENCE"
        title="题材研究中心"
        description="原创创意可直接自动研究并生成整套档案；参考样本则保留证据复核。两条路径最终都由你审批。"
        actions={
          <>
            <IdeaLaunchDialog triggerLabel="创意自动立项" />
            <Button variant="outline" onClick={() => setOpen(true)}>
              <Plus />
              新建样本研究
            </Button>
          </>
        }
      />
      {query.isLoading && <LoadingState />}
      {query.error && (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      )}
      {query.data &&
        (query.data.length ? (
          <div className="border-t">
            {query.data.map(item => (
              <Link
                to={`/research/${item.id}`}
                key={item.id}
                className="group grid gap-4 border-b py-6 md:grid-cols-[minmax(0,1fr)_160px_110px_24px] md:items-center"
              >
                <div>
                  <h2 className="font-literary text-2xl font-semibold group-hover:text-primary">
                    {item.title}
                  </h2>
                  <p className="mt-2 line-clamp-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                    {item.goal}
                  </p>
                </div>
                <div className="text-sm text-muted-foreground">
                  {item.sourceCount} 份材料
                  <br />
                  {item.findingCount} 条有效结论
                </div>
                <div>
                  <StatusBadge status={item.status} />
                  <p className="mt-2 text-xs text-muted-foreground">
                    {formatDate(item.updatedAt)}
                  </p>
                </div>
                <ArrowUpRight className="hidden h-4 w-4 md:block" />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="从一段创意或一份样本开始"
            description="原创创意会自动研究并生成全部候选档案；样本研究可手动粘贴、导入文件或读取合规公开页面。"
            action={
              <IdeaLaunchDialog triggerLabel="输入创意，自动研究并建档" />
            }
          />
        ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-literary text-2xl">
              创建题材研究
            </DialogTitle>
            <DialogDescription>
              明确题材、读者和要回答的问题。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="studio-field-48">研究名称</FieldLabel>
              <Input id="studio-field-48" name="title" required minLength={2} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="studio-field-49">题材</FieldLabel>
                <Input id="studio-field-49" name="genre" required />
              </div>
              <div>
                <FieldLabel htmlFor="studio-field-50">目标读者</FieldLabel>
                <Input id="studio-field-50" name="audience" required />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="studio-field-51">研究问题</FieldLabel>
              <Textarea
                id="studio-field-51"
                name="goal"
                required
                minLength={5}
                rows={4}
              />
            </div>
            <Button className="w-full" disabled={create.isPending}>
              {create.isPending ? "正在创建…" : "创建研究"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
