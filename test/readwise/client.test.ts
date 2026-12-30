import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AlreadyConnected, ReadwiseAccounts } from "../../src/readwise/account";
import { ReadwiseAuthFailed, ReadwiseClient, ReadwiseUnavailable } from "../../src/readwise/client";
import { exportToml } from "../../src/settings/export";
import { SecretBox } from "../../src/settings/secret-box";
import { SettingsStore } from "../../src/settings/store";
import { FakeReadwise } from "./fake-readwise";

let dir: string;
let store: SettingsStore;
let readwise: FakeReadwise;
let accounts: ReadwiseAccounts;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "readwise-"));
  store = await SettingsStore.open(dir, new SecretBox(randomBytes(32)));
  readwise = new FakeReadwise();
  accounts = new ReadwiseAccounts(store);
});

afterEach(async () => {
  store.close();
  await rm(dir, { recursive: true, force: true });
});

const client = () => new ReadwiseClient(accounts, readwise.fetch, readwise.baseUrl);

function doc(id: string, updated: string) {
  return {
    id,
    category: "article",
    parent_id: null,
    word_count: 1000,
    reading_progress: 0.5,
    first_opened_at: updated,
    last_opened_at: updated,
    updated_at: updated,
  };
}

describe("ReadwiseAccounts", () => {
  test("keeps the token sealed and out of the export", () => {
    accounts.create(readwise.token);

    expect(accounts.token()).toBe(readwise.token);
    expect(exportToml(store)).toContain('token_sealed = "<set>"');
    expect(exportToml(store)).not.toContain(readwise.token);
  });

  test("a second account is refused", () => {
    accounts.create(readwise.token);

    expect(() => accounts.create("other")).toThrow(AlreadyConnected);
  });
});

describe("ReadwiseClient", () => {
  test("check accepts a working token and refuses a wrong one", async () => {
    await client().check(readwise.token);

    await expect(client().check("wrong")).rejects.toBeInstanceOf(ReadwiseAuthFailed);
  });

  test("books days for a range; null without Readwise Books", async () => {
    accounts.create(readwise.token);
    readwise.booksDays = [
      { date: "2026-12-28", total_time_seconds: 600 },
      { date: "2026-12-29", total_time_seconds: 1500 },
    ];

    expect(await client().booksDays("2026-12-29", "2026-12-30")).toEqual([
      { date: "2026-12-29", total_time_seconds: 1500 },
    ]);
    readwise.hasBooks = false;
    expect(await client().booksDays("2026-12-29", "2026-12-30")).toBeNull();
  });

  test("documents follows every page and passes updatedAfter", async () => {
    accounts.create(readwise.token);
    readwise.pageSize = 2;
    readwise.documents = ["a", "b", "c", "d", "e"].map((id, i) =>
      doc(id, `2026-12-30T0${i}:00:00Z`),
    );

    expect((await client().documents()).map((d) => d.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect((await client().documents("2026-12-30T02:30:00Z")).map((d) => d.id)).toEqual(["d", "e"]);
    expect(readwise.requests.filter((r) => r.includes("/api/v3/list/"))).toHaveLength(4);
  });

  test("highlights flattens the export's books", async () => {
    accounts.create(readwise.token);
    readwise.highlights = [
      { id: 1, highlighted_at: "2026-12-29T20:00:00Z", updated_at: "2026-12-29T20:00:00Z" },
      { id: 2, highlighted_at: null, updated_at: "2026-12-30T08:00:00Z", is_deleted: true },
    ];

    const highlights = await client().highlights();

    expect(highlights.map((h) => h.id)).toEqual([1, 2]);
    expect(readwise.requests[0]).toContain("includeDeleted=true");
  });

  test("a refused token marks the account", async () => {
    accounts.create("revoked");

    await expect(client().documents()).rejects.toBeInstanceOf(ReadwiseAuthFailed);
    expect(accounts.get()?.status).toBe("auth_failed");
  });

  test("a 429 carries its Retry-After", async () => {
    accounts.create(readwise.token);
    readwise.status = 429;
    readwise.retryAfter = 42;

    const error = await client()
      .documents()
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ReadwiseUnavailable);
    expect((error as ReadwiseUnavailable).retryAfter).toBe(42);
  });

  test("not connected is an auth failure", async () => {
    await expect(client().highlights()).rejects.toBeInstanceOf(ReadwiseAuthFailed);
  });
});
