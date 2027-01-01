import { localDate } from "../vault/time";
import type { DailySummary } from "./daily-summary";

const SETTLE_MS = 2 * 60_000;
const DAY_MS = 86_400_000;

export class SummaryScheduler {
  private readonly pending = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly summary: Pick<DailySummary, "run">,
    private readonly timeZone: string,
    private readonly settleMs = SETTLE_MS,
    private readonly now: () => number = Date.now,
  ) {}

  touchUtcDay(day: string): void {
    const start = Date.parse(`${day}T00:00:00Z`);
    // why: the next date's night starts the evening before
    for (const ts of [start, start + DAY_MS - 1, start + DAY_MS - 1 + DAY_MS]) {
      this.add(localDate(new Date(ts), this.timeZone));
    }
    this.arm();
  }

  touchDate(date: string): void {
    this.add(date);
    this.arm();
  }

  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const dates = [...this.pending].sort();
    this.pending.clear();
    this.queue = this.queue.then(() => this.runAll(dates));
    return this.queue;
  }

  private add(date: string): void {
    if (date <= localDate(new Date(this.now()), this.timeZone)) {
      this.pending.add(date);
    }
  }

  private arm(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => void this.flush(), this.settleMs);
  }

  private async runAll(dates: string[]): Promise<void> {
    for (const date of dates) {
      try {
        await this.summary.run(date);
      } catch (err) {
        console.error(`health summary for ${date} failed:`, err);
      }
    }
  }
}
