import { SAMPLE_HZ, sharpestPeak, windowSpectrum } from "./breathing";
import { dfaAlpha1 } from "./dfa";
import { type CleanBeat, continuityBreaks, MIN_BEATS, timedDiffs } from "./hrv";
import type { AngleChange } from "./sleep";
import { arousals, EPOCH_MS, type Epoch, epochSignals } from "./sleep-epochs";
import { mean, sd } from "./stats";
import type { HeartRate, RrInterval, Span } from "./types";

const HRV_HALF_MS = 150_000;
const MIN_DIFFS = MIN_BEATS;
const DFA_MAX_BRIDGED = 1;
const BREATH_HALF_MS = 60_000;
const BREATH_SAMPLES = SAMPLE_HZ * 110;
const MIN_BREATH_COVERAGE = 0.8;

export interface EpochFeatures {
  ts: number;
  asleep: boolean;
  arousal: boolean;
  hrZ: number | null;
  hrvZ: number | null;
  dfaZ: number | null;
  breathingZ: number | null;
  movementDeg: number;
  sinceOnsetMin: number | null;
}

export interface FeatureInput {
  window: Span;
  epochs: Epoch[];
  onset: number | null;
  changes: AngleChange[];
  heartRate: HeartRate[];
  beats: CleanBeat[];
}

export function epochFeatures(input: FeatureInput): EpochFeatures[] {
  const signals = epochSignals(input.window, input.changes, input.heartRate);
  const asleep = signals.map((_, i) => input.epochs[i]?.asleep === true);
  const aroused = arousals(signals);
  const centres = signals.map((s) => s.ts + EPOCH_MS / 2);
  const hrZ = zScores(
    signals.map((s) => s.hr),
    asleep,
  );
  const hrvZ = zScores(epochLnRmssd(input.beats, centres), asleep);
  const breathingZ = zScores(epochBreathing(input.beats, centres), asleep);
  const dfaZ = zScores(epochDfa(input.beats, centres), asleep);
  const { onset } = input;
  return signals.map((s, i) => ({
    ts: s.ts,
    asleep: asleep[i] === true,
    arousal: aroused[i] === true,
    hrZ: hrZ[i] ?? null,
    hrvZ: hrvZ[i] ?? null,
    dfaZ: dfaZ[i] ?? null,
    breathingZ: breathingZ[i] ?? null,
    movementDeg: s.movementDeg,
    sinceOnsetMin: onset === null ? null : (s.ts - onset) / 60_000,
  }));
}

export function epochLnRmssd(beats: CleanBeat[], centres: number[]): (number | null)[] {
  const diffs = timedDiffs(beats);
  const squares = runningSums(diffs.map((d) => d.ms * d.ms));
  return windows(diffs, centres, HRV_HALF_MS).map(([from, to]) => {
    const count = to - from;
    const sum = (squares[to] ?? 0) - (squares[from] ?? 0);
    if (count < MIN_DIFFS || sum <= 0) {
      return null;
    }
    return Math.log(Math.sqrt(sum / count));
  });
}

export function epochDfa(
  beats: CleanBeat[],
  centres: number[],
  maxBridged = DFA_MAX_BRIDGED,
): (number | null)[] {
  const ids = runIds(beats, continuityBreaks(beats), maxBridged);
  return windows(beats, centres, HRV_HALF_MS).map(([from, to]) =>
    dfaAlpha1(longestRun(beats, ids, from, to)),
  );
}

function runIds(beats: CleanBeat[], breaks: boolean[], maxBridged: number): number[] {
  let id = 0;
  let dropped = 0;
  return beats.map((beat, i) => {
    if (breaks[i] === true) {
      id++;
      dropped = 0;
    }
    dropped = beat.kept ? 0 : dropped + 1;
    if (dropped > maxBridged) {
      id++;
    }
    return id;
  });
}

function longestRun(beats: CleanBeat[], ids: number[], from: number, to: number): number[] {
  let best: number[] = [];
  let run: number[] = [];
  let id = -1;
  for (let i = from; i < to; i++) {
    const beat = beats[i];
    if (!beat?.kept) {
      continue;
    }
    if (ids[i] !== id) {
      id = ids[i] ?? -1;
      run = [];
    }
    run.push(beat.ms);
    best = run.length > best.length ? run : best;
  }
  return best;
}

export function epochBreathing(beats: CleanBeat[], centres: number[]): (number | null)[] {
  const covered = runningSums(beats.map((b) => (b.kept ? b.ms : 0)));
  return windows(beats, centres, BREATH_HALF_MS).map(([from, to]) => {
    const keptMs = (covered[to] ?? 0) - (covered[from] ?? 0);
    if (keptMs < MIN_BREATH_COVERAGE * 2 * BREATH_HALF_MS) {
      return null;
    }
    const spectrum = windowSpectrum(beats.slice(from, to), BREATH_SAMPLES);
    const peak = spectrum ? sharpestPeak(spectrum) : null;
    if (peak === null || !Number.isFinite(peak.ratio) || peak.ratio <= 0) {
      return null;
    }
    return Math.log(peak.ratio);
  });
}

function windows(items: RrInterval[], centres: number[], halfMs: number): [number, number][] {
  let from = 0;
  let to = 0;
  return centres.map((c) => {
    while (from < items.length && (items[from]?.ts ?? 0) < c - halfMs) {
      from++;
    }
    to = Math.max(to, from);
    while (to < items.length && (items[to]?.ts ?? 0) < c + halfMs) {
      to++;
    }
    return [from, to];
  });
}

function runningSums(values: number[]): number[] {
  const sums = [0];
  for (const v of values) {
    sums.push((sums[sums.length - 1] ?? 0) + v);
  }
  return sums;
}

// why: no spread gives 0, since null would read as no HR, a cue for awake
export function zScores(values: (number | null)[], asleep: boolean[]): (number | null)[] {
  const reference = values.filter((v, i): v is number => v !== null && asleep[i] === true);
  const m = mean(reference);
  const s = sd(reference);
  if (m === null || s === null) {
    return values.map(() => null);
  }
  return values.map((v) => {
    if (v === null) {
      return null;
    }
    return s === 0 ? 0 : (v - m) / s;
  });
}
