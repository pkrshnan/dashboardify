import { LOW_BATTERY_PCT } from "../../src/health/battery";
import { lag, shortDuration } from "../../src/health/sync";
import type { BatteryView, HealthSyncView, MetricTrend } from "../../src/home/types";
import { chartDates, chartShape, type Range, usualText, WIDTH } from "../lib/chart";
import { nowIn } from "../lib/clock";
import { HEALTH, STATUS, toneColor } from "../lib/colors";
import { dayMonth } from "../lib/format";
import { Big, Panel } from "./panel";

export const RANGES: { value: Range; label: string }[] = [
  { value: "2w", label: "2W" },
  { value: "1m", label: "1M" },
  { value: "3m", label: "3M" },
  { value: "1y", label: "1Y" },
];

export function StrapStatus({ sync, timeZone }: { sync: HealthSyncView; timeZone: string }) {
  return (
    <p class="strap-status">
      <Synced sync={sync} timeZone={timeZone} />
      {sync.battery && <Battery battery={sync.battery} timeZone={timeZone} />}
    </p>
  );
}

function Synced({ sync, timeZone }: { sync: HealthSyncView; timeZone: string }) {
  const latest = new Date(sync.latestSample);
  const behind = lag(latest.getTime(), Date.now());
  const at = nowIn(timeZone, latest);
  const when = at.date === nowIn(timeZone).date ? at.time : `${dayMonth(at.date)} ${at.time}`;
  const uploaded = nowIn(timeZone, new Date(sync.upload));
  return (
    <span
      class="synced"
      title={`Uploaded ${uploaded.date} ${uploaded.time}`}
      style={behind === null ? undefined : { color: STATUS.warn }}
    >
      {behind === null ? `Synced ${when}` : `Synced ${shortDuration(behind)} ago`}
    </span>
  );
}

function Battery({ battery, timeZone }: { battery: BatteryView; timeZone: string }) {
  const percent = Math.round(battery.percent);
  const low = !battery.charging && battery.percent <= LOW_BATTERY_PCT;
  const at = nowIn(timeZone, new Date(battery.at));
  return (
    <span
      class="battery"
      title={`Battery reported ${at.date} ${at.time}`}
      style={low ? { color: STATUS.warn } : undefined}
    >
      {battery.charging ? `Strap ${percent}% ⚡` : `Strap ${percent}%`}
    </span>
  );
}

export function TrendPanel(props: {
  metric: MetricTrend;
  range: Range;
  today: string;
  title?: string;
  span?: 1 | 2;
}) {
  const { metric } = props;
  return (
    <Panel title={props.title ?? metric.name} span={props.span} class="trend" sub>
      <Big value={valueText(metric)}>
        {usualText(metric) && <span>usual {usualText(metric)}</span>}
        {metric.delta && <span style={{ color: toneColor(metric.tone) }}>{metric.delta}</span>}
        {metric.partial && <span>{yesterdayText(metric)}</span>}
      </Big>
      <TrendChart metric={metric} range={props.range} today={props.today} />
    </Panel>
  );
}

export function valueText(metric: MetricTrend): string {
  if (!metric.value) {
    return "–";
  }
  return `${metric.value}${/^[%/]/.test(metric.unit) ? "" : " "}${metric.unit}`.trim();
}

function yesterdayText(metric: MetricTrend): string {
  return `${metric.yesterdayValue ?? "–"} yesterday`;
}

function trendColor(metric: MetricTrend): string {
  return metric.key === "recovery" ? "var(--accent)" : HEALTH[metric.group];
}

export function TrendChart(props: { metric: MetricTrend; range: Range; today: string }) {
  const { metric, range } = props;
  const shape = chartShape(metric, range);
  return (
    <figure class="trend-chart" style={{ "--trend": trendColor(metric) }}>
      <svg
        viewBox={`0 0 ${WIDTH} 100`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${metric.name} over the selected range, with your usual range shaded`}
      >
        {shape.band && (
          <rect class="trend-band" y={shape.band.y} width={WIDTH} height={shape.band.height} />
        )}
        <path class="trend-area" d={shape.area} />
        <path class="trend-line" d={shape.line} />
        <path class="trend-latest" d={shape.latest} />
      </svg>
      <figcaption>
        {chartDates(metric.lastDate, range, props.today).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </figcaption>
    </figure>
  );
}
