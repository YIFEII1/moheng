export const foreshadowingStatuses = [
  "planted",
  "developing",
  "reinforced",
  "ready",
  "paid_off",
  "abandoned",
] as const;

export type ForeshadowingStatus = (typeof foreshadowingStatuses)[number];

const allowedTransitions: Record<ForeshadowingStatus, readonly ForeshadowingStatus[]> = {
  planted: ["developing", "reinforced", "ready", "abandoned"],
  developing: ["reinforced", "ready", "abandoned"],
  reinforced: ["developing", "ready", "abandoned"],
  ready: ["developing", "paid_off", "abandoned"],
  paid_off: [],
  abandoned: [],
};

export function canTransitionForeshadowing(
  current: ForeshadowingStatus,
  next: ForeshadowingStatus
): boolean {
  return current === next || allowedTransitions[current].includes(next);
}

export function isChapterAfter(sourceChapterNumber: number, payoffChapterNumber: number): boolean {
  return payoffChapterNumber > sourceChapterNumber;
}

export function isForeshadowingOverdue(
  targetChapterNumber: number | null,
  latestApprovedChapterNumber: number,
  status: ForeshadowingStatus
): boolean {
  return targetChapterNumber !== null &&
    targetChapterNumber < latestApprovedChapterNumber &&
    status !== "paid_off" &&
    status !== "abandoned";
}
