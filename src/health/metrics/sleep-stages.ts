import { EPOCH_MS } from "./sleep-epochs";
import type { EpochFeatures } from "./sleep-features";
import PARAMS_JSON from "./stage-params.json";
import { median } from "./stats";

export type Stage = "awake" | "light" | "deep" | "rem";
export type SleepStage = Exclude<Stage, "awake">;

export const STATES: Stage[] = ["awake", "light", "deep", "rem"];
const AWAKE = 0;
const LIGHT = 1;
const DEEP = 2;
const REM = 3;

export interface StageParams {
  provenance: Record<string, string | number>;
  hr: Record<Stage, { mean: number; sd: number }>;
  movement: { edgesDeg: number[]; p: Record<Stage, number[]> };
  heartCue: { p: Record<Stage, number[]> };
  transitions: { binMin: number; beforeOnset: number[][]; sinceOnset: number[][][] };
  plausible: Record<SleepStage, number[]>;
}

export const STAGE_PARAMS: StageParams = PARAMS_JSON;

export interface StageModel {
  emission(stage: Stage, f: EpochFeatures): number;
  transitions(t: number): number[][];
}

export const FITTED_FEATURES = ["hrvZ", "breathingZ", "dfaZ"] as const;
export type FittedFeature = (typeof FITTED_FEATURES)[number];

export interface Gaussian {
  mean: number;
  sd: number;
}

export type StageEmissions = Record<SleepStage, Record<FittedFeature, Gaussian>>;

export const SLEEP_STAGES: SleepStage[] = ["light", "deep", "rem"];

export const AROUSAL_EDGES_Z = [2, 4, 8];
export const HEART_CUES = AROUSAL_EDGES_Z.length + 3;

export function heartCue(f: EpochFeatures): number {
  if (f.hrZ === null) {
    return HEART_CUES - 1;
  }
  const z = f.hrZ;
  return f.arousal ? 1 + AROUSAL_EDGES_Z.filter((edge) => z >= edge).length : 0;
}

const HAND_SET_SD = 0.8;
const handSet = (hrvZ: number, breathingZ: number, dfaZ: number) => ({
  hrvZ: { mean: hrvZ, sd: HAND_SET_SD },
  breathingZ: { mean: breathingZ, sd: HAND_SET_SD },
  dfaZ: { mean: dfaZ, sd: HAND_SET_SD },
});
export const DEFAULT_EMISSIONS: StageEmissions = {
  light: handSet(0, 0, 0),
  deep: handSet(0.8, 0.8, -0.6),
  rem: handSet(-0.6, -0.8, 0.5),
};

const TREND_HALF_EPOCHS = 120;

const NO_REM_MIN = 45;

export interface StageRun {
  start: number;
  end: number;
  stage: Stage;
}

export interface SleepStages {
  stages: Stage[];
  runs: StageRun[];
  lightMin: number;
  deepMin: number;
  remMin: number;
  plausible: boolean;
}

export function trainedModel(
  params: StageParams,
  emissions: StageEmissions = DEFAULT_EMISSIONS,
): StageModel {
  const before = logRows(withoutRem(params.transitions.beforeOnset));
  const bins = params.transitions.sinceOnset.map(logRows);
  const noRem = params.transitions.sinceOnset.map((m) => logRows(withoutRem(m)));
  const logMoved = againstUsual(params.movement.p);
  const logCue = againstUsual(params.heartCue.p);
  return {
    emission(stage, f) {
      const { mean, sd } = params.hr[stage];
      const bin = params.movement.edgesDeg.filter((edge) => f.movementDeg >= edge).length;
      const own = emissions[stage === "awake" ? "light" : stage];
      return (
        (f.arousal ? 0 : gaussian(f.hrZ, mean, sd)) +
        gaussian(f.hrvZ, own.hrvZ.mean, own.hrvZ.sd) +
        gaussian(f.breathingZ, own.breathingZ.mean, own.breathingZ.sd) +
        gaussian(f.dfaZ, own.dfaZ.mean, own.dfaZ.sd) +
        (logMoved[stage][bin] ?? 0) +
        (logCue[stage][heartCue(f)] ?? 0)
      );
    },
    transitions(t) {
      if (t < 0) {
        return before;
      }
      const bin = Math.min(Math.floor(t / params.transitions.binMin), bins.length - 1);
      return t < NO_REM_MIN ? (noRem[bin] ?? before) : (bins[bin] ?? before);
    },
  };
}

const TRAINED = trainedModel(STAGE_PARAMS);

export function stageModel(emissions: StageEmissions | undefined): StageModel {
  return emissions ? trainedModel(STAGE_PARAMS, emissions) : TRAINED;
}

export function gaussian(z: number | null, mean: number, sd: number): number {
  return z === null ? 0 : -((z - mean) ** 2) / (2 * sd * sd) - Math.log(sd);
}

function withoutRem(matrix: number[][]): number[][] {
  return matrix.map((row, from) => row.map((p, to) => (to === REM && from !== REM ? 0 : p)));
}

function againstUsual(p: Record<Stage, number[]>): Record<Stage, number[]> {
  const against = (v: number[], usual: number) => v.map((x) => Math.log(x / usual));
  return {
    awake: against(p.awake, p.light[0] ?? 1),
    light: against(p.light, p.light[0] ?? 1),
    deep: against(p.deep, p.deep[0] ?? 1),
    rem: against(p.rem, p.rem[0] ?? 1),
  };
}

function logRows(matrix: number[][]): number[][] {
  return matrix.map((row) => {
    const total = row.reduce((sum, p) => sum + p, 0);
    return row.map((p) => Math.log(p / total));
  });
}

export function sleepStages(
  features: EpochFeatures[],
  model: StageModel = TRAINED,
): SleepStages | null {
  if (!features.some((f) => f.asleep)) {
    return null;
  }
  const stages = viterbi(detrendHr(features), model).map((s) => STATES[s] ?? "light");
  const minutes = (stage: Stage) => (stages.filter((s) => s === stage).length * EPOCH_MS) / 60_000;
  const lightMin = minutes("light");
  const deepMin = minutes("deep");
  const remMin = minutes("rem");
  return {
    stages,
    runs: toRuns(features, stages),
    lightMin,
    deepMin,
    remMin,
    plausible: isPlausible(lightMin, deepMin, remMin),
  };
}

export function epochTime(features: EpochFeatures[], i: number): number {
  const f = features[i];
  const start = features[0]?.ts ?? 0;
  return f?.sinceOnsetMin ?? ((f?.ts ?? start) - start) / 60_000;
}

function viterbi(features: EpochFeatures[], model: StageModel): number[] {
  const back: number[][] = [];
  let scores = STATES.map((_, s) => startScore(model, s, features[0]));
  for (let i = 1; i < features.length; i++) {
    const step = model.transitions(epochTime(features, i));
    const from = STATES.map((_, to) => bestFrom(scores, step, to));
    back.push(from);
    scores = from.map(
      (prev, to) =>
        (scores[prev] ?? 0) + (step[prev]?.[to] ?? 0) + emission(model, to, features[i]),
    );
  }
  return backtrack(scores, back);
}

function bestFrom(scores: number[], step: number[][], to: number): number {
  let best = 0;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let from = 0; from < scores.length; from++) {
    const score = (scores[from] ?? 0) + (step[from]?.[to] ?? 0);
    if (score > bestScore) {
      best = from;
      bestScore = score;
    }
  }
  return best;
}

function backtrack(scores: number[], back: number[][]): number[] {
  let state = scores.indexOf(Math.max(...scores));
  const path = [state];
  for (let i = back.length - 1; i >= 0; i--) {
    state = back[i]?.[state] ?? LIGHT;
    path.push(state);
  }
  return path.reverse();
}

export function startScore(model: StageModel, state: number, f: EpochFeatures | undefined): number {
  return (
    emission(model, state, f) + (state === DEEP || state === REM ? Number.NEGATIVE_INFINITY : 0)
  );
}

export function emission(model: StageModel, state: number, f: EpochFeatures | undefined): number {
  const stage = STATES[state];
  if (!f || stage === undefined) {
    return Number.NEGATIVE_INFINITY;
  }
  if (afterOnset(f)) {
    return model.emission(stage, f);
  }
  if (f.asleep === (state === AWAKE)) {
    return Number.NEGATIVE_INFINITY;
  }
  return stage === "awake" ? 0 : model.emission(stage, f);
}

export function afterOnset(f: EpochFeatures): boolean {
  return f.sinceOnsetMin !== null && f.sinceOnsetMin >= 0;
}

export function detrendHr(features: EpochFeatures[]): EpochFeatures[] {
  return features.map((f, i) => {
    if (f.hrZ === null) {
      return f;
    }
    const around = features
      .slice(Math.max(0, i - TREND_HALF_EPOCHS), i + TREND_HALF_EPOCHS + 1)
      .filter((n) => n.asleep)
      .map((n) => n.hrZ)
      .filter((z): z is number => z !== null);
    return { ...f, hrZ: f.hrZ - (median(around) ?? 0) };
  });
}

export function transitions(t: number): number[][] {
  return TRAINED.transitions(t);
}

function toRuns(features: EpochFeatures[], stages: Stage[]): StageRun[] {
  const runs: StageRun[] = [];
  stages.forEach((stage, i) => {
    const ts = features[i]?.ts ?? 0;
    const last = runs[runs.length - 1];
    if (last && last.stage === stage && last.end === ts) {
      last.end = ts + EPOCH_MS;
    } else {
      runs.push({ start: ts, end: ts + EPOCH_MS, stage });
    }
  });
  return runs;
}

export function isPlausible(lightMin: number, deepMin: number, remMin: number): boolean {
  const asleep = lightMin + deepMin + remMin;
  const within = (min: number, [low = 0, high = 1]: number[]) =>
    min / asleep >= low && min / asleep <= high;
  const { plausible } = STAGE_PARAMS;
  return (
    asleep > 0 &&
    within(lightMin, plausible.light) &&
    within(deepMin, plausible.deep) &&
    within(remMin, plausible.rem)
  );
}
