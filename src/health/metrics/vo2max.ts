import { median } from "./stats";
import type { Sex } from "./strain";

const FACTOR: Record<Sex, number> = { male: 15.3, female: 14.5 };

export const RESTING_NIGHTS = 30;
export const MIN_RESTING_NIGHTS = 14;

export interface Vo2maxInput {
  maxHrMeasured: number | null;
  sex: Sex | null;
  restingHrs: (number | null)[];
}

export function vo2max(input: Vo2maxInput): number | null {
  const nights = input.restingHrs
    .slice(-RESTING_NIGHTS)
    .filter((bpm): bpm is number => bpm !== null);
  const restingHr = nights.length >= MIN_RESTING_NIGHTS ? median(nights) : null;
  const { maxHrMeasured: maxHr, sex } = input;
  if (maxHr === null || sex === null || restingHr === null || maxHr <= restingHr) {
    return null;
  }
  return (FACTOR[sex] * maxHr) / restingHr;
}
