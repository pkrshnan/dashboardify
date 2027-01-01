import { median } from "./stats";

export interface LoadDay {
  trimp: number | null;
  wornMin: number;
}

export interface Load {
  acute: number | null;
  chronic: number | null;
  ratio: number | null;
}

const ACUTE_DAYS = 7;
const CHRONIC_DAYS = 28;
export const LOOKBACK_DAYS = 56;
const MIN_WORN_MIN = 16 * 60;
const MAX_ACUTE_GAPS = 2;

const NO_LOAD: Load = { acute: null, chronic: null, ratio: null };

export function trainingLoad(days: (LoadDay | null)[], partial: boolean): Load {
  const start = days.findIndex((d) => d !== null);
  const fill = median(
    days
      .slice(-CHRONIC_DAYS - 1, -1)
      .filter(isWellWorn)
      .map((d) => d.trimp),
  );
  if (start < 0 || fill === null) {
    return NO_LOAD;
  }
  const series = days.slice(start);
  const last = series.length - 1;
  const values = series.map((d, i) => {
    if (i === last && partial) {
      return Math.max(d?.trimp ?? 0, fill);
    }
    return isWellWorn(d) ? d.trimp : fill;
  });
  const recent = series.slice(-ACUTE_DAYS);
  const gaps = (partial ? recent.slice(0, -1) : recent).filter((d) => !isWellWorn(d)).length;
  const acute =
    series.length >= ACUTE_DAYS && gaps <= MAX_ACUTE_GAPS ? ewma(values, ACUTE_DAYS) : null;
  const chronic = series.length >= CHRONIC_DAYS ? ewma(values, CHRONIC_DAYS) : null;
  const ratio = acute !== null && chronic !== null && chronic > 0 ? acute / chronic : null;
  return { acute, chronic, ratio };
}

export type LoadBand = "easing off" | "steady" | "building fast" | "spike";

export function loadBand(ratio: number): LoadBand {
  if (ratio < 0.8) {
    return "easing off";
  }
  if (ratio <= 1.3) {
    return "steady";
  }
  return ratio <= 1.5 ? "building fast" : "spike";
}

function ewma(values: number[], days: number): number {
  const lambda = 2 / (days + 1);
  return values.slice(1).reduce((e, v) => lambda * v + (1 - lambda) * e, values[0] ?? 0);
}

function isWellWorn(d: LoadDay | null): d is LoadDay & { trimp: number } {
  return d !== null && d.trimp !== null && d.wornMin >= MIN_WORN_MIN;
}
