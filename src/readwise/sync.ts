// Keeps readwise-cache.db in step with Readwise every 30 minutes (docs/readwise.md): your Books
// shelf and goal, how long Books says you read each day, and highlights kept by id, so edits and
// deletions move or drop them. It looks for the account every minute, so connecting syncs at once
// rather than at the next half hour.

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
/** How often it checks whether a pass is due: reading settings.db is cheap. */
const CHECK_MS = 60_000;
const MAX_BACKOFF_MS = 6 * 60 * 60_000;
/** Ask from a little before the last pass, so a change made while it ran isn't missed. */
const OVERLAP_MS = 10 * 60_000;
/** How far back Books is read on the first pass: the habit history's 400 days. */
const FIRST_DAYS = 400;
/** Later passes re-read the last few days, for sessions logged late. */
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

  /** Runs a pass when one is due: never synced (just connected), or the interval is up. */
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

  /** One pass. Overlapping calls share the pass already running. */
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
    // A refused token stops polling until you connect again.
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

  /**
   * Each part runs even if one before it fails, so one bad endpoint doesn't hide the rest, unless
   * Readwise refused the token or asked us to wait. Returns the error that matters most.
   */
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

  /** A refused token waits for a new connect; anything else backs off, at least as long as asked. */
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
    // Books answers at most 366 days at a time.
    for (let end = today, left = back; left > 0; ) {
      const span = Math.min(left, MAX_DAYS);
      const start = end.subtract({ days: span - 1 });
      const days = await client.booksDays(start.toString(), end.toString());
      if (days === null) {
        return; // No Readwise Books on this account.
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

  /** The books on your shelf and this year's goal. */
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
    // Only this year's: Readwise answers 400 for a year still to come.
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
      // A book marked finished without a date counts on the day its status changed.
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

/** A refused token, or a 429's Retry-After: asking for anything else now would be wrong. */
function stopsPass(error: unknown): boolean {
  return (
    error instanceof ReadwiseAuthFailed ||
    (error instanceof ReadwiseUnavailable && error.retryAfter !== undefined)
  );
}

function since(cursor: string): string {
  return new Date(Date.parse(cursor) - OVERLAP_MS).toISOString();
}
