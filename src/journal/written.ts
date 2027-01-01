import type { Vault } from "../vault/vault";
import { journalEntries } from "./entries";
import type { RecordingStore } from "./recording-store";

export async function written(vault: Vault, store: RecordingStore, day: string): Promise<boolean> {
  const note = await vault.readDaily(day);
  if (journalEntries(note?.body ?? "").length > 0) {
    return true;
  }
  const waiting = ["recording", "transcribing"];
  return (await store.list(day)).some((recording) => waiting.includes(recording.state));
}
