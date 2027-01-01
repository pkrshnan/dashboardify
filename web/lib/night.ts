import type { NightView, SleepStage } from "../api";
import { duration } from "./activity";
import { nowIn } from "./clock";

export function nightDate(value: string | undefined, today: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today ? value : today;
}

export const LANES: SleepStage[] = ["awake", "rem", "light", "deep"];

export const LANE_NAMES: Record<SleepStage, string> = {
  awake: "Awake",
  rem: "REM",
  light: "Light",
  deep: "Deep",
};

export const STAGE_COLORS: Record<SleepStage, string> = {
  awake: "#FDF6EA",
  rem: "#F090B8",
  light: "#FFC98F",
  deep: "#7E6BE0",
};

const HOUR = 3_600_000;

export function stageTotals(night: NightView): string | null {
  const { deepMin, remMin, lightMin } = night;
  if (deepMin === null || remMin === null || lightMin === null) {
    return null;
  }
  return `Deep ${duration(deepMin)} · REM ${duration(remMin)} · Light ${duration(lightMin)}`;
}

export function hourTicks(start: number, end: number, timeZone: string): number[] {
  const wholeMinute = start - (start % 60_000);
  const past = nowIn(timeZone, new Date(wholeMinute)).minutes % 60;
  const ticks: number[] = [];
  for (let t = wholeMinute + ((60 - past) % 60) * 60_000; t <= end; t += HOUR) {
    if (t >= start) {
      ticks.push(t);
    }
  }
  return ticks;
}
