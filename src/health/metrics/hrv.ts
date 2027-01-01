import { median } from "./stats";
import type { RrInterval, Span } from "./types";

const MIN_RR_MS = 300;
const MAX_RR_MS = 2000;
const NEIGHBOURS = 5;
const MAX_DEVIATION = 0.2;
export const WINDOW_MS = 5 * 60_000;
const MIN_KEPT_SHARE = 0.8;
export const MIN_BEATS = 60;
const STAMP_LAG_MS = 1_150;
const STAMP_EARLY_MS = 150;
const GAP_SCALE = { low: 0.99, high: 1.03 };
const MAX_STEP = 0.2;

export interface CleanBeat extends RrInterval {
  kept: boolean;
}

export function cleanRr(beats: RrInterval[]): CleanBeat[] {
  const inRange = beats.map((b) => b.ms >= MIN_RR_MS && b.ms <= MAX_RR_MS);
  return beats.map((beat, i) => {
    if (!inRange[i]) {
      return { ...beat, kept: false };
    }
    const local = neighbourhood(beats, inRange, i);
    const typical = median(local) ?? beat.ms;
    return { ...beat, kept: Math.abs(beat.ms - typical) <= MAX_DEVIATION * typical };
  });
}

function neighbourhood(beats: RrInterval[], inRange: boolean[], i: number): number[] {
  const from = Math.max(0, i - NEIGHBOURS);
  const to = Math.min(beats.length, i + NEIGHBOURS + 1);
  const values: number[] = [];
  for (let j = from; j < to; j++) {
    const beat = beats[j];
    if (beat && inRange[j]) {
      values.push(beat.ms);
    }
  }
  return values;
}

export function successiveDiffs(beats: CleanBeat[]): number[] {
  return timedDiffs(beats).map((d) => d.ms);
}

export function timedDiffs(beats: CleanBeat[]): RrInterval[] {
  const breaks = continuityBreaks(beats);
  const diffs: RrInterval[] = [];
  for (let i = 1; i < beats.length; i++) {
    const prev = beats[i - 1];
    const cur = beats[i];
    if (prev?.kept && cur?.kept && !breaks[i] && Math.abs(cur.ms - prev.ms) <= MAX_STEP * prev.ms) {
      diffs.push({ ts: cur.ts, ms: cur.ms - prev.ms });
    }
  }
  return diffs;
}

export function continuityBreaks(beats: RrInterval[]): boolean[] {
  let low = Number.NEGATIVE_INFINITY;
  let high = Number.POSITIVE_INFINITY;
  return beats.map((beat, i) => {
    const nextLow = Math.max(low + beat.ms * GAP_SCALE.low, beat.ts - STAMP_LAG_MS);
    const nextHigh = Math.min(high + beat.ms * GAP_SCALE.high, beat.ts + STAMP_EARLY_MS);
    const broken = i > 0 && nextLow > nextHigh;
    low = broken ? beat.ts - STAMP_LAG_MS : nextLow;
    high = broken ? beat.ts + STAMP_EARLY_MS : nextHigh;
    return broken;
  });
}

export function rmssd(diffs: number[]): number | null {
  if (diffs.length === 0) {
    return null;
  }
  return Math.sqrt(diffs.reduce((sum, d) => sum + d * d, 0) / diffs.length);
}

export function goodWindows(beats: CleanBeat[], span: Span): CleanBeat[][] {
  const windows = new Map<number, CleanBeat[]>();
  for (const beat of beats) {
    if (beat.ts < span.start || beat.ts >= span.end) {
      continue;
    }
    const key = Math.floor((beat.ts - span.start) / WINDOW_MS);
    const window = windows.get(key);
    if (window) {
      window.push(beat);
    } else {
      windows.set(key, [beat]);
    }
  }
  return [...windows.values()].filter(isGoodWindow);
}

function isGoodWindow(window: CleanBeat[]): boolean {
  const kept = window.filter((b) => b.kept).length;
  return kept >= MIN_BEATS && kept >= MIN_KEPT_SHARE * window.length;
}

export interface NightHrv {
  rmssdMs: number;
  lnRmssd: number;
  windows: number;
}

export function nightHrv(beats: CleanBeat[], sleep: Span): NightHrv | null {
  const values = goodWindows(beats, sleep)
    .map((w) => rmssd(successiveDiffs(w)))
    .filter((v): v is number => v !== null && v > 0);
  const middle = median(values);
  if (middle === null) {
    return null;
  }
  return { rmssdMs: middle, lnRmssd: Math.log(middle), windows: values.length };
}
