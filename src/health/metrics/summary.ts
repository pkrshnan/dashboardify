import { breathingRate } from "./breathing";
import { type Body, type CalorieInput, type Calories, dayCalories, spanKcal } from "./calories";
import { type MinuteHr, minuteHr, predictedMaxHr, restingHr, zoneMinutes } from "./heart-rate";
import { cleanRr, goodWindows, nightHrv } from "./hrv";
import { type RecordedRun, runSpan, withRuns } from "./runs";
import { climbs, type SetClimb } from "./sets";
import { sleepSkinTemp } from "./skin-temp";
import { rawAngleChanges, sleepWindow } from "./sleep";
import { type Epoch, onsetIndex, type SleepTimes, scoreEpochs, sleepTimes } from "./sleep-epochs";
import { type EpochFeatures, epochFeatures } from "./sleep-features";
import { type PastNight, type SleepScore, sleepScore } from "./sleep-score";
import { type SleepStages, type StageModel, sleepStages } from "./sleep-stages";
import { stepsPerMinute, stepsTaken } from "./steps";
import { type Sex, strain, trimp } from "./strain";
import type { Accel, HeartRate, Motion, RrInterval, SkinTemp, Span, StepCounter } from "./types";
import { type Walk, walks } from "./walks";
import { BIG_CLIMB_BPM, type Workout, workouts } from "./workouts";

export interface NightInput {
  accel: Accel[];
  heartRate: HeartRate[];
  rr: RrInterval[];
  skinTemp: SkinTemp[];
  past: PastNight[];
  needMin: number;
  minutesAfterNoon: (ts: number) => number;
  stageModel?: StageModel;
}

export interface NightMetrics {
  bed: number;
  onset: number;
  wake: number;
  inBedMin: number;
  asleepMin: number;
  latencyMin: number;
  wakeAfterOnsetMin: number;
  awakenings: number;
  efficiency: number;
  sleep: SleepScore;
  restingHr: number | null;
  rmssdMs: number | null;
  lnRmssd: number | null;
  hrvWindows: number;
  breathingRate: number | null;
  skinTemp: number | null;
  stages: SleepStages | null;
}

export function nightMetrics(input: NightInput): NightMetrics | null {
  const parts = nightParts(input);
  if (!parts) {
    return null;
  }
  const { sleep, beats } = parts;
  const stages = sleepStages(featuresOf(input, parts), input.stageModel);
  const times = decodedTimes(parts, stages);
  const onset = times.onset ?? sleep.start;
  const timing = {
    onsetMin: input.minutesAfterNoon(onset),
    wakeMin: input.minutesAfterNoon(sleep.end),
  };
  const hrv = nightHrv(beats, sleep);
  return {
    bed: sleep.start,
    onset,
    wake: sleep.end,
    inBedMin: (sleep.end - sleep.start) / 60_000,
    asleepMin: times.asleepMin,
    latencyMin: times.latencyMin,
    wakeAfterOnsetMin: times.wakeAfterOnsetMin,
    awakenings: times.awakenings,
    efficiency: times.efficiency,
    sleep: sleepScore({ ...timing, ...times }, input.past, input.needMin),
    restingHr: restingHr(minuteHr(input.heartRate, sleep)),
    rmssdMs: hrv?.rmssdMs ?? null,
    lnRmssd: hrv?.lnRmssd ?? null,
    hrvWindows: hrv?.windows ?? 0,
    breathingRate: breathingRate(goodWindows(beats, sleep)),
    skinTemp: sleepSkinTemp(input.skinTemp, sleep),
    stages,
  };
}

function decodedTimes(
  parts: NonNullable<ReturnType<typeof nightParts>>,
  stages: SleepStages | null,
): SleepTimes {
  if (!stages) {
    return parts.times;
  }
  const decoded: Epoch[] = stages.stages.map((stage, i) => ({
    ts: parts.epochs[i]?.ts ?? 0,
    asleep: stage !== "awake",
  }));
  return sleepTimes(parts.sleep, decoded, onsetIndex(parts.epochs));
}

type FeatureSamples = Pick<NightInput, "accel" | "heartRate" | "rr">;

export function nightFeatures(input: FeatureSamples): EpochFeatures[] | null {
  const parts = nightParts(input);
  return parts ? featuresOf(input, parts) : null;
}

function nightParts(input: FeatureSamples) {
  const sleep = sleepWindow(input.accel);
  if (!sleep) {
    return null;
  }
  const changes = rawAngleChanges(input.accel);
  const epochs = scoreEpochs(sleep, changes, input.heartRate);
  return { sleep, changes, epochs, times: sleepTimes(sleep, epochs), beats: cleanRr(input.rr) };
}

function featuresOf(
  input: FeatureSamples,
  parts: NonNullable<ReturnType<typeof nightParts>>,
): EpochFeatures[] {
  const { sleep, epochs, times, changes, beats } = parts;
  return epochFeatures({
    heartRate: input.heartRate,
    window: sleep,
    epochs,
    onset: times.onset,
    changes,
    beats,
  });
}

export interface Profile {
  ageYears: number | null;
  sex: Sex | null;
  maxHrMeasured: number | null;
  weightKg: number | null;
  heightCm: number | null;
}

export interface DayInput {
  day: Span;
  heartRate: HeartRate[];
  steps: StepCounter[];
  motion: Motion[];
  sleep: Span | null;
  restingHr: number | null;
  profile: Profile;
  runs?: RecordedRun[];
}

export interface DayMetrics {
  wornMin: number;
  avgHr: number | null;
  maxHr: number | null;
  steps: number;
  trimp: number | null;
  strain: number | null;
  zoneMin: number[] | null;
  workouts: Workout[];
  walks: Walk[];
  calories: Calories | null;
}

export function dayMetrics(input: DayInput): DayMetrics {
  const minutes = minuteHr(input.heartRate);
  const bpms = minutes.map((m) => m.bpm);
  const perMinute = stepsPerMinute(input.steps);
  const sleep = input.sleep ? [input.sleep] : [];
  const effort = effortMetrics(input, minutes, perMinute, sleep);
  const burn = calorieInput(input, minutes, perMinute);
  return {
    wornMin: minutes.length,
    avgHr: bpms.length > 0 ? bpms.reduce((s, b) => s + b, 0) / bpms.length : null,
    maxHr: bpms.length > 0 ? Math.max(...bpms) : null,
    steps: stepsTaken(input.steps),
    ...effort,
    workouts: effort.workouts.map((w) => ({ ...w, kcal: burn ? spanKcal(w, burn) : null })),
    calories: burn ? dayCalories({ ...burn, day: input.day }) : null,
    walks: walks(
      perMinute,
      minutes,
      [...sleep, ...effort.workouts],
      (input.runs ?? []).map(runSpan),
    ),
  };
}

type EffortMetrics = Pick<DayMetrics, "trimp" | "strain" | "zoneMin" | "workouts">;

function effortMetrics(
  input: DayInput,
  minutes: MinuteHr[],
  perMinute: Map<number, number>,
  sleep: Span[],
): EffortMetrics {
  const maxHr = profileMaxHr(input.profile);
  if (maxHr === null || input.restingHr === null || maxHr <= input.restingHr) {
    return { trimp: null, strain: null, zoneMin: null, workouts: [] };
  }
  // why: the men's constants are the original, most-cited fit
  const sex = input.profile.sex ?? "male";
  const total = trimp(minutes, input.restingHr, maxHr, sex);
  return {
    trimp: total,
    strain: strain(total),
    zoneMin: zoneMinutes(minutes, maxHr),
    workouts: withRuns(
      workouts({
        minutes,
        climbs: dayClimbs(input.heartRate),
        steps: perMinute,
        motion: input.motion,
        restingHr: input.restingHr,
        maxHr,
        sex,
        exclude: sleep,
      }),
      input.runs ?? [],
      { minutes, steps: perMinute, restingHr: input.restingHr, maxHr, sex },
    ),
  };
}

function calorieInput(
  input: DayInput,
  minutes: MinuteHr[],
  steps: Map<number, number>,
): Omit<CalorieInput, "day"> | null {
  const body = profileBody(input.profile);
  const maxHr = profileMaxHr(input.profile);
  if (!body || maxHr === null || input.restingHr === null || maxHr <= input.restingHr) {
    return null;
  }
  return { minutes, steps, sleep: input.sleep, restingHr: input.restingHr, maxHr, body };
}

function profileBody(profile: Profile): Body | null {
  const { weightKg, heightCm, ageYears, sex } = profile;
  if (weightKg === null || heightCm === null || ageYears === null || sex === null) {
    return null;
  }
  return { weightKg, heightCm, ageYears, sex };
}

function dayClimbs(heartRate: HeartRate[]): SetClimb[] {
  const first = heartRate[0];
  const last = heartRate[heartRate.length - 1];
  return first && last
    ? climbs(heartRate, { start: first.ts, end: last.ts + 1 }, BIG_CLIMB_BPM)
    : [];
}

export function profileMaxHr(profile: Profile): number | null {
  if (profile.maxHrMeasured !== null) {
    return profile.maxHrMeasured;
  }
  return profile.ageYears === null ? null : predictedMaxHr(profile.ageYears);
}
