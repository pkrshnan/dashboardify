import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecordingStore } from "../../src/journal/recording-store";
import { type Transcribe, Unreachable, whisper } from "../../src/journal/whisper";
import { JournalWorker } from "../../src/journal/worker";

const DAY = "2026-11-03";
const START = "2026-11-03T07:55:00.000Z";

describe("journal worker", () => {
  let dir: string;
  let store: RecordingStore;
  let written: string[];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "worker-"));
    store = new RecordingStore(dir);
    written = [];
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function recorded(state: "recording" | "transcribing" = "transcribing", clips = 1) {
    for (let n = 1; n <= clips; n++) {
      await store.addClip(DAY, "abc123", `${n}.m4a`, new Uint8Array([n]));
    }
    await store.save({ day: DAY, id: "abc123", state, startTime: START, lastClipTime: START });
  }

  const worker = (transcribe: Transcribe, now = Date.parse(START)) =>
    new JournalWorker({
      store,
      transcribe,
      write: async (_, text) => {
        written.push(text);
      },
      rewrite: async () => undefined,
      now: () => now,
      log: () => undefined,
    });
  const state = async () => (await store.get(DAY, "abc123"))?.state;

  test("joins the clips into one entry", async () => {
    await recorded("transcribing", 2);

    await worker(async (_, file) => `heard ${file}`).run();

    expect(written).toEqual(["heard 1.m4a\n\nheard 2.m4a"]);
    expect(await state()).toBe("done");
  });

  test("finishes a recording left without clips for ten minutes", async () => {
    await recorded("recording");

    await worker(async () => "late", Date.parse(START) + 10 * 60_000).run();

    expect(written).toEqual(["late"]);
  });

  test("leaves a recording that is still arriving", async () => {
    await recorded("recording");

    await worker(async () => "early", Date.parse(START) + 60_000).run();

    expect(await state()).toBe("recording");
  });

  test("fails silence without writing an entry", async () => {
    await recorded();

    await worker(async () => "").run();

    expect([await state(), written]).toEqual(["failed", []]);
  });

  test("waits while the server is unreachable", async () => {
    await recorded();

    await worker(async () => {
      throw new Unreachable("refused");
    }).run();

    expect(await state()).toBe("transcribing");
  });

  test("fails when the server can't read the audio", async () => {
    await recorded();

    await worker(async () => {
      throw new Error("whisper answered 500");
    }).run();

    expect(await state()).toBe("failed");
  });

  test("writes nothing for a recording deleted meanwhile", async () => {
    await recorded();

    await worker(async () => {
      await store.remove(DAY, "abc123");
      return "gone";
    }).run();

    expect(written).toEqual([]);
  });
});

describe("whisper", () => {
  test("drops sound tags heard in silence", async () => {
    const transcribe = whisper("http://whisper.test", async () =>
      Response.json({ text: " [BLANK_AUDIO]\n (wind)\n" }),
    );

    expect(await transcribe(new Uint8Array([1]), "1.m4a")).toBe("");
  });

  test("reports a server that isn't there", async () => {
    const transcribe = whisper("http://whisper.test", async () => {
      throw new Error("connection refused");
    });

    expect(transcribe(new Uint8Array([1]), "1.m4a")).rejects.toBeInstanceOf(Unreachable);
  });
});
