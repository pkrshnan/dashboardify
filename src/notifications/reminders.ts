import { instantAt } from "../capture/zone";
import type { CalendarEvent } from "../home/calendar";
import type { FoundTask } from "../vault/task-store";
import { localDate, localTime } from "../vault/time";
import type { PushMessage } from "./notifier";
import type { NotificationPrefs } from "./push-store";

const MINUTE_MS = 60_000;
const TASK_TTL_S = 3600;
const JOURNAL_TTL_S = 3600;
// why: a lock screen shows about four lines, and a push holds 4 KB
const TITLE_CHARS = 120;
const BODY_CHARS = 240;

export interface Reminder {
  key: string;
  message: PushMessage;
  ttl: number;
}

export interface Window {
  from: number;
  to: number;
}

export function dueReminders(
  window: Window,
  inputs: {
    events: CalendarEvent[];
    tasks: FoundTask[];
    prefs: NotificationPrefs;
    timeZone: string;
  },
): Reminder[] {
  const { events, tasks, prefs, timeZone } = inputs;
  const fromEvents = events.flatMap((event) => {
    const reminder = eventReminder(event, prefs.eventOffsets, window, timeZone);
    return reminder ? [reminder] : [];
  });
  const fromTasks = prefs.taskReminders
    ? tasks.flatMap((found) => {
        const reminder = taskReminder(found, window, timeZone);
        return reminder ? [reminder] : [];
      })
    : [];
  return [...fromEvents, ...fromTasks];
}

function eventReminder(
  event: CalendarEvent,
  offsets: number[],
  window: Window,
  timeZone: string,
): Reminder | undefined {
  if (event.allDay || window.to >= event.start) {
    return undefined;
  }
  const passed = offsets.filter((minutes) => inWindow(event.start - minutes * MINUTE_MS, window));
  if (passed.length === 0) {
    return undefined;
  }
  const offset = Math.min(...passed);
  const id = event.event ?? `untitled/${event.title}`;
  const left = Math.ceil((event.start - window.to) / MINUTE_MS);
  const span = `${clock(event.start, timeZone)}–${clock(event.end, timeZone)}`;
  return {
    key: `event:${id}:${event.start}:${offset}`,
    message: {
      title: clip(event.title || "Event", TITLE_CHARS),
      body: clip([inMinutes(left), span, event.detail].filter(Boolean).join(" · "), BODY_CHARS),
      // why: one tag for every offset, so the 10-minute reminder replaces the hour one
      tag: `event:${id}:${event.start}`,
      url: event.event ? `/#/?event=${encodeURIComponent(event.event)}` : "/#/",
    },
    ttl: Math.ceil((event.start - window.to) / 1000),
  };
}

function taskReminder(found: FoundTask, window: Window, timeZone: string): Reminder | undefined {
  const { task, ref } = found;
  if (task.state !== "open" || !(task.due && task.time)) {
    return undefined;
  }
  const at = dueInstant(task.due, task.time, timeZone);
  if (!inWindow(at, window)) {
    return undefined;
  }
  return {
    key: `task:${ref}:${task.due} ${task.time}`,
    message: {
      title: clip(task.description, TITLE_CHARS),
      body: `Due ${task.time}`,
      tag: `task:${ref}`,
      url: "/#/lists/tasks",
    },
    ttl: TASK_TTL_S,
  };
}

export function journalReminder(
  window: Window,
  time: string,
  timeZone: string,
): (Reminder & { day: string }) | undefined {
  if (time === "") {
    return undefined;
  }
  // why: a late check can fall just past midnight, when the day due is yesterday
  const day = [window.from, window.to]
    .map((at) => localDate(new Date(at), timeZone))
    .find((date) => inWindow(dueInstant(date, time, timeZone), window));
  if (!day) {
    return undefined;
  }
  return {
    day,
    key: `journal:${day}`,
    message: {
      title: "Journal",
      body: "Nothing written today.",
      tag: `journal:${day}`,
      url: "/#/journal",
    },
    ttl: JOURNAL_TTL_S,
  };
}

function inWindow(at: number, window: Window): boolean {
  return at > window.from && at <= window.to;
}

function dueInstant(date: string, time: string, timeZone: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return instantAt({ year, month, day, hour, minute }, timeZone).getTime();
}

function clock(at: number, timeZone: string): string {
  return localTime(new Date(at), timeZone);
}

function clip(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max
    ? text
    : `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`;
}

export function inMinutes(minutes: number): string {
  if (minutes < 60) {
    return `In ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest > 0) {
    return `In ${hours} h ${rest} min`;
  }
  return hours === 1 ? "In 1 hour" : `In ${hours} hours`;
}
