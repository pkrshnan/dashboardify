import type { Row } from "./raw-store";

export interface StrapBattery {
  ts: number;
  percent: number;
  charging: boolean | null;
}

export const BATTERY_LOOKBACK_MS = 3 * 86_400_000;

export const LOW_BATTERY_PCT = 20;

export function latestBattery(rows: Row[]): StrapBattery | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row && typeof row.pct === "number") {
      const charging = typeof row.charging === "number" ? row.charging !== 0 : null;
      return { ts: row.ts, percent: row.pct, charging };
    }
  }
  return null;
}
