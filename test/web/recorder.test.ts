import { describe, expect, test } from "bun:test";
import { memoryClips } from "../../web/lib/clip-store";
import { clockLabel, type Media, Recorder } from "../../web/lib/recorder";

class FakeRecorder {
  state = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.onstop?.();
  }
  hear(words: string) {
    this.ondataavailable?.({ data: new Blob([words], { type: "audio/mp4" }) });
  }
}

function setUp({ refused = false } = {}) {
  const store = memoryClips();
  const recorders: FakeRecorder[] = [];
  const tracks: EventTarget[] = [];
  const clock = { now: Date.parse("2026-11-03T07:55:00Z"), visible: true };
  const media: Media = {
    open: async () => {
      if (refused) {
        throw new Error("NotAllowedError");
      }
      const track = Object.assign(new EventTarget(), { stop: () => undefined });
      tracks.push(track);
      return {
        getAudioTracks: () => [track],
        getTracks: () => [track],
      } as unknown as MediaStream;
    },
    record: () => {
      const made = new FakeRecorder();
      recorders.push(made);
      return made as unknown as MediaRecorder;
    },
    visible: () => clock.visible,
    awake: async () => null,
    now: () => clock.now,
  };
  const recorder = new Recorder(
    media,
    store,
    () => undefined,
    () => undefined,
  );
  const saved = async () => {
    await Bun.sleep(0);
    return Promise.all((await store.all()).map(async (c) => [c.clip, await c.data.text()]));
  };
  return { recorder, recorders, tracks, clock, saved };
}

describe("recorder", () => {
  test("saves what it hears as it goes", async () => {
    const { recorder, recorders, saved } = setUp();

    await recorder.start("abc123", "2026-11-03");
    recorders[0]?.hear("one");
    recorders[0]?.hear("two");

    expect(await saved()).toEqual([
      [1, "one"],
      [1, "two"],
    ]);
  });

  test("a muted mic ends the clip, and the next one starts by itself", async () => {
    const { recorder, recorders, tracks, clock } = setUp();
    await recorder.start("abc123", "2026-11-03");

    tracks[0]?.dispatchEvent(new Event("mute"));
    const between = recorder.phase;
    clock.now += 3000;
    recorder.tick();
    await Bun.sleep(0);

    expect([between, recorder.phase, recorders.length]).toEqual(["paused", "recording", 2]);
  });

  test("starts a new clip when the audio stalls", async () => {
    const { recorder, recorders, clock } = setUp();
    await recorder.start("abc123", "2026-11-03");

    clock.now += 4001;
    recorder.tick();
    await Bun.sleep(0);

    expect(recorders.map((r) => r.state)).toEqual(["inactive", "recording"]);
  });

  test("waits while the app is hidden", async () => {
    const { recorder, recorders, clock } = setUp();
    await recorder.start("abc123", "2026-11-03");

    clock.visible = false;
    recorder.interrupt();
    clock.now += 60_000;
    recorder.tick();

    expect([recorder.phase, recorders.length]).toEqual(["paused", 1]);
  });

  test("says it is starting until the mic opens", async () => {
    const { recorder } = setUp();

    const started = recorder.start("abc123", "2026-11-03");
    const before = recorder.phase;
    await started;

    expect([before, recorder.phase]).toEqual(["starting", "recording"]);
  });

  test("gives up at once when the mic is refused", async () => {
    const { recorder } = setUp({ refused: true });

    expect(await recorder.start("abc123", "2026-11-03")).toBe(false);
    expect(recorder.phase).toBe("idle");
  });

  test("shows minutes and seconds", () => {
    expect(clockLabel(84)).toBe("1:24");
  });
});
