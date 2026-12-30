// Geometry for the health trend charts (docs/design/README.md, "Charts"):
// - each day up to a month, 7-day means for three months, weekly means for a year;
// - a band for the usual range, the baseline ± 1 SD;
// - the area under the line is filled, and the latest day is a dot at the right edge.
// The chart is drawn in a 600 × 100 box that the SVG stretches to fit.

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
  /** SVG path of the line, broken where there is no data. */
  line: string;
  /** The same line closed down to the foot of the chart. */
  area: string;
  /** SVG path of the latest day's dot, or "" when it has no data. */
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

/** Each unbroken run of the line, closed down to the foot. */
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

/** Days as they were up to a month, then 7-day means, then weekly ones. */
function linePoints(metric: MetricTrend, range: Range, days: number): (number | null)[] {
  // Today's running total would end the line in a dive, so it is left to the dot.
  const completed = metric.partial ? [...metric.values.slice(0, -1), null] : metric.values;
  if (range === "1y") {
    return weeklyMeans(completed, days);
  }
  return range === "3m" ? rollingMeans(completed, days) : completed.slice(-days);
}

/** The 7-day rolling mean for each of the last `days` days; null where the week is empty. */
export function rollingMeans(values: (number | null)[], days: number): (number | null)[] {
  const start = values.length - days;
  return Array.from({ length: days }, (_, i) =>
    mean(values.slice(Math.max(0, start + i - ROLLING + 1), start + i + 1)),
  );
}

/** Means of consecutive 7-day weeks covering the last `days` days. */
export function weeklyMeans(values: (number | null)[], days: number): (number | null)[] {
  const start = values.length - days;
  return Array.from({ length: Math.ceil(days / ROLLING) }, (_, w) =>
    mean(values.slice(Math.max(0, start + w * ROLLING), start + (w + 1) * ROLLING)),
  );
}

/** Value to y over the data and the usual range, with a little room above and below. */
function yScale(metric: MetricTrend, values: (number | null)[]): (v: number) => number {
  const { baseline } = metric;
  const usual = baseline ? [baseline.mean - baseline.sd, baseline.mean + baseline.sd] : [];
  const present = [...values.filter((v): v is number => v !== null), ...usual];
  if (present.length === 0) {
    return () => (TOP + BOTTOM) / 2;
  }
  const lo = Math.min(...present);
  // A flat line sits in the middle rather than dividing by nothing.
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

/** "5 Oct – 3 Nov", with the first year on 1Y. */
export function rangeLabel(lastDate: string, range: Range): string {
  const first = addDays(lastDate, -(RANGE_DAYS[range] - 1));
  return `${dayMonth(first, range === "1y")} – ${dayMonth(lastDate)}`;
}

/** The dates under a chart: its first day, the middle, and the last. */
export function chartDates(lastDate: string, range: Range, today: string): string[] {
  const days = RANGE_DAYS[range];
  const last = lastDate === today ? "Today" : dayMonth(lastDate);
  return [
    dayMonth(addDays(lastDate, 1 - days)),
    dayMonth(addDays(lastDate, -Math.floor(days / 2))),
    last,
  ];
}

/** The mean of the baseline as the value is written: "58", "33.4", "8,739" or "6h 58m". */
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
