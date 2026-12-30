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
import { FakeReadwise } from "./fake-readwise";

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

    expect(cache.day("2026-12-29")).toMatchObject({ booksSeconds: 1500, highlights: 0 });
    expect(cache.day("2026-12-30")).toMatchObject({ booksSeconds: 0 });
    expect(cache.day("2025-12-01")).toMatchObject({ booksSeconds: 60 });
    const books = readwise.requests.filter((r) => r.includes("sessions-by-day"));
    expect(books).toEqual([
      "GET /books/api/v1/stats/sessions-by-day?from=2025-12-30&to=2026-12-30",
      "GET /books/api/v1/stats/sessions-by-day?from=2025-11-26&to=2025-12-29",
      "GET /books/api/v1/stats/sessions-by-day?from=2026-12-28&to=2026-12-30",
    ]);
  });

  test("an account without Books still syncs highlights", async () => {
    readwise.hasBooks = false;

    await sync().tick();

    expect(accounts.get()?.lastSyncTime).toBe(new Date(now).toISOString());
    expect(logs).toEqual(["Readwise: first sync, 0 books and 0 days of reading."]);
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

  test("the shelf: finished on their local day, reading now, deleted dropped, the year's goal", async () => {
    const book = (id: number, status: string, extra: object = {}) => ({
      id,
      title: `Book ${id}`,
      author: null,
      status,
      progress: null,
      started_reading_at: null,
      finished_reading_at: null,
      updated: "2026-12-30T10:00:00Z",
      ...extra,
    });
    readwise.pageSize = 1;
    readwise.books = [
      // 21:00 in Toronto on 31 Dec 2025, so last year's.
      book(1, "finished", { finished_reading_at: "2026-01-01T02:00:00Z" }),
      book(2, "finished", { finished_reading_at: "2026-03-01T15:00:00Z", author: "Ada" }),
      book(3, "currently_reading", {
        progress: 0.3,
        product: { cover_thumbnail_url: "https://covers.test/3.jpg" },
      }),
    ];
    readwise.targets = { 2026: 20 };
    const s = sync();
    await s.tick();
    expect(cache.finishedIn(2026).map((b) => b.title)).toEqual(["Book 2"]);
    expect(cache.finishedIn(2025)[0]?.finished).toBe("2025-12-31");
    expect(cache.reading()).toMatchObject([
      { progress: 0.3, coverUrl: "https://covers.test/3.jpg" },
    ]);
    expect(cache.goal(2026)).toBe(20);

    later(30);
    readwise.books = [book(3, "deleted", { updated: "2026-12-30T15:20:00Z" })];
    await s.tick();

    expect(cache.reading()).toEqual([]);
    expect(readwise.requests.filter((r) => r.includes("/books/api/v1/books")).at(-1)).toContain(
      "updated_after=2026-12-30T14%3A50%3A00.000Z",
    );
  });

  test("in December only this year's goal is asked for; next year's comes on 1 January", async () => {
    readwise.targets = { 2026: 20, 2027: 25 };
    const s = sync();
    await s.tick();

    expect(logs).toEqual(["Readwise: first sync, 0 books and 0 days of reading."]);
    expect(accounts.get()?.lastSyncTime).toBe(new Date(now).toISOString());
    expect([cache.goal(2026), cache.goal(2027)]).toEqual([20, undefined]);

    now = Date.parse("2027-01-01T05:30:00Z"); // 00:30 in Toronto.
    readwise.currentYear = 2027;
    await s.tick();

    expect(logs).toHaveLength(1);
    expect([cache.goal(2026), cache.goal(2027)]).toEqual([20, 25]);
  });

  test("checks every minute: a new account syncs at once, then every 30 minutes", async () => {
    const s = sync();
    await s.check();
    const first = readwise.requests.length;
    later(1);
    await s.check();
    expect(readwise.requests.length).toBe(first);

    accounts.delete();
    await s.check();
    accounts.create(readwise.token);
    later(1);
    await s.check();
    expect(readwise.requests.length).toBeGreaterThan(first);

    const second = readwise.requests.length;
    later(29);
    await s.check();
    expect(readwise.requests.length).toBe(second);
    later(1);
    await s.check();
    expect(readwise.requests.length).toBeGreaterThan(second);
  });

  test("one failing part doesn't stop the others, and the error is kept until a pass works", async () => {
    readwise.books = [
      {
        id: 1,
        title: "Kept",
        author: null,
        status: "finished",
        progress: 1,
        started_reading_at: null,
        finished_reading_at: null,
        status_changed_at: "2026-12-29T18:00:00Z",
        updated: "2026-12-29T18:00:00Z",
      },
    ];
    let down = true;
    const fake = readwise.fetch;
    readwise.fetch = async (request) =>
      down && request.url.includes("/api/v2/export/")
        ? new Response("upstream down", { status: 502 })
        : fake(request);
    const s = sync();

    await s.tick();

    expect(cache.finishedIn(2026)).toMatchObject([{ title: "Kept", finished: "2026-12-29" }]);
    expect(accounts.get()?.lastError).toBe(
      "Readwise answered 502 for /api/v2/export/: upstream down",
    );
    down = false;
    later(60);
    await s.tick();
    expect(accounts.get()?.lastError).toBeUndefined();
  });

  test("a wait Readwise asks for, or a refused token, stops the rest of the pass", async () => {
    readwise.status = 429;
    readwise.retryAfter = 2 * 60 * 60;
    const s = sync();
    await s.tick();
    expect(readwise.requests).toHaveLength(1);
    expect(logs[0]).toContain("retrying in 120 min");

    later(121);
    readwise.status = 401;
    await s.tick();
    expect(readwise.requests).toHaveLength(2);
    expect(accounts.get()?.status).toBe("auth_failed");
  });

  test("disconnecting drops the backoff, so connecting again syncs at once", async () => {
    readwise.status = 500;
    const s = sync();
    await s.check();
    accounts.delete();
    later(1);
    await s.check();

    readwise.status = undefined;
    accounts.create(readwise.token);
    later(1);
    await s.check();

    expect(accounts.get()?.lastSyncTime).toBe(new Date(now).toISOString());
  });
});
