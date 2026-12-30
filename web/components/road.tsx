// The day's events as stops along a road (docs/scenery.md): across the scene on desktop, down the
// left side on the phone. The next event is the largest, with Join for a call and Map for a
// located place. A stop from a calendar opens the event panel.

import type { CSSProperties } from "preact";
import type { AgendaEvent } from "../../src/home/types";
import { startsIn } from "../lib/format";
import {
  desktopStops,
  doneLabel,
  NARROW_STOPS,
  phoneStops,
  ROAD_HEIGHT,
  roadPath,
  roadY,
  type Stop,
  stopAt,
} from "../lib/road";
import { NARROW_QUERY, useMedia } from "../lib/use-media";

interface Props {
  /** Today's timed events. */
  events: AgendaEvent[];
  nowMin: number;
  isPhone: boolean;
  /** Opens the event panel for "events/{id}". */
  onOpen: (event: string) => void;
  /** "5 more" goes to the day's calendar. */
  onMore: () => void;
}

export function Road(props: Props) {
  const { events, nowMin, isPhone } = props;
  const most = useMedia(NARROW_QUERY) ? NARROW_STOPS : undefined;
  const stops = isPhone ? phoneStops(events, nowMin) : desktopStops(events, nowMin, most);
  return (
    <div class={`road${isPhone ? " phone" : ""}`}>
      {!isPhone && <RoadLine />}
      {!isPhone && pines(stops.length).map((at) => <Pine key={at} at={at} />)}
      {stops.length > 0 && (
        <ol aria-label="Today's events">
          {stops.map((stop, i) => (
            <li
              key={stop.kind === "event" ? `${stop.event.start} ${stop.event.title}` : stop.kind}
              class={stop.kind === "event" ? stop.state : stop.kind}
              style={isPhone ? undefined : across(i, stops.length)}
            >
              {isPhone && <Bend index={i} last={i === stops.length - 1} />}
              {!isPhone && stop.kind === "event" && stop.state === "next" && <Walker />}
              <span class="road-dot" />
              <StopLabel stop={stop} {...props} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function across(index: number, count: number): CSSProperties {
  const at = stopAt(index, count);
  return { left: `${at * 100}%`, top: `${roadY(at)}px`, width: `${100 / count}%` };
}

function RoadLine() {
  const { line, ground } = roadPath();
  return (
    <svg
      class="road-line"
      aria-hidden="true"
      viewBox={`0 0 100 ${ROAD_HEIGHT}`}
      preserveAspectRatio="none"
    >
      <path d={ground} fill="var(--bg)" />
      <path d={line} class="road-stroke" />
    </svg>
  );
}

/** Where the trees stand along the road, 0 to 1: between stops, clear of the walker. */
function pines(count: number): number[] {
  const between = Math.max(count, 5);
  return [2 / between - 0.025, 2 / between, 4 / between];
}

function Pine({ at }: { at: number }) {
  return (
    <svg
      class="road-pine"
      aria-hidden="true"
      width="26"
      height="46"
      viewBox="0 0 26 46"
      style={{ left: `${at * 100}%`, top: `${roadY(at) - 44}px` }}
    >
      <path d="M13 1v44M13 8l-5 7M13 8l5 7M13 17l-8 9M13 17l8 9M13 27l-11 11M13 27l11 11" />
    </svg>
  );
}

/** You, just short of the next stop. */
function Walker() {
  return (
    <svg class="road-walker" aria-hidden="true" width="28" height="46" viewBox="0 0 28 46">
      <path d="M4 44l3-22h9l4 22z" />
      <circle cx="12" cy="16" r="6.5" />
      <path d="M25 45l-3-38" stroke="var(--text)" stroke-width="2" />
    </svg>
  );
}

/** The phone's road beside one stop: it swings left, then right, and stops at the last one. */
function Bend({ index, last }: { index: number; last: boolean }) {
  const [from, to] = index % 2 === 0 ? [12, 28] : [28, 12];
  const middle = (from + to) / 2;
  const half = `M${from} 0C${from} 25 ${middle} 25 ${middle} 50`;
  return (
    <svg class="road-bend" aria-hidden="true" viewBox="0 0 40 100" preserveAspectRatio="none">
      <path class="road-stroke" d={last ? half : `${half}S${to} 75 ${to} 100`} />
    </svg>
  );
}

function StopLabel({ stop, nowMin, onOpen, onMore }: Props & { stop: Stop }) {
  if (stop.kind === "done") {
    return <span class="road-label">{doneLabel(stop.events)}</span>;
  }
  if (stop.kind === "more") {
    return (
      <button type="button" class="road-label road-more" onClick={onMore}>
        {stop.count} more
      </button>
    );
  }
  const { event, state } = stop;
  const when =
    state === "next" ? `${event.start}, ${startsIn(event.startMin - nowMin)}` : event.start;
  const text = (
    <>
      <span class="road-title">{event.title}</span>
      <span class="road-time">{state === "done" ? "done" : when}</span>
    </>
  );
  const name = event.event;
  return (
    <>
      {name ? (
        <button type="button" class="road-label" onClick={() => onOpen(name)}>
          {text}
        </button>
      ) : (
        <span class="road-label">{text}</span>
      )}
      {state === "next" && <NextLinks event={event} />}
    </>
  );
}

function NextLinks({ event }: { event: AgendaEvent }) {
  const links = [
    { label: "Map", href: event.mapsUrl },
    { label: "Join", href: event.url },
  ].filter((link) => link.href !== null);
  if (links.length === 0) {
    return null;
  }
  return (
    <span class="road-links">
      {links.map(({ label, href }) => (
        <a key={label} class="road-link" href={href ?? undefined} target="_blank" rel="noreferrer">
          {label}
        </a>
      ))}
    </span>
  );
}
