import type { MinuteHr } from "./heart-rate";
import type { SetClimb } from "./sets";
import { bucket, mean, median, percentile } from "./stats";
import { reserve, type Sex, strain, trimp } from "./strain";
import type { Motion, Span } from "./types";
import { MINUTE_MS } from "./types";

const BASELINE_PERCENTILE = 25;
const ELEVATED_BPM = 20;
const MOVING_ELEVATED_BPM = 8;
const MOVING_MOTION = 0.08;
const HARD_RESERVE = 0.5;
const MIN_HARD_MIN = 5;
export const BIG_CLIMB_BPM = 25;
const MIN_CLIMBS_PER_10_MIN = 2;
const MIN_CLIMBS = 6;
const MAX_REST_MIN = 5;
const MIN_WORKOUT_MIN = 15;
const MIN_MEDIAN_MOTION = 0.02;

const RUN_SPM = 140;
const WALK_SPM = 90;
const STILL_SPM = 20;
const BURST_MOTION = 0.35;

export type WorkoutKind = "running" | "walking" | "volleyball" | "lifting" | "workout";

export interface Workout {
  start: number;
  end: number;
  kind: WorkoutKind;
  minutes: number;
  avgHr: number;
  maxHr: number;
  cadence: number;
  trimp: number;
  strain: number;
  kcal: number | null;
  distanceMeters?: number;
  stravaId?: number;
}

export interface WorkoutInput {
  minutes: MinuteHr[];
  climbs: SetClimb[];
  steps: Map<number, number>;
  motion: Motion[];
  restingHr: number;
  maxHr: number;
  sex: Sex;
  exclude: Span[];
}

interface Minute extends MinuteHr {
  steps: number;
  motion: number;
}

export function workouts(input: WorkoutInput): Workout[] {
  const minutes = input.minutes.filter((m) => !input.exclude.some((s) => inSpan(m.ts, s)));
  const baseline = percentile(
    minutes.map((m) => m.bpm),
    BASELINE_PERCENTILE,
  );
  if (baseline === null) {
    return [];
  }
  const motion = minuteMotion(input.motion);
  const withData = minutes.map((m) => ({
    ...m,
    steps: input.steps.get(m.ts) ?? 0,
    motion: motion.get(m.ts) ?? 0,
  }));
  const peaks = new Set(input.climbs.map((c) => Math.floor(c.peak / MINUTE_MS) * MINUTE_MS));
  const active = withData.filter(
    (m) =>
      m.bpm >= baseline + ELEVATED_BPM ||
      (m.bpm >= baseline + MOVING_ELEVATED_BPM && m.motion >= MOVING_MOTION) ||
      peaks.has(m.ts),
  );
  const results: Workout[] = [];
  for (const candidate of activeSpans(active)) {
    const workout = toWorkout(
      withData.filter((m) => inSpan(m.ts, candidate)),
      input,
    );
    if (workout) {
      results.push(workout);
    }
  }
  return results;
}

const IN_PLACE_MOTION = 0.06;

export function movingInPlace(
  motion: Motion[],
  steps: Map<number, number>,
  exclude: Span[],
): Span | null {
  const busy = [...minuteMotion(motion)]
    .filter(([ts, m]) => m >= IN_PLACE_MOTION && (steps.get(ts) ?? 0) < STILL_SPM)
    .filter(([ts]) => !exclude.some((s) => inSpan(ts, s)))
    .map(([ts]) => ({ ts }))
    .sort((a, b) => a.ts - b.ts);
  return activeSpans(busy)
    .filter((s) => (s.end - s.start) / MINUTE_MS >= MIN_WORKOUT_MIN)
    .reduce<Span | null>(
      (best, s) => (best && best.end - best.start >= s.end - s.start ? best : s),
      null,
    );
}

function activeSpans(active: { ts: number }[]): Span[] {
  const spans: Span[] = [];
  for (const m of active) {
    const last = spans[spans.length - 1];
    if (last && m.ts - last.end <= MAX_REST_MIN * MINUTE_MS) {
      last.end = m.ts + MINUTE_MS;
    } else {
      spans.push({ start: m.ts, end: m.ts + MINUTE_MS });
    }
  }
  return spans;
}

function trimToEffort(minutes: Minute[], effort: (m: Minute) => boolean): Minute[] {
  const first = minutes.findIndex(effort);
  let last = minutes.length - 1;
  while (last > first && !effort(minutes[last] as Minute)) {
    last--;
  }
  return first === -1 ? [] : minutes.slice(first, last + 1);
}

function toWorkout(candidate: Minute[], input: WorkoutInput): Workout | null {
  const hard = (m: Minute) => reserve(m.bpm, input.restingHr, input.maxHr) >= HARD_RESERVE;
  const burst = (m: Minute) => m.motion >= BURST_MOTION;
  const climbsIn = (span: Span) =>
    input.climbs.filter((c) => c.peak >= span.start && c.peak < span.end).length;
  const climbing = (m: Minute) => climbsIn({ start: m.ts, end: m.ts + MINUTE_MS }) > 0;
  const rhythm = (s: Session) =>
    climbsIn(s.span) >= Math.max(MIN_CLIMBS, (s.length / 10) * MIN_CLIMBS_PER_10_MIN);

  const cardio = session(trimToEffort(candidate, (m) => hard(m) || burst(m)));
  if (cardio && cardio.inside.filter(hard).length >= MIN_HARD_MIN) {
    const workout = describe(cardio, rhythm(cardio), input);
    if (workout.kind !== "lifting") {
      return workout;
    }
    const sets = session(widen(candidate, cardio, climbing));
    const widened = sets && describe(sets, true, input);
    return widened?.kind === "lifting" ? widened : workout;
  }
  const lifting = session(trimToEffort(candidate, (m) => hard(m) || burst(m) || climbing(m)));
  return lifting && rhythm(lifting) ? describe(lifting, true, input) : null;
}

function widen(candidate: Minute[], s: Session, climbing: (m: Minute) => boolean): Minute[] {
  const rest = MAX_REST_MIN * MINUTE_MS;
  let first = candidate.indexOf(s.inside[0] as Minute);
  let last = candidate.indexOf(s.inside[s.inside.length - 1] as Minute);
  for (let i = first - 1; i >= 0; i--) {
    const m = candidate[i] as Minute;
    if ((candidate[first] as Minute).ts - m.ts > rest) {
      break;
    }
    first = climbing(m) ? i : first;
  }
  for (let i = last + 1; i < candidate.length; i++) {
    const m = candidate[i] as Minute;
    if (m.ts - (candidate[last] as Minute).ts > rest) {
      break;
    }
    last = climbing(m) ? i : last;
  }
  return candidate.slice(first, last + 1);
}

interface Session {
  inside: Minute[];
  span: Span;
  length: number;
}

function session(inside: Minute[]): Session | null {
  const first = inside[0];
  const last = inside[inside.length - 1];
  if (!(first && last)) {
    return null;
  }
  const span = { start: first.ts, end: last.ts + MINUTE_MS };
  const length = (span.end - span.start) / MINUTE_MS;
  const moving = (median(inside.map((m) => m.motion)) ?? 0) >= MIN_MEDIAN_MOTION;
  return length >= MIN_WORKOUT_MIN && moving ? { inside, span, length } : null;
}

function describe(s: Session, rhythm: boolean, input: WorkoutInput): Workout {
  const total = trimp(s.inside, input.restingHr, input.maxHr, input.sex);
  const bpms = s.inside.map((m) => m.bpm);
  return {
    start: s.span.start,
    end: s.span.end,
    kind: classify(s.inside, rhythm),
    minutes: s.length,
    avgHr: mean(bpms) ?? 0,
    maxHr: Math.max(...bpms),
    cadence: median(s.inside.map((m) => m.steps)) ?? 0,
    trimp: total,
    strain: strain(total),
    kcal: null,
  };
}

export function classify(minutes: Minute[], rhythm: boolean): WorkoutKind {
  const share = (test: (m: Minute) => boolean) =>
    minutes.filter(test).length / Math.max(1, minutes.length);
  if (share((m) => m.steps >= RUN_SPM) >= 0.5) {
    return "running";
  }
  if (share((m) => m.steps >= WALK_SPM) >= 0.5) {
    return "walking";
  }
  const bursts = share((m) => m.motion >= BURST_MOTION);
  if (share((m) => m.steps >= STILL_SPM && m.steps < WALK_SPM) >= 0.3 && bursts >= 0.2) {
    return "volleyball";
  }
  if (share((m) => m.steps < STILL_SPM) >= 0.6 && bursts < 0.2 && rhythm) {
    return "lifting";
  }
  return "workout";
}

function minuteMotion(samples: Motion[]): Map<number, number> {
  return new Map(
    [...bucket(samples, MINUTE_MS)].map(([key, group]) => [
      key * MINUTE_MS,
      mean(group.map((s) => s.intensity)) ?? 0,
    ]),
  );
}

function inSpan(ts: number, span: Span): boolean {
  return ts >= span.start && ts < span.end;
}
