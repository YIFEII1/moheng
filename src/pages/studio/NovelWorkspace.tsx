import { Link, Outlet, useLocation, useParams } from "react-router";
import { trpc } from "@/providers/trpc";
import {
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/studio/common";
import { cn } from "@/lib/utils";
import type { NovelDetail } from "./novel-types";

const sections = [
  ["overview", "创作定位"],
  ["characters", "人物"],
  ["world", "世界设定"],
  ["plot", "剧情"],
  ["chapters", "正文"],
  ["canon", "正史审批"],
  ["visuals", "视觉资产"],
  ["export", "导出交付"],
];

export default function NovelWorkspace() {
  const id = Number(useParams().id);
  const location = useLocation();
  const detail = trpc.novel.detail.useQuery({ id });
  const active = location.pathname.split("/").pop() || "overview";
  if (detail.isLoading) return <LoadingState label="正在组装小说工作区" />;
  if (detail.error || !detail.data)
    return <ErrorState error={detail.error} retry={() => detail.refetch()} />;
  const novel = detail.data.novel;
  const awaitingBlueprintApproval =
    detail.data.brief?.status === "draft" ||
    detail.data.people.some(person => person.status === "candidate") ||
    detail.data.rules.some(rule => rule.status === "candidate");
  return (
    <div>
      <div className="mb-6 border-b pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/"
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            工作台
          </Link>
          <span className="text-xs text-muted-foreground">/</span>
          <StatusBadge status={novel.status} />
          {awaitingBlueprintApproval && (
            <Link to={`/novels/${id}/overview`} aria-label="前往整套档案总审批">
              <StatusBadge status="waiting_approval" />
            </Link>
          )}
          <span className="text-xs text-muted-foreground">
            {novel.genre} · {detail.data.chapters.length} 章
          </span>
        </div>
        <h1 className="mt-3 font-literary text-3xl font-semibold md:text-4xl">
          {novel.title}
        </h1>
      </div>
      <nav
        className="mb-8 flex gap-1 overflow-x-auto border-b pb-px"
        aria-label="小说项目分区"
      >
        {sections.map(([path, label]) => (
          <Link
            key={path}
            to={`/novels/${id}/${path}`}
            className={cn(
              "min-h-11 shrink-0 border-b-2 px-3 py-2 text-sm transition-colors",
              active === path
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
            {path === "canon" &&
              !!detail.data.changes.filter(c => c.status === "pending")
                .length && (
                <span className="ml-2 text-xs text-primary">
                  {
                    detail.data.changes.filter(c => c.status === "pending")
                      .length
                  }
                </span>
              )}
          </Link>
        ))}
      </nav>
      <Outlet context={detail.data satisfies NovelDetail} />
    </div>
  );
}
