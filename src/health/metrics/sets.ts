import { bucket, mean } from "./stats";
import type { HeartRate, Span } from "./types";

const SMOOTH_MS = 15_000;
const STEP_MS = 5_000;
const LOOK_BACK_MS = 90_000;
const MIN_CLIMB_BPM = 6;
const MIN_GAP_MS = 60_000;

export interface SetClimb {
  start: number;
  peak: number;
  peakHr: number;
  climb: number;
}

export function climbs(samples: HeartRate[], span: Span, minClimb = MIN_CLIMB_BPM): SetClimb[] {
  const from = span.start - LOOK_BACK_MS - SMOOTH_MS;
  const series = smoothed(samples.filter((s) => s.ts >= from && s.ts < span.end));
  return distinct(peaks(series).filter((c) => c.peak >= span.start))
    .filter((c) => c.climb >= minClimb)
    .sort((a, b) => a.peak - b.peak);
}

export function setClimbs(samples: HeartRate[], span: Span, count: number): SetClimb[] | null {
  const clearest = climbs(samples, span).sort(byClimb).slice(0, count);
  return clearest.length === count ? clearest.sort((a, b) => a.peak - b.peak) : null;
}

function peaks(series: HeartRate[]): SetClimb[] {
  const found: SetClimb[] = [];
  for (let i = 1; i < series.length - 1; i++) {
    const cur = series[i] as HeartRate;
    if (cur.bpm >= (series[i - 1]?.bpm ?? 0) && cur.bpm > (series[i + 1]?.bpm ?? 0)) {
      const low = lowBefore(series, i);
      found.push({ start: low.ts, peak: cur.ts, peakHr: cur.bpm, climb: cur.bpm - low.bpm });
    }
  }
  return found;
}

function lowBefore(series: HeartRate[], i: number): HeartRate {
  const peak = series[i] as HeartRate;
  let low = peak;
  for (let j = i - 1; j >= 0; j--) {
    const p = series[j] as HeartRate;
    if (p.ts < peak.ts - LOOK_BACK_MS) {
      break;
    }
    low = p.bpm < low.bpm ? p : low;
  }
  return low;
}

function distinct(candidates: SetClimb[]): SetClimb[] {
  const kept: SetClimb[] = [];
  for (const c of [...candidates].sort(byClimb)) {
    if (kept.every((k) => Math.abs(k.peak - c.peak) >= MIN_GAP_MS)) {
      kept.push(c);
    }
  }
  return kept;
}

function byClimb(a: SetClimb, b: SetClimb): number {
  return b.climb - a.climb;
}

function smoothed(samples: HeartRate[]): HeartRate[] {
  const steps = [...bucket(samples, STEP_MS)]
    .sort((a, b) => a[0] - b[0])
    .map(([key, group]) => ({ ts: key * STEP_MS, bpm: mean(group.map((s) => s.bpm)) ?? 0 }));
  return steps.map((p, i) => {
    const near = [steps[i - 1], p, steps[i + 1]].filter(
      (q): q is HeartRate => q !== undefined && Math.abs(q.ts - p.ts) <= SMOOTH_MS / 2,
    );
    return { ts: p.ts, bpm: mean(near.map((q) => q.bpm)) ?? p.bpm };
  });
}
