import { generateObject, generateText, type LanguageModel } from "ai";
import type { ZodType } from "zod";
import { AiMisconfigured, AiTransient, AiUnavailable, ContentRejected, classifyAiError } from "../ai-client";
import { createDashScopeGateway, listModels } from "./dashscope";
import { log } from "../lib/logger";

let gateway: ReturnType<typeof createDashScopeGateway> | undefined;

const DEFAULT_REQUEST_TIMEOUT_MS = 240_000;

// qwen4-max 的思考与可见回答共享 max_completion_tokens。结构化任务不需要
// 长篇推理；显式降低思考强度并为 JSON 预留空间，避免思考耗尽后返回空 content。
const GENERATION_PROVIDER_OPTIONS = {
  dashscope: { max_completion_tokens: 16_384, reasoning_effort: "low" },
} as const;

export function modelRequestTimeoutMs(): number {
  const raw = process.env.AI_REQUEST_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_REQUEST_TIMEOUT_MS;
  const configured = Number(raw);
  if (!Number.isFinite(configured)) return DEFAULT_REQUEST_TIMEOUT_MS;
  return Math.min(DEFAULT_REQUEST_TIMEOUT_MS, Math.max(5000, Math.round(configured)));
}

function generationError(error: unknown, signal: AbortSignal, timeoutMs: number): Error {
  if (signal.aborted) return new AiTransient(`模型生成超过 ${Math.round(timeoutMs / 1000)} 秒，任务已终止`);
  if (error instanceof Error && error.name === "AI_NoObjectGeneratedError") {
    const detail = error as Error & {
      cause?: unknown;
      finishReason?: unknown;
      text?: unknown;
      usage?: unknown;
      response?: { modelId?: unknown };
    };
    log.error("structured model output rejected", {
      finishReason: typeof detail.finishReason === "string" ? detail.finishReason : undefined,
      modelId: typeof detail.response?.modelId === "string" ? detail.response.modelId : undefined,
      textLength: typeof detail.text === "string" ? detail.text.length : undefined,
      usage: detail.usage,
      cause: detail.cause instanceof Error
        ? { name: detail.cause.name, message: detail.cause.message }
        : undefined,
    });
    const mapped = new AiTransient("模型未返回完整有效的结构化结果，请检查输出长度或人工重试");
    mapped.cause = error;
    return mapped;
  }
  return classifyAiError(error);
}

export async function currentModel(signal?: AbortSignal): Promise<LanguageModel> {
  const { defaultModelId } = await listModels(signal);
  gateway ??= createDashScopeGateway();
  return gateway(defaultModelId);
}

export async function structured<T>(system: string, prompt: string, schema: ZodType<T>): Promise<T> {
  const timeoutMs = modelRequestTimeoutMs();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const result = await generateObject({
      model: await currentModel(signal),
      system,
      prompt,
      schema,
      maxRetries: 0,
      abortSignal: signal,
      providerOptions: GENERATION_PROVIDER_OPTIONS,
    });
    return result.object;
  } catch (error) {
    throw generationError(error, signal, timeoutMs);
  }
}

export async function prose(system: string, prompt: string): Promise<string> {
  const timeoutMs = modelRequestTimeoutMs();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const result = await generateText({
      model: await currentModel(signal),
      system,
      prompt,
      maxRetries: 0,
      abortSignal: signal,
      providerOptions: GENERATION_PROVIDER_OPTIONS,
    });
    if (!result.text.trim()) {
      log.error("prose model output empty", {
        finishReason: result.finishReason,
        modelId: result.response?.modelId,
        usage: result.usage,
      });
      throw new AiTransient("模型返回了空内容，请人工重试");
    }
    return result.text;
  } catch (error) {
    throw generationError(error, signal, timeoutMs);
  }
}

export function aiMessage(error: unknown): string {
  if (error instanceof Error && /Failed query:|ER_DATA_TOO_LONG|SQLITE_|MYSQL|Database/i.test(error.message)) {
    const field = error.message.match(/Data too long for column '([^']+)'/)?.[1];
    return field
      ? `生成结果保存失败：字段 ${field} 超出长度限制，正式内容未改变；原始错误已记录到服务端日志`
      : "生成结果保存失败，正式内容未改变；原始错误已记录到服务端日志，请人工重试";
  }
  const mapped = classifyAiError(error);
  if (mapped instanceof AiUnavailable) return "模型额度耗尽或模型不可用，请管理员检查阿里百炼额度与模型配置";
  if (mapped instanceof AiMisconfigured) return "AI 配置异常，请管理员检查服务端阿里百炼配置";
  if (mapped instanceof ContentRejected) return "内容未通过安全审查，请调整输入后重试";
  if (mapped instanceof AiTransient) return `${mapped.message}。为避免重复计费，请确认后人工重试`;
  return mapped.message || "AI 调用失败";
}
