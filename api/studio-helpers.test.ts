import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { failRun, finishRun, isRunFenceOwner, isRunLeaseExpired, isRunWorkerOwner } from "./studio-helpers";

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  updateWhere: vi.fn(),
  selectWhere: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("./queries/connection", () => ({
  getDb: () => ({
    transaction: (callback: (tx: unknown) => Promise<unknown>) => callback({
      select: () => ({
        from: () => ({
          where: () => {
            const result = mocks.selectWhere();
            return {
              for: () => result,
              then: result.then.bind(result),
            };
          },
        }),
      }),
      update: () => ({ set: mocks.set }),
    }),
  }),
}));
vi.mock("./lib/logger", () => ({
  log: { error: mocks.logError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const ownedRun = {
  id: 19,
  status: "running",
  workerId: "worker-19",
  fencingToken: 5,
  leaseExpiresAt: new Date(Date.now() + 60_000),
};

beforeEach(() => {
  mocks.set.mockReset().mockReturnValue({ where: mocks.updateWhere });
  mocks.updateWhere.mockReset().mockResolvedValue(undefined);
  mocks.selectWhere.mockReset()
    .mockResolvedValueOnce(ownedRun)
    .mockResolvedValueOnce({ id: 19 });
  mocks.logError.mockReset();
});

describe("failRun", () => {
  it("persists a failed status and retains the original server-side error", async () => {
    const original = new Error("Failed query: Data too long for column 'pov' at row 1");
    const message = await failRun(19, original, "worker-19", 5);
    expect(message).toContain("字段 pov 超出长度限制");
    expect(mocks.logError).toHaveBeenCalledWith("workflow task failed", expect.objectContaining({
      runId: 19,
      error: original.message,
      stack: original.stack,
    }));
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed",
      currentStep: "任务失败",
      error: message,
      workerId: null,
      leaseExpiresAt: null,
    }));
  });

  it("keeps an explicit safe message while logging the underlying failure", async () => {
    await failRun(19, new Error("network details"), "worker-19", 5, "公开页面读取失败");
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({ error: "公开页面读取失败" }));
    expect(mocks.logError).toHaveBeenCalledWith("workflow task failed", expect.objectContaining({ error: "network details" }));
  });

  it("rejects a stale worker before issuing a terminal update", async () => {
    mocks.selectWhere.mockReset().mockResolvedValueOnce(null);
    await expect(failRun(19, new Error("late failure"), "worker-old", 4))
      .rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.set).not.toHaveBeenCalled();
  });
});

describe("finishRun", () => {
  it("locks and transitions an owned live run, invalidating its fencing generation", async () => {
    await finishRun(19, "已生成待审批内容", "worker-19", 5, true);
    expect(mocks.set).toHaveBeenCalledWith(expect.objectContaining({
      status: "waiting_approval",
      currentStep: "等待作者审批",
      progress: 100,
      workerId: null,
      leaseExpiresAt: null,
    }));
    expect(mocks.updateWhere).toHaveBeenCalledOnce();
    expect(mocks.selectWhere).toHaveBeenCalledTimes(2);
  });

  it("rejects an expired lease and does not silently report success", async () => {
    mocks.selectWhere.mockReset().mockResolvedValueOnce(null);
    await expect(finishRun(19, "late result", "worker-19", 5))
      .rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects a terminal transition that cannot be verified", async () => {
    mocks.selectWhere.mockReset()
      .mockResolvedValueOnce(ownedRun)
      .mockResolvedValueOnce(null);
    await expect(finishRun(19, "result", "worker-19", 5))
      .rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rejects missing or invalid execution credentials", async () => {
    await expect(finishRun(19, "result", "", 5))
      .rejects.toMatchObject({ code: "CONFLICT" });
    await expect(finishRun(19, "result", "worker-19", Number.NaN))
      .rejects.toMatchObject({ code: "CONFLICT" });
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
