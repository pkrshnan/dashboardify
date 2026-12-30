import { describe, expect, test } from "bun:test";
import type { MetricTrend } from "../../src/home/types";
import {
  chartDates,
  chartShape,
  rangeLabel,
  rollingMeans,
  usualText,
  weeklyMeans,
} from "../../web/lib/chart";
import { nowIn } from "../../web/lib/clock";
import { dateSpan, longDate, startsIn } from "../../web/lib/format";
import { assignLanes } from "../../web/lib/lanes";

describe("lanes", () => {
  test("overlapping events share the width", () => {
    const spans = [
      { start: 600, end: 660 },
      { start: 630, end: 700 },
      { start: 700, end: 760 },
    ];
    expect(assignLanes(spans)).toEqual([
      { lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lane: 0, lanes: 1 },
    ]);
  });
});

function metric(
  values: (number | null)[],
  baseline: MetricTrend["baseline"],
  partial = false,
): MetricTrend {
  return {
    key: "hrv",
    name: "HRV",
    unit: "ms",
    group: "heart",
    value: null,
    raw: null,
    delta: null,
    tone: "neutral",
    partial,
    yesterdayValue: null,
    baseline,
    values,
    lastDate: "2026-11-03",
  };
}

describe("chart", () => {
  test("rolling and weekly means skip missing days", () => {
    expect(rollingMeans([1, 2, 3, null, 5], 2)).toEqual([2, 2.75]);
    expect(weeklyMeans([1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 3], 14)).toEqual([1, 3]);
    expect(rollingMeans([null, null], 2)).toEqual([null, null]);
  });

  test("the band is baseline ± 1 SD, scaled with the data", () => {
    const values = [...Array(38).fill(50), 40, 60];

    const shape = chartShape(metric(values, { mean: 50, sd: 5 }), "2w");

    // 40 to 60 maps onto y 94…6, so 45 to 55 is the middle half.
    expect(shape.band?.y).toBeCloseTo(28);
    expect(shape.band?.height).toBeCloseTo(44);
    expect(shape.line.startsWith("M0.0,50.0")).toBe(true);
    expect(shape.latest).toBe("M600,6.0h0");
  });

  test("a flat line without a usual range sits inside the chart, not at infinity", () => {
    const shape = chartShape(metric(Array(40).fill(50), null), "2w");

    expect(shape.band).toBeNull();
    expect(shape.line).toStartWith("M0.0,94.0");
  });

  test("the line and its area break over gaps", () => {
    const values: (number | null)[] = Array(371).fill(50);
    values.fill(null, 100, 120);

    const shape = chartShape(metric(values, null), "1y");

    expect(shape.line.match(/M/g)).toHaveLength(2);
    expect(shape.area.match(/Z/g)).toHaveLength(2);
  });

  test("no dot when the latest day has no data", () => {
    expect(chartShape(metric([...Array(39).fill(50), null], null), "2w").latest).toBe("");
  });

  test("a running total for today is a dot, but stays out of the line", () => {
    const values = [...Array(39).fill(50), 5];

    const shape = chartShape(metric(values, { mean: 50, sd: 5 }, true), "2w");

    expect(shape.line.match(/[ML]/g)).toHaveLength(13);
    expect(shape.line).not.toContain("94.0");
    expect(shape.latest).toBe("M600,94.0h0");
  });

  test("the dates under a chart: first, middle and last", () => {
    expect(chartDates("2026-11-03", "1m", "2026-11-03")).toEqual(["5 Oct", "19 Oct", "Today"]);
    expect(chartDates("2026-11-02", "2w", "2026-11-03").at(-1)).toBe("2 Nov");
  });

  test("what's usual is written as the value is", () => {
    const shown = (value: string | null, mean: number) =>
      usualText({ ...metric([], { mean, sd: 1 }), value });

    expect(shown("52", 57.6)).toBe("58");
    expect(shown("33.7", 33.41)).toBe("33.4");
    expect(shown("3,809", 8739.2)).toBe("8,739");
    expect(shown("7h 12m", 418)).toBe("6h 58m");
    expect(usualText(metric([], null))).toBeNull();
  });

  test("range label", () => {
    expect(rangeLabel("2026-11-03", "1m")).toBe("5 Oct – 3 Nov");
    expect(rangeLabel("2026-11-03", "1y")).toBe("5 Nov 2025 – 3 Nov");
  });
});

describe("format and clock", () => {
  test("dates and countdowns", () => {
    expect(longDate("2026-11-03")).toBe("Tuesday 3 November");
    expect(dateSpan("2026-11-03", "2026-11-09")).toBe("3–9 Nov");
    expect(dateSpan("2026-11-28", "2026-12-04")).toBe("28 Nov – 4 Dec");
    expect(startsIn(48)).toBe("in 48 min");
    expect(startsIn(125)).toBe("in 2h 05m");
    expect(startsIn(-3)).toBe("now");
  });

  test("now in the server's time zone, not the browser's", () => {
    const now = nowIn("America/Los_Angeles", new Date("2026-11-04T03:30:00Z"));
    expect(now).toEqual({ date: "2026-11-03", time: "19:30", minutes: 1170 });
  });
});
