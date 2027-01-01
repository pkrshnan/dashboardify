import { describe, expect, test } from "bun:test";
import type { RecordingStatus } from "../../web/api";
import { journalRows } from "../../web/lib/journal-rows";

const entry = (id: string, entryTime: string) => ({
  name: `days/2026-11-03/journalEntries/${id}`,
  text: id,
  entryTime,
  etag: "e",
});
const recording = (id: string, state: RecordingStatus, startTime: string) => ({
  name: `days/2026-11-03/recordings/${id}`,
  state,
  startTime,
  clips: [1],
  transcript: "",
});

describe("journal rows", () => {
  test("pairs an entry with its recording and puts the rest in time order", () => {
    const rows = journalRows(
      [entry("spoken", "2026-11-03T09:00:00Z"), entry("typed", "2026-11-03T07:00:00Z")],
      [
        recording("spoken", "done", "2026-11-03T09:00:12Z"),
        recording("waiting", "transcribing", "2026-11-03T08:00:00Z"),
        recording("removed", "done", "2026-11-03T06:00:00Z"),
      ],
      [],
    );

    expect(rows.map((row) => [row.kind, row.key])).toEqual([
      ["entry", "typed"],
      ["voice", "waiting"],
      ["entry", "spoken"],
    ]);
  });
});
