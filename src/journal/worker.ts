import { readFile } from "node:fs/promises";
import type { Recording, RecordingStore } from "./recording-store";
import type { Tidy } from "./tidy";
import { type Transcribe, Unreachable } from "./whisper";

const CHECK_EVERY_MS = 15_000;
const IDLE_LIMIT_MS = 10 * 60_000;

export interface WorkerDeps {
  store: RecordingStore;
  transcribe: Transcribe;
  tidy?: Tidy;
  write(recording: Recording, text: string): Promise<void>;
  rewrite(recording: Recording, from: string, to: string): Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
}

export class JournalWorker {
  private running: Promise<void> | undefined;
  private again = false;

  constructor(private readonly deps: WorkerDeps) {}

  start(): void {
    setInterval(() => void this.run(), CHECK_EVERY_MS);
    void this.run();
  }

  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.drain().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async drain(): Promise<void> {
    do {
      this.again = false;
      try {
        await this.pass();
      } catch (error) {
        this.log(`journal: ${String(error)}`);
      }
    } while (this.again);
  }

  private async pass(): Promise<void> {
    for (const day of await this.deps.store.days()) {
      for (const recording of await this.deps.store.list(day)) {
        await this.advance(recording);
      }
    }
  }

  private async advance(recording: Recording): Promise<void> {
    if (recording.state === "recording") {
      await this.finishIfIdle(recording);
    }
    if ((await this.stateOf(recording)) === "transcribing") {
      await this.transcribe(recording);
    }
    if ((await this.stateOf(recording)) === "tidying") {
      await this.tidy(recording);
    }
  }

  private async finishIfIdle({ day, id }: Recording): Promise<void> {
    await this.deps.store.exclusive(day, id, async () => {
      const current = await this.deps.store.get(day, id);
      const now = this.deps.now?.() ?? Date.now();
      if (
        current?.state === "recording" &&
        now - Date.parse(current.lastClipTime) >= IDLE_LIMIT_MS
      ) {
        await this.deps.store.save({ ...current, state: "transcribing" });
      }
    });
  }

  private async transcribe({ day, id }: Recording): Promise<void> {
    let text = "";
    try {
      text = await this.heard(day, id);
    } catch (error) {
      this.log(`journal: transcribing ${day}/${id}: ${String(error)}`);
      if (error instanceof Unreachable) {
        return;
      }
    }
    await this.deps.store.exclusive(day, id, async () => {
      const current = await this.deps.store.get(day, id);
      if (current?.state !== "transcribing") {
        return;
      }
      if (text === "") {
        await this.deps.store.save({ ...current, state: "failed" });
        return;
      }
      await this.deps.write(current, text);
      const state = this.deps.tidy ? "tidying" : "done";
      await this.deps.store.save({ ...current, state, transcript: text });
    });
  }

  private async tidy({ day, id }: Recording): Promise<void> {
    const raw = (await this.deps.store.get(day, id))?.transcript ?? "";
    let clean = raw;
    try {
      clean = (await this.deps.tidy?.(raw)) || raw;
    } catch (error) {
      this.log(`journal: tidying ${day}/${id}: ${String(error)}`);
      if (error instanceof Unreachable) {
        return;
      }
    }
    await this.deps.store.exclusive(day, id, async () => {
      const current = await this.deps.store.get(day, id);
      if (current?.state !== "tidying") {
        return;
      }
      if (clean !== raw) {
        await this.deps.rewrite(current, raw, clean);
      }
      await this.deps.store.save({ ...current, state: "done" });
    });
  }

  private async stateOf({ day, id }: Recording) {
    return (await this.deps.store.get(day, id))?.state;
  }

  private async heard(day: string, id: string): Promise<string> {
    const parts: string[] = [];
    for (const clip of await this.deps.store.clips(day, id)) {
      const audio = await readFile(this.deps.store.clipPath(day, id, clip.file));
      parts.push(await this.deps.transcribe(audio, clip.file));
    }
    return parts.filter((part) => part !== "").join("\n\n");
  }

  private log(line: string): void {
    (this.deps.log ?? console.error)(line);
  }
}
