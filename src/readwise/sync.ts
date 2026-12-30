// Keeps readwise-cache.db in step with Readwise every 30 minutes (docs/readwise.md). Books says
// how long you read each day. Reader only says how far through each document you are, so a pass
// counts the progress made since the last one as words read, on the day the document was last
// opened. Highlights are kept by id, so edits and deletions move or drop them.

import { localDate } from "../vault/time";
import type { ReadwiseAccounts } from "./account";
import type { ReadingCache } from "./cache";
import {
  type Highlight,
  MAX_DAYS,
  type ReaderDocument,
  ReadwiseAuthFailed,
  type ReadwiseClient,
  ReadwiseUnavailable,
} from "./client";

const POLL_MS = 30 * 60_000;
const MAX_BACKOFF_MS = 6 * 60 * 60_000;
/** Ask from a little before the last pass, so a change made while it ran isn't missed. */
const OVERLAP_MS = 10 * 60_000;
/** How far back Books is read on the first pass: the habit history's 400 days. */
const FIRST_DAYS = 400;
/** Reader's first pass learns where you are in documents touched this recently. */
const FIRST_READER_MS = 30 * 86_400_000;
/** Later passes re-read the last few days, for sessions logged late. */
const RECENT_DAYS = 3;

/** Reading, not watching or a highlight's own entry. */
const READ_CATEGORIES = new Set(["article", "email", "rss", "pdf", "epub"]);

export interface SyncDeps {
  accounts: ReadwiseAccounts;
  cache: ReadingCache;
  client: Pick<ReadwiseClient, "booksDays" | "documents" | "highlights">;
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
      await this.reader(started);
      await this.highlights(started);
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

  private async reader(started: number): Promise<void> {
    const { cache, client } = this.deps;
    const after = cache.cursor("reader");
    // The whole library can be thousands of documents at 20 requests a minute, so the first pass
    // reads only the last month's.
    const from = after ? since(after) : new Date(started - FIRST_READER_MS).toISOString();
    for (const doc of (await client.documents(from)).filter(isRead)) {
      this.readerProgress(doc, after, started);
    }
    cache.setCursor("reader", new Date(started).toISOString());
  }

  private readerProgress(doc: ReaderDocument, after: string | undefined, started: number): void {
    const { cache } = this.deps;
    const progress = doc.reading_progress ?? 0;
    const before = after ? this.baseline(doc, cache.progress(doc.id), after) : undefined;
    // Reading back from the top counts nothing.
    if (before !== undefined && progress > before && doc.word_count) {
      const words = Math.round((progress - before) * doc.word_count);
      const opened = doc.last_opened_at ? Date.parse(doc.last_opened_at) : started;
      cache.addReaderWords(localDate(new Date(opened), this.deps.timeZone), words);
    }
    cache.setProgress(doc.id, progress);
  }

  /**
   * Where a document was at the last pass. One not seen before counts from the start if it was
   * first opened since then; otherwise its progress is unknown and this pass only records it.
   */
  private baseline(doc: ReaderDocument, seen: number | undefined, after: string) {
    if (seen !== undefined) {
      return seen;
    }
    const opened = doc.first_opened_at ? Date.parse(doc.first_opened_at) : Number.NaN;
    return opened > Date.parse(after) - OVERLAP_MS ? 0 : undefined;
  }

  private async highlights(started: number): Promise<void> {
    const { cache, client } = this.deps;
    const after = cache.cursor("highlights");
    for (const highlight of await client.highlights(after ? since(after) : undefined)) {
      cache.setHighlight(highlight.id, this.highlightDate(highlight));
    }
    cache.setCursor("highlights", new Date(started).toISOString());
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

function isRead(doc: ReaderDocument): boolean {
  return doc.parent_id === null && READ_CATEGORIES.has(doc.category);
}

function since(cursor: string): string {
  return new Date(Date.parse(cursor) - OVERLAP_MS).toISOString();
}
