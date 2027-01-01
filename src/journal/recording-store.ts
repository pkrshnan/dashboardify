import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Mutex } from "async-mutex";

export type RecordingState = "recording" | "transcribing" | "tidying" | "done" | "failed";

export interface Recording {
  day: string;
  id: string;
  state: RecordingState;
  startTime: string;
  lastClipTime: string;
  transcript?: string;
  missingSince?: string;
}

export interface Clip {
  number: number;
  file: string;
}

const CLIP_FILE = /^(\d+)\.(m4a|webm|ogg)$/;
const EXTENSIONS: Record<string, string> = { mp4: "m4a", webm: "webm", ogg: "ogg" };

export function clipExtension(mimeType: string): string | undefined {
  return EXTENSIONS[/^audio\/(mp4|webm|ogg)\b/.exec(mimeType)?.[1] ?? ""];
}

export class RecordingStore {
  private locks = new Map<string, Mutex>();

  constructor(readonly root: string) {}

  exclusive<T>(day: string, id: string, run: () => Promise<T>): Promise<T> {
    const key = `${day}/${id}`;
    let lock = this.locks.get(key);
    if (!lock) {
      lock = new Mutex();
      this.locks.set(key, lock);
    }
    return lock.runExclusive(run);
  }

  async get(day: string, id: string): Promise<Recording | null> {
    try {
      const text = await readFile(join(this.dir(day, id), "recording.json"), "utf8");
      return { ...(JSON.parse(text) as Omit<Recording, "day" | "id">), day, id };
    } catch (error) {
      if (isMissing(error) || error instanceof SyntaxError) {
        return null;
      }
      throw error;
    }
  }

  async days(): Promise<string[]> {
    return (await names(this.root)).filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort();
  }

  async list(day: string): Promise<Recording[]> {
    const ids = await names(join(this.root, day));
    const found = await Promise.all(ids.map((id) => this.get(day, id)));
    return found
      .filter((recording) => recording !== null)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  async save({ day, id, ...rest }: Recording): Promise<void> {
    await this.write(day, id, "recording.json", `${JSON.stringify(rest)}\n`);
  }

  async clips(day: string, id: string): Promise<Clip[]> {
    return (await names(this.dir(day, id)))
      .flatMap((file) => {
        const match = CLIP_FILE.exec(file);
        return match ? [{ number: Number(match[1]), file }] : [];
      })
      .sort((a, b) => a.number - b.number);
  }

  async addClip(day: string, id: string, file: string, audio: Uint8Array): Promise<void> {
    await this.write(day, id, file, audio);
  }

  clipPath(day: string, id: string, file: string): string {
    return join(this.dir(day, id), file);
  }

  async remove(day: string, id: string): Promise<void> {
    await rm(this.dir(day, id), { recursive: true, force: true });
  }

  private dir(day: string, id: string): string {
    return join(this.root, day, id);
  }

  private async write(day: string, id: string, file: string, data: string | Uint8Array) {
    const path = join(this.dir(day, id), file);
    await mkdir(this.dir(day, id), { recursive: true, mode: 0o700 });
    await writeFile(`${path}.tmp`, data, { mode: 0o600 });
    await rename(`${path}.tmp`, path);
  }
}

async function names(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
}
