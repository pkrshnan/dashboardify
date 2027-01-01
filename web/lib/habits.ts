import { addDays, shortDate } from "./format";

export type ScheduleKind = "daily" | "weekly" | "days";

export interface HabitSchedule {
  kind: ScheduleKind;
  times: number;
  days: number[];
}

export interface HabitProgress {
  day: string;
  streak: number;
  unit: "day" | "week";
  atRisk: boolean;
  recentDone: number;
  recentOf: number;
  thisWeek: number;
  due: boolean;
  done: boolean;
}

export interface HabitView {
  name: string;
  id: string;
  displayName: string;
  schedule: HabitSchedule;
  auto: string;
  color: string;
  state: "active" | "paused" | "archived";
  startDate: string;
  progress: HabitProgress;
  etag: string;
}

export type DayMark = "done" | "open" | "pending" | "before";

export interface HabitDayView {
  date: string;
  mark: DayMark;
  scheduled: boolean;
  ticked: boolean;
}

export type HabitDays = Record<string, HabitDayView[]>;

export interface FactView {
  name: string;
  label: string;
  kind: string;
  night: boolean;
  defaultRule: string;
}

export type CellState = "done" | "missed" | "off" | "pending" | "empty";

export interface GridCell {
  date: string;
  state: CellState;
  isToday: boolean;
  canTick: boolean;
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const HABIT_COLORS = [
  "#8FE3C8",
  "#FFB77A",
  "#C9A6FF",
  "#FF9FB8",
  "#9CC8FF",
  "#F5E08C",
  "#B5D67A",
];

export function cadenceNote(schedule: HabitSchedule): string {
  if (schedule.kind === "weekly") {
    return `Any ${schedule.times} ${schedule.times === 1 ? "day" : "days"}, Monday to Sunday. The streak counts weeks.`;
  }
  if (schedule.kind === "days") {
    return "Other days don't count, so a day off never breaks the streak.";
  }
  return "One missed day is forgiven. Two in a row end the streak.";
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayOfWeek(date: string): number {
  return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function gridWeeks(days: HabitDayView[], today: string, weeks: number): GridCell[][] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const first = gridStart(today, weeks);
  return Array.from({ length: weeks }, (_, w) => {
    return Array.from({ length: 7 }, (_, d) => {
      const date = addDays(first, w * 7 + d);
      const future = date > today;
      return {
        date,
        state: future ? "empty" : cellState(byDate.get(date)),
        isToday: date === today,
        canTick: !future,
      };
    });
  });
}

function cellState(day: HabitDayView | undefined): CellState {
  if (!day || day.mark === "before") {
    return "empty";
  }
  if (day.mark === "done") {
    return "done";
  }
  if (!day.scheduled) {
    return "off";
  }
  return day.mark === "pending" ? "pending" : "missed";
}

export function gridStart(today: string, weeks: number): string {
  return addDays(today, -(dayOfWeek(today) - 1) - (weeks - 1) * 7);
}

export function monthLabels(weeks: GridCell[][]): string[] {
  return weeks.map((week) => {
    const [, month, day] = (week[0]?.date ?? "2000-01-08").split("-").map(Number);
    return (day ?? 8) <= 7 ? (MONTHS[(month ?? 1) - 1] ?? "") : "";
  });
}

export function scheduleLabel(schedule: HabitSchedule): string {
  if (schedule.kind === "weekly") {
    return `${schedule.times}× a week`;
  }
  if (schedule.kind === "daily" || schedule.days.length === 7) {
    return "Every day";
  }
  const days = [...schedule.days].sort((a, b) => a - b);
  const start = runStart(days);
  if (start !== null && days.length >= 3) {
    return `${WEEKDAYS[start - 1]}–${WEEKDAYS[(start + days.length - 2) % 7]}`;
  }
  return days.map((d) => WEEKDAYS[d - 1]).join(" ");
}

function runStart(days: number[]): number | null {
  const starts = days.filter((d) => !days.includes(d === 1 ? 7 : d - 1));
  return starts.length === 1 ? (starts[0] ?? null) : null;
}

export interface RuleParts {
  fact: string;
  value: string;
}

const RULE = /^([a-z0-9_]+)(?:\s*(?:≥|≤|>=|<=)\s*(\S+))?$/;

export function ruleParts(auto: string, facts: FactView[]): RuleParts {
  const match = RULE.exec(auto.trim());
  const fact = facts.find((f) => f.name === match?.[1]);
  if (!(match && fact)) {
    return { fact: "", value: "" };
  }
  return { fact: fact.name, value: match[2] ?? defaultValue(fact) };
}

export function defaultValue(fact: FactView): string {
  return fact.defaultRule.split(/\s+/).at(-1) ?? "";
}

export function ruleText(parts: RuleParts, facts: FactView[]): string {
  const fact = facts.find((f) => f.name === parts.fact);
  if (!fact) {
    return "";
  }
  const op = fact.kind === "time" ? "≤" : "≥";
  return `${fact.name} ${op} ${parts.value.trim() || defaultValue(fact)}`;
}

export function ruleLabel(auto: string, facts: FactView[]): string {
  const { fact, value } = ruleParts(auto, facts);
  const def = facts.find((f) => f.name === fact);
  if (!def) {
    return "";
  }
  if (def.kind === "time") {
    return `by ${value}`;
  }
  const count = Number(value);
  if (def.kind === "count" && count === 1) {
    return def.label;
  }
  return `${def.label} ${count.toLocaleString("en-GB")}+`;
}

export function progressNote(habit: HabitView, facts: FactView[]): string {
  const { progress } = habit;
  if (progress.atRisk) {
    const night = facts.find((f) => f.name === ruleParts(habit.auto, facts).fact)?.night;
    return night ? "Missed last night · tonight keeps it" : "Missed yesterday · tick today";
  }
  const unit = progress.unit === "week" ? "weeks" : "days";
  return `${progress.recentDone} of ${progress.recentOf}, last ${progress.unit === "week" ? 4 : 30} ${unit}`;
}

export interface WeekBox {
  monday: string;
  done: number;
  partialShare: number;
  state: CellState;
  isCurrent: boolean;
}

export function weekBoxes(
  days: HabitDayView[],
  today: string,
  weeks: number,
  times: number,
): WeekBox[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const first = gridStart(today, weeks);
  return Array.from({ length: weeks }, (_, w) => {
    const monday = addDays(first, w * 7);
    const isCurrent = w === weeks - 1;
    const shown = weekDates(monday, today).map((date) => byDate.get(date));
    const done = shown.filter((d) => d?.mark === "done").length;
    const started = shown.some((d) => d && d.mark !== "before");
    let state: CellState = "missed";
    if (done >= times) {
      state = "done";
    } else if (!started) {
      state = "empty";
    } else if (isCurrent) {
      state = "pending";
    }
    return { monday, done, partialShare: done < times ? done / times : 0, state, isCurrent };
  });
}

function weekDates(monday: string, today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d <= today);
}

export function doneThisWeek(days: HabitDayView[], today: string): number {
  const week = new Set(weekDates(gridStart(today, 1), today));
  return days.filter((d) => week.has(d.date) && d.mark === "done").length;
}

export function dayLabel(date: string): string {
  return shortDate(date);
}

const STATE_WORDS: Record<CellState, string> = {
  done: "done",
  missed: "not done",
  off: "not scheduled",
  pending: "not known yet",
  empty: "before it started",
};

export function cellLabel(cell: GridCell): string {
  return cell.canTick ? `${dayLabel(cell.date)} · ${STATE_WORDS[cell.state]}` : dayLabel(cell.date);
}

export function withTick(days: HabitDayView[], date: string, done: boolean): HabitDayView[] {
  const found = days.some((d) => d.date === date);
  const flipped = days.map((d) =>
    d.date === date
      ? { ...d, mark: done ? ("done" as const) : ("open" as const), ticked: done }
      : d,
  );
  return found
    ? flipped
    : [...flipped, { date, mark: done ? "done" : "open", scheduled: true, ticked: done }];
}
