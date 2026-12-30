// The calendar as hours with blocks in them (docs/scenery.md): on desktop a panel per day for a
// rolling week from today, on the phone one day. All-day events and untimed tasks sit on top. An
// event opens its panel. Nothing here can be ticked: that happens on Today and in Tasks. Done tasks
// stay, struck through, so the week shows what got done.

import type { AgendaEvent, DayAgenda } from "../../src/home/types";
import { alpha, CATEGORY } from "../lib/colors";
import { dayLabel, hourLabel } from "../lib/format";
import { assignLanes } from "../lib/lanes";
import { EventName } from "./event-open";

const FIRST_HOUR = 7;
const LAST_HOUR = 22;
export const HOUR_PX = 38;
/** Under this a block has room for its title only. */
const TWO_LINES_PX = 44;
const MIN_BLOCK_PX = 26;

const HOURS = Array.from(
  { length: Math.ceil((LAST_HOUR - FIRST_HOUR) / 2) },
  (_, i) => FIRST_HOUR + i * 2,
);

const BODY_HEIGHT = `${(LAST_HOUR - FIRST_HOUR) * HOUR_PX}px`;

/** Minutes of the day to pixels down the grid, kept inside its hours. */
function gridY(min: number): number {
  const inside = Math.min(Math.max(min, FIRST_HOUR * 60), LAST_HOUR * 60);
  return ((inside - FIRST_HOUR * 60) / 60) * HOUR_PX;
}

interface Props {
  /** The server's date: that day is outlined, with a line for now. */
  today: string;
  days: DayAgenda[];
  /** Opens the event panel for "events/{id}". */
  onOpen: (event: string) => void;
}

export function WeekGrid(props: Props & { nowMin: number }) {
  const { days, nowMin, onOpen } = props;
  // Every day leaves the same room on top, so the hours line up across the week.
  const rows = Math.max(1, ...days.map(untimedCount));
  return (
    <div class="week-grid" style={{ "--untimed": rows, "--days": days.length }}>
      <Hours />
      {days.map((day) => (
        <DayPanel
          key={day.date}
          day={day}
          nowMin={day.date === props.today ? nowMin : null}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

function Hours() {
  return (
    <div class="week-hours" aria-hidden="true">
      <div style={{ height: BODY_HEIGHT }}>
        {HOURS.map((h) => (
          <span key={h} style={{ top: `${gridY(h * 60)}px` }}>
            {hourLabel(h)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One day; `nowMin` only on today. */
function DayPanel(props: { day: DayAgenda; nowMin: number | null; onOpen: Props["onOpen"] }) {
  const { day, nowMin, onOpen } = props;
  const inHours = nowMin !== null && nowMin >= FIRST_HOUR * 60 && nowMin <= LAST_HOUR * 60;
  return (
    <section class={`week-day${nowMin === null ? "" : " today"}`}>
      <h2>{dayLabel(day.date)}</h2>
      <Untimed day={day} onOpen={onOpen} />
      <div class="week-body" style={{ height: BODY_HEIGHT }}>
        {HOURS.map((h) => (
          <div key={h} class="week-line" style={{ top: `${gridY(h * 60)}px` }} />
        ))}
        <Blocks day={day} nowMin={nowMin ?? 0} onOpen={onOpen} />
        <Reminders day={day} />
        {inHours && <div class="week-now" style={{ top: `${gridY(nowMin)}px` }} />}
      </div>
    </section>
  );
}

function untimedCount(day: DayAgenda): number {
  return day.allDay.length + day.dated.length + day.datedDone.length;
}

/** Over the hours: all-day events, then tasks with no time, done ones last. */
function Untimed({ day, onOpen }: { day: DayAgenda; onOpen: Props["onOpen"] }) {
  return (
    <div class="week-untimed">
      {day.allDay.map((event) => (
        <div key={`a${event.event ?? event.title}`} class="ell" title={`${event.title}, all day`}>
          <EventName event={event} onOpen={onOpen}>
            <span class="week-dot" style={{ background: CATEGORY[event.category] }} />
            {event.title}
          </EventName>
        </div>
      ))}
      {day.dated.map((text) => (
        <div key={`d${text}`} class="ell" title={text}>
          {text}
        </div>
      ))}
      {day.datedDone.map((text) => (
        <div key={`x${text}`} class="ell done" title={text}>
          {text}
        </div>
      ))}
    </div>
  );
}

/** A day's events, overlapping ones side by side. Finished ones fade. */
function Blocks(props: { day: DayAgenda; nowMin: number; onOpen: Props["onOpen"] }) {
  const { events } = props.day;
  const spans = events.map((e) => {
    // One that starts after the last hour still shows, at the foot.
    const top = Math.min(gridY(e.startMin), gridY(LAST_HOUR * 60) - MIN_BLOCK_PX);
    return { start: top, end: top + Math.max(MIN_BLOCK_PX, gridY(e.endMin) - top - 3) };
  });
  const lanes = assignLanes(spans);
  return (
    <>
      {events.map((event, i) => (
        <Block
          key={`${event.start}${event.title}-${i}`}
          event={event}
          past={event.endMin <= props.nowMin}
          span={spans[i] ?? { start: 0, end: 0 }}
          place={lanes[i] ?? { lane: 0, lanes: 1 }}
          onOpen={props.onOpen}
        />
      ))}
    </>
  );
}

function Block(props: {
  event: AgendaEvent;
  past: boolean;
  span: { start: number; end: number };
  place: { lane: number; lanes: number };
  onOpen: Props["onOpen"];
}) {
  const { event, past, span, place } = props;
  const height = span.end - span.start;
  const color = CATEGORY[event.category];
  const gap = place.lane < place.lanes - 1 ? 3 : 0;
  return (
    <div
      class={`week-event${past ? " past" : ""}${event.pending ? " pending" : ""}`}
      title={[`${event.start} ${event.title}`, event.detail].filter(Boolean).join(", ")}
      style={{
        left: `${(place.lane * 100) / place.lanes}%`,
        width: `calc(${100 / place.lanes}% - ${gap}px)`,
        top: `${span.start}px`,
        height: `${height}px`,
        background: past ? alpha(color, 0.3) : color,
      }}
    >
      <EventName event={event} onOpen={props.onOpen}>
        <span class="ell">{event.title}</span>
        {event.detail && height >= TWO_LINES_PX && (
          <span class="ell week-event-detail">{event.detail}</span>
        )}
      </EventName>
    </div>
  );
}

function Reminders({ day }: { day: DayAgenda }) {
  return (
    <>
      {day.reminders.map((r) => (
        <div
          key={r.id}
          class={`week-reminder${r.done ? " done" : ""}`}
          title={`${r.time} ${r.text}`}
          style={{ top: `${gridY(r.minutes)}px` }}
        >
          <span class="ell">{r.text}</span>
        </div>
      ))}
    </>
  );
}
