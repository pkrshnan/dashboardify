import { formatFields, readFields } from "./fields";

export type Priority = "highest" | "high" | "medium" | "low" | "lowest";

export interface Task {
  done: boolean;
  description: string;
  time?: string;
  priority?: Priority;
  recurrence?: string;
  due?: string;
  completed?: string;
  id?: string;
}

export const TASK_KEYS = ["due", "repeat", "priority", "done"] as const;

const PRIORITIES: readonly Priority[] = ["highest", "high", "medium", "low", "lowest"];
const CHECKBOX = /^(\s*[-*] \[)(.)(\] )(.*)$/u;
const ID = /\s*<!--\s*id:([A-Za-z0-9_-]+)\s*-->\s*$/u;
const DATE = String.raw`(\d{4}-\d{2}-\d{2})`;
const DUE = new RegExp(String.raw`^${DATE}(?:\s+(\d{2}:\d{2}))?$`, "u");
const DONE = new RegExp(String.raw`^${DATE}$`, "u");
export function parseTask(lines: string[], index: number): Task | null {
  const task = parseTaskLine(lines[index] ?? "");
  if (!task) {
    return null;
  }
  const fields = readFields(lines, index, TASK_KEYS);
  const due = fields.due ? DUE.exec(fields.due) : null;
  if (due?.[1]) {
    task.due = due[1];
    task.time = due[2];
  }
  if (fields.repeat) {
    task.recurrence = fields.repeat;
  }
  const priority = fields.priority?.toLowerCase();
  if (PRIORITIES.includes(priority as Priority)) {
    task.priority = priority as Priority;
  }
  if (fields.done && DONE.test(fields.done)) {
    task.completed = fields.done;
  }
  return task;
}

export function parseTaskLine(line: string): Task | null {
  const match = CHECKBOX.exec(line);
  if (!match) {
    return null;
  }
  const status = match[2] ?? " ";
  const task: Task = { done: status !== " ", description: "" };
  const text = match[4] ?? "";
  const id = ID.exec(text);
  if (id?.[1]) {
    task.id = id[1];
  }
  task.description = (id ? text.slice(0, id.index) : text).trim();
  return task;
}

export function formatTask(task: Task, indent = ""): string[] {
  const id = task.id ? ` <!-- id:${task.id} -->` : "";
  const line = `${indent}- [${task.done ? "x" : " "}] ${task.description}${id}`;
  const due = task.due && task.time ? `${task.due} ${task.time}` : task.due;
  const fields = {
    due,
    repeat: task.recurrence,
    priority: task.priority,
    done: task.done ? task.completed : undefined,
  };
  return [line, ...formatFields(fields, TASK_KEYS, indent)];
}

export function indentOf(line: string): string {
  return /^\s*/.exec(line)?.[0] ?? "";
}

const RULE = /^every (?:(\d+) )?(day|week|month|year)s?$/;
const UNITS = { day: "days", week: "weeks", month: "months", year: "years" } as const;

export function nextDue(rule: string, due: string): string | null {
  const date = Temporal.PlainDate.from(due);
  if (rule === "every weekday") {
    return nextWeekday(date).toString();
  }
  const match = RULE.exec(rule.trim());
  const unit = match?.[2] as keyof typeof UNITS | undefined;
  if (!unit) {
    return null;
  }
  return date.add({ [UNITS[unit]]: Number(match?.[1] ?? 1) }).toString();
}

function nextWeekday(date: Temporal.PlainDate): Temporal.PlainDate {
  let next = date.add({ days: 1 });
  while (next.dayOfWeek > 5) {
    next = next.add({ days: 1 });
  }
  return next;
}
