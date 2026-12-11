import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeBasePath } from "../app-path.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = normalizeBasePath(process.env.APP_BASE_PATH);
const html = readFileSync(path.join(root, "dist/public/index.html"), "utf8");
const manifest = JSON.parse(readFileSync(path.join(root, "dist/public/manifest.webmanifest"), "utf8"));
const sw = readFileSync(path.join(root, "dist/public/sw.js"), "utf8");
const registerSw = readFileSync(path.join(root, "dist/public/registerSW.js"), "utf8");

const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
for (const url of assetUrls) {
  if (url.startsWith("/") && !url.startsWith(base)) {
    throw new Error(`生产资源缺少基础路径 ${base}: ${url}`);
  }
}
if (!html.includes(`${base}assets/`)) throw new Error(`生产入口未引用 ${base}assets/`);
if (manifest.start_url !== base || manifest.scope !== base) throw new Error("PWA manifest 的 start_url/scope 与部署路径不一致");
if (!sw.includes('url:"assets/')) throw new Error("Service Worker 预缓存清单缺少静态资源");
if (!registerSw.includes(`register('${base}sw.js'`) || !registerSw.includes(`scope: '${base}'`)) {
  throw new Error("Service Worker 注册路径或 scope 与生产基础路径不一致");
}
console.log(`生产构建校验通过：${base}，HTML、静态资源、manifest 与 Service Worker 路径一致。`);
