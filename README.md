# 墨衡 · AI 小说创作工作台

从授权研究样本、学习简报、人物与世界规则，到章节合同、候选正文、正史审批、视觉资产和导出的单人创作工作台。

## 技术栈

React 19、TypeScript、Vite、Hono、tRPC、Drizzle ORM、MariaDB。文本模型通过阿里百炼 OpenAI 兼容接口调用；登录与私有对象存储沿用 Kimi 平台配置。

## 日常检查

```bash
npm run check
npm run lint
npm test
npm run build
```

测试覆盖部署子路径、章节合同边界、AI 总超时、结构化输出错误和失败任务记录。真实模型与浏览器端到端验收仍需在部署后执行，单元测试不替代真实生成。

## 生产构建

默认环境文件为 `/var/www/moheng/moheng.env`，也可用 `MOHENG_ENV_FILE` 指定其他路径。生产构建会读取该文件，但不会把服务端密钥写入前端；仅 `VITE_` 前缀变量会暴露给浏览器。

```bash
export PATH=/var/www/moheng/runtime/node/bin:$PATH
npm run build:production
systemctl restart moheng
```

`build:production` 依次执行类型检查、自动化测试、构建和产物校验。默认部署前缀为 `/moheng/`，HTML 静态资源、PWA manifest 与 Service Worker 必须保持一致；缺少 `VITE_KIMI_AUTH_URL` 或 `VITE_APP_ID` 时会直接阻止构建，避免产出能打开但无法登录的页面。

只重启 `moheng`，不要重启或改动其他平台服务。nginx 使用现有 `/moheng/` location，本地服务继续监听 `127.0.0.1:8120`。

## AI 调用约束

- 默认模型由百炼 `/models` 清单动态确认，不在调用方硬编码。
- 模型清单读取与生成共享总截止时间，默认且最长 240 秒。
- `maxRetries` 固定为 0；超时或失败不会自动重新计费，需人工确认后重试。
- AI 结果先通过 Zod 长度与结构校验，再写数据库。章节合同的 POV 上限为 120 字，与编辑器及数据库一致。
- 原始失败写入服务端日志，任务中心保留可读错误；正式正文不会被失败任务覆盖。

## 数据边界

密钥、会话令牌、环境文件、缓存和测试产物不得提交 Git。功能测试使用独立测试账号与明确标记的数据，结束后同时清理数据库记录和对象存储文件，不复用或删除正式创作数据。
