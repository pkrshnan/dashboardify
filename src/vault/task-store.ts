import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { defined } from "../defined";
import { LISTS_FOLDER } from "../lists/list-store";
import { fieldLines, replaceItem } from "./fields";
import {
  formatTask,
  indentOf,
  nextDue,
  parseTask,
  TASK_KEYS,
  type Task,
  type TaskState,
} from "./tasks";
import type { Vault } from "./vault";
export interface FoundTask {
  ref: string;
  path: string;
  task: Task;
}
export interface NewTask {
  key: string;
  description: string;
  due?: string;
  time?: string;
  priority?: Task["priority"];
  recurrence?: string;
}
export type AddResult = {
  status: "created" | "already_done";
  task: FoundTask;
};
type ClosedState = Exclude<TaskState, "open">;
export type CloseResult =
  | {
      status: "closed";
      task: FoundTask;
      next?: Task;
    }
  | {
      status: "already_closed";
      task: FoundTask;
    }
  | {
      status: "not_found";
    };
export class TaskStore {
  // why: for reminders only; an edit goes through list(), which always rereads
  private readonly polled = new Map<string, { stamp: string; tasks: FoundTask[] }>();

  constructor(
    private readonly vault: Vault,
    private readonly inbox: string | (() => string),
  ) {}

  get inboxPath(): string {
    return typeof this.inbox === "string" ? this.inbox : this.inbox();
  }

  async list(): Promise<FoundTask[]> {
    const found: FoundTask[] = [];
    const inbox = this.inboxPath;
    for await (const path of this.notes()) {
      found.push(...kept(path, inbox, tasksIn(path, (await this.vault.read(path)) ?? "")));
    }
    return found;
  }

  async listPolled(): Promise<FoundTask[]> {
    const found: FoundTask[] = [];
    const inbox = this.inboxPath;
    const seen = new Set<string>();
    for await (const path of this.notes()) {
      seen.add(path);
      const info = await stat(join(this.vault.root, path)).catch(() => null);
      const stamp = info ? `${info.mtimeMs}:${info.size}` : "";
      let entry = this.polled.get(path);
      if (entry?.stamp !== stamp) {
        entry = { stamp, tasks: tasksIn(path, (await this.vault.read(path)) ?? "") };
        this.polled.set(path, entry);
      }
      found.push(...kept(path, inbox, entry.tasks));
    }
    for (const path of this.polled.keys()) {
      if (!seen.has(path)) {
        this.polled.delete(path);
      }
    }
    return found;
  }

  private async *notes(): AsyncGenerator<string> {
    for await (const path of new Bun.Glob("**/*.md").scan({ cwd: this.vault.root })) {
      if (!path.startsWith(`${LISTS_FOLDER}/`)) {
        yield path;
      }
    }
  }
  async add(input: NewTask): Promise<AddResult> {
    const id = shortHash(input.key);
    const existing = (await this.list()).find((t) => t.task.id === id);
    if (existing) {
      return { status: "already_done", task: existing };
    }
    const task: Task = {
      state: "open",
      description: input.description,
      time: input.time,
      priority: input.priority,
      recurrence: input.recurrence,
      due: input.due,
      id,
    };
    let result: AddResult = { status: "created", task: { ref: id, path: this.inboxPath, task } };
    await this.vault.update(this.inboxPath, (text) => {
      const duplicate = tasksIn(this.inboxPath, text ?? "").find((t) => t.ref === id);
      if (duplicate) {
        result = { status: "already_done", task: duplicate };
        return null;
      }
      return appendLines(text, formatTask(task));
    });
    return result;
  }
  async edit(
    ref: string,
    etag: string | undefined,
    change: (task: Task) => Task | null,
  ): Promise<FoundTask | null> {
    const target = (await this.list()).find((t) => t.ref === ref);
    if (!target) {
      throw new Error("NOT_FOUND");
    }
    let result: FoundTask | null = null;
    await this.vault.update(target.path, (text) => {
      const lines = (text ?? "").split("\n");
      const index = indexOf(lines, target.path, ref);
      if (index < 0) {
        throw new Error("NOT_FOUND");
      }
      if (etag && etagAt(lines, index) !== etag) {
        throw new Error("ABORTED");
      }
      const task = change(defined(parseTask(lines, index)));
      if (task) {
        task.id ??= ref;
        result = { ref, path: target.path, task };
      }
      const indent = indentOf(defined(lines[index]));
      replaceItem(lines, index, TASK_KEYS, task ? formatTask(task, indent) : []);
      return lines.join("\n");
    });
    return result;
  }
  async etag(target: FoundTask): Promise<string> {
    const lines = ((await this.vault.read(target.path)) ?? "").split("\n");
    const { state } = target.task;
    const index = indexOf(lines, target.path, target.ref, (task) => task.state === state);
    return etagAt(lines, index);
  }
  complete(ref: string, today: string, etag?: string): Promise<CloseResult> {
    return this.close(ref, "done", today, etag);
  }
  cancel(ref: string, today: string, etag?: string): Promise<CloseResult> {
    return this.close(ref, "cancelled", today, etag);
  }
  private async close(
    ref: string,
    state: ClosedState,
    today: string,
    etag: string | undefined,
  ): Promise<CloseResult> {
    const path = await this.pathOf(ref, (task) => task.state === "open");
    let result: CloseResult = { status: "not_found" };
    if (path === null) {
      return result;
    }
    await this.vault.update(path, (text) => {
      const lines = (text ?? "").split("\n");
      const index = preferredIndex(lines, path, ref, (task) => task.state === "open");
      if (index < 0) {
        return null;
      }
      if (etag && etagAt(lines, index) !== etag) {
        throw new Error("ABORTED");
      }
      result = closeAt(lines, index, state, today, { ref, path });
      return result.status === "closed" ? lines.join("\n") : null;
    });
    return result;
  }
  async reopen(ref: string, etag?: string): Promise<FoundTask | null> {
    const isClosed = (task: Task) => task.state !== "open";
    const path = await this.pathOf(ref, isClosed);
    let result: FoundTask | null = null;
    if (path === null) {
      return result;
    }
    await this.vault.update(path, (text) => {
      const lines = (text ?? "").split("\n");
      const index = preferredIndex(lines, path, ref, isClosed);
      if (index < 0) {
        return null;
      }
      if (etag && etagAt(lines, index) !== etag) {
        throw new Error("ABORTED");
      }
      const isChanged = isClosed(defined(parseTask(lines, index)));
      result = { ref, path, task: reopenAt(lines, index, ref) };
      return isChanged ? lines.join("\n") : null;
    });
    return result;
  }
  private async pathOf(ref: string, prefer: (task: Task) => boolean): Promise<string | null> {
    const matches = (await this.list()).filter((t) => t.ref === ref);
    return (matches.find((t) => prefer(t.task)) ?? matches[0])?.path ?? null;
  }
}
function tasksIn(path: string, text: string): FoundTask[] {
  const found: FoundTask[] = [];
  const lines = text.split("\n");
  for (const index of lines.keys()) {
    const task = parseTask(lines, index);
    if (task) {
      found.push({ ref: task.id ?? derivedRef(path, task), path, task });
    }
  }
  return found;
}
function closeAt(
  lines: string[],
  index: number,
  state: ClosedState,
  today: string,
  at: { ref: string; path: string },
): CloseResult {
  const task = defined(parseTask(lines, index));
  if (task.state === state) {
    return { status: "already_closed", task: { ...at, task } };
  }
  const indent = indentOf(lines[index] ?? "");
  const closed: Task = {
    ...task,
    state,
    completed: state === "done" ? today : undefined,
    cancelled: state === "cancelled" ? today : undefined,
  };
  const next = task.state === "open" ? nextOccurrence(task) : null;
  replaceItem(lines, index, TASK_KEYS, [
    ...(next ? formatTask(next, indent) : []),
    ...formatTask(closed, indent),
  ]);
  return { status: "closed", task: { ...at, task: closed }, next: next ?? undefined };
}
function reopenAt(lines: string[], index: number, ref: string): Task {
  const closed = defined(parseTask(lines, index));
  const task: Task = {
    ...closed,
    state: "open",
    completed: undefined,
    cancelled: undefined,
    id: closed.id ?? ref,
  };
  const indent = indentOf(defined(lines[index]));
  replaceItem(lines, index, TASK_KEYS, formatTask(task, indent));
  const next = nextOccurrence(closed);
  const added = next ? formatTask(next, indent) : [];
  const start = index - added.length;
  if (start >= 0 && added.every((line, i) => lines[start + i] === line)) {
    lines.splice(start, added.length);
  }
  return task;
}
function nextOccurrence(task: Task): Task | null {
  if (!(task.recurrence && task.due)) {
    return null;
  }
  const due = nextDue(task.recurrence, task.due);
  if (!due) {
    return null;
  }
  const id = task.id ? shortHash(`${task.id}:${due}`) : undefined;
  return { ...task, state: "open", due, id, completed: undefined, cancelled: undefined };
}
function indexOf(
  lines: string[],
  path: string,
  ref: string,
  filter: (task: Task) => boolean = () => true,
): number {
  return lines.findIndex((_, index) => {
    const task = parseTask(lines, index);
    return task !== null && (task.id ?? derivedRef(path, task)) === ref && filter(task);
  });
}
function preferredIndex(
  lines: string[],
  path: string,
  ref: string,
  prefer: (task: Task) => boolean,
): number {
  // why: without an id, a closed task shares its ref with its next occurrence
  const index = indexOf(lines, path, ref, prefer);
  return index < 0 ? indexOf(lines, path, ref) : index;
}
function etagAt(lines: string[], index: number): string {
  const own = [index, ...(index < 0 ? [] : fieldLines(lines, index, TASK_KEYS))];
  return shortHash(own.map((i) => lines[i] ?? "").join("\n"));
}
function derivedRef(path: string, task: Task): string {
  return `h${shortHash(`${path}\n${task.description}`)}`;
}
export function shortHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 6);
}
function appendLines(text: string | null, lines: string[]): string {
  const block = `${lines.join("\n")}\n`;
  if (!text) {
    return block;
  }
  return `${text.endsWith("\n") ? text : `${text}\n`}${block}`;
}

function kept(path: string, inbox: string, tasks: FoundTask[]): FoundTask[] {
  return path === inbox ? tasks : tasks.filter(({ task }) => task.due || task.id);
}
