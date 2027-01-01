import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordingCleanup } from "../../src/journal/cleanup";
import { type RecordingState, RecordingStore } from "../../src/journal/recording-store";

const DAY = "2026-11-03";
const START = "2026-11-03T07:55:00.000Z";
const WEEK = 7 * 24 * 60 * 60_000;
const LINE = "## Journal\n\n- 07:55 Spoken <!-- id:abc123 -->\n";

describe("recording cleanup", () => {
  let dir: string;
  let store: RecordingStore;
  let now: number;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "cleanup-"));
    store = new RecordingStore(dir);
    now = Date.parse(START);
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function recorded(state: RecordingState = "done") {
    await store.save({ day: DAY, id: "abc123", state, startTime: START, lastClipTime: START });
  }

  async function afterAWeek(dayNote: string | null, others: string[] = []) {
    const notes = {
      dayNote: async () => dayNote,
      allNotes: async function* () {
        yield* others;
      },
    };
    const cleanup = new RecordingCleanup(store, notes, () => now);
    await cleanup.run();
    now += WEEK;
    await cleanup.run();
    return store.get(DAY, "abc123");
  }

  test("removes a recording whose line has been gone for a week", async () => {
    await recorded();

    expect(await afterAWeek("## Journal\n")).toBeNull();
  });

  test("keeps it before the week is up", async () => {
    await recorded();
    const notes = {
      dayNote: async () => "",
      allNotes: async function* () {
        yield "";
      },
    };

    await new RecordingCleanup(store, notes, () => now).run();
    now += WEEK - 1;
    await new RecordingCleanup(store, notes, () => now).run();

    expect(await store.get(DAY, "abc123")).not.toBeNull();
  });

  test("keeps one whose line is still there", async () => {
    await recorded();

    expect(await afterAWeek(LINE)).not.toBeNull();
  });

  test("keeps one moved to another day", async () => {
    await recorded();

    expect(await afterAWeek("## Journal\n", [LINE])).not.toBeNull();
  });

  test("keeps everything when the note is missing", async () => {
    await recorded();

    expect(await afterAWeek(null)).not.toBeNull();
  });

  test("keeps a failed recording, which never had a line", async () => {
    await recorded("failed");

    expect(await afterAWeek("## Journal\n")).not.toBeNull();
  });
});
