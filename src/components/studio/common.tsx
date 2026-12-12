import type { ReactNode } from "react";
import { AlertCircle, Inbox, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 border-b pb-6 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-2 text-xs font-medium tracking-[0.16em] text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h1 className="font-literary text-3xl font-semibold leading-tight md:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center border border-dashed px-6 py-12 text-center">
      <Inbox className="mb-4 h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
      <h3 className="font-literary text-xl font-semibold">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "正在读取工作区" }: { label?: string }) {
  return (
    <div
      className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted-foreground"
      role="status"
    >
      <LoaderCircle className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div
      className="my-6 flex flex-col gap-3 border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error instanceof Error ? error.message : "数据读取失败"}</span>
      </div>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          重新读取
        </Button>
      )}
    </div>
  );
}

const labels: Record<string, string> = {
  collecting: "收集中",
  analyzing: "分析中",
  brief_ready: "简报就绪",
  archived: "已归档",
  ready: "可分析",
  analyzed: "已分析",
  failed: "失败",
  pending: "待复核",
  confirmed: "已确认",
  rejected: "已拒绝",
  planning: "策划中",
  writing: "连载中",
  completed: "已完成",
  planned: "待写正文",
  draft: "草稿",
  review: "待审批",
  approved: "已确认",
  candidate: "候选",
  running: "运行中",
  waiting_approval: "等待审批",
  succeeded: "已完成",
  canceled: "已取消",
  queued: "排队中",
  brief: "Brief",
  low: "低风险",
  medium: "中风险",
  high: "高风险",
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const danger = ["failed", "rejected", "high"].includes(status);
  const active = [
    "running",
    "analyzing",
    "pending",
    "review",
    "waiting_approval",
    "medium",
  ].includes(status);
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-sm border bg-transparent px-2 py-0.5 text-xs font-normal",
        danger && "border-destructive/40 text-destructive",
        active && "border-primary/40 text-primary",
        className
      )}
    >
      {labels[status] ?? status}
    </Badge>
  );
}

export function FieldLabel({
  children,
  hint,
  htmlFor,
}: {
  children: ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {children}
      </label>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="px-4 py-5 first:pl-0">
      <div className="font-literary text-3xl font-semibold">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
