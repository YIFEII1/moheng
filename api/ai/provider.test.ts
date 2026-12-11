import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateObject, generateText } from "ai";
import { z } from "zod";
import { AiTransient } from "../ai-client";
import { log } from "../lib/logger";
import { aiMessage, modelRequestTimeoutMs, prose, structured } from "./provider";

vi.mock("ai", () => ({ generateObject: vi.fn(), generateText: vi.fn() }));
vi.mock("./dashscope", () => ({
  listModels: vi.fn().mockResolvedValue({ defaultModelId: "test-model", models: [{ id: "test-model" }] }),
  createDashScopeGateway: vi.fn(() => () => ({ modelId: "test-model" })),
}));

const objectMock = vi.mocked(generateObject);
const textMock = vi.mocked(generateText);

beforeEach(() => {
  objectMock.mockReset();
  textMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.AI_REQUEST_TIMEOUT_MS;
});

describe("AI provider deadlines", () => {
  it("uses a bounded 240 second default without automatic retries", async () => {
    objectMock.mockResolvedValue({ object: { answer: "正常" } } as never);
    await expect(structured("system", "prompt", z.object({ answer: z.string() }))).resolves.toEqual({ answer: "正常" });
    expect(modelRequestTimeoutMs()).toBe(240_000);
    expect(objectMock).toHaveBeenCalledOnce();
    expect(objectMock.mock.calls[0][0]).toMatchObject({
      maxRetries: 0,
      abortSignal: expect.any(AbortSignal),
      providerOptions: { dashscope: { max_completion_tokens: 16_384, reasoning_effort: "low" } },
    });
  });

  it("applies the same total deadline to prose generation", async () => {
    textMock.mockResolvedValue({ text: "候选正文" } as never);
    await expect(prose("system", "prompt")).resolves.toBe("候选正文");
    expect(textMock.mock.calls[0][0]).toMatchObject({
      maxRetries: 0,
      abortSignal: expect.any(AbortSignal),
      providerOptions: { dashscope: { max_completion_tokens: 16_384, reasoning_effort: "low" } },
    });
  });

  it("turns an aborted request into a clear terminal task error", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new Error("deadline")));
    objectMock.mockRejectedValue(new Error("aborted") as never);
    const call = structured("system", "prompt", z.object({ answer: z.string() }));
    await expect(call).rejects.toBeInstanceOf(AiTransient);
    await expect(call).rejects.toThrow("模型生成超过 240 秒，任务已终止");
  });

  it("clamps invalid and excessive timeout configuration", () => {
    process.env.AI_REQUEST_TIMEOUT_MS = "not-a-number";
    expect(modelRequestTimeoutMs()).toBe(240_000);
    process.env.AI_REQUEST_TIMEOUT_MS = "999999999";
    expect(modelRequestTimeoutMs()).toBe(240_000);
    process.env.AI_REQUEST_TIMEOUT_MS = "1";
    expect(modelRequestTimeoutMs()).toBe(5000);
  });
});

describe("AI user-facing errors", () => {
  it("records why prose generation returned no usable text", async () => {
    const errorLog = vi.spyOn(log, "error").mockImplementation(() => {});
    textMock.mockResolvedValue({
      text: "",
      finishReason: "length",
      response: { modelId: "qwen4-max" },
      usage: { outputTokens: 8192 },
    } as never);
    await expect(prose("system", "prompt")).rejects.toThrow("模型返回了空内容");
    expect(errorLog).toHaveBeenCalledWith("prose model output empty", {
      finishReason: "length",
      modelId: "qwen4-max",
      usage: { outputTokens: 8192 },
    });
  });

  it("explains incomplete structured output without exposing a raw SDK stack", async () => {
    const error = new Error("raw SDK details");
    error.name = "AI_NoObjectGeneratedError";
    objectMock.mockRejectedValue(error as never);
    await expect(structured("system", "prompt", z.object({ answer: z.string() }))).rejects.toThrow("模型未返回完整有效的结构化结果");
  });

  it("logs truncation diagnostics without recording generated text", async () => {
    const error = Object.assign(new Error("raw SDK details"), {
      name: "AI_NoObjectGeneratedError",
      finishReason: "length",
      text: "不应写入日志的正文",
      usage: { outputTokens: 8192 },
      response: { modelId: "qwen4-max" },
      cause: new Error("Unterminated string"),
    });
    const errorLog = vi.spyOn(log, "error").mockImplementation(() => {});
    objectMock.mockRejectedValue(error as never);
    await expect(structured("system", "prompt", z.object({ answer: z.string() }))).rejects.toThrow("模型未返回完整有效的结构化结果");
    expect(errorLog).toHaveBeenCalledWith("structured model output rejected", expect.objectContaining({
      finishReason: "length",
      modelId: "qwen4-max",
      textLength: "不应写入日志的正文".length,
      usage: { outputTokens: 8192 },
    }));
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("不应写入日志的正文");
  });

  it("identifies the exact oversized database column", () => {
    const message = aiMessage(new Error("Failed query: Data too long for column 'pov' at row 1"));
    expect(message).toContain("字段 pov 超出长度限制");
    expect(message).toContain("原始错误已记录到服务端日志");
  });
});
