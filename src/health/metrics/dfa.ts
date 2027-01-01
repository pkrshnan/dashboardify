const MIN_BOX = 4;
const MAX_BOX = 16;
export const MIN_DFA_BEATS = 100;

export function dfaAlpha1(intervals: number[]): number | null {
  if (intervals.length < MIN_DFA_BEATS) {
    return null;
  }
  const profile = integrate(intervals);
  const logN: number[] = [];
  const logF: number[] = [];
  for (let n = MIN_BOX; n <= MAX_BOX; n++) {
    const f = fluctuation(profile, n);
    if (f <= 0) {
      return null;
    }
    logN.push(Math.log(n));
    logF.push(Math.log(f));
  }
  return slope(logN, logF);
}

function integrate(intervals: number[]): number[] {
  const m = intervals.reduce((sum, v) => sum + v, 0) / intervals.length;
  const profile: number[] = [];
  let total = 0;
  for (const v of intervals) {
    total += v - m;
    profile.push(total);
  }
  return profile;
}

function fluctuation(profile: number[], n: number): number {
  const boxes = Math.floor(profile.length / n);
  let squares = 0;
  for (let b = 0; b < boxes; b++) {
    squares += boxResiduals(profile, b * n, n);
  }
  return Math.sqrt(squares / (boxes * n));
}

function boxResiduals(profile: number[], from: number, n: number): number {
  const sx = (n * (n - 1)) / 2;
  const sxx = ((n - 1) * n * (2 * n - 1)) / 6;
  let sy = 0;
  let sxy = 0;
  let syy = 0;
  for (let x = 0; x < n; x++) {
    const y = profile[from + x] ?? 0;
    sy += y;
    sxy += x * y;
    syy += y * y;
  }
  const cxx = sxx - (sx * sx) / n;
  const cxy = sxy - (sx * sy) / n;
  const cyy = syy - (sy * sy) / n;
  return Math.max(0, cyy - (cxy * cxy) / cxx);
}

function slope(x: number[], y: number[]): number {
  const mx = x.reduce((sum, v) => sum + v, 0) / x.length;
  const my = y.reduce((sum, v) => sum + v, 0) / y.length;
  let cxy = 0;
  let cxx = 0;
  x.forEach((xi, i) => {
    cxy += (xi - mx) * ((y[i] ?? 0) - my);
    cxx += (xi - mx) ** 2;
  });
  return cxy / cxx;
}
