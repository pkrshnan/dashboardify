import type { Accel, HeartRate, RrInterval } from "../../../src/health/metrics/types";

export const HOUR = 3_600_000;
export const T0 = Date.parse("2026-11-01T18:00:00Z");

export function random(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

export function whiteNoise(length: number, seed: number): number[] {
  const rand = random(seed);
  return Array.from({ length }, () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  });
}

export function pinkNoise(length: number, seed: number): number[] {
  const rand = random(seed);
  const series = new Array<number>(length).fill(0);
  for (let k = 1; k <= length / 2; k++) {
    const amplitude = 1 / Math.sqrt(k);
    const phase = 2 * Math.PI * rand();
    for (let t = 0; t < length; t++) {
      series[t] = (series[t] ?? 0) + amplitude * Math.cos((2 * Math.PI * k * t) / length + phase);
    }
  }
  return series;
}

export function seriesBeats(
  start: number,
  series: number[],
  base = 1000,
  scale = 40,
): RrInterval[] {
  let t = start;
  return series.map((v) => {
    const ms = Math.round(base + scale * v);
    t += ms;
    return { ts: t, ms };
  });
}

export function packetStamped(beats: RrInterval[]): RrInterval[] {
  const stamped: RrInterval[] = [];
  let i = 0;
  while (i < beats.length) {
    const packet = Math.ceil((beats[i]?.ts ?? 0) / 1000) * 1000;
    let end = i;
    while (end + 1 < beats.length && (beats[end + 1]?.ts ?? 0) <= packet) {
      end++;
    }
    let t = packet;
    const group: RrInterval[] = [];
    for (let j = end; j >= i; j--) {
      const ms = beats[j]?.ms ?? 0;
      group.unshift({ ts: t, ms });
      t -= ms;
    }
    stamped.push(...group);
    i = end + 1;
  }
  return stamped;
}

export function breathingBeats(
  start: number,
  durationMs: number,
  { base = 1000, swing = 40, breathsPerMin = 15, noise = 5 } = {},
): RrInterval[] {
  const rand = random(7);
  const beats: RrInterval[] = [];
  let t = start;
  while (t < start + durationMs) {
    const phase = (2 * Math.PI * breathsPerMin * (t - start)) / 60_000;
    const ms = Math.round(base + swing * Math.sin(phase) + (rand() - 0.5) * noise);
    t += ms;
    beats.push({ ts: t, ms });
  }
  return beats;
}

export function accelDay(from: number, to: number, sleep: { start: number; end: number }) {
  const rand = random(3);
  const samples: Accel[] = [];
  for (let ts = from; ts < to; ts += 1000) {
    const asleep = ts >= sleep.start && ts < sleep.end;
    const angle = asleep ? 0.3 + rand() * 0.02 : rand() * 60 - 30;
    const rad = (angle * Math.PI) / 180;
    samples.push({ ts, x: Math.cos(rad), y: 0, z: Math.sin(rad) });
  }
  return samples;
}

export function heartRate(from: number, to: number, bpm: (ts: number) => number): HeartRate[] {
  const samples: HeartRate[] = [];
  for (let ts = from; ts < to; ts += 1000) {
    samples.push({ ts, bpm: bpm(ts) });
  }
  return samples;
}
