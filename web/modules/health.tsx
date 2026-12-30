// The Health page (docs/scenery.md): recovery and strain, sleep with the night's stages, heart,
// vitals, then the day by the minute (web/components/day-trace.tsx), each group under its heading.
// The day is the address's `?night=`, today without it; the range is `?range=`. Everything is as of
// that day, so stepping back reads as if that day were today.

import { useEffect, useState } from "preact/hooks";
import type { MetricTrend } from "../../src/home/types";
import { fetchHome, type Token, Unauthorized } from "../api";
import { DayTrace } from "../components/day-trace";
import { RANGES, StrapStatus, TrendPanel } from "../components/health";
import { Night, NightSummary, useNight } from "../components/night";
import { PageHead } from "../components/page-head";
import { Group } from "../components/panel";
import { Segmented } from "../components/segmented";
import { type Range, rangeLabel } from "../lib/chart";
import { addDays, shortDate } from "../lib/format";
import { nightDate } from "../lib/night";
import { healthDetail, healthWords } from "../lib/page-words";
import { setQuery } from "../lib/use-route";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

export const health: Module = {
  id: "health",
  title: "Health",
  path: "/health",
  key: "h",
  nav: { group: 3, phone: "tab" },
  needsHome: true,
  view: HealthPage,
};

function HealthPage({ route, home }: PageProps) {
  // The shell shows a module with needsHome only once the home view is loaded.
  return home ? <HealthPanels home={home} query={route.query} /> : null;
}

function HealthPanels({ home, query }: { home: LoadedHome; query: Record<string, string> }) {
  const { token, isPhone, onUnauthorized } = useApp();
  const { view } = home;
  const range = healthRange(query.range);
  const date = nightDate(query.night, view.date);
  const metrics = useTrendsAsOf(token, date, view.health, view.date, onUnauthorized);
  const night = useNight(token, date, onUnauthorized);
  const shared = { range, today: view.date };
  const trend = (key: string, span?: 2) => {
    const metric = metrics.find((m) => m.key === key);
    return metric && <TrendPanel {...shared} metric={metric} span={span} />;
  };
  return (
    <main class="page health-page">
      <PageHead name="Health" title={healthWords(metrics)} detail={healthDetail(metrics)}>
        <DayStep date={date} today={view.date} />
        <Segmented
          label="Trend range"
          segments={RANGES}
          value={range}
          onChange={(r) => setQuery({ range: r === "1m" ? "" : r })}
        />
        <div class="health-status">
          <p>{rangeLabel(date, range)}</p>
          {view.healthSync && <StrapStatus sync={view.healthSync} timeZone={view.timeZone} />}
        </div>
      </PageHead>
      <Group title="Recovery and strain">
        {trend("recovery", 2)}
        {trend("strain")}
      </Group>
      <Group title="Sleep">
        <NightSummary night={night} title={date === view.date ? "Last night" : "That night"} />
        <Night night={night} date={date} timeZone={view.timeZone} />
        <div class="span-3 panel-row">
          {trend("sleepScore")}
          {trend("asleep")}
          {trend("deep")}
          {trend("rem")}
        </div>
      </Group>
      <Group title="Heart">
        {trend("hrv")}
        {trend("restingHr")}
        {trend("vo2max")}
      </Group>
      <Group title="Vitals" class="panel-row">
        {metrics
          .filter((m) => m.group === "vitals")
          .map((m) => (
            <TrendPanel key={m.key} {...shared} metric={m} />
          ))}
      </Group>
      <Group title="Through the day" class="panel">
        <DayTrace
          token={token}
          date={date}
          timeZone={view.timeZone}
          isPhone={isPhone}
          onUnauthorized={onUnauthorized}
        />
      </Group>
    </main>
  );
}

/**
 * The day the page shows, Today or "Sun 15 Nov": the night that ended that morning, the day
 * since, and every row as of it. Steps replace the history entry, so Back leaves the page.
 */
function DayStep(props: { date: string; today: string }) {
  const { date, today } = props;
  return (
    <div class="day-step">
      <button
        type="button"
        class="link-button"
        aria-label="Day before"
        onClick={() => setQuery({ night: addDays(date, -1) })}
      >
        <Chevron d="M12.5 5l-5 5 5 5" />
      </button>
      <span>{date === today ? "Today" : shortDate(date)}</span>
      <button
        type="button"
        class="link-button"
        aria-label="Day after"
        disabled={date >= today}
        onClick={() => setQuery({ night: addDays(date, 1) === today ? "" : addDays(date, 1) })}
      >
        <Chevron d="M7.5 5l5 5-5 5" />
      </button>
    </div>
  );
}

function Chevron(props: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d={props.d} />
    </svg>
  );
}

/** `?range=`; a month when it is missing or unknown, as on home. */
export function healthRange(value: string | undefined): Range {
  return RANGES.some((r) => r.value === value) ? (value as Range) : "1m";
}

/**
 * The trends ending on `day`. Today's come with the home view; a past day's are fetched, and the
 * rows keep the last ones they had until they arrive, so stepping doesn't blank the page.
 */
function useTrendsAsOf(
  token: Token,
  day: string,
  todays: MetricTrend[],
  today: string,
  onUnauthorized: (setup: boolean) => void,
): MetricTrend[] {
  const [past, setPast] = useState<MetricTrend[] | null>(null);
  useEffect(() => {
    if (day === today) {
      return;
    }
    let live = true;
    fetchHome(token, day).then(
      (view) => live && setPast(view.health),
      (err) => {
        if (err instanceof Unauthorized) {
          onUnauthorized(err.setup);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [token, day, today, onUnauthorized]);
  if (day === today) {
    return todays;
  }
  return past ?? todays;
}
