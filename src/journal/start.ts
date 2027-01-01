import { join } from "node:path";
import { JournalService } from "../server/api/journal";
import type { Vault } from "../vault/vault";
import { type NoteSource, RecordingCleanup } from "./cleanup";
import { RecordingStore } from "./recording-store";
import type { Tidy } from "./tidy";
import type { Transcribe } from "./whisper";
import { JournalWorker } from "./worker";

export function startJournal(
  vault: Vault,
  dataPath: string,
  { transcribe, tidy }: { transcribe?: Transcribe; tidy?: Tidy },
) {
  const store = new RecordingStore(join(dataPath, "journal"));
  new RecordingCleanup(store, vaultNotes(vault)).start();
  if (!transcribe) {
    return { store };
  }
  const entries = new JournalService(vault, () => new Date(), store);
  const worker = new JournalWorker({
    store,
    transcribe,
    tidy,
    write: ({ day, id, startTime }, text) => entries.writeEntry(day, id, new Date(startTime), text),
    rewrite: ({ day, id }, from, to) => entries.rewriteEntry(day, id, from, to),
  });
  worker.start();
  return { store, speech: { enabled: true, wake: () => void worker.run() } };
}

function vaultNotes(vault: Vault): NoteSource {
  return {
    dayNote: (day) => vault.read(vault.dailyPath(day)),
    async *allNotes() {
      for await (const path of new Bun.Glob("Daily/**/*.md").scan(vault.root)) {
        yield (await vault.read(path)) ?? "";
      }
    },
  };
}
