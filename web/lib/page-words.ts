import { healthVerdict } from "../../src/home/sentence";
import type { DayAgenda, HomeHabit, MetricTrend } from "../../src/home/types";
import type { ActivityDayView } from "./activity";

const COUNTS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EVENING = 17 * 60;
const BUSY = 4;
const HARD = 5;

export function countWord(n: number): string {
  return COUNTS[n] ?? String(n);
}

export function weekWords(days: DayAgenda[]): string {
  const total = days.reduce((sum, d) => sum + d.events.length, 0);
  if (total === 0) {
    return "A clear week ahead.";
  }
  const most = Math.max(...days.map((d) => d.events.length));
  const at = days.findIndex((d) => d.events.length === most);
  if (most < BUSY) {
    return "An easy week ahead.";
  }
  const name = at === 0 ? "Today" : weekdayName(days[at]?.date ?? "");
  return `${name} is the big climb this week.`;
}

export function dayWords(day: DayAgenda): string {
  const events = counted(day.events.length + day.allDay.length, "event");
  const reminders = counted(day.reminders.length + day.dated.length, "reminder");
  const parts = [events, reminders].filter((part) => part !== "");
  const text = parts.join(" and ") || "nothing planned";
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function counted(n: number, noun: string): string {
  return n === 0 ? "" : `${countWord(n).toLowerCase()} ${noun}${n === 1 ? "" : "s"}`;
}

function weekdayName(date: string): string {
  return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "";
}

export function tasksWords(left: number): string {
  if (left === 0) {
    return "No tasks left.";
  }
  return `${countWord(left)} ${left === 1 ? "task" : "tasks"} left.`;
}

export function habitsWords(due: Pick<HomeHabit, "done">[], nowMin: number): string {
  const done = due.filter((h) => h.done).length;
  const left = due.length - done;
  if (due.length === 0) {
    return "Nothing due today.";
  }
  if (left === 0) {
    return "All done for today.";
  }
  const when = nowMin >= EVENING ? "tonight" : "today";
  const togo = done === 0 ? countWord(left) : countWord(left).toLowerCase();
  return done === 0 ? `${togo} to go ${when}.` : `${countWord(done)} down, ${togo} to go ${when}.`;
}

const HEALTH_WORDS = {
  low: "Easy does it: recovery is down.",
  high: "Recovery is up: a good day to push.",
  tired: "Sleep has been short: aim for an early night.",
};

export function healthWords(metrics: MetricTrend[]): string {
  const verdict = healthVerdict(metrics);
  return verdict ? HEALTH_WORDS[verdict] : "About your usual.";
}

const WATCHED: [string, string][] = [
  ["sleepScore", "sleep"],
  ["hrv", "HRV"],
  ["restingHr", "resting heart rate"],
];

export function healthDetail(metrics: MetricTrend[]): string {
  const off = WATCHED.filter(([key]) => metrics.find((m) => m.key === key)?.tone === "bad").map(
    ([, name]) => name,
  );
  if (off.length === 0) {
    return "";
  }
  const last = off.at(-1);
  const names = off.length > 1 ? `${off.slice(0, -1).join(", ")} and ${last}` : `${last}`;
  const text = `${names} ${off.length > 1 ? "are" : "is"} off your usual.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const SESSIONS: Record<string, string> = {
  lifting: "gym",
  running: "running",
  volleyball: "volleyball",
  walking: "walking",
};

export function activityWords(
  day: ActivityDayView | undefined,
  minutesAt: (ms: number) => number,
  nowMin: number,
): string {
  const [workout] = (day?.workouts ?? [])
    .filter((w) => w.status !== "dismissed")
    .sort((a, b) => b.strain - a.strain);
  if (!workout) {
    return nowMin >= EVENING ? "A rest day today." : "No workout yet today.";
  }
  const kind = SESSIONS[workout.kind] ?? "workout";
  const advice = workout.strain >= HARD ? "Keep the rest light." : "There's room for more.";
  return `A ${kind} ${partOfDay(minutesAt(workout.start))}. ${advice}`;
}

function partOfDay(minutes: number): string {
  if (minutes < 12 * 60) {
    return "morning";
  }
  return minutes < EVENING ? "afternoon" : "evening";
}

interface Lift {
  title: string;
  next: { sets: { weight: number | null; reps: number; warmUp: boolean }[] } | null;
  sessions: { topWeight: number | null }[];
}

export function liftingWords(exercise: Lift | null): string {
  if (!exercise) {
    return "What are you lifting next?";
  }
  const name = exercise.title.toLowerCase();
  const weights = exercise.next?.sets.filter((s) => !s.warmUp).map((s) => s.weight ?? 0) ?? [];
  if (weights.length === 0) {
    return `Ready for the ${name}.`;
  }
  const more = Math.max(...weights) > (exercise.sessions[0]?.topWeight ?? 0);
  return more ? `Next time, add a little to the ${name}.` : `Next time, more reps on the ${name}.`;
}

export function booksWords(finished: number, goal: number, year: number): string {
  if (finished === 0) {
    return `No books yet in ${year}.`;
  }
  const books = finished === 1 && goal === 0 ? "book" : "books";
  return goal > 0 ? `${finished} of ${goal} books in ${year}.` : `${finished} ${books} in ${year}.`;
}
