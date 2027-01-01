import { chooseCalendar } from "../../src/capture/choose-calendar";
import { type CaptureKind, type CaptureParse, parseCapture } from "../../src/capture/parse";
import { hhmm, isoDate, wallClock } from "../../src/capture/zone";
import type { CaptureHints } from "../../src/home/calendar";
import type { AgendaEvent, Category, HomeView } from "../../src/home/types";
import type { PlaceView } from "../api";
import { shortDate } from "./format";

export interface BoxState {
  text: string;
  override?: CaptureKind;
  calendar?: string;
  place?: { query: string; index: number };
}

export interface PreviewCalendar {
  name: string;
  displayName: string;
  category: Category;
  reason: string;
}

export interface Segment {
  text: string;
  kind?: "when" | "who" | "where";
}

export interface Preview {
  parse: CaptureParse;
  reason: string;
  when: string;
  where: string;
  calendar?: PreviewCalendar;
  place?: PlaceView;
}

export interface Context {
  now: Date;
  timeZone: string;
  hints: CaptureHints | null;
}

export function typed(state: BoxState, text: string): BoxState {
  return text.trim() ? { ...state, text } : { text };
}

export function switched(state: BoxState, kind: CaptureKind): BoxState {
  return { ...state, override: kind };
}

export function nextCalendar(state: BoxState, hints: CaptureHints, current: string): BoxState {
  const names = hints.calendars.map((c) => c.name);
  const next = names[(names.indexOf(current) + 1) % names.length] ?? current;
  return { ...state, calendar: next };
}

export function chosenPlace(
  state: BoxState,
  query: string | undefined,
  places: PlaceView[],
): { place?: PlaceView; index: number } {
  const index = query && state.place?.query === query ? state.place.index : 0;
  return { place: query ? places[index % Math.max(places.length, 1)] : undefined, index };
}

export function nextPlace(state: BoxState, query: string, index: number, count: number): BoxState {
  return { ...state, place: { query, index: (index + 1) % Math.max(count, 1) } };
}

export function segments(text: string, parse: CaptureParse | undefined): Segment[] {
  const runs: Segment[] = [];
  let at = 0;
  for (const span of parse?.spans ?? []) {
    if (span.start > at) {
      runs.push({ text: text.slice(at, span.start) });
    }
    runs.push({ text: text.slice(span.start, span.end), kind: span.kind });
    at = span.end;
  }
  if (at < text.length) {
    runs.push({ text: text.slice(at) });
  }
  return runs;
}

const NO_CALENDAR = "It reads as an event, but no calendar is connected yet, so it's a reminder.";

export function preview(state: BoxState, context: Context): Preview | undefined {
  const kind = context.hints ? state.override : "reminder";
  const parse = parseCapture(state.text, { now: context.now, timeZone: context.timeZone, kind });
  if (!parse) {
    return undefined;
  }
  const readAsEvent = !context.hints && parse.autoKind === "event";
  const calendar =
    parse.kind === "event" && context.hints
      ? calendarFor(parse.title, state, context.hints)
      : undefined;
  return {
    parse,
    reason: readAsEvent && !state.override ? NO_CALENDAR : parse.reason,
    when: whenLabel(parse, context),
    where: calendar?.displayName ?? "Inbox",
    calendar,
  };
}

function calendarFor(
  title: string,
  state: BoxState,
  hints: CaptureHints,
): PreviewCalendar | undefined {
  const picked = state.calendar
    ? { calendar: state.calendar, reason: "Picked by hand." }
    : undefined;
  const guess = picked ?? chooseCalendar(title, hints);
  const calendar = hints.calendars.find((c) => c.name === guess?.calendar);
  return calendar && guess ? { ...calendar, reason: guess.reason } : undefined;
}

export interface Pending {
  key: string;
  date: string;
  event: AgendaEvent;
}

export function withPending(view: HomeView, pending: Pending[]): HomeView {
  if (pending.length === 0) {
    return view;
  }
  const days = view.days.map((day) => {
    const mine = pending.filter((p) => p.date === day.date).map((p) => p.event);
    const events = [...day.events, ...mine].sort((a, b) => a.startMin - b.startMin);
    return mine.length > 0 ? { ...day, events } : day;
  });
  return { ...view, days };
}

export function pendingEvent(shown: Preview, timeZone: string, key: string): Pending | undefined {
  const { parse, calendar } = shown;
  if (!(parse.start && parse.end && calendar)) {
    return undefined;
  }
  const start = wallClock(parse.start, timeZone);
  const end = wallClock(parse.end, timeZone);
  const startMin = start.hour * 60 + start.minute;
  const days = Math.round(
    (Date.UTC(end.year, end.month - 1, end.day) -
      Date.UTC(start.year, start.month - 1, start.day)) /
      86_400_000,
  );
  return {
    key,
    date: isoDate(start),
    event: {
      title: parse.title,
      start: hhmm(start.hour, start.minute),
      end: hhmm(end.hour, end.minute),
      startMin,
      endMin: days * 1440 + end.hour * 60 + end.minute,
      detail: "Saving to iCloud…",
      category: calendar.category,
      url: null,
      mapsUrl: null,
      event: null,
      calendar: calendar.name,
      writable: false,
      allDay: false,
      pending: true,
    },
  };
}

function whenLabel(parse: CaptureParse, context: Context): string {
  if (parse.start && parse.end) {
    const start = wallClock(parse.start, context.timeZone);
    const end = wallClock(parse.end, context.timeZone);
    const day = dayName(isoDate(start), context);
    return `${day} · ${hhmm(start.hour, start.minute)}–${hhmm(end.hour, end.minute)}`;
  }
  if (!parse.dueDate) {
    return "Someday";
  }
  const day = dayName(parse.dueDate, context);
  return parse.dueTime ? `${day} · ${parse.dueTime}` : day;
}

function dayName(date: string, context: Context): string {
  const today = wallClock(context.now, context.timeZone);
  const tomorrow = wallClock(new Date(context.now.getTime() + 86_400_000), context.timeZone);
  if (date === isoDate(today)) {
    return "Today";
  }
  if (date === isoDate(tomorrow)) {
    return "Tomorrow";
  }
  return shortDate(date);
}
