import type { CookieOptions } from "hono/utils/cookie";
import { env } from "./env";

function isLocalhost(headers: Headers): boolean {
  const host = headers.get("host") || "";
  return host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
}

export function getSessionCookieOptions(headers: Headers): CookieOptions {
  const localhost = isLocalhost(headers);
  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = localhost ? false : forwardedProto ? forwardedProto === "https" : true;

  return {
    httpOnly: true,
    path: env.appBasePath,
    sameSite: secure ? "None" : "Lax",
    secure,
  };
}
