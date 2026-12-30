// The top of the Activity page (docs/scenery.md): today's strain and steps beside the six days
// before them, and this week's zone 2 minutes against the 150 a week that health advice asks for.

import type { MetricTrend } from "../../src/home/types";
import { addDays, monday } from "../lib/activity";
import { usualText } from "../lib/chart";
import { weekday } from "../lib/format";
import { valueText } from "./health";
import { Big, Panel } from "./panel";

const ZONE2_GOAL = 150;

export function TodayPanels({ metrics, today }: { metrics: MetricTrend[]; today: string }) {
  const metric = (key: string) => metrics.find((m) => m.key === key);
  const strain = metric("strain");
  const steps = metric("steps");
  const zone2 = metric("zone2");
  return (
    <>
      {strain && <WeekBars title="Strain today" metric={strain} color="var(--accent)" />}
      {steps && <WeekBars title="Steps today" metric={steps} color="#8FDCC3" />}
      {zone2 && <Zone2 metric={zone2} today={today} />}
    </>
  );
}

/** A number and its last seven days as bars, today's the brightest. */
function WeekBars(props: { title: string; metric: MetricTrend; color: string }) {
  const { metric } = props;
  const values = metric.values.slice(-7);
  const top = Math.max(1, ...values.map((v) => v ?? 0));
  const usual = usualText(metric);
  return (
    <Panel title={props.title}>
      <Big value={valueText(metric)}>{usual && `usual ${usual} by night`}</Big>
      <div class="day-bars" style={{ "--bar": props.color }}>
        {values.map((value, i) => {
          const date = addDays(metric.lastDate, i - values.length + 1);
          return (
            <div key={date} class={i === values.length - 1 ? "today" : undefined}>
              <div class="day-bar-room">
                <span style={{ height: `${((value ?? 0) / top) * 100}%` }} />
              </div>
              {weekday(date).charAt(0)}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function Zone2({ metric, today }: { metric: MetricTrend; today: string }) {
  const start = monday(today);
  const minutes = Math.round(
    metric.values
      .map((value, i) => ({ value, date: addDays(metric.lastDate, i - metric.values.length + 1) }))
      .filter((d) => d.date >= start)
      .reduce((sum, d) => sum + (d.value ?? 0), 0),
  );
  const left = ZONE2_GOAL - minutes;
  return (
    <Panel title="Zone 2 this week">
      <Big value={`${minutes} min`}>of {ZONE2_GOAL}</Big>
      <div class="goal-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (minutes / ZONE2_GOAL) * 100)}%` }} />
      </div>
      <p>{left > 0 ? `${left} minutes to go by Sunday.` : "That's the week's worth done."}</p>
    </Panel>
  );
}
