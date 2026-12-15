import { beforeEach, describe, expect, it, vi } from "vitest";
import { failRun, finishRun, isRunFenceOwner, isRunLeaseExpired, isRunWorkerOwner } from "./studio-helpers";

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  where: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("./queries/connection", () => ({
  getDb: () => ({ update: () => ({ set: mocks.set }) }),
}));
vi.mock("./lib/logger", () => ({
  log: { error: mocks.logError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

beforeEach(() => {
  mocks.set.mockReset().mockReturnValue({ where: mocks.where });
  mocks.where.mockReset().mockResolvedValue(undefined);
  mocks.logError.mockReset();
});

describe("failRun", () => {
  it("persists a failed status and retains the original server-side error", async () => {
    const original = new Error("Failed query: Data too long for column 'pov' at row 1");
    const message = await failRun(42, original, "worker-42", 3);
    expect(message).toContain("字段 pov 超出长度限制");
    expect(mocks.logError).toHaveBeenCalledWith("workflow task failed", expect.objectContaining({
      runId: 42,
      error: original.message,
      stack: original.stack,
    }));
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed",
      currentStep: "任务失败",
      error: message,
    }));
  });

  it("keeps an explicit safe message while logging the underlying failure", async () => {
    await failRun(7, new Error("network details"), "worker-7", 4, "公开页面读取失败");
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ error: "公开页面读取失败" }));
    expect(mocks.logError).toHaveBeenCalledWith("workflow task failed", expect.objectContaining({ error: "network details" }));
  });
});

describe("finishRun", () => {
  it("only transitions a currently running task to its terminal state", async () => {
    await finishRun(19, "已生成待审批内容", "worker-19", 5, true);
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "waiting_approval",
      currentStep: "等待作者审批",
      progress: 100,
      workerId: null,
      leaseExpiresAt: null,
    }));
    expect(mocks.where).toHaveBeenCalledOnce();
  });
});

describe("isRunLeaseExpired", () => {
  const now = new Date("2026-12-15T10:00:00.000Z");

  it("treats missing leases as expired for legacy running tasks", () => {
    expect(isRunLeaseExpired(null, now)).toBe(true);
    expect(isRunLeaseExpired(undefined, now)).toBe(true);
  });

  it("distinguishes active and expired leases", () => {
    expect(isRunLeaseExpired(new Date("2026-12-15T10:01:00.000Z"), now)).toBe(false);
    expect(isRunLeaseExpired(new Date("2026-12-15T09:59:00.000Z"), now)).toBe(true);
    expect(isRunLeaseExpired(now, now)).toBe(true);
  });
});

describe("isRunWorkerOwner", () => {
  it("rejects stale or missing worker identities", () => {
    expect(isRunWorkerOwner("worker-current", "worker-current")).toBe(true);
    expect(isRunWorkerOwner("worker-new", "worker-old")).toBe(false);
    expect(isRunWorkerOwner(null, "worker-old")).toBe(false);
  });
});


describe("isRunFenceOwner", () => {
  it("rejects a previous worker generation even if a stale worker identifier is reused", () => {
    expect(isRunFenceOwner("worker-a", 8, "worker-a", 8)).toBe(true);
    expect(isRunFenceOwner("worker-a", 9, "worker-a", 8)).toBe(false);
    expect(isRunFenceOwner("worker-b", 9, "worker-a", 8)).toBe(false);
    expect(isRunFenceOwner("worker-a", null, "worker-a", 8)).toBe(false);
  });
});
