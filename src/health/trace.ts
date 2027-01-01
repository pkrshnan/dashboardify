import { minuteHr } from "./metrics/heart-rate";
import { bucket, mean, round } from "./metrics/stats";
import { stepsPerMinute } from "./metrics/steps";
import {
  type HeartRate,
  MINUTE_MS,
  type SkinTemp,
  type Span,
  type StepCounter,
} from "./metrics/types";

const STEP_BUCKET_MS = 5 * MINUTE_MS;

export interface Series {
  bucketMs: number;
  values: (number | null)[];
}

export interface HeartRateSeries extends Series {
  low: (number | null)[];
  high: (number | null)[];
}

export interface Wear {
  ts: number;
  on: boolean;
}

export function heartRateSeries(samples: HeartRate[], day: Span): HeartRateSeries {
  const worn = samples.filter((s) => s.bpm > 0 && s.ts >= day.start && s.ts < day.end);
  const values = slots(day, MINUTE_MS);
  const low = slots(day, MINUTE_MS);
  const high = slots(day, MINUTE_MS);
  const seconds = bucket(worn, MINUTE_MS);
  for (const minute of minuteHr(worn)) {
    const i = (minute.ts - day.start) / MINUTE_MS;
    const bpms = (seconds.get(minute.ts / MINUTE_MS) ?? []).map((s) => s.bpm);
    values[i] = round(minute.bpm, 1);
    low[i] = Math.min(...bpms);
    high[i] = Math.max(...bpms);
  }
  return { bucketMs: MINUTE_MS, values, low, high };
}

export function stepSeries(samples: StepCounter[], day: Span): Series {
  const values = slots(day, STEP_BUCKET_MS);
  for (const s of samples) {
    const i = indexIn(day, STEP_BUCKET_MS, s.ts);
    if (i !== null) {
      values[i] = 0;
    }
  }
  for (const [minute, steps] of stepsPerMinute(samples)) {
    const i = indexIn(day, STEP_BUCKET_MS, minute);
    if (i !== null) {
      values[i] = (values[i] ?? 0) + steps;
    }
  }
  return { bucketMs: STEP_BUCKET_MS, values };
}

export function skinTempSeries(samples: SkinTemp[], day: Span): Series {
  const values = slots(day, MINUTE_MS);
  const inDay = samples.filter((s) => s.ts >= day.start && s.ts < day.end);
  for (const [key, group] of bucket(inDay, MINUTE_MS)) {
    const i = (key * MINUTE_MS - day.start) / MINUTE_MS;
    values[i] = round(mean(group.map((s) => s.celsius)), 2);
  }
  return { bucketMs: MINUTE_MS, values };
}

export function notWorn(wear: Wear[], day: Span): Span[] {
  const spans: Span[] = [];
  let offSince: number | null = null;
  for (const row of wear) {
    if (!row.on && offSince === null) {
      offSince = row.ts;
    } else if (row.on && offSince !== null) {
      spans.push({ start: offSince, end: row.ts });
      offSince = null;
    }
  }
  if (offSince !== null) {
    spans.push({ start: offSince, end: day.end });
  }
  return clip(spans, day);
}

export function clip<T extends Span>(spans: T[], day: Span): T[] {
  return spans
    .map((s) => ({ ...s, start: Math.max(s.start, day.start), end: Math.min(s.end, day.end) }))
    .filter((s) => s.end > s.start);
}

function slots(day: Span, bucketMs: number): (number | null)[] {
  return Array.from(
    { length: Math.max(0, Math.ceil((day.end - day.start) / bucketMs)) },
    () => null,
  );
}

function indexIn(day: Span, bucketMs: number, ts: number): number | null {
  return ts >= day.start && ts < day.end ? Math.floor((ts - day.start) / bucketMs) : null;
}
