import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelWorkflowRun } from "./studio-helpers";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  selectResults: [] as unknown[][],
  selectCalls: 0,
  updateCalls: 0,
}));

vi.mock("./queries/connection", () => ({
  getDb: () => ({ transaction: mocks.transaction }),
}));
vi.mock("./lib/logger", () => ({
  log: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

function makeRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 501,
    userId: 7,
    type: "canon_extraction",
    status: "running",
    workerId: "worker-501",
    fencingToken: 9,
    ...overrides,
  };
}

function makeChapter() {
  return {
    id: 801,
    reservationRunId: 501,
    reservationWorkerId: "worker-501",
    reservationFencingToken: 9,
    reservedChapterVersion: 4,
    reservationPreviousStatus: "draft",
  };
}

beforeEach(() => {
  mocks.transaction.mockReset();
  mocks.selectResults = [];
  mocks.selectCalls = 0;
  mocks.updateCalls = 0;
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      select: () => {
        const result = mocks.selectResults[mocks.selectCalls++] ?? [];
        let builder: {
          from: () => typeof builder;
          where: () => typeof builder;
          for: () => typeof builder;
          then: (resolve: (value: unknown) => unknown) => Promise<unknown>;
        };
        builder = {
          from: () => builder,
          where: () => builder,
          for: () => builder,
          then: (resolve) => Promise.resolve(result).then(resolve),
        };
        return builder;
      },
      update: () => ({
        set: () => ({
          where: async () => {
            mocks.updateCalls += 1;
            return [];
          },
        }),
      }),
    };
    return callback(tx);
  });
});

describe("cancelWorkflowRun", () => {
  it("releases the matching Canon reservation and verifies the fenced canceled state", async () => {
    mocks.selectResults = [
      [makeRun()],
      [makeChapter()],
      [],
      [{ id: 501, status: "canceled", workerId: null, leaseExpiresAt: null, fencingToken: 10 }],
    ];

    await expect(cancelWorkflowRun(501, 7)).resolves.toEqual({ ok: true });
    expect(mocks.updateCalls).toBe(2);
    expect(mocks.selectCalls).toBe(4);
  });

  it("rolls back instead of canceling when the chapter reservation remains", async () => {
    mocks.selectResults = [
      [makeRun()],
      [makeChapter()],
      [{ id: 801 }],
    ];

    await expect(cancelWorkflowRun(501, 7)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "章节预留状态未能安全释放，取消操作已回滚",
    });
    expect(mocks.updateCalls).toBe(1);
    expect(mocks.selectCalls).toBe(3);
  });

  it("rejects cancellation for a run owned by another user or not found", async () => {
    mocks.selectResults = [[]];
    await expect(cancelWorkflowRun(501, 7)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(mocks.updateCalls).toBe(0);
  });

  it("does not report success when the fenced run transition is not visible", async () => {
    mocks.selectResults = [
      [makeRun({ type: "chapter_generation" })],
      [],
    ];

    await expect(cancelWorkflowRun(501, 7)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "任务状态已变化，取消操作未提交",
    });
    expect(mocks.updateCalls).toBe(1);
  });

  it("rejects cancellation of an already terminal run", async () => {
    mocks.selectResults = [[makeRun({ status: "succeeded" })]];
    await expect(cancelWorkflowRun(501, 7)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.updateCalls).toBe(0);
  });
});
