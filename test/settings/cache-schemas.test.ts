import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventCache } from "../../src/calendar/cache";
import { ReadingCache } from "../../src/readwise/cache";
import { RunCache } from "../../src/strava/cache";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "caches-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test.each([
  ["calendar-cache.db", EventCache, { version: 2, tables: "ccd417bfb46e" }],
  ["readwise-cache.db", ReadingCache, { version: 2, tables: "44bfd9205334" }],
  ["strava-cache.db", RunCache, { version: 1, tables: "7a18de35d69d" }],
])(
  "%s: a changed table needs a new SCHEMA_VERSION, or old files keep the old one",
  async (file, cache, pinned) => {
    (await cache.open(dir)).close();

    expect(schemaOf(join(dir, file))).toEqual(pinned);
  },
);

function schemaOf(path: string): { version: number; tables: string } {
  const db = new Database(path, { readonly: true });
  const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get();
  const tables = db
    .query<{ sql: string }, []>(
      "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name",
    )
    .all()
    .map(({ sql }) => sql.replace(/\s+/g, " "));
  db.close();
  return {
    version: version?.user_version ?? 0,
    tables: createHash("sha256").update(tables.join("\n")).digest("hex").slice(0, 12),
  };
}
