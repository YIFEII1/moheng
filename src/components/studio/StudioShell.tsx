import { useEffect, useMemo, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import {
  BookOpenText, CheckSquare2, ChevronDown, Clapperboard, FlaskConical, LayoutDashboard,
  LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, PanelRight, Search,
  Settings, Sun, Workflow,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { LOGIN_PATH } from "@/const";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { StatusBadge } from "./common";
import { formatDate } from "@/lib/utils-app";
import { cn } from "@/lib/utils";

const navigation = [
  { label: "工作台", path: "/", icon: LayoutDashboard },
  { label: "研究中心", path: "/research", icon: FlaskConical },
  { label: "动漫制作", path: "/anime", icon: Clapperboard },
  { label: "任务与审批", path: "/tasks", icon: Workflow },
  { label: "系统与模型", path: "/settings", icon: Settings },
];

function Brand({ compact = false }: { compact?: boolean }) {
  return <Link to="/" className="flex min-h-11 items-center gap-3" aria-label="墨衡工作台首页">
    <span className="whitespace-nowrap font-literary text-2xl font-bold tracking-[-0.12em] text-primary">墨衡</span>
    {!compact && <span className="border-l pl-3 text-[10px] leading-4 tracking-[0.14em] text-muted-foreground">AI NOVEL<br />STUDIO</span>}
  </Link>;
}

function NavItems({ pathname, collapsed = false, mobile = false, onNavigate }: { pathname: string; collapsed?: boolean; mobile?: boolean; onNavigate: () => void }) {
  return <nav className="space-y-1" aria-label="主导航">
    {navigation.map((item) => {
      const active = item.path === "/" ? pathname === "/" : pathname.startsWith(item.path);
      return <Link key={item.path} to={item.path} onClick={() => mobile && onNavigate()} className={cn("flex min-h-11 items-center gap-3 border-l-2 px-3 text-sm transition-colors", active ? "border-primary bg-accent font-medium text-foreground" : "border-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground", collapsed && !mobile && "justify-center px-0")} title={collapsed ? item.label : undefined}>
        <item.icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />{(!collapsed || mobile) && item.label}
      </Link>;
    })}
  </nav>;
}

function ContextPanel() {
  const location = useLocation();
  const dashboard = trpc.system.dashboard.useQuery();
  const currentId = Number(location.pathname.match(/^\/novels\/(\d+)/)?.[1] ?? 0);
  const novel = dashboard.data?.novels.find((item) => item.id === currentId);
  return <div className="space-y-8">
    <section>
      <div className="mb-4 flex items-center gap-2 text-xs font-medium tracking-[0.12em] text-muted-foreground"><CheckSquare2 className="h-4 w-4" />当前上下文</div>
      {novel ? <div>
        <Link to={`/novels/${novel.id}/overview`} className="font-literary text-xl font-semibold underline-offset-4 hover:underline">{novel.title}</Link>
        <p className="mt-2 line-clamp-3 text-sm leading-6 text-muted-foreground">{novel.logline}</p>
        <div className="mt-3"><StatusBadge status={novel.status} /></div>
      </div> : <p className="text-sm leading-6 text-muted-foreground">进入小说项目后，这里会显示当前定位、审批与相关任务。</p>}
    </section>
    <section className="border-t pt-6">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium">待我审批</h2><span className="font-literary text-2xl">{dashboard.data?.pending.length ?? 0}</span></div>
      <div className="hairline-list">
        {dashboard.data?.pending.slice(0, 4).map((item) => <Link key={item.id} to={`/novels/${item.novelId}/canon`} className="block py-3 text-sm hover:text-primary">
          <div className="line-clamp-1">{item.title}</div><div className="mt-1 flex gap-2"><StatusBadge status={item.risk} /><span className="text-xs text-muted-foreground">第 {item.baseVersion} 版</span></div>
        </Link>)}
        {!dashboard.data?.pending.length && <p className="py-3 text-sm text-muted-foreground">没有待审批的正史变更。</p>}
      </div>
    </section>
    <section className="border-t pt-6">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium">最近任务</h2><Link to="/tasks" className="text-xs text-muted-foreground underline-offset-4 hover:underline">全部</Link></div>
      <div className="hairline-list">
        {dashboard.data?.runs.slice(0, 4).map((run) => <Link to="/tasks" key={run.id} className="block py-3">
          <div className="line-clamp-1 text-sm">{run.title}</div><div className="mt-1 flex items-center justify-between gap-2"><StatusBadge status={run.status} /><span className="text-xs text-muted-foreground">{formatDate(run.createdAt)}</span></div>
        </Link>)}
        {!dashboard.data?.runs.length && <p className="py-3 text-sm text-muted-foreground">运行 AI 分析或写作后，可在这里追踪任务。</p>}
      </div>
    </section>
    <p className="border-t pt-5 text-xs leading-5 text-muted-foreground">AI 只生成候选。正文、正史和正式视觉资产均由你确认。</p>
  </div>;
}

export default function StudioShell() {
  const { user, isLoading, logout } = useAuth({ redirectOnUnauthenticated: true, redirectPath: LOGIN_PATH });
  const location = useLocation();
  const navigate = useNavigate();
  const novels = trpc.novel.list.useQuery(undefined, { enabled: !!user });
  const research = trpc.research.list.useQuery(undefined, { enabled: !!user });
  const [collapsed, setCollapsed] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("moheng-theme") === "dark");
  const currentNovel = location.pathname.match(/^\/novels\/(\d+)/)?.[1] ?? "";

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("moheng-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen((value) => !value); }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const activeLabel = useMemo(() => navigation.find((item) => item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path))?.label ?? "小说项目", [location.pathname]);
  if (isLoading) return <div className="flex min-h-dvh items-center justify-center"><Brand /><span className="ml-4 text-sm text-muted-foreground">正在恢复工作区…</span></div>;
  if (!user) return null;

  const go = (path: string) => { navigate(path); setSearchOpen(false); };

  return <div className="min-h-dvh bg-background">
    <header className="sticky top-0 z-40 flex h-16 items-center gap-1 border-b bg-background/95 px-2 backdrop-blur sm:gap-2 sm:px-4 md:gap-3 md:px-6">
      <div className="lg:hidden"><Button variant="ghost" size="icon" aria-label="打开导航" onClick={() => setMobileOpen(true)}><Menu /></Button></div>
      <div className="hidden w-48 shrink-0 lg:block"><Brand compact={collapsed} /></div>
      <div className="lg:hidden"><Brand compact /></div>
      <div className="hidden h-6 w-px bg-border md:block" />
      <div className="hidden min-w-0 md:block md:w-56">
        <Select value={currentNovel} onValueChange={(id) => go(`/novels/${id}/overview`)}>
          <SelectTrigger className="border-0 bg-transparent shadow-none focus:ring-0"><SelectValue placeholder="切换小说项目" /></SelectTrigger>
          <SelectContent>{novels.data?.map((novel) => <SelectItem key={novel.id} value={String(novel.id)}>{novel.title}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="flex-1" />
      <button onClick={() => setSearchOpen(true)} className="hidden h-10 min-w-48 items-center gap-2 border bg-transparent px-3 text-left text-sm text-muted-foreground transition-colors hover:bg-accent md:flex"><Search className="h-4 w-4" /><span className="flex-1">搜索项目</span><kbd className="text-xs">⌘ K</kbd></button>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="搜索项目" onClick={() => setSearchOpen(true)}><Search /></Button>
      <Button variant="ghost" size="icon" aria-label={dark ? "切换浅色模式" : "切换深色模式"} onClick={() => setDark((value) => !value)}>{dark ? <Sun /> : <Moon />}</Button>
      <Button variant="ghost" size="icon" aria-label="查看当前上下文" onClick={() => setContextOpen(true)} className="xl:hidden"><PanelRight /></Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button className="flex min-h-11 items-center gap-2 px-1" aria-label="账户菜单"><Avatar className="h-8 w-8 rounded-sm"><AvatarFallback className="rounded-sm bg-secondary text-xs">{user.name?.slice(0, 1) ?? "作"}</AvatarFallback></Avatar><ChevronDown className="hidden h-3 w-3 md:block" /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem onClick={() => { logout(); toast.success("正在退出工作区"); }}><LogOut className="mr-2 h-4 w-4" />退出登录</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </header>

    <aside className={cn("fixed bottom-0 left-0 top-16 z-30 hidden flex-col border-r bg-sidebar-background transition-[width] lg:flex", collapsed ? "w-[72px]" : "w-56")}>
      <div className="flex-1 overflow-y-auto p-3"><NavItems pathname={location.pathname} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
        {currentNovel && <div className="mt-7 border-t pt-5">{!collapsed && <p className="mb-2 px-3 text-xs text-muted-foreground">当前小说</p>}<Link to={`/novels/${currentNovel}/overview`} className={cn("flex min-h-11 items-center gap-3 px-3 text-sm hover:bg-accent", collapsed && "justify-center px-0")}><BookOpenText className="h-4 w-4" />{!collapsed && "返回小说工作区"}</Link></div>}
      </div>
      <div className="border-t p-3"><Button variant="ghost" className={cn("w-full", collapsed ? "px-0" : "justify-start")} onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "展开导航" : "收起导航"}>{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}{!collapsed && "收起导航"}</Button></div>
    </aside>

    <div className={cn("transition-[margin] lg:mr-0", collapsed ? "lg:ml-[72px]" : "lg:ml-56", "xl:mr-72")}>
      <main className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-[1600px] p-4 pb-[max(2rem,env(safe-area-inset-bottom))] md:p-8">
        <div className="mb-5 flex items-center gap-2 text-xs text-muted-foreground lg:hidden"><span>{activeLabel}</span>{currentNovel && <><span>/</span><span>{novels.data?.find((n) => String(n.id) === currentNovel)?.title}</span></>}</div>
        <Outlet />
      </main>
    </div>

    <aside className="fixed bottom-0 right-0 top-16 z-30 hidden w-72 overflow-y-auto border-l bg-background p-5 xl:block"><ContextPanel /></aside>

    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}><SheetContent side="left" className="w-[86vw] max-w-xs p-4"><SheetHeader className="mb-6 text-left"><SheetTitle><Brand /></SheetTitle><SheetDescription>前往工作台、研究中心、任务审批或系统设置。</SheetDescription></SheetHeader><NavItems pathname={location.pathname} mobile onNavigate={() => setMobileOpen(false)} /></SheetContent></Sheet>
    <Sheet open={contextOpen} onOpenChange={setContextOpen}><SheetContent side="right" className="w-[92vw] max-w-sm overflow-y-auto p-5"><SheetHeader className="mb-6 text-left"><SheetTitle>创作上下文</SheetTitle><SheetDescription>查看当前小说定位、待审批变更与最近任务。</SheetDescription></SheetHeader><ContextPanel /></SheetContent></Sheet>

    <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
      <CommandInput placeholder="搜索研究或小说项目…" />
      <CommandList><CommandEmpty>没有匹配项目，可先在研究中心或工作台创建。</CommandEmpty>
        <CommandGroup heading="小说项目">{novels.data?.map((novel) => <CommandItem key={novel.id} onSelect={() => go(`/novels/${novel.id}/overview`)}><BookOpenText className="mr-2 h-4 w-4" />{novel.title}<span className="ml-auto text-xs text-muted-foreground">{novel.genre}</span></CommandItem>)}</CommandGroup>
        <CommandGroup heading="动漫制作"><CommandItem onSelect={() => go("/anime")}><Clapperboard className="mr-2 h-4 w-4" />动漫制作工作区</CommandItem></CommandGroup>
        <CommandGroup heading="研究项目">{research.data?.map((item) => <CommandItem key={item.id} onSelect={() => go(`/research/${item.id}`)}><FlaskConical className="mr-2 h-4 w-4" />{item.title}<span className="ml-auto text-xs text-muted-foreground">{item.genre}</span></CommandItem>)}</CommandGroup>
      </CommandList>
    </CommandDialog>
  </div>;
}
