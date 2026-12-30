// The calendar, at `#/week`: the week as blocks on desktop; on the phone one day, `?day=`, with
// buttons for the day before and after. Reached from Today, so it has no nav entry of its own and
// Today stays lit.

import type { DayAgenda } from "../../src/home/types";
import { useEventPanel } from "../components/event-open";
import { PageHead } from "../components/page-head";
import { WeekGrid } from "../components/week";
import { longDate } from "../lib/format";
import { dayWords, weekWords } from "../lib/page-words";
import { setQuery } from "../lib/use-route";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

export const week: Module = {
  id: "week",
  title: "Week",
  path: "/week",
  key: "k",
  under: "today",
  needsHome: true,
  view: WeekPage,
};

function WeekPage({ route, home }: PageProps) {
  // The shell shows a module with needsHome only once the home view is loaded.
  return home ? <Calendar home={home} query={route.query} /> : null;
}

function Calendar({ home, query }: { home: LoadedHome; query: Record<string, string> }) {
  const { token, isPhone } = useApp();
  const { days, date, timeZone } = home.view;
  const [panel, open] = useEventPanel(token, timeZone, home.load, query.event);
  const at = Math.max(
    0,
    days.findIndex((d) => d.date === query.day),
  );
  const shown = isPhone ? days.slice(at, at + 1) : days;
  return (
    <main class="page">
      {isPhone ? <DayHead days={days} at={at} /> : <PageHead name="Week" title={weekWords(days)} />}
      <WeekGrid days={shown} today={date} nowMin={home.now.minutes} onOpen={open} />
      {panel}
    </main>
  );
}

/** The phone's: the day, what's on it, and the way to the next. */
function DayHead({ days, at }: { days: DayAgenda[]; at: number }) {
  const day = days[at];
  const go = (to: number) => setQuery({ day: days[to]?.date ?? "" });
  return (
    <PageHead
      name={at === 0 ? "Today" : ""}
      title={day ? longDate(day.date) : ""}
      detail={day && dayWords(day)}
    >
      <button type="button" class="pill-button" disabled={at === 0} onClick={() => go(at - 1)}>
        ‹ Back
      </button>
      <button
        type="button"
        class="pill-button"
        disabled={at === days.length - 1}
        onClick={() => go(at + 1)}
      >
        Next day ›
      </button>
    </PageHead>
  );
}
