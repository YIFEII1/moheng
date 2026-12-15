import { describe, expect, it } from "vitest";
import { canTransitionForeshadowing, isForeshadowingOverdue } from "./foreshadowing";

describe("foreshadowing lifecycle", () => {
  it("allows forward progress and explicit abandonment", () => {
    expect(canTransitionForeshadowing("planted", "developing")).toBe(true);
    expect(canTransitionForeshadowing("developing", "reinforced")).toBe(true);
    expect(canTransitionForeshadowing("reinforced", "ready")).toBe(true);
    expect(canTransitionForeshadowing("ready", "paid_off")).toBe(true);
    expect(canTransitionForeshadowing("developing", "abandoned")).toBe(true);
  });

  it("keeps paid-off and abandoned records terminal", () => {
    expect(canTransitionForeshadowing("paid_off", "developing")).toBe(false);
    expect(canTransitionForeshadowing("abandoned", "planted")).toBe(false);
    expect(canTransitionForeshadowing("ready", "planted")).toBe(false);
    expect(canTransitionForeshadowing("ready", "ready")).toBe(true);
  });

  it("flags overdue unresolved foreshadowings without flagging terminal records", () => {
    expect(isForeshadowingOverdue(4, 5, "ready")).toBe(true);
    expect(isForeshadowingOverdue(5, 5, "developing")).toBe(false);
    expect(isForeshadowingOverdue(4, 5, "paid_off")).toBe(false);
    expect(isForeshadowingOverdue(null, 8, "planted")).toBe(false);
  });
});
