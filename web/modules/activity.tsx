import { Activity } from "../components/activity";
import { type Range, rangeShowing } from "../lib/activity";
import { setQuery } from "../lib/use-route";
import { useApp } from "./context";
import type { Module, PageProps } from "./types";

export const activity: Module = {
  id: "activity",
  title: "Activity",
  about: "Workouts, walks and steps",
  path: "/activity",
  key: "a",
  nav: { group: 3, phone: "more" },
  needsHome: true,
  view: ActivityPage,
};

function ActivityPage({ route, home }: PageProps) {
  const { token, onUnauthorized } = useApp();
  if (!home) {
    return null;
  }
  const day = shownDay(route.query.day, home.view.date);
  const range =
    route.query.range || !day
      ? activityRange(route.query.range)
      : rangeShowing(day, home.view.date);
  return (
    <Activity
      token={token}
      timeZone={home.view.timeZone}
      today={home.view.date}
      metrics={home.view.health}
      day={day}
      range={range}
      onRange={(range) => setQuery({ range: range === "week" ? "" : range })}
      onUnauthorized={onUnauthorized}
    />
  );
}

export function activityRange(value: string | undefined): Range {
  return value === "month" || value === "3m" ? value : "week";
}

export function shownDay(value: string | undefined, today: string): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today ? value : undefined;
}
