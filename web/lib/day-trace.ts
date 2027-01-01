import type { DayTraceView, TraceSeriesView } from "../api";

export function dayMinutes(trace: DayTraceView): number {
  const longest = [trace.heartRate, trace.steps, trace.skinTemp].map(
    (s) => s.values.length * s.bucketMin,
  );
  return Math.max(1440, ...longest);
}

export const ZONE_COLORS = ["#9D92C4", "#B9A5F5", "#F090B8", "#FFB08F", "#FFC98F", "#FFE3A8"];

export const ZONE_SHARES = [0.5, 0.6, 0.7, 0.8, 0.9];

export function zoneOf(bpm: number, maxHr: number): number {
  const zone = Math.floor((bpm / maxHr) * 10) - 5;
  return zone < 0 ? 0 : Math.min(4, zone) + 1;
}

export type Scale = (value: number) => number;

export function scale(lo: number, hi: number, height: number): Scale {
  return (value) => round(height - ((value - lo) / (hi - lo)) * height);
}

export const HR_RANGE = { lo: 40, hi: 190 };

export function tempRange(values: (number | null)[]): { lo: number; hi: number } {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) {
    return { lo: 31, hi: 37 };
  }
  const lo = Math.floor(Math.min(...known) - 0.5);
  const hi = Math.max(Math.ceil(Math.max(...known) + 0.5), lo + 4);
  return { lo, hi };
}

export function stepsMax(values: (number | null)[]): number {
  const most = Math.max(0, ...values.filter((v): v is number => v !== null));
  return Math.max(600, Math.ceil(most / 300) * 300);
}

export function linePath(series: TraceSeriesView, y: Scale): string {
  let d = "";
  let open = false;
  for (const [i, v] of series.values.entries()) {
    if (v === null) {
      open = false;
      continue;
    }
    d += `${open ? "L" : "M"}${mid(i, series.bucketMin)} ${y(v)}`;
    open = true;
  }
  return d;
}

export function zonePaths(
  series: TraceSeriesView,
  maxHr: number | null,
  y: Scale,
): { d: string; color: string }[] {
  if (maxHr === null) {
    return [{ d: linePath(series, y), color: ZONE_COLORS[2] ?? "" }];
  }
  const paths = ZONE_COLORS.map(() => "");
  const { values, bucketMin } = series;
  for (let i = 0; i + 1 < values.length; i++) {
    const a = values[i];
    const b = values[i + 1];
    if (a == null || b == null) {
      continue;
    }
    const zone = zoneOf((a + b) / 2, maxHr);
    paths[zone] += `M${mid(i, bucketMin)} ${y(a)}L${mid(i + 1, bucketMin)} ${y(b)}`;
  }
  return paths.map((d, zone) => ({ d, color: ZONE_COLORS[zone] ?? "" })).filter((p) => p.d);
}

export function bandPath(
  low: (number | null)[],
  high: (number | null)[],
  bucketMin: number,
  y: Scale,
): string {
  let d = "";
  let run: number[] = [];
  const flush = () => {
    if (run.length > 1) {
      const top = run.map((i) => `${mid(i, bucketMin)} ${y(high[i] ?? 0)}`);
      const bottom = [...run].reverse().map((i) => `${mid(i, bucketMin)} ${y(low[i] ?? 0)}`);
      d += `M${top.join("L")}L${bottom.join("L")}Z`;
    }
    run = [];
  };
  for (const [i, v] of low.entries()) {
    if (v === null || high[i] == null) {
      flush();
    } else {
      run.push(i);
    }
  }
  flush();
  return d;
}

export function barPath(series: TraceSeriesView, y: Scale, base: number): string {
  const width = round(series.bucketMin * 0.8);
  return series.values
    .map((v, i) =>
      v
        ? `M${round(i * series.bucketMin + series.bucketMin * 0.1)} ${base}h${width}V${y(v)}h-${width}Z`
        : "",
    )
    .join("");
}

export function latest(series: TraceSeriesView): { index: number; value: number } | null {
  for (let i = series.values.length - 1; i >= 0; i--) {
    const value = series.values[i];
    if (value != null) {
      return { index: i, value };
    }
  }
  return null;
}

export function extent(values: (number | null)[]): { lo: number; hi: number } | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length > 0 ? { lo: Math.min(...known), hi: Math.max(...known) } : null;
}

export function total(values: (number | null)[]): number {
  return values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
}

function mid(index: number, bucketMin: number): number {
  return round(index * bucketMin + bucketMin / 2);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

// why: 482 / 1440 * 1440 is just under 482, so multiply first
export function minuteAt(x: number, width: number, minutes: number, nowMinute: number): number {
  const last = Math.max(0, Math.min(minutes, nowMinute) - 1);
  return Math.max(0, Math.min(last, Math.floor((x * minutes) / width)));
}

export function valueAt(series: TraceSeriesView, minute: number): number | null {
  return series.values[Math.floor(minute / series.bucketMin)] ?? null;
}

const SPAN_ORDER: DayTraceView["spans"][number]["kind"][] = ["notWorn", "workout", "walk", "sleep"];
const SPAN_NAMES = { sleep: "Sleep", workout: "Workout", walk: "Walk", notWorn: "Not worn" };

export function spanAt(spans: DayTraceView["spans"], ms: number): string {
  const here = spans.filter((s) => ms >= s.start && ms < s.end);
  const first = SPAN_ORDER.flatMap((kind) => here.filter((s) => s.kind === kind))[0];
  if (!first) {
    return "";
  }
  return first.kind === "workout" && first.workoutKind
    ? first.workoutKind.charAt(0).toUpperCase() + first.workoutKind.slice(1)
    : SPAN_NAMES[first.kind];
}

export interface Reading {
  value: string;
  unit: string;
  note: string;
  color?: string;
}

export interface Clock {
  at: (minute: number) => string;
  sofar: string;
}

function where(trace: DayTraceView, minute: number): string {
  const name = spanAt(trace.spans, trace.start + minute * 60_000);
  return name ? ` · ${name}` : "";
}

export function heartRateReading(
  trace: DayTraceView,
  minute: number | null,
  clock: Clock,
): Reading {
  const hr = trace.heartRate;
  const zone = (bpm: number) => (trace.maxHr ? zoneOf(bpm, trace.maxHr) : 0);
  const color = (bpm: number) => (trace.maxHr ? ZONE_COLORS[zone(bpm)] : undefined);
  if (minute !== null) {
    const bpm = valueAt(hr, minute);
    return {
      value: bpm === null ? "–" : String(Math.round(bpm)),
      unit: bpm !== null && zone(bpm) > 0 ? `bpm · zone ${zone(bpm)}` : "bpm",
      note: `${clock.at(minute)}${where(trace, minute)}`,
      color: bpm === null ? undefined : color(bpm),
    };
  }
  const last = latest(hr);
  const day = extent(hr.values);
  if (!(last && day)) {
    return { value: "–", unit: "bpm", note: "" };
  }
  return {
    value: String(Math.round(last.value)),
    unit: "bpm",
    note: `at ${clock.at(last.index * hr.bucketMin)} · ${Math.round(day.lo)}–${Math.round(day.hi)}${clock.sofar}`,
    color: color(last.value),
  };
}

export function stepsReading(trace: DayTraceView, minute: number | null, clock: Clock): Reading {
  const steps = trace.steps;
  if (minute !== null) {
    const count = valueAt(steps, minute);
    const from = Math.floor(minute / steps.bucketMin) * steps.bucketMin;
    return {
      value: count === null ? "–" : count.toLocaleString("en-US"),
      unit: "steps",
      note: `${clock.at(from)}–${clock.at(from + steps.bucketMin)}${where(trace, minute)}`,
    };
  }
  return { value: total(steps.values).toLocaleString("en-US"), unit: "steps", note: "" };
}

export function skinTempReading(trace: DayTraceView, minute: number | null, clock: Clock): Reading {
  const temp = trace.skinTemp;
  if (minute !== null) {
    const celsius = valueAt(temp, minute);
    return {
      value: celsius === null ? "–" : celsius.toFixed(1),
      unit: "°C",
      note: `${clock.at(minute)}${where(trace, minute)}`,
    };
  }
  const last = latest(temp);
  const day = extent(temp.values);
  if (!(last && day)) {
    return { value: "–", unit: "°C", note: "" };
  }
  return {
    value: last.value.toFixed(1),
    unit: "°C",
    note: `at ${clock.at(last.index * temp.bucketMin)} · ${day.lo.toFixed(1)}–${day.hi.toFixed(1)}${clock.sofar}`,
  };
}
