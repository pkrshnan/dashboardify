import type { SetClimb } from "./sets";
import { median } from "./stats";
import type { Span } from "./types";

export interface PlannedSet {
  exerciseIndex: number;
}

const RUN_GAP_MS = 4 * 60_000;
const RUN_BEFORE_MS = 10 * 60_000;
const RUN_AFTER_MS = 2 * 60_000;
const SWITCH_REST = 3;
const REST_WEIGHT = 1;
const SKIP_WEIGHT = 0.6;
const EDGE_SKIP_WEIGHT = 0.15;
const MIN_SCORE_PER_SET = 0.35;

export function sessionRun(session: Span, near: SetClimb[]): SetClimb[] {
  const sorted = [...near].sort((a, b) => a.peak - b.peak);
  const inside = sorted.filter((c) => c.peak >= session.start && c.peak < session.end);
  let first = inside[0]?.peak ?? session.start;
  let last = inside[inside.length - 1]?.peak ?? session.end;
  for (const c of [...sorted].reverse()) {
    if (c.peak < first && first - c.peak <= RUN_GAP_MS && session.start - c.peak <= RUN_BEFORE_MS) {
      first = c.peak;
    }
  }
  for (const c of sorted) {
    if (c.peak > last && c.peak - last <= RUN_GAP_MS && c.peak - session.end <= RUN_AFTER_MS) {
      last = c.peak;
    }
  }
  return sorted.filter((c) => c.peak >= first && c.peak <= last);
}

export function alignSets(candidates: SetClimb[], sets: PlannedSet[]): SetClimb[] | null {
  const fit = fitSets(candidates, sets);
  return fit && fit.scorePerSet >= MIN_SCORE_PER_SET ? fit.climbs : null;
}

export function fitSets(
  candidates: SetClimb[],
  sets: PlannedSet[],
): { climbs: SetClimb[]; scorePerSet: number } | null {
  const climbs = [...candidates].sort((a, b) => a.peak - b.peak);
  if (sets.length === 0 || climbs.length < sets.length) {
    return null;
  }
  const best = new Fit(climbs, sets).solve();
  if (!best) {
    return null;
  }
  return {
    climbs: best.picks.map((j) => climbs[j] as SetClimb),
    scorePerSet: best.score / sets.length,
  };
}

interface Path {
  score: number;
  picks: number[];
}

class Fit {
  private readonly strength: number[];
  private readonly rest: number;

  constructor(
    private readonly climbs: SetClimb[],
    private readonly sets: PlannedSet[],
  ) {
    const typical = median(climbs.map((c) => c.climb)) ?? 1;
    this.strength = climbs.map((c) => Math.min(c.climb / typical, 2));
    const first = climbs[0]?.peak ?? 0;
    const last = climbs[climbs.length - 1]?.peak ?? 0;
    this.rest = Math.max((last - first) / Math.max(sets.length - 1, 1), 60_000);
  }

  solve(): Path | null {
    const n = this.sets.length;
    const m = this.climbs.length;
    let row: (Path | null)[] = this.climbs.map((_, j) =>
      j <= m - n ? { score: (this.strength[j] ?? 0) - this.skipped(0, j, true), picks: [j] } : null,
    );
    for (let i = 1; i < n; i++) {
      row = this.climbs.map((_, j) => (j >= i && j <= m - n + i ? this.extend(row, i, j) : null));
    }
    return this.finish(row);
  }

  private extend(previous: (Path | null)[], i: number, j: number): Path | null {
    let best: Path | null = null;
    for (let k = i - 1; k < j; k++) {
      const from = previous[k];
      if (!from) {
        continue;
      }
      const score =
        from.score +
        (this.strength[j] ?? 0) -
        this.restCost(i, k, j) -
        this.skipped(k + 1, j, false);
      if (!best || score > best.score) {
        best = { score, picks: [...from.picks, j] };
      }
    }
    return best;
  }

  private finish(row: (Path | null)[]): Path | null {
    let best: Path | null = null;
    row.forEach((path, j) => {
      if (path) {
        const score = path.score - this.skipped(j + 1, this.climbs.length, true);
        if (!best || score > best.score) {
          best = { score, picks: path.picks };
        }
      }
    });
    return best;
  }

  private restCost(i: number, k: number, j: number): number {
    const gap = (this.climbs[j]?.peak ?? 0) - (this.climbs[k]?.peak ?? 0);
    const ratio = gap / this.rest;
    const switching = this.sets[i]?.exerciseIndex !== this.sets[i - 1]?.exerciseIndex;
    if (!switching) {
      return REST_WEIGHT * Math.abs(Math.log(ratio));
    }
    if (ratio < 1) {
      return REST_WEIGHT * Math.log(1 / ratio);
    }
    return REST_WEIGHT * Math.max(0, Math.log(ratio / SWITCH_REST));
  }

  private skipped(from: number, to: number, edge: boolean): number {
    let total = 0;
    for (let j = from; j < to; j++) {
      total += this.strength[j] ?? 0;
    }
    return total * (edge ? EDGE_SKIP_WEIGHT : SKIP_WEIGHT);
  }
}
