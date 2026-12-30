// readwise-cache.db: what the sync has learnt about your reading, per local day. Derived and
// disposable: deleting the file makes the next sync fetch it all again.

import { Database } from "bun:sqlite";
import { chmod, mkdir } from "node:fs/promises";
import { join } from "node:path";

/** Bump when a table changes; an older file is dropped and refilled by the next sync. */
const SCHEMA_VERSION = 2;

export interface ReadingDay {
  /** Seconds in Readwise Books; absent when Books said nothing for the day. */
  booksSeconds?: number;
  highlights: number;
  /** Changes whenever any of the above does, for the facts' cache. */
  version: number;
}

/** A book on the Books shelf. Dates are local YYYY-MM-DD. */
export interface CachedBook {
  id: number;
  title: string;
  author: string;
  status: string;
  progress?: number;
  started?: string;
  finished?: string;
  coverUrl?: string;
}

interface BookRow {
  id: number;
  title: string;
  author: string;
  status: string;
  progress: number | null;
  started: string | null;
  finished: string | null;
  cover_url: string | null;
}

export type Cursor = "highlights" | "books" | "shelf";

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
    // `readwise sync` writes from another process while the server may be mid-pass.
    db.run("PRAGMA busy_timeout = 5000");
    db.run("PRAGMA journal_mode = WAL");
    const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get();
    if (version?.user_version !== SCHEMA_VERSION) {
      for (const table of ["days", "highlights", "cursors", "books", "goals"]) {
        db.run(`DROP TABLE IF EXISTS ${table}`);
      }
      db.run(`CREATE TABLE days (
        date TEXT PRIMARY KEY,
        books_seconds INTEGER,
        update_ms INTEGER NOT NULL
      )`);
      db.run("CREATE TABLE highlights (id INTEGER PRIMARY KEY, date TEXT NOT NULL)");
      db.run("CREATE INDEX highlights_date ON highlights (date)");
      db.run(`CREATE TABLE books (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        status TEXT NOT NULL,
        progress REAL,
        started TEXT,
        finished TEXT,
        cover_url TEXT
      )`);
      db.run("CREATE INDEX books_finished ON books (finished)");
      db.run("CREATE TABLE goals (year INTEGER PRIMARY KEY, books INTEGER NOT NULL)");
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
      .query<{ books_seconds: number | null; update_ms: number }, [string]>(
        "SELECT books_seconds, update_ms FROM days WHERE date = ?",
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

  /** Saves a book as Books now has it; a deleted one is dropped. */
  putBook(book: CachedBook): void {
    if (book.status === "deleted") {
      this.db.query("DELETE FROM books WHERE id = ?").run(book.id);
      return;
    }
    this.db
      .query(
        `INSERT INTO books (id, title, author, status, progress, started, finished, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET title = excluded.title, author = excluded.author,
           status = excluded.status, progress = excluded.progress, started = excluded.started,
           finished = excluded.finished, cover_url = excluded.cover_url`,
      )
      .run(
        book.id,
        book.title,
        book.author,
        book.status,
        book.progress ?? null,
        book.started ?? null,
        book.finished ?? null,
        book.coverUrl ?? null,
      );
  }

  /** Books finished in `year`, most recent first. */
  finishedIn(year: number): CachedBook[] {
    return this.db
      .query<BookRow, [string, string]>(
        "SELECT * FROM books WHERE status = 'finished' AND finished >= ? AND finished <= ? ORDER BY finished DESC, id DESC",
      )
      .all(`${year}-01-01`, `${year}-12-31`)
      .map(toBook);
  }

  /** Books you are reading now, the one started last first. */
  reading(): CachedBook[] {
    return this.db
      .query<BookRow, []>(
        "SELECT * FROM books WHERE status = 'currently_reading' ORDER BY started DESC, id DESC",
      )
      .all()
      .map(toBook);
  }

  /** The year's goal, in books. */
  goal(year: number): number | undefined {
    return (
      this.db.query<{ books: number }, [number]>("SELECT books FROM goals WHERE year = ?").get(year)
        ?.books ?? undefined
    );
  }

  setGoal(year: number, books: number | null): void {
    if (books && books > 0) {
      this.db
        .query(
          "INSERT INTO goals (year, books) VALUES (?, ?) ON CONFLICT (year) DO UPDATE SET books = excluded.books",
        )
        .run(year, books);
    } else {
      this.db.query("DELETE FROM goals WHERE year = ?").run(year);
    }
  }

  /** Seconds read in each month of `year`, January first, and the days with any reading. */
  yearTime(year: number): { monthSeconds: number[]; readingDays: number } {
    const rows = this.db
      .query<{ month: string; seconds: number; days: number }, [string, string]>(
        `SELECT substr(date, 6, 2) AS month, SUM(books_seconds) AS seconds,
           SUM(books_seconds > 0) AS days
         FROM days WHERE date >= ? AND date <= ? GROUP BY month`,
      )
      .all(`${year}-01-01`, `${year}-12-31`);
    const monthSeconds = new Array<number>(12).fill(0);
    let readingDays = 0;
    for (const row of rows) {
      monthSeconds[Number(row.month) - 1] = row.seconds ?? 0;
      readingDays += row.days ?? 0;
    }
    return { monthSeconds, readingDays };
  }

  /** What is cached, for `readwise status`. */
  counts(): { books: Record<string, number>; daysRead: number; highlights: number } {
    const books = Object.fromEntries(
      this.db
        .query<{ status: string; n: number }, []>(
          "SELECT status, COUNT(*) AS n FROM books GROUP BY status ORDER BY status",
        )
        .all()
        .map((r) => [r.status, r.n]),
    );
    const days = this.db
      .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM days WHERE books_seconds > 0")
      .get();
    const highlights = this.db
      .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM highlights")
      .get();
    return { books, daysRead: days?.n ?? 0, highlights: highlights?.n ?? 0 };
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
    const had = this.db
      .query<{ n: number }, []>(
        "SELECT (SELECT COUNT(*) FROM cursors) + (SELECT COUNT(*) FROM days) + (SELECT COUNT(*) FROM books) AS n",
      )
      .get();
    // Checked every minute while disconnected, so an empty cache isn't rewritten each time.
    if (!had?.n) {
      return false;
    }
    for (const table of ["days", "highlights", "cursors", "books", "goals"]) {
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

function toBook(row: BookRow): CachedBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    status: row.status,
    progress: row.progress ?? undefined,
    started: row.started ?? undefined,
    finished: row.finished ?? undefined,
    coverUrl: row.cover_url ?? undefined,
  };
}

/** The cache as the habit facts read it: nothing at all until Readwise is connected. */
export function readingSource(
  accounts: { get(): unknown },
  cache: ReadingCache,
): { connected(): boolean; day(date: string): ReadingDay | undefined } {
  return { connected: () => accounts.get() !== undefined, day: (date) => cache.day(date) };
}
