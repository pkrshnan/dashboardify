import { describe, expect, test } from "bun:test";
import type { MetricTrend } from "../../src/home/types";
import type { ActivityDayView } from "../../web/lib/activity";
import {
  activityWords,
  dayWords,
  habitsWords,
  healthDetail,
  liftingWords,
  tasksWords,
  weekWords,
} from "../../web/lib/page-words";
import { allDay, day, event, reminder } from "./dom";

const busy = (n: number) => Array.from({ length: n }, (_, i) => event(`E${i}`, 600 + i, 660 + i));

describe("week and day", () => {
  test("names the fullest day once it is full", () => {
    const quiet = day("2026-11-09", { events: busy(1) });
    const full = day("2026-11-10", { events: busy(4) });

    expect(weekWords([quiet, full])).toBe("Tuesday is the big climb this week.");
    expect(weekWords([full, quiet])).toBe("Today is the big climb this week.");
    expect(weekWords([quiet])).toBe("An easy week ahead.");
    expect(weekWords([day("2026-11-09")])).toBe("A clear week ahead.");
  });

  test("counts a day's events and reminders, all-day and untimed ones too", () => {
    const full = day("2026-11-09", {
      events: busy(4),
      allDay: [allDay("Holiday")],
      reminders: [reminder("Pills", 540)],
    });

    expect(dayWords(full)).toBe("Five events and one reminder.");
    expect(dayWords(day("2026-11-09", { dated: ["A", "B"] }))).toBe("Two reminders.");
    expect(dayWords(day("2026-11-09"))).toBe("Nothing planned.");
  });
});

test("tasks left", () => {
  expect([0, 1, 9, 12].map(tasksWords)).toEqual([
    "No tasks left.",
    "One task left.",
    "Nine tasks left.",
    "12 tasks left.",
  ]);
});

test("habits done and to go, tonight from 17:00", () => {
  const due = (...done: boolean[]) => done.map((d) => ({ done: d }));

  expect(habitsWords([], 600)).toBe("Nothing due today.");
  expect(habitsWords(due(false, false), 600)).toBe("Two to go today.");
  expect(habitsWords(due(true, true, false), 18 * 60)).toBe("Two down, one to go tonight.");
  expect(habitsWords(due(true), 600)).toBe("All done for today.");
});

test("the numbers that are off your usual", () => {
  const bad = (...keys: string[]) =>
    ["sleepScore", "hrv", "restingHr"].map(
      (key) => ({ key, tone: keys.includes(key) ? "bad" : "neutral" }) as MetricTrend,
    );

  expect(healthDetail(bad())).toBe("");
  expect(healthDetail(bad("hrv"))).toBe("HRV is off your usual.");
  expect(healthDetail(bad("sleepScore", "hrv", "restingHr"))).toBe(
    "Sleep, HRV and resting heart rate are off your usual.",
  );
});

describe("activity", () => {
  const workout = (kind: string, strain: number, status = "confirmed") => ({
    kind,
    strain,
    status,
    start: 0,
  });
  const words = (workouts: unknown[], nowMin = 600) =>
    activityWords({ workouts } as unknown as ActivityDayView, () => 8 * 60, nowMin);

  test("today's hardest workout, and what it means for the rest of the day", () => {
    expect(words([workout("walking", 2), workout("lifting", 6)])).toBe(
      "A gym morning. Keep the rest light.",
    );
    expect(words([workout("rowing", 2)])).toBe("A workout morning. There's room for more.");
  });

  test("dismissed ones don't count; a day without one is a rest day by evening", () => {
    expect(words([workout("lifting", 6, "dismissed")])).toBe("No workout yet today.");
    expect(words([], 18 * 60)).toBe("A rest day today.");
  });
});

test("the open exercise's next session: more weight, or more reps", () => {
  const squat = (weight: number) => ({
    title: "Back squat",
    next: { sets: [{ weight, reps: 8, warmUp: false }] },
    sessions: [{ topWeight: 205 }],
  });

  expect(liftingWords(squat(210))).toBe("Next time, add a little to the back squat.");
  expect(liftingWords(squat(205))).toBe("Next time, more reps on the back squat.");
  expect(liftingWords({ ...squat(205), next: null })).toBe("Ready for the back squat.");
  expect(liftingWords(null)).toBe("What are you lifting next?");
});
