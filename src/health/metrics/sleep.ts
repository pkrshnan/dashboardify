import { bucket, mean, median, percentile } from "./stats";
import type { Accel, Span } from "./types";

const STEP_MS = 5_000;
const SMOOTH_STEPS = 60;
const THRESHOLD_FACTOR = 15;
const MIN_THRESHOLD = 0.13;
const MAX_THRESHOLD = 0.5;
const MIN_BLOCK_MS = 30 * 60_000;
const MAX_JOIN_GAP_MS = 60 * 60_000;
const MAX_DATA_GAP_MS = 2 * 60_000;

export interface AngleChange {
  ts: number;
  change: number;
}

export function armAngle(sample: Accel): number {
  return (Math.atan2(sample.z, Math.hypot(sample.x, sample.y)) * 180) / Math.PI;
}

export function rawAngleChanges(samples: Accel[]): AngleChange[] {
  const means = [...bucket(samples, STEP_MS).entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, group]) => ({ ts: key * STEP_MS, angle: mean(group.map(armAngle)) ?? 0 }));
  const changes: AngleChange[] = [];
  for (let i = 1; i < means.length; i++) {
    const prev = means[i - 1];
    const cur = means[i];
    if (prev && cur && cur.ts - prev.ts <= MAX_DATA_GAP_MS) {
      changes.push({ ts: cur.ts, change: Math.abs(cur.angle - prev.angle) });
    }
  }
  return changes;
}

export function angleChanges(samples: Accel[]): AngleChange[] {
  return smooth(rawAngleChanges(samples));
}

function smooth(changes: AngleChange[]): AngleChange[] {
  const half = SMOOTH_STEPS / 2;
  return changes.map((c, i) => {
    const window = changes.slice(Math.max(0, i - half), i + half).map((w) => w.change);
    return { ts: c.ts, change: median(window) ?? c.change };
  });
}

export function stillThreshold(changes: AngleChange[]): number {
  const p10 = percentile(
    changes.map((c) => c.change),
    10,
  );
  return Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, (p10 ?? 0) * THRESHOLD_FACTOR));
}

export function stillSpans(changes: AngleChange[], threshold: number): Span[] {
  const spans: Span[] = [];
  let current: Span | null = null;
  for (const c of changes) {
    const continues = current !== null && c.ts - current.end <= MAX_DATA_GAP_MS;
    if (c.change >= threshold) {
      current = null;
    } else if (current && continues) {
      current.end = c.ts + STEP_MS;
    } else {
      current = { start: c.ts, end: c.ts + STEP_MS };
      spans.push(current);
    }
  }
  return spans;
}

export function longestBlock(spans: Span[]): Span | null {
  const joined: Span[] = [];
  for (const span of spans.filter((s) => s.end - s.start >= MIN_BLOCK_MS)) {
    const last = joined[joined.length - 1];
    if (last && span.start - last.end < MAX_JOIN_GAP_MS) {
      last.end = span.end;
    } else {
      joined.push({ ...span });
    }
  }
  return joined.reduce<Span | null>(
    (best, s) => (best === null || s.end - s.start > best.end - best.start ? s : best),
    null,
  );
}

export function sleepWindow(samples: Accel[]): Span | null {
  const changes = angleChanges(samples);
  return longestBlock(stillSpans(changes, stillThreshold(changes)));
}
