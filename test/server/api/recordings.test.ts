import { describe, expect, test } from "bun:test";
import { useApi } from "./helpers";

const DAY = "/v1/days/2026-11-03";
const clip = (number: number) => ({
  number,
  audio: Buffer.from(`sound ${number}`).toString("base64"),
  mimeType: "audio/mp4; codecs=mp4a.40.2",
});

describe("recordings API", () => {
  const api = useApi();
  const recording = `${DAY}/recordings/abc123`;
  const files = () => [...new Bun.Glob("journal/*/*/*").scanSync(`${api.dir}/data`)].sort();

  test("collects clips in order and reads one back", async () => {
    await api.call(`${recording}/clips`, "POST", clip(2));
    const uploaded = await api.call(`${recording}/clips`, "POST", clip(1));

    const read = await api.call(`${recording}:readClip?number=2`);

    expect(uploaded.body).toMatchObject({ state: "STATE_RECORDING", clips: [1, 2] });
    expect(read.body).toEqual({ audio: clip(2).audio, mimeType: "audio/mp4" });
  });

  test("ignores a clip sent again, even after finishing", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));
    await api.call(`${recording}:finish`, "POST", {});

    const again = await api.call(`${recording}/clips`, "POST", clip(1));

    expect(again.body).toMatchObject({ state: "STATE_TRANSCRIBING", clips: [1] });
  });

  test("refuses a new clip once finished", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));
    await api.call(`${recording}:finish`, "POST", {});

    const late = await api.call(`${recording}/clips`, "POST", clip(2));

    expect(late.status).toBe(409);
  });

  test("lists a day's recordings", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));

    const listed = await api.call(`${DAY}/recordings`);

    expect(listed.body.recordings.map((r: { name: string }) => r.name)).toEqual([
      "days/2026-11-03/recordings/abc123",
    ]);
  });

  test("queues a failed recording again", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));
    const file = Bun.file(`${api.dir}/data/journal/2026-11-03/abc123/recording.json`);
    await Bun.write(file, JSON.stringify({ ...(await file.json()), state: "failed" }));

    const retried = await api.call(`${recording}:retry`, "POST", {});

    expect(retried.body.state).toBe("STATE_TRANSCRIBING");
  });

  test("deletes the audio", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));

    const removed = await api.call(recording, "DELETE");

    expect(removed.status).toBe(200);
    expect(files()).toEqual([]);
  });

  test("deleting an entry deletes its recording", async () => {
    await api.call(`${recording}/clips`, "POST", clip(1));
    await Bun.write(
      `${api.dir}/vault/Daily/2026/2026-11-03.md`,
      "## Journal\n\n- 07:55 Spoken <!-- id:abc123 -->\n",
    );

    await api.call(`${DAY}/journalEntries/abc123`, "DELETE");

    expect(files()).toEqual([]);
  });

  test("refuses bad ids, types and days", async () => {
    const id = await api.call(`${DAY}/recordings/..%2F..%2Fx/clips`, "POST", clip(1));
    const type = await api.call(`${recording}/clips`, "POST", { ...clip(1), mimeType: "text/x" });
    const day = await api.call(`${recording}/clips`, "POST", {
      ...clip(1),
      startTime: "2026-11-01T10:00:00Z",
    });

    expect([id.status, type.status, day.status]).toEqual([400, 400, 400]);
    expect(files()).toEqual([]);
  });
});
