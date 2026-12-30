import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReadwiseAccounts } from "../../src/readwise/account";
import { ReadingCache } from "../../src/readwise/cache";
import { ReadwiseClient } from "../../src/readwise/client";
import { ReadwiseSync } from "../../src/readwise/sync";
import { SecretBox } from "../../src/settings/secret-box";
import { SettingsStore } from "../../src/settings/store";
import { type FakeDocument, FakeReadwise } from "./fake-readwise";

const TZ = "America/Toronto";
let dir: string;
let store: SettingsStore;
let cache: ReadingCache;
let readwise: FakeReadwise;
let accounts: ReadwiseAccounts;
let now: number;
let logs: string[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "readwise-sync-"));
  store = await SettingsStore.open(dir, new SecretBox(randomBytes(32)));
  now = Date.parse("2026-12-30T15:00:00Z");
  cache = await ReadingCache.open(dir, () => now);
  readwise = new FakeReadwise();
  accounts = new ReadwiseAccounts(store, () => new Date(now));
  accounts.create(readwise.token);
  logs = [];
});

afterEach(async () => {
  cache.close();
  store.close();
  await rm(dir, { recursive: true, force: true });
});

function sync(): ReadwiseSync {
  return new ReadwiseSync({
    accounts,
    cache,
    client: new ReadwiseClient(accounts, readwise.fetch, readwise.baseUrl),
    timeZone: TZ,
    now: () => now,
    log: (m) => logs.push(m),
  });
}

function doc(id: string, progress: number, at: string, extra: Partial<FakeDocument> = {}) {
  return {
    id,
    category: "article",
    parent_id: null,
    word_count: 5000,
    reading_progress: progress,
    first_opened_at: "2026-12-01T12:00:00Z",
    last_opened_at: at,
    updated_at: at,
    ...extra,
  };
}

/** Moves the clock on by `minutes`. */
function later(minutes: number): void {
  now += minutes * 60_000;
}

describe("ReadwiseSync", () => {
  test("Books minutes per day, 400 days back on the first pass, 3 after", async () => {
    readwise.booksDays = [
      { date: "2026-12-29", total_time_seconds: 1500 },
      { date: "2026-12-30", total_time_seconds: 0 },
      { date: "2025-12-01", total_time_seconds: 60 },
    ];
    const s = sync();

    await s.tick();
    later(30);
    await s.tick();

    expect(cache.day("2026-12-29")).toMatchObject({ booksSeconds: 1500, readerWords: 0 });
    expect(cache.day("2026-12-30")).toMatchObject({ booksSeconds: 0 });
    expect(cache.day("2025-12-01")).toMatchObject({ booksSeconds: 60 });
    const books = readwise.requests.filter((r) => r.includes("sessions-by-day"));
    expect(books).toEqual([
      "GET /books/api/v1/stats/sessions-by-day?from=2025-12-30&to=2026-12-30",
      "GET /books/api/v1/stats/sessions-by-day?from=2025-11-26&to=2025-12-29",
      "GET /books/api/v1/stats/sessions-by-day?from=2026-12-28&to=2026-12-30",
    ]);
  });

  test("an account without Books still syncs Reader and highlights", async () => {
    readwise.hasBooks = false;

    await sync().tick();

    expect(accounts.get()?.lastSyncTime).toBe(new Date(now).toISOString());
    expect(logs).toEqual([]);
  });

  test("Reader progress between passes counts as words, on the day last opened", async () => {
    readwise.documents = [doc("a", 0.2, "2026-12-30T14:00:00Z")];
    const s = sync();
    await s.tick();
    expect(cache.day("2026-12-30")?.readerWords ?? 0).toBe(0);

    later(30);
    readwise.documents = [doc("a", 0.5, "2026-12-30T15:20:00Z")];
    await s.tick();

    expect(cache.day("2026-12-30")?.readerWords).toBe(1500);
  });

  test("the overlap doesn't count the same progress twice", async () => {
    readwise.documents = [doc("a", 0.2, "2026-12-30T14:00:00Z")];
    const s = sync();
    await s.tick();
    later(30);
    readwise.documents = [doc("a", 0.4, "2026-12-30T15:25:00Z")];
    await s.tick();
    // The next pass asks from 15:20 and sees the same progress again.
    later(30);
    await s.tick();

    expect(cache.day("2026-12-30")?.readerWords).toBe(1000);
  });

  test("a document first opened since the last pass counts from the start", async () => {
    const s = sync();
    await s.tick();
    later(30);
    readwise.documents = [
      doc("new", 0.1, "2026-12-30T15:20:00Z", { first_opened_at: "2026-12-30T15:10:00Z" }),
      doc("old", 0.9, "2026-12-30T15:20:00Z"),
    ];

    await s.tick();

    // 10% of the new one; the old one, unseen before, is only recorded.
    expect(cache.day("2026-12-30")?.readerWords).toBe(500);
  });

  test("going back, videos and highlights' own entries count nothing", async () => {
    readwise.documents = [
      doc("a", 0.8, "2026-12-30T14:00:00Z"),
      doc("v", 0.1, "2026-12-30T14:00:00Z", { category: "video" }),
    ];
    const s = sync();
    await s.tick();
    later(30);
    readwise.documents = [
      doc("a", 0.1, "2026-12-30T15:20:00Z"),
      doc("v", 0.9, "2026-12-30T15:20:00Z", { category: "video" }),
      doc("h", 1, "2026-12-30T15:20:00Z", { parent_id: "a", category: "highlight" }),
    ];

    await s.tick();

    expect(cache.day("2026-12-30")?.readerWords ?? 0).toBe(0);
  });

  test("highlights count on their local day; deleting one drops it", async () => {
    readwise.highlights = [
      // 23:30 in Toronto on the 29th.
      { id: 1, highlighted_at: "2026-12-30T04:30:00Z", updated_at: "2026-12-30T04:30:00Z" },
      { id: 2, highlighted_at: "2026-12-30T14:00:00Z", updated_at: "2026-12-30T14:00:00Z" },
    ];
    const s = sync();
    await s.tick();
    expect(cache.day("2026-12-29")?.highlights).toBe(1);
    const version = cache.day("2026-12-30")?.version;

    later(30);
    readwise.highlights = [
      {
        id: 2,
        highlighted_at: "2026-12-30T14:00:00Z",
        updated_at: "2026-12-30T15:25:00Z",
        is_deleted: true,
      },
    ];
    await s.tick();

    expect(cache.day("2026-12-30")?.highlights).toBe(0);
    expect(cache.day("2026-12-30")?.version).toBeGreaterThan(version ?? 0);
  });

  test("a 429 waits at least its Retry-After", async () => {
    readwise.status = 429;
    readwise.retryAfter = 3600;
    const s = sync();
    await s.tick();
    readwise.status = undefined;

    later(45);
    await s.tick();
    expect(accounts.get()?.lastSyncTime).toBeUndefined();
    later(20);
    await s.tick();

    expect(accounts.get()?.lastSyncTime).toBe(new Date(now).toISOString());
    expect(logs[0]).toContain("retrying in 60 min");
  });

  test("a refused token stops polling; disconnecting clears the cache", async () => {
    readwise.highlights = [
      { id: 1, highlighted_at: "2026-12-30T14:00:00Z", updated_at: "2026-12-30T14:00:00Z" },
    ];
    const s = sync();
    await s.tick();
    accounts.setStatus("auth_failed", "refused");
    const before = readwise.requests.length;
    await s.tick();
    expect(readwise.requests.length).toBe(before);

    accounts.delete();
    await s.tick();

    expect(cache.day("2026-12-30")).toBeUndefined();
  });
});
