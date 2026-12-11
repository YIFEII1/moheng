import { oauthEndpoints } from "./oauth-env";
import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value && process.env.NODE_ENV === "production") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value ?? "";
}

function basePath(): string {
  const segments = (process.env.APP_BASE_PATH ?? "/").split("/").filter(Boolean);
  return segments.length ? `/${segments.join("/")}/` : "/";
}

export const env = {
  appId: required("APP_ID"),
  appSecret: required("APP_SECRET"),
  isProduction: process.env.NODE_ENV === "production",
  databaseUrl: required("DATABASE_URL"),
  kimiAuthUrl: oauthEndpoints.KIMI_AUTH_URL ?? required("KIMI_AUTH_URL"),
  kimiOpenUrl: oauthEndpoints.KIMI_OPEN_URL ?? required("KIMI_OPEN_URL"),
  ownerUnionId: process.env.OWNER_UNION_ID ?? "",
  appBasePath: basePath(),
};
