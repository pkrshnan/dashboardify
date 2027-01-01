import type { MinuteHr } from "./heart-rate";
import { mean, median } from "./stats";
import type { Span } from "./types";
import { MINUTE_MS } from "./types";

const WALK_SPM = 60;
const MAX_STOP_MIN = 3;
const MIN_WALK_MIN = 10;
const MIN_WALK_BY_RUN_MIN = 5;
const BRISK_SPM = 100;

export interface Walk {
  start: number;
  end: number;
  minutes: number;
  steps: number;
  cadence: number;
  briskMin: number;
  avgHr: number | null;
}

export function walks(
  steps: Map<number, number>,
  minutes: MinuteHr[],
  exclude: Span[],
  runs: Span[] = [],
): Walk[] {
  const excluded = (span: Span) => exclude.some((e) => e.start < span.end && span.start < e.end);
  const walking = [...steps]
    .filter(([ts, count]) => count >= WALK_SPM && !excluded({ start: ts, end: ts + MINUTE_MS }))
    .map(([ts]) => ts)
    .sort((a, b) => a - b);
  const spans: Span[] = [];
  for (const ts of walking) {
    const last = spans[spans.length - 1];
    const stop = last && { start: last.end, end: ts };
    if (last && stop && ts - last.end <= MAX_STOP_MIN * MINUTE_MS && !excluded(stop)) {
      last.end = ts + MINUTE_MS;
    } else {
      spans.push({ start: ts, end: ts + MINUTE_MS });
    }
  }
  const gap = MAX_STOP_MIN * MINUTE_MS;
  const byRun = (s: Span) =>
    runs.some((r) => Math.abs(s.end - r.start) <= gap || Math.abs(s.start - r.end) <= gap);
  return spans
    .filter((s) => (s.end - s.start) / MINUTE_MS >= (byRun(s) ? MIN_WALK_BY_RUN_MIN : MIN_WALK_MIN))
    .map((s) => toWalk(s, steps, minutes));
}

function toWalk(span: Span, steps: Map<number, number>, minutes: MinuteHr[]): Walk {
  const inside = (ts: number) => ts >= span.start && ts < span.end;
  const counts = [...steps].filter(([ts]) => inside(ts)).map(([, count]) => count);
  const strides = counts.filter((c) => c >= WALK_SPM);
  return {
    start: span.start,
    end: span.end,
    minutes: (span.end - span.start) / MINUTE_MS,
    steps: counts.reduce((sum, c) => sum + c, 0),
    cadence: median(strides) ?? 0,
    briskMin: strides.filter((c) => c >= BRISK_SPM).length,
    avgHr: mean(minutes.filter((m) => inside(m.ts)).map((m) => m.bpm)),
  };
}
