import type { EpochFeatures } from "../metrics/sleep-features";
import {
  detrendHr,
  emission,
  epochTime,
  FITTED_FEATURES,
  type FittedFeature,
  type Gaussian,
  SLEEP_STAGES,
  STAGE_PARAMS,
  STATES,
  type StageEmissions,
  type StageModel,
  startScore,
  trainedModel,
} from "../metrics/sleep-stages";

// why: about one night's deep sleep, so an odd night moves a stage at most halfway
export const PRIOR_EPOCHS = 200;
// why: a narrower stage has wrapped itself round a handful of epochs
export const SD_FLOOR = 0.3;
const TOLERANCE = 0.01;
const MAX_ITERATIONS = 200;

export interface Posteriors {
  gamma: number[][];
  logLik: number;
}

export interface EmFit {
  emissions: StageEmissions;
  logLik: { start: number; end: number };
  iterations: number;
  converged: boolean;
  floored: string[];
}

export function posteriors(features: EpochFeatures[], model: StageModel): Posteriors {
  const steps = features.map((_, i) => (i > 0 ? model.transitions(epochTime(features, i)) : []));
  const emit = features.map((f) => STATES.map((_, s) => emission(model, s, f)));
  const alpha = forward(features, model, steps, emit);
  const beta = backward(steps, emit);
  const logLik = logSumExp(alpha[alpha.length - 1] ?? []);
  const gamma = alpha.map((row, i) =>
    row.map((a, s) => Math.exp(a + (beta[i]?.[s] ?? 0) - logLik)),
  );
  return { gamma, logLik };
}

function forward(
  features: EpochFeatures[],
  model: StageModel,
  steps: number[][][],
  emit: number[][],
): number[][] {
  const alpha = [STATES.map((_, s) => startScore(model, s, features[0]))];
  for (let i = 1; i < features.length; i++) {
    const prev = alpha[i - 1] ?? [];
    const step = steps[i] ?? [];
    alpha.push(
      STATES.map(
        (_, to) =>
          logSumExp(prev.map((a, from) => a + (step[from]?.[to] ?? 0))) + (emit[i]?.[to] ?? 0),
      ),
    );
  }
  return alpha;
}

function backward(steps: number[][][], emit: number[][]): number[][] {
  const n = emit.length;
  const beta: number[][] = new Array(n);
  beta[n - 1] = STATES.map(() => 0);
  for (let i = n - 2; i >= 0; i--) {
    const next = beta[i + 1] ?? [];
    const step = steps[i + 1] ?? [];
    beta[i] = STATES.map((_, from) =>
      logSumExp(next.map((b, to) => (step[from]?.[to] ?? 0) + (emit[i + 1]?.[to] ?? 0) + b)),
    );
  }
  return beta;
}

function logSumExp(values: number[]): number {
  const top = Math.max(...values);
  if (top === Number.NEGATIVE_INFINITY) {
    return top;
  }
  return top + Math.log(values.reduce((sum, v) => sum + Math.exp(v - top), 0));
}

export function fitEmissions(nights: EpochFeatures[][], prior: StageEmissions): EmFit {
  const prepared = nights.map(detrendHr);
  let emissions = prior;
  let round = expectation(prepared, emissions);
  const start = round.logLik;
  let iterations = 0;
  let converged = false;
  while (iterations < MAX_ITERATIONS && !converged) {
    const next = maximisation(prepared, round.gammas, prior);
    const nextRound = expectation(prepared, next);
    iterations++;
    converged = nextRound.logLik - round.logLik < TOLERANCE;
    emissions = next;
    round = nextRound;
  }
  return {
    emissions,
    logLik: { start, end: round.logLik },
    iterations,
    converged,
    floored: flooredPairs(emissions),
  };
}

function expectation(nights: EpochFeatures[][], emissions: StageEmissions) {
  const model = trainedModel(STAGE_PARAMS, emissions);
  const passes = nights.map((features) => posteriors(features, model));
  return {
    gammas: passes.map((p) => p.gamma),
    logLik: passes.reduce((sum, p) => sum + p.logLik, 0),
  };
}

export function logLikelihood(nights: EpochFeatures[][], emissions: StageEmissions): number {
  return expectation(nights.map(detrendHr), emissions).logLik;
}

function maximisation(
  nights: EpochFeatures[][],
  gammas: number[][][],
  prior: StageEmissions,
): StageEmissions {
  const one = (stage: (typeof SLEEP_STAGES)[number]) => {
    const state = STATES.indexOf(stage);
    const fitted = FITTED_FEATURES.map((k) => [
      k,
      update(nights, gammas, state, k, prior[stage][k]),
    ]);
    return Object.fromEntries(fitted) as Record<FittedFeature, Gaussian>;
  };
  return { light: one("light"), deep: one("deep"), rem: one("rem") };
}

function update(
  nights: EpochFeatures[][],
  gammas: number[][][],
  state: number,
  key: FittedFeature,
  prior: Gaussian,
): Gaussian {
  const points = weighted(nights, gammas, state, key);
  const n = points.reduce((sum, p) => sum + p.w, 0);
  const total = PRIOR_EPOCHS + n;
  const mean = (PRIOR_EPOCHS * prior.mean + points.reduce((sum, p) => sum + p.w * p.x, 0)) / total;
  const spread =
    PRIOR_EPOCHS * (prior.sd ** 2 + (prior.mean - mean) ** 2) +
    points.reduce((sum, p) => sum + p.w * (p.x - mean) ** 2, 0);
  return { mean, sd: Math.max(SD_FLOOR, Math.sqrt(spread / total)) };
}

function weighted(
  nights: EpochFeatures[][],
  gammas: number[][][],
  state: number,
  key: FittedFeature,
): { x: number; w: number }[] {
  return nights.flatMap((features, n) =>
    features.flatMap((f, i) => {
      const x = f[key];
      const w = gammas[n]?.[i]?.[state] ?? 0;
      return x === null || w === 0 ? [] : [{ x, w }];
    }),
  );
}

function flooredPairs(emissions: StageEmissions): string[] {
  return SLEEP_STAGES.flatMap((stage) =>
    FITTED_FEATURES.filter((k) => emissions[stage][k].sd <= SD_FLOOR).map((k) => `${stage} ${k}`),
  );
}
