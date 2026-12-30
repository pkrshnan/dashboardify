// Keeps readwise-cache.db in step with Readwise every 30 minutes (docs/readwise.md): how long
// Books says you read each day, and highlights kept by id, so edits and deletions move or drop
// them.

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

  constructor(private readonly deps: SyncDeps) {
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? console.warn;
  }

  start(intervalMs = POLL_MS): void {
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.tick();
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
    try {
      const started = this.now();
      await this.books();
      await this.highlights(started);
      await this.shelf(started);
      this.deps.accounts.synced();
      this.backoff = undefined;
    } catch (error) {
      this.failed(error as Error);
    }
  }

  /** A refused token waits for a new connect; anything else backs off, at least as long as asked. */
  private failed(error: Error): void {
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

  /** The books on your shelf and this year's goal (next year's too, from December). */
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
    const today = Temporal.PlainDate.from(this.today());
    const years = today.month === 12 ? [today.year, today.year + 1] : [today.year];
    for (const year of years) {
      const summary = await client.yearSummary(year);
      cache.setGoal(year, summary?.target_books_read ?? null);
    }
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
      finished: local(book.finished_reading_at),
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

function since(cursor: string): string {
  return new Date(Date.parse(cursor) - OVERLAP_MS).toISOString();
}
