import { generateObject, generateText, type LanguageModel } from "ai";
import type { ZodType } from "zod";
import { AiMisconfigured, AiTransient, AiUnavailable, ContentRejected, classifyAiError } from "../ai-client";
import { createDashScopeGateway, listModels } from "./dashscope";

let gateway: ReturnType<typeof createDashScopeGateway> | undefined;

export async function currentModel(): Promise<LanguageModel> {
  const { defaultModelId } = await listModels();
  gateway ??= createDashScopeGateway();
  return gateway(defaultModelId);
}

export async function structured<T>(system: string, prompt: string, schema: ZodType<T>): Promise<T> {
  try {
    const result = await generateObject({
      model: await currentModel(),
      system,
      prompt,
      schema,
      maxRetries: 0,
      providerOptions: { dashscope: { max_completion_tokens: 8192 } },
    });
    return result.object;
  } catch (error) {
    throw classifyAiError(error);
  }
}

export async function prose(system: string, prompt: string): Promise<string> {
  try {
    const result = await generateText({
      model: await currentModel(),
      system,
      prompt,
      maxRetries: 0,
      providerOptions: { dashscope: { max_completion_tokens: 8192 } },
    });
    if (!result.text.trim()) throw new AiTransient("模型返回了空内容，请人工重试");
    return result.text;
  } catch (error) {
    throw classifyAiError(error);
  }
}

export function aiMessage(error: unknown): string {
  if (error instanceof Error && /Failed query:|ER_DATA_TOO_LONG|SQLITE_|MYSQL|Database/i.test(error.message)) {
    return "生成结果保存失败，正式内容未改变，请人工重试";
  }
  const mapped = classifyAiError(error);
  if (mapped instanceof AiUnavailable) return "模型额度耗尽或模型不可用，请管理员检查阿里百炼额度与模型配置";
  if (mapped instanceof AiMisconfigured) return "AI 配置异常，请管理员检查服务端阿里百炼配置";
  if (mapped instanceof ContentRejected) return "内容未通过安全审查，请调整输入后重试";
  if (mapped instanceof AiTransient) return `${mapped.message}。为避免重复计费，请确认后人工重试`;
  return mapped.message || "AI 调用失败";
}
