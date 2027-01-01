import { describe, expect, test } from "bun:test";
import { memoryClips } from "../../web/lib/clip-store";
import { flush, Refused, type Server, unsent } from "../../web/lib/clip-upload";

const IDLE = { recording: () => false, clip: () => false };
const START = "2026-11-03T07:55:00.000Z";

async function withClips(...clips: number[]) {
  const store = memoryClips();
  for (const clip of clips) {
    for (const seq of [1, 2]) {
      const data = new Blob([`${clip}.${seq} `], { type: "audio/mp4" });
      await store.put({
        recording: "abc123",
        clip,
        seq,
        day: "2026-11-03",
        startTime: START,
        data,
      });
    }
  }
  return store;
}

function server(fail: (recording: string, clip: number) => Error | null = () => null) {
  const sent: string[] = [];
  const api: Server = {
    upload: async (_, recording, clip) => {
      const error = fail(recording, clip.number);
      if (error) {
        throw error;
      }
      sent.push(`${recording}#${clip.number} ${await clip.audio.text()}`);
    },
    finish: async (_, recording) => {
      sent.push(`finish ${recording}`);
    },
  };
  return { api, sent };
}

describe("clip upload", () => {
  test("joins each clip's chunks, finishes, and forgets them", async () => {
    const store = await withClips(1, 2);
    const { api, sent } = server();

    await flush(store, api, IDLE);

    expect(sent).toEqual(["abc123#1 1.1 1.2 ", "abc123#2 2.1 2.2 ", "finish abc123"]);
    expect(await store.all()).toEqual([]);
  });

  test("keeps everything when the server can't be reached", async () => {
    const store = await withClips(1);
    const { api } = server(() => new Error("offline"));

    await expect(flush(store, api, IDLE)).rejects.toThrow("offline");

    expect(await unsent(store, IDLE)).toEqual([
      { recording: "abc123", day: "2026-11-03", startTime: START },
    ]);
  });

  test("sends a clip that came too late as a recording of its own", async () => {
    const store = await withClips(2);
    const { api, sent } = server((recording) =>
      recording === "abc123" ? new Refused("finished") : null,
    );

    await flush(store, api, { ...IDLE, recording: () => true });

    expect(sent).toEqual(["abc123x2#1 2.1 2.2 ", "finish abc123x2"]);
  });

  test("leaves a clip that is still being recorded", async () => {
    const store = await withClips(1);
    const { api, sent } = server();

    await flush(store, api, { recording: () => true, clip: () => true });

    expect(sent).toEqual([]);
  });
});
