// readwise-cache.db: what the sync has learnt about your reading, per local day. Derived and
// disposable, except that Reader minutes are counted from progress between passes, so deleting
// the file loses Reader minutes already counted; Books minutes and highlights come back.

import { Database } from "bun:sqlite";
import { chmod, mkdir } from "node:fs/promises";
import { join } from "node:path";

/** Bump when a table changes; an older file is dropped and refilled by the next sync. */
const SCHEMA_VERSION = 1;

export interface ReadingDay {
  /** Seconds in Readwise Books; absent when Books said nothing for the day. */
  booksSeconds?: number;
  /** Words moved through in Reader. */
  readerWords: number;
  highlights: number;
  /** Changes whenever any of the above does, for the facts' cache. */
  version: number;
}

export type Cursor = "reader" | "highlights" | "books";

export class ReadingCache {
  private constructor(
    private readonly db: Database,
    private readonly now: () => number,
  ) {}

  static async open(dataPath: string, now: () => number = Date.now): Promise<ReadingCache> {
    await mkdir(dataPath, { recursive: true, mode: 0o700 });
    const path = join(dataPath, "readwise-cache.db");
    const db = new Database(path, { create: true, strict: true });
    await chmod(path, 0o600);
    db.run("PRAGMA journal_mode = WAL");
    const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get();
    if (version?.user_version !== SCHEMA_VERSION) {
      for (const table of ["days", "documents", "highlights", "cursors"]) {
        db.run(`DROP TABLE IF EXISTS ${table}`);
      }
      db.run(`CREATE TABLE days (
        date TEXT PRIMARY KEY,
        books_seconds INTEGER,
        reader_words INTEGER NOT NULL DEFAULT 0,
        update_ms INTEGER NOT NULL
      )`);
      db.run("CREATE TABLE documents (id TEXT PRIMARY KEY, progress REAL NOT NULL)");
      db.run("CREATE TABLE highlights (id INTEGER PRIMARY KEY, date TEXT NOT NULL)");
      db.run("CREATE INDEX highlights_date ON highlights (date)");
      db.run("CREATE TABLE cursors (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
      db.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    }
    return new ReadingCache(db, now);
  }

  close(): void {
    this.db.close();
  }

  day(date: string): ReadingDay | undefined {
    const row = this.db
      .query<{ books_seconds: number | null; reader_words: number; update_ms: number }, [string]>(
        "SELECT books_seconds, reader_words, update_ms FROM days WHERE date = ?",
      )
      .get(date);
    if (!row) {
      return undefined;
    }
    const count = this.db
      .query<{ n: number }, [string]>("SELECT COUNT(*) AS n FROM highlights WHERE date = ?")
      .get(date);
    return {
      booksSeconds: row.books_seconds ?? undefined,
      readerWords: row.reader_words,
      highlights: count?.n ?? 0,
      version: row.update_ms,
    };
  }

  /** Books' seconds for a day; true when it changed. */
  setBooks(date: string, seconds: number): boolean {
    const current = this.day(date);
    if (current?.booksSeconds === seconds) {
      return false;
    }
    this.db
      .query(
        `INSERT INTO days (date, books_seconds, update_ms) VALUES (?, ?, ?)
         ON CONFLICT (date) DO UPDATE SET books_seconds = excluded.books_seconds,
           update_ms = excluded.update_ms`,
      )
      .run(date, seconds, this.stamp(current));
    return true;
  }

  addReaderWords(date: string, words: number): void {
    this.db
      .query(
        `INSERT INTO days (date, reader_words, update_ms) VALUES (?, ?, ?)
         ON CONFLICT (date) DO UPDATE SET reader_words = reader_words + excluded.reader_words,
           update_ms = excluded.update_ms`,
      )
      .run(date, words, this.stamp(this.day(date)));
  }

  /** A document's last seen progress, 0–1. */
  progress(id: string): number | undefined {
    return (
      this.db
        .query<{ progress: number }, [string]>("SELECT progress FROM documents WHERE id = ?")
        .get(id)?.progress ?? undefined
    );
  }

  setProgress(id: string, progress: number): void {
    this.db
      .query(
        "INSERT INTO documents (id, progress) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET progress = excluded.progress",
      )
      .run(id, progress);
  }

  /** Puts a highlight on `date`, or drops it with null. Returns the dates whose count changed. */
  setHighlight(id: number, date: string | null): string[] {
    const old = this.db
      .query<{ date: string }, [number]>("SELECT date FROM highlights WHERE id = ?")
      .get(id)?.date;
    if (old === (date ?? undefined)) {
      return [];
    }
    if (date === null) {
      this.db.query("DELETE FROM highlights WHERE id = ?").run(id);
    } else {
      this.db
        .query(
          "INSERT INTO highlights (id, date) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET date = excluded.date",
        )
        .run(id, date);
    }
    const dates = [old, date].filter((d): d is string => typeof d === "string");
    for (const d of dates) {
      this.touch(d);
    }
    return dates;
  }

  cursor(name: Cursor): string | undefined {
    return (
      this.db
        .query<{ value: string }, [string]>("SELECT value FROM cursors WHERE name = ?")
        .get(name)?.value ?? undefined
    );
  }

  setCursor(name: Cursor, value: string): void {
    this.db
      .query(
        "INSERT INTO cursors (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value",
      )
      .run(name, value);
  }

  /** Forgets everything, for a disconnected account. True if there was anything. */
  clear(): boolean {
    const had = this.db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM cursors").get();
    for (const table of ["days", "documents", "highlights", "cursors"]) {
      this.db.run(`DELETE FROM ${table}`);
    }
    return (had?.n ?? 0) > 0;
  }

  /** Marks a day changed, making its row if needed. */
  private touch(date: string): void {
    this.db
      .query(
        `INSERT INTO days (date, update_ms) VALUES (?, ?)
         ON CONFLICT (date) DO UPDATE SET update_ms = excluded.update_ms`,
      )
      .run(date, this.stamp(this.day(date)));
  }

  /** A version newer than the day's last, even within one millisecond. */
  private stamp(current: ReadingDay | undefined): number {
    return Math.max(this.now(), (current?.version ?? 0) + 1);
  }
}

/** The cache as the habit facts read it: nothing at all until Readwise is connected. */
export function readingSource(
  accounts: { get(): unknown },
  cache: ReadingCache,
): { connected(): boolean; day(date: string): ReadingDay | undefined } {
  return { connected: () => accounts.get() !== undefined, day: (date) => cache.day(date) };
}
