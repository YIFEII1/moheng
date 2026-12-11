import { generateObject, generateText, type LanguageModel } from "ai";
import type { ZodType } from "zod";
import { AiMisconfigured, AiTransient, AiUnavailable, ContentRejected, classifyAiError, createKimiGateway, listModels } from "../ai-client";

let gateway: ReturnType<typeof createKimiGateway> | undefined;

export async function currentModel(): Promise<LanguageModel> {
  const { defaultModelId } = await listModels();
  gateway ??= createKimiGateway();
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
      providerOptions: { "kimi-gw": { max_completion_tokens: 8192 } },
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
      providerOptions: { "kimi-gw": { max_completion_tokens: 8192 } },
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
  if (mapped instanceof AiUnavailable) return "额度耗尽，此功能不可用，请管理员在 Kimi 充值";
  if (mapped instanceof AiMisconfigured) return "AI 配置异常，请发布或重新打开站点后重试";
  if (mapped instanceof ContentRejected) return "内容未通过安全审查，请调整输入后重试";
  if (mapped instanceof AiTransient) return `${mapped.message}。为避免重复计费，请确认后人工重试`;
  return mapped.message || "AI 调用失败";
}
