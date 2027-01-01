import { groupsText, round, setRuns } from "../../src/lifting/log-edit";
import type { ExerciseView, SessionView, WorkSetView } from "../api";

export type ChartRange = "3m" | "1y" | "all";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface DayGroup {
  date: string;
  label: string;
  exercises: ExerciseView[];
}

export function byLastDay(exercises: ExerciseView[]): DayGroup[] {
  const groups = new Map<string, ExerciseView[]>();
  for (const e of exercises) {
    const date = e.sessions[0]?.date ?? "";
    groups.set(date, [...(groups.get(date) ?? []), e]);
  }
  return [...groups]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({ date, label: weekdayLabel(date), exercises: list }));
}

export function matching(exercises: ExerciseView[], query: string): ExerciseView[] {
  const q = query.trim().toLowerCase();
  if (q === "") {
    return exercises;
  }
  return exercises.filter((e) => [e.title, ...e.aliases].some((n) => n.toLowerCase().includes(q)));
}

export function weekdayLabel(date: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime())) {
    return date;
  }
  return `${DAYS[(day.getUTCDay() + 6) % 7]} ${dayMonth(date)}`;
}

export function dayMonth(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

export interface RunText {
  text: string;
  warmUp: boolean;
}

export function runTexts(sets: WorkSetView[], unit: string): RunText[] {
  return setRuns(sets).map((run) => ({
    text:
      run.weight === null ? groupsText(run) : `${round(run.weight)} ${unit}, ${groupsText(run)}`,
    warmUp: run.warmUp,
  }));
}

export function workingText(sets: WorkSetView[], unit: string): string {
  return runTexts(
    sets.filter((s) => !s.warmUp),
    unit,
  )
    .map((r) => r.text)
    .join(" · ");
}

const WHY: Record<string, string> = {
  "more-reps": "One more rep on each set, until every set reaches the top of the range.",
  "add-weight": "You hit the top of the range on every set, so go up.",
  stuck: "Three sessions without more reps, so drop back and build up again.",
  break: "It's been a while, so repeat your last session.",
};

export function nextTarget(
  exercise: Pick<ExerciseView, "next" | "unit">,
): { value: string; note: string; why: string } | null {
  const sets = exercise.next?.sets.filter((s) => !s.warmUp) ?? [];
  const [first] = sets;
  if (!(exercise.next && first)) {
    return null;
  }
  const why = WHY[exercise.next.reason] ?? "";
  if (first.weight === null) {
    return { value: `${sets.map((s) => s.reps).join(", ")} reps`, note: "", why };
  }
  const same = sets.every((s) => s.reps === first.reps);
  const reps = same
    ? `${first.reps} reps, ${sets.length} sets`
    : `${sets.map((s) => s.reps).join(", ")} reps`;
  return { value: `${round(first.weight)} ${exercise.unit}`, note: reps, why };
}

export interface SetLine {
  name: string;
  text: string;
  warmUp: boolean;
}

export function setLines(sets: WorkSetView[], unit: string): SetLine[] {
  let warmUps = 0;
  let working = 0;
  return sets.map(({ weight, reps, warmUp }) => ({
    name: warmUp ? `Warm-up ${++warmUps}` : `Set ${++working}`,
    text: weight === null ? `${reps} reps` : `${round(weight)} ${unit} × ${reps}`,
    warmUp,
  }));
}

export function progressLabel(progress: SessionView["progress"]): string {
  const labels = { weight: "↑ weight", reps: "↑ reps", same: "=", down: "↓", "": "" };
  return labels[progress];
}

export function restLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function inRange(sessions: SessionView[], range: ChartRange, today: string): SessionView[] {
  const days = { "3m": 92, "1y": 366, all: Number.POSITIVE_INFINITY }[range];
  const from = Date.parse(`${today}T00:00:00Z`) - days * 86_400_000;
  return sessions.filter((s) => Date.parse(`${s.date}T00:00:00Z`) >= from).reverse();
}

export interface Plot {
  width: number;
  height: number;
  left: number;
  bottom: number;
}

export const PLOT: Plot = { width: 420, height: 180, left: 34, bottom: 22 };

export interface WeightChart {
  steps: string;
  estimate: string;
  dots: { x: number; y: number; heaviest: boolean }[];
  ticks: { y: number; label: string }[];
  months: { x: number; label: string }[];
}

export function weightChart(sessions: SessionView[], plot = PLOT): WeightChart | null {
  const weighted = sessions.filter((s) => s.topWeight !== null);
  if (weighted.length === 0) {
    return null;
  }
  const values = weighted.flatMap((s) => [s.topWeight ?? 0, s.est1rm ?? s.topWeight ?? 0]);
  const y = scale(Math.min(...values), Math.max(...values), plot);
  const x = timeScale(weighted, plot);
  const points = weighted.map((s) => ({
    x: x(s.date),
    top: y(s.topWeight ?? 0),
    est: y(s.est1rm ?? 0),
  }));
  const steps = points.map((p, i) => {
    const before = points[i - 1];
    return before ? `H${fix(p.x)}V${fix(p.top)}` : `M${fix(p.x)} ${fix(p.top)}`;
  });
  return {
    steps: steps.join(""),
    estimate: points.map((p) => `${fix(p.x)},${fix(p.est)}`).join(" "),
    dots: weighted.map((s, i) => ({
      x: points[i]?.x ?? 0,
      y: points[i]?.top ?? 0,
      heaviest: s.records.includes("heaviest"),
    })),
    ticks: [...new Set(weighted.map((s) => s.topWeight ?? 0))].map((w) => ({
      y: y(w),
      label: String(round(w)),
    })),
    months: monthTicks(weighted, x),
  };
}

export interface EstimateChart {
  line: string;
  area: string;
  latest: string;
  labels: string[];
  first: number;
  last: number;
}

export function estimateChart(sessions: SessionView[]): EstimateChart | null {
  const known = sessions.filter((s) => s.est1rm !== null);
  const [first] = known;
  const last = known.at(-1);
  if (!(first && last) || known.length < 2) {
    return null;
  }
  const values = known.map((s) => s.est1rm ?? 0);
  const plot = { width: 600, height: 100, left: 0, bottom: 4 };
  const y = scale(Math.min(...values), Math.max(...values), plot);
  const from = Date.parse(first.date);
  const span = Date.parse(last.date) - from;
  const points = known.map(
    (s) => `${fix(((Date.parse(s.date) - from) / span) * 600)},${fix(y(s.est1rm ?? 0))}`,
  );
  const middle = known[Math.floor(known.length / 2)];
  const dates = [first.date, middle?.date ?? first.date, last.date].map(dayMonth);
  return {
    line: `M${points.join("L")}`,
    area: `M${points.join("L")}L600,100L0,100Z`,
    latest: `M${points.at(-1)}h0`,
    labels: [...new Set(dates)],
    first: Math.round(values[0] ?? 0),
    last: Math.round(values.at(-1) ?? 0),
  };
}

export interface RepsChart {
  bars: { x: number; y: number; width: number; height: number; shade: number }[];
  groups: { x: number; label: string }[];
  dividers: number[];
  months: { x: number; label: string }[];
}

export function repsChart(sessions: SessionView[], unit: string, plot = PLOT): RepsChart | null {
  if (sessions.length === 0) {
    return null;
  }
  const totals = sessions.map((s) => s.repsAtTop.reduce((a, b) => a + b, 0));
  const top = Math.max(...totals, 1);
  const floor = plot.height - plot.bottom;
  const x = timeScale(sessions, plot);
  const runs = weightRuns(sessions);
  const width = Math.max(3, Math.min(22, ((plot.width - plot.left) / sessions.length) * 0.6));
  const bars = sessions.map((s, i) => {
    const height = ((totals[i] ?? 0) / top) * (floor - 18);
    const run = runs.findIndex((r) => r.from <= i && i <= r.to);
    return { x: x(s.date), y: floor - height, width, height, shade: run % 3 };
  });
  return {
    bars,
    groups: runs.map((r) => ({
      x: ((bars[r.from]?.x ?? 0) + (bars[r.to]?.x ?? 0)) / 2,
      label: r.weight === null ? "bodyweight" : `${round(r.weight)} ${unit}`,
    })),
    dividers: runs.slice(1).map((r) => ((bars[r.from - 1]?.x ?? 0) + (bars[r.from]?.x ?? 0)) / 2),
    months: monthTicks(sessions, x),
  };
}

function weightRuns(sessions: SessionView[]) {
  const runs: { weight: number | null; from: number; to: number }[] = [];
  sessions.forEach((s, i) => {
    const last = runs[runs.length - 1];
    if (last && last.weight === s.topWeight) {
      last.to = i;
    } else {
      runs.push({ weight: s.topWeight, from: i, to: i });
    }
  });
  return runs;
}

function scale(min: number, max: number, plot: Plot): (v: number) => number {
  const pad = Math.max((max - min) * 0.15, 2);
  const lo = min - pad;
  const hi = max + pad;
  const floor = plot.height - plot.bottom;
  return (v) => floor - ((v - lo) / (hi - lo)) * (floor - 8);
}

function timeScale(sessions: SessionView[], plot: Plot): (date: string) => number {
  const times = sessions.map((s) => Date.parse(`${s.date}T00:00:00Z`));
  const first = Math.min(...times);
  const span = Math.max(...times) - first;
  const inner = plot.width - plot.left - 20;
  return (date) =>
    span === 0
      ? plot.left + inner / 2
      : plot.left + ((Date.parse(`${date}T00:00:00Z`) - first) / span) * inner;
}

function monthTicks(sessions: SessionView[], x: (date: string) => number) {
  const first = sessions[0]?.date ?? "";
  const last = sessions[sessions.length - 1]?.date ?? "";
  const ticks: { x: number; label: string }[] = [];
  let [year, month] = first.split("-").map(Number) as [number, number];
  month += 1;
  for (let i = 0; i < 24; i++) {
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const date = `${year}-${String(month).padStart(2, "0")}-01`;
    if (date > last) {
      break;
    }
    ticks.push({ x: x(date), label: MONTHS[month - 1] ?? "" });
    month += 1;
  }
  return ticks;
}

function fix(n: number): string {
  return n.toFixed(1);
}
