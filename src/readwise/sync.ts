import { localDate } from "../vault/time";
import type { ReadwiseAccounts } from "./account";
import type { ReadingCache } from "./cache";
import {
  type Highlight,
  MAX_DAYS,
  ReadwiseAuthFailed,
  type ReadwiseClient,
  ReadwiseUnavailable,
  type ShelfBook,
} from "./client";

const POLL_MS = 30 * 60_000;
const CHECK_MS = 60_000;
const MAX_BACKOFF_MS = 6 * 60 * 60_000;
// why: a change made while the last pass ran would otherwise be missed
const OVERLAP_MS = 10 * 60_000;
const FIRST_DAYS = 400;
const RECENT_DAYS = 3;

export interface SyncDeps {
  accounts: ReadwiseAccounts;
  cache: ReadingCache;
  client: Pick<ReadwiseClient, "booksDays" | "highlights" | "books" | "yearSummary">;
  timeZone: string;
  now?: () => number;
  log?: (message: string) => void;
}

export class ReadwiseSync {
  private readonly now: () => number;
  private readonly log: (message: string) => void;
  private backoff?: { until: number; wait: number };
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private lastPass?: number;
  private intervalMs = POLL_MS;

  constructor(private readonly deps: SyncDeps) {
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? console.warn;
  }

  start(intervalMs = POLL_MS, checkMs = CHECK_MS): void {
    this.intervalMs = intervalMs;
    this.timer = setInterval(() => this.check(), checkMs);
    this.check();
  }

  check(): Promise<void> {
    const account = this.deps.accounts.get();
    const due =
      !account ||
      account.lastSyncTime === undefined ||
      this.lastPass === undefined ||
      this.now() - this.lastPass >= this.intervalMs;
    return due ? this.tick() : Promise.resolve();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  tick(): Promise<void> {
    this.running ??= this.pass().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async pass(): Promise<void> {
    const account = this.deps.accounts.get();
    if (!account) {
      this.backoff = undefined;
      this.deps.cache.clear();
      return;
    }
    if (account.status === "auth_failed") {
      return;
    }
    if (this.backoff && this.now() < this.backoff.until) {
      return;
    }
    const started = this.now();
    this.lastPass = started;
    const error = await this.runParts(started);
    if (error) {
      this.failed(error);
      return;
    }
    if (account.lastSyncTime === undefined) {
      const { books, daysRead } = this.deps.cache.counts();
      const shelf = Object.values(books).reduce((sum, n) => sum + n, 0);
      this.log(`Readwise: first sync, ${shelf} books and ${daysRead} days of reading.`);
    }
    this.deps.accounts.synced();
    this.backoff = undefined;
  }

  private async runParts(started: number): Promise<Error | undefined> {
    let first: Error | undefined;
    for (const part of [
      () => this.shelf(started),
      () => this.books(),
      () => this.highlights(started),
    ]) {
      try {
        await part();
      } catch (error) {
        if (stopsPass(error)) {
          return error as Error;
        }
        first ??= error as Error;
      }
    }
    return first;
  }

  private failed(error: Error): void {
    this.deps.accounts.failed(error.message);
    if (error instanceof ReadwiseAuthFailed) {
      this.log(`Readwise: ${error.message}`);
      return;
    }
    const asked = error instanceof ReadwiseUnavailable ? (error.retryAfter ?? 0) * 1000 : 0;
    const doubled = Math.min((this.backoff?.wait ?? POLL_MS / 2) * 2, MAX_BACKOFF_MS);
    const wait = Math.max(doubled, asked);
    this.backoff = { until: this.now() + wait, wait };
    this.log(
      `Readwise sync failed, retrying in ${Math.round(wait / 60_000)} min: ${error.message}`,
    );
  }

  private async books(): Promise<void> {
    const { cache, client } = this.deps;
    const today = Temporal.PlainDate.from(this.today());
    const back = cache.cursor("books") ? RECENT_DAYS : FIRST_DAYS;
    for (let end = today, left = back; left > 0; ) {
      const span = Math.min(left, MAX_DAYS);
      const start = end.subtract({ days: span - 1 });
      const days = await client.booksDays(start.toString(), end.toString());
      if (days === null) {
        return;
      }
      for (const day of days) {
        cache.setBooks(day.date, day.total_time_seconds);
      }
      end = start.subtract({ days: 1 });
      left -= span;
    }
    cache.setCursor("books", today.toString());
  }

  private async highlights(started: number): Promise<void> {
    const { cache, client } = this.deps;
    const after = cache.cursor("highlights");
    for (const highlight of await client.highlights(after ? since(after) : undefined)) {
      cache.setHighlight(highlight.id, this.highlightDate(highlight));
    }
    cache.setCursor("highlights", new Date(started).toISOString());
  }

  private async shelf(started: number): Promise<void> {
    const { cache, client } = this.deps;
    const after = cache.cursor("shelf");
    const books = await client.books(after ? since(after) : undefined);
    if (books === null) {
      return;
    }
    for (const book of books) {
      cache.putBook(this.cachedBook(book));
    }
    // why: Readwise answers 400 for a year still to come
    const { year } = Temporal.PlainDate.from(this.today());
    const summary = await client.yearSummary(year);
    cache.setGoal(year, summary?.target_books_read ?? null);
    cache.setCursor("shelf", new Date(started).toISOString());
  }

  private cachedBook(book: ShelfBook) {
    const local = (at: string | null) =>
      at ? localDate(new Date(at), this.deps.timeZone) : undefined;
    return {
      id: book.id,
      title: book.title,
      author: book.author ?? "",
      status: book.status,
      progress: book.progress ?? undefined,
      started: local(book.started_reading_at),
      // why: Books can mark a book finished without a date
      finished: local(
        book.finished_reading_at ??
          (book.status === "finished" ? (book.status_changed_at ?? null) : null),
      ),
      coverUrl: book.product?.cover_thumbnail_url ?? book.product?.cover_url ?? undefined,
    };
  }

  private highlightDate(highlight: Highlight): string | null {
    if (highlight.is_deleted || !highlight.highlighted_at) {
      return null;
    }
    return localDate(new Date(highlight.highlighted_at), this.deps.timeZone);
  }

  private today(): string {
    return localDate(new Date(this.now()), this.deps.timeZone);
  }
}

function stopsPass(error: unknown): boolean {
  return (
    error instanceof ReadwiseAuthFailed ||
    (error instanceof ReadwiseUnavailable && error.retryAfter !== undefined)
  );
}

function since(cursor: string): string {
  return new Date(Date.parse(cursor) - OVERLAP_MS).toISOString();
}
