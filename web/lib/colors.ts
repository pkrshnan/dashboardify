// Status, category and health colours, as listed in docs/design/README.md, for colours computed in
// code (alpha fills, charts). Text follows the scene (web/lib/scene.ts), so it is a CSS variable.
// Status colours carry meaning and are never used for categories.

import type { Category, HealthGroup, Tone } from "../../src/home/types";

export const TEXT = "var(--text)";
export const TEXT_2 = "var(--text-2)";
export const TEXT_3 = "var(--text-3)";

export const STATUS = {
  good: "#30D158",
  caution: "#FFD60A",
  bad: "#FF8881",
  warn: "#FF9F0A",
};

/** Paper colours, light enough that a block in one carries the page's dark ground as text. */
export const CATEGORY: Record<Category, string> = {
  work: "#B9A5F5",
  fitness: "#8FDCC3",
  personal: "#FFC98F",
  relationships: "#F7A3BD",
  family: "#9CC8FF",
  focus: "#C9C4D2",
};

export const HEALTH: Record<HealthGroup, string> = {
  heart: "#F7A3BD",
  sleep: "#B9A5F5",
  activity: "#8FDCC3",
  vitals: "#9CC8FF",
};

export function toneColor(tone: Tone): string {
  if (tone === "good") {
    return STATUS.good;
  }
  return tone === "bad" ? STATUS.bad : TEXT_3;
}

/** A hex colour with an alpha byte, e.g. alpha("#3395FF", 0.15). */
export function alpha(hex: string, amount: number): string {
  const byte = Math.round(Math.min(1, Math.max(0, amount)) * 255);
  return `${hex}${byte.toString(16).padStart(2, "0").toUpperCase()}`;
}
