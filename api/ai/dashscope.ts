import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  AiMisconfigured,
  AiTransient,
  AiUnavailable,
  mapAiError,
  type ModelInfo,
  type ModelList,
} from "../ai-client";

const DEFAULT_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const DEFAULT_MODEL_IDS = [
  "qwen4-max",
  "glm-5.4",
  "kimi-k3.1-pro",
  "deepseek-v4.1-flash-1017",
  "deepseek-v4.1-flash",
  "qwen4-35b-a3b",
];

function config() {
  const apiKey = process.env.DASHSCOPE_API_KEY?.trim();
  if (!apiKey) throw new AiMisconfigured("服务端未配置 DASHSCOPE_API_KEY");
  const baseUrl = (process.env.DASHSCOPE_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  return { apiKey, baseUrl };
}

function configuredModelIds() {
  return (process.env.DASHSCOPE_MODEL_IDS?.trim() || DEFAULT_MODEL_IDS.join(","))
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function createDashScopeGateway() {
  const { apiKey, baseUrl } = config();
  return createOpenAICompatible({
    name: "dashscope",
    baseURL: baseUrl,
    apiKey,
    includeUsage: true,
    supportsStructuredOutputs: true,
  });
}

export async function listModels(parentSignal?: AbortSignal): Promise<ModelList> {
  const { apiKey, baseUrl } = config();
  const listTimeout = AbortSignal.timeout(15_000);
  const signal = parentSignal ? AbortSignal.any([parentSignal, listTimeout]) : listTimeout;
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
  } catch {
    throw new AiTransient("无法连接阿里百炼读取模型清单，请稍后重试");
  }

  const text = await response.text();
  if (!response.ok) {
    let body: { error?: { type?: string; message?: string }; message?: string } | undefined;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    throw mapAiError(response.status, body, text);
  }

  let body: { data?: Array<Record<string, unknown>> };
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new AiTransient("阿里百炼模型清单响应无法解析");
  }

  const available = new Set((body.data ?? []).map((model) => String(model.id ?? "")));
  const preferred = configuredModelIds();
  const models: ModelInfo[] = preferred
    .filter((id) => available.has(id))
    .map((id) => ({ id, displayName: id }));
  const requestedDefault = process.env.DASHSCOPE_DEFAULT_MODEL?.trim() || preferred[0];
  const defaultModelId = models.some((model) => model.id === requestedDefault)
    ? requestedDefault
    : models[0]?.id;

  if (!defaultModelId) throw new AiUnavailable("阿里百炼未返回配置清单中的可用文本模型");
  return { models, defaultModelId };
}
