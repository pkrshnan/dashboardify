import type { MinuteHr } from "./heart-rate";

const WEIGHTS = {
  male: { a: 0.64, b: 1.92 },
  female: { a: 0.86, b: 1.67 },
} as const;
export type Sex = keyof typeof WEIGHTS;
const MIN_RESERVE = 0.3;
const STRAIN_SCALE = 100;
const MAX_STRAIN = 21;

export function reserve(bpm: number, restingHr: number, maxHr: number): number {
  return (bpm - restingHr) / (maxHr - restingHr);
}

export function minuteTrimp(fraction: number, sex: Sex): number {
  if (fraction < MIN_RESERVE) {
    return 0;
  }
  const { a, b } = WEIGHTS[sex];
  return fraction * a * Math.exp(b * Math.min(fraction, 1));
}

export function trimp(minutes: MinuteHr[], restingHr: number, maxHr: number, sex: Sex): number {
  return minutes.reduce((sum, m) => sum + minuteTrimp(reserve(m.bpm, restingHr, maxHr), sex), 0);
}

export function strain(totalTrimp: number): number {
  return MAX_STRAIN * (1 - Math.exp(-totalTrimp / STRAIN_SCALE));
}
