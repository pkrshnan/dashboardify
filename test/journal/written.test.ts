import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordingStore } from "../../src/journal/recording-store";
import { written } from "../../src/journal/written";
import { Vault } from "../../src/vault/vault";

const DAY = "2026-11-03";
const TIME = "2026-11-03T20:00:00Z";

let dir: string;
let vault: Vault;
let store: RecordingStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "written-"));
  vault = new Vault(join(dir, "vault"), "UTC");
  store = new RecordingStore(join(dir, "journal"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const recording = (state: "transcribing" | "done") =>
  store.save({ day: DAY, id: "abc123", state, startTime: TIME, lastClipTime: TIME });

describe("written", () => {
  test("is false on a day with nothing", async () => {
    expect(await written(vault, store, DAY)).toBe(false);
  });

  test("counts an entry in the daily note", async () => {
    await vault.appendJournal(new Date(TIME), "A line.");

    expect(await written(vault, store, DAY)).toBe(true);
  });

  test("counts a recording still being transcribed", async () => {
    await recording("transcribing");

    expect(await written(vault, store, DAY)).toBe(true);
  });

  test("ignores a recording whose entry was deleted", async () => {
    await recording("done");

    expect(await written(vault, store, DAY)).toBe(false);
  });
});
