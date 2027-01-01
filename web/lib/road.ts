import type { AgendaEvent } from "../../src/home/types";

export type Stop =
  | { kind: "event"; event: AgendaEvent; state: "done" | "next" | "later" }
  | { kind: "done"; events: AgendaEvent[] }
  | { kind: "more"; count: number };

export const DESKTOP_STOPS = 8;
export const NARROW_STOPS = 4;

export function desktopStops(events: AgendaEvent[], nowMin: number, most = DESKTOP_STOPS): Stop[] {
  if (events.length <= most) {
    return events.map((event) => eventStop(event, events, nowMin));
  }
  const { done, ahead } = split(events, nowMin);
  const room = most - (done.length > 0 ? 1 : 0);
  // why: "1 more" would take the place of the event itself
  const shown = ahead.length <= room ? ahead : ahead.slice(0, room - 1);
  const hidden = ahead.length - shown.length;
  return [
    ...folded(done),
    ...shown.map((event) => eventStop(event, events, nowMin)),
    ...(hidden > 0 ? [{ kind: "more" as const, count: hidden }] : []),
  ];
}

export function phoneStops(events: AgendaEvent[], nowMin: number): Stop[] {
  const { done, ahead } = split(events, nowMin);
  return [...folded(done), ...ahead.map((event) => eventStop(event, events, nowMin))];
}

function split(events: AgendaEvent[], nowMin: number) {
  return {
    done: events.filter((e) => e.endMin <= nowMin),
    ahead: events.filter((e) => e.endMin > nowMin),
  };
}

function folded(done: AgendaEvent[]): Stop[] {
  return done.length > 0 ? [{ kind: "done", events: done }] : [];
}

function eventStop(event: AgendaEvent, events: AgendaEvent[], nowMin: number): Stop {
  if (event.endMin <= nowMin) {
    return { kind: "event", event, state: "done" };
  }
  const next = events.find((e) => e.endMin > nowMin);
  return { kind: "event", event, state: event === next ? "next" : "later" };
}

export function doneLabel(events: AgendaEvent[]): string {
  const [first] = events;
  return first && events.length === 1 ? `${first.title}, done` : `${events.length} done`;
}

export const ROAD_HEIGHT = 110;

export function roadY(at: number): number {
  return 58 - 36 * at + 22 * Math.sin(at * 11 + 1);
}

export function roadPath(): { line: string; ground: string } {
  const points = Array.from({ length: 51 }, (_, i) => `${i * 2} ${roadY(i / 50).toFixed(1)}`);
  const line = `M${points.join("L")}`;
  return { line, ground: `${line}V${ROAD_HEIGHT}H0z` };
}

export function stopAt(index: number, count: number): number {
  return (index + 0.5) / count;
}
