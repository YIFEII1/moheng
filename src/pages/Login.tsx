import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { BookOpenText, LoaderCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { trpc } from "@/providers/trpc";

export default function Login() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const { user, isLoading } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const login = trpc.auth.login.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      navigate("/", { replace: true });
    },
  });

  useEffect(() => {
    if (user) navigate("/", { replace: true });
  }, [user, navigate]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    login.mutate({ username: username.trim(), password });
  };

  if (isLoading || user) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background">
        <BookOpenText className="mr-3 h-5 w-5 text-primary" />
        <span className="text-sm text-muted-foreground">正在进入工作区…</span>
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-[1.15fr_1fr]">
      <section className="flex flex-col justify-between border-b p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:border-b-0 lg:border-r lg:p-12">
        <div className="flex items-center gap-3">
          <BookOpenText className="h-5 w-5 text-primary" strokeWidth={1.5} />
          <span className="font-literary text-2xl font-bold tracking-[-0.12em] text-primary">
            墨衡
          </span>
          <span className="border-l pl-3 text-[10px] tracking-[0.14em] text-muted-foreground">
            AI NOVEL STUDIO
          </span>
        </div>
        <div className="max-w-2xl py-16">
          <p className="mb-4 text-xs tracking-[0.2em] text-muted-foreground">
            FROM EVIDENCE TO CANON
          </p>
          <h1 className="font-literary text-4xl font-semibold leading-tight md:text-6xl">
            让研究、人物、正文与正史，
            <br />
            在同一条创作长河里有据可循。
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-7 text-muted-foreground">
            面向长篇中文小说的云端工作台。AI
            只提供候选，你保留正文、设定、正史与视觉资产的最终决定权。
          </p>
        </div>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4" />
          研究资料与小说正史隔离，业务内容保存在你的云端工作区。
        </p>
      </section>
      <section className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-sm border-y py-8">
          <p className="text-xs tracking-[0.16em] text-muted-foreground">
            AUTHOR ACCESS
          </p>
          <h2 className="mt-3 font-literary text-3xl font-semibold">
            回到你的作品
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            输入你的工作台账号和密码。此工作区仅供账号所有者使用，不开放注册。
          </p>
          <form className="mt-8 space-y-5" onSubmit={submit}>
            <div className="space-y-2">
              <label htmlFor="login-username" className="text-sm font-medium">
                账号
              </label>
              <Input
                id="login-username"
                name="username"
                autoComplete="username"
                autoFocus
                required
                maxLength={64}
                value={username}
                onChange={event => {
                  setUsername(event.target.value);
                  if (login.error) login.reset();
                }}
                placeholder="输入工作台账号"
                className="min-h-12"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="login-password" className="text-sm font-medium">
                密码
              </label>
              <Input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
                value={password}
                onChange={event => {
                  setPassword(event.target.value);
                  if (login.error) login.reset();
                }}
                placeholder="输入工作台密码"
                className="min-h-12"
                aria-describedby={login.error ? "login-error" : undefined}
              />
            </div>
            {login.error && (
              <p
                id="login-error"
                role="alert"
                className="border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {login.error.message}
              </p>
            )}
            <Button
              type="submit"
              className="min-h-12 w-full"
              size="lg"
              disabled={login.isPending || !username.trim() || !password}
            >
              {login.isPending && <LoaderCircle className="animate-spin" />}
              {login.isPending ? "正在登录…" : "进入工作台"}
            </Button>
          </form>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            登录即表示你仅上传或采集有权处理的研究资料。
          </p>
        </div>
      </section>
    </main>
  );
}
