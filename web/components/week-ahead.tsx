// What's coming, at the foot of Today: the week as calendar blocks on desktop; on the phone, where
// seven days don't fit, tomorrow's list and the way to the day after.

import type { DayAgenda } from "../../src/home/types";
import { CATEGORY } from "../lib/colors";
import { href } from "../lib/router";
import { EventName } from "./event-open";
import { Panel } from "./panel";
import { WeekGrid } from "./week";

interface Props {
  days: DayAgenda[];
  nowMin: number;
  onOpen: (event: string) => void;
}

export function WeekAhead({ days, nowMin, onOpen }: Props) {
  return (
    <section class="week-ahead" aria-label="This week">
      <h2 class="group-title">This week</h2>
      <WeekGrid days={days} today={days[0]?.date ?? ""} nowMin={nowMin} onOpen={onOpen} />
    </section>
  );
}

export function Tomorrow({ day, onOpen }: { day: DayAgenda; onOpen: Props["onOpen"] }) {
  const events = [...day.allDay, ...day.events];
  const reminders = [...day.reminders, ...day.dated.map((text) => ({ text, time: "" }))];
  return (
    <Panel
      title="Tomorrow"
      class="today-list"
      aside={
        <a class="panel-link" href={href("/week", { day: day.date })}>
          See the day
        </a>
      }
    >
      {events.length + reminders.length === 0 && <p class="muted">Nothing planned.</p>}
      {events.map((event, i) => (
        <div key={`${event.start}${event.title}-${i}`} class="tick-row">
          <span class="tomorrow-mark" style={{ background: CATEGORY[event.category] }} />
          <EventName event={event} onOpen={onOpen}>
            {event.title}
          </EventName>
          <span class="tick-note">{event.start || "all day"}</span>
        </div>
      ))}
      {reminders.map((r, i) => (
        <div key={`${r.time}${r.text}-${i}`} class="tick-row">
          <span class="tomorrow-mark reminder" />
          <span class="ell">{r.text}</span>
          <span class="tick-note">{r.time}</span>
        </div>
      ))}
    </Panel>
  );
}
