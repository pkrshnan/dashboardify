import { mean } from "./stats";

export const DEFAULT_NEED_MIN = 8 * 60;
const DEBT_NIGHTS = 3;
const DEBT_SHARE = 1 / 3;
const MAX_DEBT_MIN = 60;
const EFFICIENCY_FLOOR = 0.65;
const EFFICIENCY_TOP = 0.95;
const TIMING_ZERO_MIN = 90;
const TIMING_NIGHTS = 7;
const MIN_TIMING_NIGHTS = 3;
const WEIGHTS = { sufficiency: 0.6, efficiency: 0.2, consistency: 0.2 };

export interface SleepTiming {
  onsetMin: number;
  wakeMin: number;
}

export interface PastNight extends SleepTiming {
  asleepMin: number;
}

export interface SleepScore {
  score: number;
  needMin: number;
  sufficiency: number;
  efficiencyScore: number;
  consistency: number | null;
}

export function sleepNeed(baseMin: number, past: PastNight[]): number {
  const shortfall = past
    .slice(-DEBT_NIGHTS)
    .reduce((sum, n) => sum + Math.max(0, baseMin - n.asleepMin), 0);
  return baseMin + Math.min(MAX_DEBT_MIN, shortfall * DEBT_SHARE);
}

export function consistency(tonight: SleepTiming, past: SleepTiming[]): number | null {
  const recent = past.slice(-TIMING_NIGHTS);
  const usualOnset = mean(recent.map((n) => n.onsetMin));
  const usualWake = mean(recent.map((n) => n.wakeMin));
  if (recent.length < MIN_TIMING_NIGHTS || usualOnset === null || usualWake === null) {
    return null;
  }
  const off = (Math.abs(tonight.onsetMin - usualOnset) + Math.abs(tonight.wakeMin - usualWake)) / 2;
  return 100 * clamp(1 - off / TIMING_ZERO_MIN);
}

export function sleepScore(
  tonight: SleepTiming & { asleepMin: number; efficiency: number },
  past: PastNight[],
  baseNeedMin = DEFAULT_NEED_MIN,
): SleepScore {
  const needMin = sleepNeed(baseNeedMin, past);
  const sufficiency = 100 * clamp(tonight.asleepMin / needMin);
  const efficiencyScore =
    100 * clamp((tonight.efficiency - EFFICIENCY_FLOOR) / (EFFICIENCY_TOP - EFFICIENCY_FLOOR));
  const timing = consistency(tonight, past);
  const parts: [number, number][] = [
    [WEIGHTS.sufficiency, sufficiency],
    [WEIGHTS.efficiency, efficiencyScore],
    ...(timing === null ? [] : ([[WEIGHTS.consistency, timing]] as [number, number][])),
  ];
  const weight = parts.reduce((sum, [w]) => sum + w, 0);
  const score = parts.reduce((sum, [w, v]) => sum + w * v, 0) / weight;
  return { score, needMin, sufficiency, efficiencyScore, consistency: timing };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}
