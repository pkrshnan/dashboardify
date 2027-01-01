export interface HeartRate {
  ts: number;
  bpm: number;
}

export interface RrInterval {
  ts: number;
  ms: number;
}

export interface Accel {
  ts: number;
  x: number;
  y: number;
  z: number;
}

export interface SkinTemp {
  ts: number;
  celsius: number;
}

export interface StepCounter {
  ts: number;
  count: number;
}

export interface Motion {
  ts: number;
  intensity: number;
}

export interface Span {
  start: number;
  end: number;
}

export const MINUTE_MS = 60_000;
