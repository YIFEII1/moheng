import "dotenv/config";
import { normalizeBasePath } from "../../app-path";

function required(name: string): string {
  const value = process.env[name];
  if (!value && process.env.NODE_ENV === "production") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value ?? "";
}

export const env = {
  appId: required("APP_ID"),
  appSecret: required("APP_SECRET"),
  isProduction: process.env.NODE_ENV === "production",
  databaseUrl: required("DATABASE_URL"),
  localAuthUsername: required("LOCAL_AUTH_USERNAME"),
  localAuthPasswordHash: required("LOCAL_AUTH_PASSWORD_HASH"),
  ownerUnionId: process.env.OWNER_UNION_ID ?? "",
  appBasePath: normalizeBasePath(process.env.APP_BASE_PATH),
};
