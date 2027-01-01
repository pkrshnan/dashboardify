import { median } from "./stats";
import type { SkinTemp, Span } from "./types";

const SETTLE_MS = 30 * 60_000;

export function sleepSkinTemp(samples: SkinTemp[], sleep: Span): number | null {
  const from = sleep.start + SETTLE_MS;
  return median(samples.filter((s) => s.ts >= from && s.ts < sleep.end).map((s) => s.celsius));
}
