import { autoMarker, type DayFacts, type FactReader } from "./facts";
import { habitDay } from "./habit-day";
import type { Habit } from "./habit-note";
import type { HabitStore, HabitWithStats } from "./habit-store";
import { HISTORY_DAYS } from "./streaks";

export class HabitProgress {
  constructor(
    readonly store: HabitStore,
    readonly facts: FactReader,
    readonly timeZone: string,
  ) {}

  today(now: Date): string {
    return habitDay(now, this.timeZone);
  }

  async all(day: string, today: string): Promise<{ habits: HabitWithStats[]; etag: string }> {
    const { habits, etag } = await this.store.read();
    const from = Temporal.PlainDate.from(day).subtract({ days: HISTORY_DAYS }).toString();
    const facts = await this.factsFor(habits, from, day);
    return { habits: await this.store.stats(day, autoMarker(facts, today)), etag };
  }

  async factsFor(habits: Habit[], from: string, to: string): Promise<Map<string, DayFacts>> {
    return habits.some((h) => h.auto) ? this.facts.range(from, to) : new Map();
  }
}
