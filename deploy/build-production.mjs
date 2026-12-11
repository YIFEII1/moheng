import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = process.env.MOHENG_ENV_FILE ?? "/var/www/moheng/moheng.env";
if (existsSync(envFile)) process.loadEnvFile(envFile);
process.env.APP_BASE_PATH = process.env.APP_BASE_PATH || "/moheng/";

for (const name of ["VITE_KIMI_AUTH_URL", "VITE_APP_ID"]) {
  if (!process.env[name]?.trim()) throw new Error(`生产构建缺少 ${name}，请检查 ${envFile}`);
}

function run(args, command = "npm") {
  const result = spawnSync(command, args, { cwd: root, env: process.env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(["run", "check"]);
run(["test"]);
run(["run", "build"]);
run(["deploy/verify-production-build.mjs"], process.execPath);
