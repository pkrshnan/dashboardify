import { journalEntries } from "./entries";
import type { Recording, RecordingStore } from "./recording-store";

const CHECK_EVERY_MS = 60 * 60_000;
const KEEP_FOR_MS = 7 * 24 * 60 * 60_000;

export interface NoteSource {
  dayNote(day: string): Promise<string | null>;
  allNotes(): AsyncIterable<string>;
}

export class RecordingCleanup {
  constructor(
    private readonly store: RecordingStore,
    private readonly notes: NoteSource,
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    const run = () => void this.run().catch((error) => console.error(`journal: ${String(error)}`));
    setInterval(run, CHECK_EVERY_MS);
    run();
  }

  async run(): Promise<void> {
    for (const day of await this.store.days()) {
      const note = await this.notes.dayNote(day);
      // why: a note that hasn't synced yet must not look like a deleted line
      if (note === null) {
        continue;
      }
      const here = new Set(journalEntries(note).map((entry) => entry.id));
      for (const recording of await this.store.list(day)) {
        if (recording.state === "done") {
          await this.check(recording, here.has(recording.id));
        }
      }
    }
  }

  private async check({ day, id }: Recording, onItsDay: boolean): Promise<void> {
    const present = onItsDay || (await this.isAnywhere(id));
    await this.store.exclusive(day, id, async () => {
      const current = await this.store.get(day, id);
      if (!current) {
        return;
      }
      await this.mark(current, present);
    });
  }

  private async mark(recording: Recording, present: boolean): Promise<void> {
    const { missingSince, ...rest } = recording;
    if (present) {
      if (missingSince) {
        await this.store.save(rest);
      }
    } else if (!missingSince) {
      await this.store.save({ ...rest, missingSince: new Date(this.now()).toISOString() });
    } else if (this.now() - Date.parse(missingSince) >= KEEP_FOR_MS) {
      await this.store.remove(recording.day, recording.id);
    }
  }

  private async isAnywhere(id: string): Promise<boolean> {
    for await (const note of this.notes.allNotes()) {
      if (note.includes(`<!-- id:${id} -->`)) {
        return true;
      }
    }
    return false;
  }
}
