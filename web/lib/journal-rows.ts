import type { JournalEntryView, RecordingView } from "../api";
import type { Unsent } from "./clip-upload";

export type Row =
  | { kind: "entry"; key: string; at: string; entry: JournalEntryView; voice?: RecordingView }
  | { kind: "voice"; key: string; at: string; voice: RecordingView }
  | { kind: "unsent"; key: string; at: string; recording: string };

const idOf = (name: string) => name.slice(name.lastIndexOf("/") + 1);

export function journalRows(
  entries: JournalEntryView[],
  recordings: RecordingView[],
  waiting: Unsent[],
): Row[] {
  const voices = new Map(recordings.map((r) => [idOf(r.name), r]));
  const rows: Row[] = entries.map((entry) => {
    const id = idOf(entry.name);
    const voice = voices.get(id);
    voices.delete(id);
    return { kind: "entry", key: id, at: entry.entryTime, entry, voice };
  });
  for (const [id, voice] of voices) {
    // why: a finished recording with no line is one you deleted in Obsidian
    if (voice.state !== "done") {
      rows.push({ kind: "voice", key: id, at: voice.startTime, voice });
    }
  }
  for (const { recording, startTime } of waiting) {
    rows.push({ kind: "unsent", key: `unsent-${recording}`, at: startTime, recording });
  }
  return rows.sort((a, b) => minute(a.at) - minute(b.at));
}

function minute(at: string): number {
  return Math.floor(Date.parse(at) / 60_000);
}

export function inProgress(recordings: RecordingView[]): boolean {
  return recordings.some((r) => r.state === "transcribing" || r.state === "tidying");
}
