import type { MetricTrend } from "../../src/home/types";
import { duration } from "./activity";
import { addDays, dayMonth } from "./format";

export type Range = "2w" | "1m" | "3m" | "1y";

export const RANGE_DAYS: Record<Range, number> = { "2w": 14, "1m": 30, "3m": 90, "1y": 364 };

export const WIDTH = 600;
const TOP = 6;
const BOTTOM = 94;
const ROLLING = 7;

export interface ChartShape {
  band: { y: number; height: number } | null;
  line: string;
  area: string;
  latest: string;
}

export function chartShape(metric: MetricTrend, range: Range): ChartShape {
  const points = linePoints(metric, range, RANGE_DAYS[range]);
  const last = metric.values.at(-1) ?? null;
  const scale = yScale(metric, [...points, last]);
  const line = linePath(points, scale);
  const { baseline } = metric;
  const top = baseline ? scale(baseline.mean + baseline.sd) : 0;
  return {
    band: baseline ? { y: top, height: scale(baseline.mean - baseline.sd) - top } : null,
    line,
    area: areaUnder(line),
    latest: last === null ? "" : `M${WIDTH},${round(scale(last))}h0`,
  };
}

function areaUnder(line: string): string {
  return line
    .split("M")
    .filter((run) => run.includes("L"))
    .map((run) => {
      const first = run.slice(0, run.indexOf(","));
      const end = run.slice(run.lastIndexOf("L") + 1, run.lastIndexOf(","));
      return `M${run}L${end},100L${first},100Z`;
    })
    .join("");
}

function linePoints(metric: MetricTrend, range: Range, days: number): (number | null)[] {
  // why: today's running total would end the line in a dive
  const completed = metric.partial ? [...metric.values.slice(0, -1), null] : metric.values;
  if (range === "1y") {
    return weeklyMeans(completed, days);
  }
  return range === "3m" ? rollingMeans(completed, days) : completed.slice(-days);
}

export function rollingMeans(values: (number | null)[], days: number): (number | null)[] {
  const start = values.length - days;
  return Array.from({ length: days }, (_, i) =>
    mean(values.slice(Math.max(0, start + i - ROLLING + 1), start + i + 1)),
  );
}

export function weeklyMeans(values: (number | null)[], days: number): (number | null)[] {
  const start = values.length - days;
  return Array.from({ length: Math.ceil(days / ROLLING) }, (_, w) =>
    mean(values.slice(Math.max(0, start + w * ROLLING), start + (w + 1) * ROLLING)),
  );
}

function yScale(metric: MetricTrend, values: (number | null)[]): (v: number) => number {
  const { baseline } = metric;
  const usual = baseline ? [baseline.mean - baseline.sd, baseline.mean + baseline.sd] : [];
  const present = [...values.filter((v): v is number => v !== null), ...usual];
  if (present.length === 0) {
    return () => (TOP + BOTTOM) / 2;
  }
  const lo = Math.min(...present);
  // why: a flat line sits in the middle rather than dividing by zero
  const span = Math.max(...present) - lo || 1;
  return (v) => BOTTOM - ((v - lo) / span) * (BOTTOM - TOP);
}

function linePath(points: (number | null)[], scale: (v: number) => number): string {
  let path = "";
  let drawing = false;
  points.forEach((v, i) => {
    if (v === null) {
      drawing = false;
      return;
    }
    path += `${drawing ? "L" : "M"}${x(i, points.length)},${round(scale(v))}`;
    drawing = true;
  });
  return path;
}

function x(i: number, n: number): string {
  return n <= 1 ? String(WIDTH / 2) : round((i / (n - 1)) * WIDTH);
}

function round(v: number): string {
  return v.toFixed(1);
}

function mean(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length > 0 ? present.reduce((s, v) => s + v, 0) / present.length : null;
}

export function rangeLabel(lastDate: string, range: Range): string {
  const first = addDays(lastDate, -(RANGE_DAYS[range] - 1));
  return `${dayMonth(first, range === "1y")} – ${dayMonth(lastDate)}`;
}

export function chartDates(lastDate: string, range: Range, today: string): string[] {
  const days = RANGE_DAYS[range];
  const last = lastDate === today ? "Today" : dayMonth(lastDate);
  return [
    dayMonth(addDays(lastDate, 1 - days)),
    dayMonth(addDays(lastDate, -Math.floor(days / 2))),
    last,
  ];
}

export function usualText(metric: MetricTrend): string | null {
  if (!metric.baseline) {
    return null;
  }
  const { mean } = metric.baseline;
  if (metric.value && /\dm$/.test(metric.value)) {
    return duration(mean);
  }
  const digits = metric.value?.split(".")[1]?.length ?? 0;
  return mean.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
