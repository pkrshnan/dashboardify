import { bucket, mean, percentile } from "./stats";
import type { HeartRate, Span } from "./types";
import { MINUTE_MS } from "./types";

const MIN_SECONDS_PER_MINUTE = 30;
const RESTING_SMOOTH_MIN = 5;
const RESTING_PERCENTILE = 10;

export interface MinuteHr {
  ts: number;
  bpm: number;
}

export function minuteHr(samples: HeartRate[], span?: Span): MinuteHr[] {
  const inSpan = span ? samples.filter((s) => s.ts >= span.start && s.ts < span.end) : samples;
  return [...bucket(inSpan, MINUTE_MS).entries()]
    .filter(([, group]) => group.length >= MIN_SECONDS_PER_MINUTE)
    .map(([key, group]) => ({ ts: key * MINUTE_MS, bpm: mean(group.map((s) => s.bpm)) ?? 0 }))
    .sort((a, b) => a.ts - b.ts);
}

export function restingHr(minutes: MinuteHr[]): number | null {
  const means: number[] = [];
  for (let i = RESTING_SMOOTH_MIN - 1; i < minutes.length; i++) {
    const window = minutes.slice(i - RESTING_SMOOTH_MIN + 1, i + 1);
    const first = window[0];
    const last = window[window.length - 1];
    if (first && last && last.ts - first.ts === (RESTING_SMOOTH_MIN - 1) * MINUTE_MS) {
      means.push(mean(window.map((m) => m.bpm)) ?? 0);
    }
  }
  return percentile(means, RESTING_PERCENTILE);
}

export function predictedMaxHr(ageYears: number): number {
  return 208 - 0.7 * ageYears;
}

export function zoneMinutes(minutes: MinuteHr[], maxHr: number): number[] {
  const zones = [0, 0, 0, 0, 0];
  for (const m of minutes) {
    const zone = Math.floor((m.bpm / maxHr) * 10) - 5;
    const index = Math.min(4, zone);
    if (zone >= 0) {
      zones[index] = (zones[index] ?? 0) + 1;
    }
  }
  return zones;
}
