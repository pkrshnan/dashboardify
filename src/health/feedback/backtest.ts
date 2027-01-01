import {
  BASELINE_NIGHTS,
  baselines,
  type NightSignals,
  recovery,
  recoveryTerms,
} from "../metrics/recovery";
import { rankCorrelation } from "../metrics/stats";
import type { RecoveryWeights } from "../params";
import { type RatedNight, refitWeights } from "./refit";

export interface PastNight {
  date: string;
  signals: NightSignals;
  feel: number | null;
}

export const MIN_GAIN = 0.05;
export const MAX_DAY_SHIFT = 25;
export const HELD_OUT_WEEKS = 4;

export function replay(nights: PastNight[], weights: RecoveryWeights): Map<string, number> {
  const scores = new Map<string, number>();
  nights.forEach((night, i) => {
    const r = recovery(night.signals, historyBefore(nights, i), weights);
    if (r) {
      scores.set(night.date, r.pct);
    }
  });
  return scores;
}

function historyBefore(nights: PastNight[], i: number): NightSignals[] {
  const date = nights[i]?.date;
  if (!date) {
    return [];
  }
  const first = Temporal.PlainDate.from(date).subtract({ days: BASELINE_NIGHTS }).toString();
  return nights
    .slice(0, i)
    .filter((n) => n.date >= first)
    .map((n) => n.signals);
}

export function ratedNights(nights: PastNight[]): RatedNight[] {
  const rated: RatedNight[] = [];
  nights.forEach((night, i) => {
    const base = baselines(historyBefore(nights, i));
    const terms = base ? recoveryTerms(night.signals, base) : null;
    if (terms && night.feel !== null) {
      rated.push({ terms, feel: night.feel });
    }
  });
  return rated;
}

export interface Shift {
  days: number;
  meanAbs: number;
  maxAbs: number;
  maxDate: string | null;
}

export function shift(nights: PastNight[], before: RecoveryWeights, after: RecoveryWeights): Shift {
  const a = replay(nights, before);
  const b = replay(nights, after);
  let total = 0;
  let maxAbs = 0;
  let maxDate: string | null = null;
  for (const [date, pct] of a) {
    const delta = Math.abs((b.get(date) ?? pct) - pct);
    total += delta;
    if (delta > maxAbs) {
      maxAbs = delta;
      maxDate = date;
    }
  }
  return { days: a.size, meanAbs: a.size > 0 ? total / a.size : 0, maxAbs, maxDate };
}

export interface HeldOut {
  mornings: number;
  current: number | null;
  refit: number | null;
}

export function walkForward(
  nights: PastNight[],
  current: RecoveryWeights,
  weeks = HELD_OUT_WEEKS,
): HeldOut {
  const pairs = { feel: [] as number[], current: [] as number[], refit: [] as number[] };
  for (let w = weeks; w >= 1; w--) {
    const cut = nights.length - 7 * w;
    if (cut <= 0) {
      continue;
    }
    const fitted = refitWeights(ratedNights(nights.slice(0, cut)), current).weights;
    const week = new Set(nights.slice(cut, cut + 7).map((n) => n.date));
    scoreWeek(nights.slice(0, cut + 7), week, current, fitted, pairs);
  }
  return {
    mornings: pairs.feel.length,
    current: rankCorrelation(pairs.current, pairs.feel),
    refit: rankCorrelation(pairs.refit, pairs.feel),
  };
}

function scoreWeek(
  nights: PastNight[],
  week: Set<string>,
  current: RecoveryWeights,
  fitted: RecoveryWeights,
  pairs: { feel: number[]; current: number[]; refit: number[] },
): void {
  const a = replay(nights, current);
  const b = replay(nights, fitted);
  for (const night of nights) {
    const before = a.get(night.date);
    const after = b.get(night.date);
    if (
      week.has(night.date) &&
      night.feel !== null &&
      before !== undefined &&
      after !== undefined
    ) {
      pairs.feel.push(night.feel);
      pairs.current.push(before);
      pairs.refit.push(after);
    }
  }
}

export function worthApplying(heldOut: HeldOut, moved: Shift): boolean {
  if (heldOut.refit === null) {
    return false;
  }
  const gain = heldOut.refit - (heldOut.current ?? 0);
  return gain >= MIN_GAIN && moved.maxAbs <= MAX_DAY_SHIFT;
}
