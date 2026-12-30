// The road on Today (docs/scenery.md): which of the day's events are stops, and the line of the
// road under them. Finished events fold into one stop when there isn't room for them.

import type { AgendaEvent } from "../../src/home/types";

export type Stop =
  | { kind: "event"; event: AgendaEvent; state: "done" | "next" | "later" }
  /** Finished events as one stop. */
  | { kind: "done"; events: AgendaEvent[] }
  /** Later events that don't fit. */
  | { kind: "more"; count: number };

/** How many stops fit across a desktop, counting "3 done" and "5 more". */
export const DESKTOP_STOPS = 8;
/** As many as have room for their names in a narrow window. */
export const NARROW_STOPS = 4;

/** Every event across the road, or on a packed day what's next with the ends folded up. */
export function desktopStops(events: AgendaEvent[], nowMin: number, most = DESKTOP_STOPS): Stop[] {
  if (events.length <= most) {
    return events.map((event) => eventStop(event, events, nowMin));
  }
  const { done, ahead } = split(events, nowMin);
  const room = most - (done.length > 0 ? 1 : 0);
  // "1 more" would take the place of the event itself.
  const shown = ahead.length <= room ? ahead : ahead.slice(0, room - 1);
  const hidden = ahead.length - shown.length;
  return [
    ...folded(done),
    ...shown.map((event) => eventStop(event, events, nowMin)),
    ...(hidden > 0 ? [{ kind: "more" as const, count: hidden }] : []),
  ];
}

/** Down the phone: finished events in one line, then everything still to come. */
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

/** "Gym, done" or "3 done". */
export function doneLabel(events: AgendaEvent[]): string {
  const [first] = events;
  return first && events.length === 1 ? `${first.title}, done` : `${events.length} done`;
}

export const ROAD_HEIGHT = 110;

/** The road's height above its lowest point, `at` from 0 (left) to 1 (right). */
export function roadY(at: number): number {
  return 58 - 36 * at + 22 * Math.sin(at * 11 + 1);
}

/** The road as a line across a 100-wide box, and the ground under it. */
export function roadPath(): { line: string; ground: string } {
  const points = Array.from({ length: 51 }, (_, i) => `${i * 2} ${roadY(i / 50).toFixed(1)}`);
  const line = `M${points.join("L")}`;
  return { line, ground: `${line}V${ROAD_HEIGHT}H0z` };
}

/** Where stop `index` of `count` sits across the road, 0 to 1. */
export function stopAt(index: number, count: number): number {
  return (index + 0.5) / count;
}
