import { describe, expect, test } from "bun:test";
import { startJournal } from "../../src/journal/start";
import { Vault } from "../../src/vault/vault";
import { useApi } from "../server/api/helpers";

const DAY = "/v1/days/2026-11-03";
const RAW = "um the gym felt felt heavy";
const CLEAN = "The gym felt heavy.";

describe("a voice entry being tidied", () => {
  const api = useApi();

  async function spoken(whileTidying: () => Promise<unknown> = async () => undefined) {
    await api.call(`${DAY}/recordings/abc123/clips`, "POST", {
      number: 1,
      audio: "AA==",
      mimeType: "audio/mp4",
      startTime: "2026-11-03T07:55:00Z",
    });
    await api.call(`${DAY}/recordings/abc123:finish`, "POST", {});
    startJournal(new Vault(`${api.dir}/vault`, "UTC"), `${api.dir}/data`, {
      transcribe: async () => RAW,
      tidy: async () => {
        await whileTidying();
        return CLEAN;
      },
    });
    for (let i = 0; i < 200; i++) {
      if ((await api.call(`${DAY}/recordings/abc123`)).body.state === "STATE_DONE") {
        break;
      }
      await Bun.sleep(5);
    }
    return (await api.call(`${DAY}/journalEntries`)).body.journalEntries;
  }

  test("replaces the raw words and keeps them on the recording", async () => {
    const entries = await spoken();

    expect(entries.map((e: { text: string }) => e.text)).toEqual([CLEAN]);
    expect((await api.call(`${DAY}/recordings/abc123`)).body.transcript).toBe(RAW);
  });

  test("leaves an entry you edited meanwhile", async () => {
    const entries = await spoken(() =>
      api.call(`${DAY}/journalEntries/abc123`, "PATCH", { text: "Mine." }),
    );

    expect(entries.map((e: { text: string }) => e.text)).toEqual(["Mine."]);
  });
});
