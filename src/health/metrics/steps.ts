import { MINUTE_MS, type StepCounter } from "./types";

const COUNTER_SIZE = 65_536;
const WRAP_ZONE = 60_000;
const MAX_STEPS_PER_SECOND = 5;

export function stepsTaken(samples: StepCounter[]): number {
  let total = 0;
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    if (prev && cur) {
      total += stepDelta(prev, cur);
    }
  }
  return total;
}

export function stepsPerMinute(samples: StepCounter[]): Map<number, number> {
  const minutes = new Map<number, number>();
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    const delta = prev && cur ? stepDelta(prev, cur) : 0;
    if (cur && delta > 0) {
      const minute = Math.floor(cur.ts / MINUTE_MS) * MINUTE_MS;
      minutes.set(minute, (minutes.get(minute) ?? 0) + delta);
    }
  }
  return minutes;
}

export function stepDelta(prev: StepCounter, cur: StepCounter): number {
  let delta = cur.count - prev.count;
  if (delta < 0) {
    delta = prev.count >= WRAP_ZONE ? delta + COUNTER_SIZE : cur.count;
  }
  const seconds = Math.max(1, (cur.ts - prev.ts) / 1000);
  return delta <= seconds * MAX_STEPS_PER_SECOND ? delta : 0;
}
