import type { MinuteHr } from "./heart-rate";
import { mean, median } from "./stats";
import { type Sex, strain, trimp } from "./strain";
import type { Span } from "./types";
import { MINUTE_MS } from "./types";
import type { Workout } from "./workouts";

export interface RecordedRun {
  start: number;
  end: number;
  distanceMeters: number;
  stravaId: number;
}

export interface RunContext {
  minutes: MinuteHr[];
  steps: Map<number, number>;
  restingHr: number;
  maxHr: number;
  sex: Sex;
}

export function withRuns(found: Workout[], runs: RecordedRun[], ctx: RunContext): Workout[] {
  const made = runs.map((run) => runWorkout(run, ctx)).filter((w) => w.minutes > 0);
  const kept = found.filter((w) => !made.some((r) => overlaps(w, r)));
  return [...kept, ...made].sort((a, b) => a.start - b.start);
}

// why: the phone's and the strap's clocks can be a minute apart
export function runSpan(run: RecordedRun): Span {
  return { start: nearestMinute(run.start), end: nearestMinute(run.end) };
}

function runWorkout(run: RecordedRun, ctx: RunContext): Workout {
  const span = runSpan(run);
  const inside = ctx.minutes.filter((m) => m.ts >= span.start && m.ts < span.end);
  const bpms = inside.map((m) => m.bpm);
  const steps: number[] = [];
  for (let ts = span.start; ts < span.end; ts += MINUTE_MS) {
    steps.push(ctx.steps.get(ts) ?? 0);
  }
  const total = trimp(inside, ctx.restingHr, ctx.maxHr, ctx.sex);
  return {
    start: span.start,
    end: span.end,
    kind: "running",
    minutes: (span.end - span.start) / MINUTE_MS,
    avgHr: mean(bpms) ?? 0,
    maxHr: bpms.length > 0 ? Math.max(...bpms) : 0,
    cadence: median(steps) ?? 0,
    trimp: total,
    strain: strain(total),
    distanceMeters: run.distanceMeters,
    stravaId: run.stravaId,
    kcal: null,
  };
}

function nearestMinute(ts: number): number {
  return Math.round(ts / MINUTE_MS) * MINUTE_MS;
}

function overlaps(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}
