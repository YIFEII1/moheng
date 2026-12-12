import * as cookie from "cookie";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { Session } from "@contracts/constants";
import { getSessionCookieOptions } from "./lib/cookies";
import { createRouter, authedQuery, publicQuery } from "./middleware";
import { env } from "./lib/env";
import { findUserByUnionId, upsertUser } from "./queries/users";
import { signSessionToken } from "./session";
import {
  LOCAL_USER_UNION_ID,
  LoginAttemptLimiter,
  verifyLocalCredentials,
} from "./local-auth";

const loginAttempts = new LoginAttemptLimiter();

function sessionCookie(
  name: string,
  value: string,
  headers: Headers,
  maxAge: number
): string {
  const options = getSessionCookieOptions(headers);
  return cookie.serialize(name, value, {
    httpOnly: options.httpOnly,
    path: options.path,
    sameSite: options.sameSite?.toLowerCase() as "lax" | "none",
    secure: options.secure,
    maxAge,
  });
}

function setSessionCookie(
  ctx: { req: Request; resHeaders: Headers },
  token: string
): void {
  ctx.resHeaders.append(
    "set-cookie",
    sessionCookie(
      Session.cookieName,
      token,
      ctx.req.headers,
      Session.maxAgeMs / 1000
    )
  );
  ctx.resHeaders.append(
    "set-cookie",
    sessionCookie(Session.legacyCookieName, "", ctx.req.headers, 0)
  );
}

function clearSessionCookies(ctx: { req: Request; resHeaders: Headers }): void {
  for (const name of [Session.cookieName, Session.legacyCookieName]) {
    ctx.resHeaders.append(
      "set-cookie",
      sessionCookie(name, "", ctx.req.headers, 0)
    );
  }
}

function loginAttemptKey(headers: Headers, username: string): string {
  const address =
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown";
  return `${address}:${username}`;
}

export const authRouter = createRouter({
  me: publicQuery.query(opts => opts.ctx.user ?? null),
  login: publicQuery
    .input(
      z.object({
        username: z.string().trim().min(1).max(64),
        password: z.string().min(1).max(256),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const attemptKey = loginAttemptKey(ctx.req.headers, input.username);
      const retryAfter = loginAttempts.retryAfterSeconds(attemptKey);
      if (retryAfter > 0) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `登录尝试次数过多，请 ${Math.ceil(retryAfter / 60)} 分钟后再试`,
        });
      }

      if (!(await verifyLocalCredentials(input.username, input.password))) {
        loginAttempts.recordFailure(attemptKey);
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "账号或密码错误",
        });
      }
      loginAttempts.recordSuccess(attemptKey);

      await upsertUser({
        unionId: LOCAL_USER_UNION_ID,
        name: input.username,
        avatar: null,
        role: "admin",
        lastSignInAt: new Date(),
      });
      const user = await findUserByUnionId(LOCAL_USER_UNION_ID);
      if (!user)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "账号初始化失败",
        });

      const token = await signSessionToken({
        unionId: LOCAL_USER_UNION_ID,
        clientId: env.appId,
      });
      setSessionCookie(ctx, token);
      return user;
    }),
  logout: authedQuery.mutation(async ({ ctx }) => {
    clearSessionCookies(ctx);
    return { success: true };
  }),
});
