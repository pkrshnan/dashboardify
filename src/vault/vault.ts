import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Mutex } from "async-mutex";
import { upsertCsvRow } from "./csv";
import {
  appendToSection,
  editNote,
  type Frontmatter,
  mergeFrontmatter,
  type Note,
  parseNote,
  renderNote,
  replaceBlockAtTop,
} from "./markdown";
import { localDate, localTime } from "./time";

export type HealthMetrics = Record<string, number>;

export interface Checkin {
  feel?: number;
  rpe?: number;
  tags?: string[];
}

export interface IncomingMessage {
  id?: string;
  sender: string;
  text: string;
  receivedAt: Date;
}

const LEGACY_PATHS = [
  ["daily", "Daily"],
  ["health", "Health"],
  ["profile.md", "Profile.md"],
] as const;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export type WriteListener = (path: string) => void;

export class Vault {
  private locks = new Map<string, Mutex>();
  private listeners: WriteListener[] = [];

  constructor(
    readonly root: string,
    readonly timeZone: string,
  ) {}

  onWrite(listener: WriteListener): void {
    this.listeners.push(listener);
  }

  dailyPath(date: string): string {
    return `Daily/${date.slice(0, 4)}/${date}.md`;
  }

  healthCsvPath(date: string): string {
    return `Health/${date.slice(0, 4)}/${date.slice(0, 7)}.csv`;
  }

  messagesPath(date: string): string {
    return `inbox/messages/${date}.md`;
  }

  async renameLowercasePaths(): Promise<void> {
    for (const [from, to] of LEGACY_PATHS) {
      if ((await exists(join(this.root, from))) && !(await exists(join(this.root, to)))) {
        await rename(join(this.root, from), join(this.root, to));
      }
    }
  }

  async read(rel: string): Promise<string | null> {
    try {
      return await readFile(join(this.root, rel), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async mtime(rel: string): Promise<number | null> {
    try {
      return (await stat(join(this.root, rel))).mtimeMs;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  // why: a rename is atomic, so Obsidian never sees half a file
  private async write(rel: string, text: string): Promise<void> {
    const abs = join(this.root, rel);
    await mkdir(dirname(abs), { recursive: true });
    const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, text, "utf8");
    await rename(tmp, abs);
  }

  update(rel: string, edit: (current: string | null) => string | null): Promise<boolean> {
    return this.lockFor(rel).runExclusive(async () => {
      const current = await this.read(rel);
      const next = edit(current);
      if (next === null || next === current) {
        return false;
      }
      await this.write(rel, next);
      for (const listener of this.listeners) {
        listener(rel);
      }
      return true;
    });
  }

  private lockFor(rel: string): Mutex {
    let lock = this.locks.get(rel);
    if (!lock) {
      lock = new Mutex();
      this.locks.set(rel, lock);
    }
    return lock;
  }

  private newDaily(date: string): Note {
    return { frontmatter: { date, tags: ["daily"] }, body: `# ${date}\n\n## Journal\n` };
  }

  private updateDaily(date: string, fn: (note: Note) => Note): Promise<boolean> {
    return this.update(this.dailyPath(date), (text) => editNote(text, this.newDaily(date), fn));
  }

  editDailyBody(date: string, edit: (body: string) => string | null): Promise<boolean> {
    return this.update(this.dailyPath(date), (text) => {
      const note = text === null ? this.newDaily(date) : parseNote(text);
      const body = edit(note.body);
      return body === null ? null : renderNote({ ...note, body });
    });
  }

  async readDaily(date: string): Promise<Note | null> {
    const text = await this.read(this.dailyPath(date));
    return text === null ? null : parseNote(text);
  }

  async appendJournal(at: Date, text: string): Promise<{ path: string }> {
    const date = localDate(at, this.timeZone);
    const time = localTime(at, this.timeZone);
    const [first, ...rest] = text.trim().split(/\r?\n/);
    const line = [`- ${time} ${first}`, ...rest.map((l) => `  ${l}`)].join("\n");
    await this.updateDaily(date, (note) => ({
      ...note,
      body: appendToSection(note.body, "Journal", line),
    }));
    return { path: this.dailyPath(date) };
  }

  async recordHealth(
    date: string,
    metrics: HealthMetrics,
    source: string,
  ): Promise<{ paths: string[] }> {
    await this.updateDaily(date, (note) => mergeFrontmatter(note, metrics));
    const csv = this.healthCsvPath(date);
    await this.update(csv, (text) => upsertCsvRow(text, date, metrics, source));
    return { paths: [this.dailyPath(date), csv] };
  }

  async recordCheckin(date: string, checkin: Checkin): Promise<{ path: string }> {
    await this.updateDaily(date, (note) => {
      const earlier = note.frontmatter.health_tags;
      const kept = Array.isArray(earlier) ? earlier.filter((t) => typeof t === "string") : [];
      const tags = checkin.tags ? [...new Set([...kept, ...checkin.tags])] : undefined;
      return mergeFrontmatter(note, {
        feel: checkin.feel,
        effort_rpe: checkin.rpe,
        health_tags: tags,
      });
    });
    return { path: this.dailyPath(date) };
  }

  async editHabitMarks(date: string, edit: (ids: string[]) => string[]): Promise<boolean> {
    return this.update(this.dailyPath(date), (text) => {
      const note = text === null ? this.newDaily(date) : parseNote(text);
      const before = habitIds(note.frontmatter);
      const after = [...new Set(edit(before))];
      if (after.length === before.length && after.every((id, i) => id === before[i])) {
        return null;
      }
      const rest = Object.fromEntries(
        Object.entries(note.frontmatter).filter(([key]) => key !== "habits"),
      );
      const frontmatter = after.length > 0 ? { ...rest, habits: after } : rest;
      return renderNote({ ...note, frontmatter });
    });
  }

  async setDailyBlock(date: string, name: string, content: string): Promise<boolean> {
    return this.updateDaily(date, (note) => ({
      ...note,
      body: replaceBlockAtTop(note.body, name, content),
    }));
  }

  async readProfile(): Promise<Frontmatter | null> {
    const text = await this.read("Profile.md");
    return text === null ? null : parseNote(text).frontmatter;
  }

  async appendMessage(msg: IncomingMessage): Promise<{ path: string; duplicate: boolean }> {
    const date = localDate(msg.receivedAt, this.timeZone);
    const time = localTime(msg.receivedAt, this.timeZone);
    const path = this.messagesPath(date);
    const marker = msg.id ? ` <!-- id:${oneLine(msg.id)} -->` : "";
    let duplicate = false;
    await this.update(path, (text) => {
      if (marker && text?.includes(marker)) {
        duplicate = true;
        return null;
      }
      const line = `- ${time} **${escapeMd(oneLine(msg.sender))}**: ${oneLine(msg.text)}${marker}`;
      return editNote(text, newMessagesNote(date), (note) => ({
        ...note,
        body: appendToSection(note.body, "Received", line),
      }));
    });
    return { path, duplicate };
  }
}

function newMessagesNote(date: string): Note {
  return {
    frontmatter: { date, source: "ios-shortcut", privacy: "local-only", tags: ["messages"] },
    body: `# Messages ${date}\n`,
  };
}

export function habitIds(frontmatter: Frontmatter): string[] {
  const value = frontmatter.habits;
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

export function oneLine(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/<!--|-->/g, "")
    .trim();
}

function escapeMd(s: string): string {
  return s.replace(/([*_`[\]])/g, "\\$1");
}
