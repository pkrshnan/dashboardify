import type { MinuteHr } from "./heart-rate";
import { reserve, type Sex } from "./strain";
import { MINUTE_MS, type Span } from "./types";

export interface Body {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
}

export interface CalorieInput {
  minutes: MinuteHr[];
  steps: Map<number, number>;
  day: Span;
  sleep: Span | null;
  restingHr: number;
  maxHr: number;
  body: Body;
}

export interface Calories {
  kcal: number;
  activeKcal: number;
}

const MIFFLIN = { kg: 10, cm: 6.25, age: -5, male: 5, female: -161 } as const;
const ASLEEP_FACTOR = 0.95;
const AWAKE_FACTOR = 1.2;
const KEYTEL = {
  male: { c: -55.0969, hr: 0.6309, kg: 0.1988, age: 0.2017 },
  female: { c: -20.4022, hr: 0.4472, kg: -0.1263, age: 0.074 },
} as const;
const KJ_PER_KCAL = 4.184;
const FLEX_RESERVE = 0.4;
const FULL_KEYTEL_RESERVE = 0.6;
const STEP_PER_HEIGHT = 0.415;
const MIN_WALK_SPM = 60;
const MAX_WALK_M_PER_MIN = 100;
const ACSM_WALK = { rest: 3.5, perMPerMin: 0.1 } as const;
const KCAL_PER_L_O2 = 5;
const DAY_MIN = 1440;

export function bmr(body: Body): number {
  return (
    MIFFLIN.kg * body.weightKg +
    MIFFLIN.cm * body.heightCm +
    MIFFLIN.age * body.ageYears +
    MIFFLIN[body.sex]
  );
}

export function keytelKcal(bpm: number, body: Body): number {
  const k = KEYTEL[body.sex];
  return (k.c + k.hr * bpm + k.kg * body.weightKg + k.age * body.ageYears) / KJ_PER_KCAL;
}

export function walkingKcal(spm: number, body: Body): number {
  if (spm < MIN_WALK_SPM) {
    return 0;
  }
  const stepM = (STEP_PER_HEIGHT * body.heightCm) / 100;
  const speed = Math.min(MAX_WALK_M_PER_MIN, spm * stepM);
  const vo2 = ACSM_WALK.rest + ACSM_WALK.perMPerMin * speed;
  return ((vo2 * body.weightKg) / 1000) * KCAL_PER_L_O2;
}

export function heartRateKcal(
  bpm: number,
  awake: number,
  input: Pick<CalorieInput, "restingHr" | "maxHr" | "body">,
): number {
  const fraction = reserve(bpm, input.restingHr, input.maxHr);
  const ramp = (fraction - FLEX_RESERVE) / (FULL_KEYTEL_RESERVE - FLEX_RESERVE);
  const share = Math.min(1, Math.max(0, ramp));
  return awake + share * Math.max(0, keytelKcal(bpm, input.body) - awake);
}

export function minuteKcal(
  minute: { bpm: number | null; steps: number },
  asleep: boolean,
  input: Pick<CalorieInput, "restingHr" | "maxHr" | "body">,
): number {
  const base = bmr(input.body) / DAY_MIN;
  if (asleep) {
    return base * ASLEEP_FACTOR;
  }
  const awake = base * AWAKE_FACTOR;
  if (minute.bpm === null) {
    return awake;
  }
  return Math.max(
    awake,
    walkingKcal(minute.steps, input.body),
    heartRateKcal(minute.bpm, awake, input),
  );
}

export function dayCalories(input: CalorieInput): Calories {
  const kcal = spanKcal(input.day, input);
  const count = Math.max(0, Math.floor((input.day.end - input.day.start) / MINUTE_MS));
  const base = (bmr(input.body) / DAY_MIN) * count;
  return { kcal, activeKcal: Math.max(0, kcal - base) };
}

export function spanKcal(span: Span, input: Omit<CalorieInput, "day">): number {
  const bpm = new Map(input.minutes.map((m) => [m.ts, m.bpm]));
  const count = Math.max(0, Math.floor((span.end - span.start) / MINUTE_MS));
  let kcal = 0;
  for (let i = 0; i < count; i++) {
    const ts = span.start + i * MINUTE_MS;
    const asleep = input.sleep !== null && ts >= input.sleep.start && ts < input.sleep.end;
    kcal += minuteKcal(
      { bpm: bpm.get(ts) ?? null, steps: input.steps.get(ts) ?? 0 },
      asleep,
      input,
    );
  }
  return kcal;
}
