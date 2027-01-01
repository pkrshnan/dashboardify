import type { AngleChange } from "./sleep";
import { median, percentile } from "./stats";
import type { HeartRate, Span } from "./types";

export const EPOCH_MS = 30_000;
const POSTURE_CHANGE_DEG = 5;
const AROUSAL_BPM = 8;
const LOCAL_HR_EPOCHS = 20;
const AWAKE_HR_RATIO = 1.2;
const SLEEPING_HR_PERCENTILE = 10;
const ONSET_EPOCHS = 20;
const MIN_AWAKENING_EPOCHS = 2;

export interface Epoch {
  ts: number;
  asleep: boolean;
}

export interface EpochSignals {
  ts: number;
  moved: boolean;
  movementDeg: number;
  hr: number | null;
}

export function epochSignals(
  window: Span,
  changes: AngleChange[],
  heartRate: HeartRate[],
): EpochSignals[] {
  const count = Math.floor((window.end - window.start) / EPOCH_MS);
  const movement = epochMovement(window, changes, count);
  const hrSums = new Array<number>(count).fill(0);
  const hrCounts = new Array<number>(count).fill(0);
  const index = (ts: number) => Math.floor((ts - window.start) / EPOCH_MS);
  for (const h of heartRate) {
    const i = index(h.ts);
    if (i >= 0 && i < count) {
      hrSums[i] = (hrSums[i] ?? 0) + h.bpm;
      hrCounts[i] = (hrCounts[i] ?? 0) + 1;
    }
  }
  return movement.map((deg, i) => ({
    ts: window.start + i * EPOCH_MS,
    moved: deg > POSTURE_CHANGE_DEG,
    movementDeg: deg,
    hr: (hrCounts[i] ?? 0) > 0 ? (hrSums[i] ?? 0) / (hrCounts[i] ?? 1) : null,
  }));
}

function epochMovement(window: Span, changes: AngleChange[], count: number): number[] {
  const movement = new Array<number>(count).fill(0);
  for (const c of changes) {
    const i = Math.floor((c.ts - window.start) / EPOCH_MS);
    if (i >= 0 && i < count) {
      movement[i] = Math.max(movement[i] ?? 0, c.change);
    }
  }
  return movement;
}

export function arousals(epochs: EpochSignals[]): boolean[] {
  const half = LOCAL_HR_EPOCHS / 2;
  const hrs = epochs.map((e) => e.hr).filter((hr): hr is number => hr !== null);
  const sleeping = percentile(hrs, SLEEPING_HR_PERCENTILE) ?? 0;
  return epochs.map((e, i) => {
    if (e.hr === null) {
      return false;
    }
    if (sleeping > 0 && e.hr >= AWAKE_HR_RATIO * sleeping) {
      return true;
    }
    const around = epochs
      .slice(Math.max(0, i - half), i + half + 1)
      .map((n) => n.hr)
      .filter((hr): hr is number => hr !== null);
    return e.hr - (median(around) ?? e.hr) >= AROUSAL_BPM;
  });
}

export function scoreEpochs(window: Span, changes: AngleChange[], heartRate: HeartRate[]): Epoch[] {
  const epochs = epochSignals(window, changes, heartRate);
  const aroused = arousals(epochs);
  const awake = epochs.map((e, i) => e.moved || aroused[i] === true || e.hr === null);
  return rescore(awake).map((isAwake, i) => ({
    ts: window.start + i * EPOCH_MS,
    asleep: !isAwake,
  }));
}

export function rescore(awake: boolean[]): boolean[] {
  return awake.map((isAwake, i) => {
    const before = awake[i - 1];
    const after = awake[i + 1];
    if (before === undefined || after === undefined || before !== after) {
      return isAwake;
    }
    return before;
  });
}

export interface SleepTimes {
  onset: number | null;
  asleepMin: number;
  latencyMin: number;
  wakeAfterOnsetMin: number;
  awakenings: number;
  efficiency: number;
}

export function onsetIndex(epochs: Epoch[]): number {
  return epochs.findIndex((_, i) => epochs.slice(i, i + ONSET_EPOCHS).every((e) => e.asleep));
}

export function sleepTimes(
  window: Span,
  epochs: Epoch[],
  onset: number = onsetIndex(epochs),
): SleepTimes {
  const asleep = epochs.filter((e) => e.asleep).length;
  const minutes = (n: number) => (n * EPOCH_MS) / 60_000;
  const totalMin = (window.end - window.start) / 60_000;
  if (onset === -1 || epochs.length < ONSET_EPOCHS) {
    return {
      onset: null,
      asleepMin: minutes(asleep),
      latencyMin: totalMin,
      wakeAfterOnsetMin: 0,
      awakenings: 0,
      efficiency: totalMin > 0 ? minutes(asleep) / totalMin : 0,
    };
  }
  const afterOnset = epochs.slice(onset);
  return {
    onset: epochs[onset]?.ts ?? null,
    asleepMin: minutes(asleep),
    latencyMin: minutes(onset),
    wakeAfterOnsetMin: minutes(afterOnset.filter((e) => !e.asleep).length),
    awakenings: countAwakenings(afterOnset),
    efficiency: minutes(asleep) / totalMin,
  };
}

function countAwakenings(epochs: Epoch[]): number {
  let count = 0;
  let run = 0;
  for (const e of [...epochs, { ts: 0, asleep: true }]) {
    if (!e.asleep) {
      run++;
      continue;
    }
    if (run >= MIN_AWAKENING_EPOCHS) {
      count++;
    }
    run = 0;
  }
  return count;
}
