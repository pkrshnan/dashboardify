// The night view: a night's sleep stages as a hypnogram, from GET /v1/days/{date}/night. It heads
// the Health page's sleep group. Stages are estimated from
// the strap, so the view says so, and marks nights that look unusual.

import { useEffect, useState } from "preact/hooks";
import { fetchNight, type NightView, type Token, Unauthorized } from "../api";
import { duration } from "../lib/activity";
import { nowIn } from "../lib/clock";
import { addDays, dateSpan } from "../lib/format";
import { hourTicks, LANE_NAMES, LANES, STAGE_COLORS, stageTotals } from "../lib/night";
import { Big, Panel } from "./panel";

/** The night that ended on `date`: undefined while it loads, null when there is none. */
export function useNight(
  token: Token,
  date: string,
  onUnauthorized: (setup: boolean) => void,
): NightView | null | undefined {
  const [loaded, setLoaded] = useState<{ date: string; night: NightView | null } | null>(null);
  useEffect(() => {
    let live = true;
    fetchNight(token, date).then(
      (night) => live && setLoaded({ date, night }),
      (err) => {
        if (err instanceof Unauthorized) {
          onUnauthorized(err.setup);
        }
        // A day without a night is a 404; any other failure reads the same here.
        if (live) {
          setLoaded({ date, night: null });
        }
      },
    );
    return () => {
      live = false;
    };
  }, [token, date, onUnauthorized]);
  return loaded?.date === date ? loaded.night : undefined;
}

type Loading = NightView | null | undefined;

/** Time asleep, the score, and how it split between stages. */
export function NightSummary({ night, title }: { night: Loading; title: string }) {
  if (!night) {
    return (
      <Panel title={title} sub>
        <p class="muted">{night === null ? "No night recorded." : "Loading…"}</p>
      </Panel>
    );
  }
  const stages = [
    { stage: "deep" as const, minutes: night.deepMin },
    { stage: "rem" as const, minutes: night.remMin },
    { stage: "light" as const, minutes: night.lightMin },
  ].filter((s) => s.minutes !== null);
  return (
    <Panel title={title} sub>
      <Big value={duration(night.asleepMin)}>sleep score {Math.round(night.sleepScore)}</Big>
      <div class="stage-bar" aria-hidden="true">
        {stages.map(({ stage, minutes }) => (
          <span key={stage} style={{ flexGrow: minutes ?? 0, background: STAGE_COLORS[stage] }} />
        ))}
      </div>
      <dl class="stage-list">
        {stages.map(({ stage, minutes }) => (
          <div key={stage}>
            <dt>
              <span style={{ background: STAGE_COLORS[stage] }} />
              {LANE_NAMES[stage]}
            </dt>
            <dd>{duration(minutes ?? 0)}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** The night's stages as they came, from bed to waking. */
export function Night(props: { night: Loading; date: string; timeZone: string }) {
  const { night, date, timeZone } = props;
  const clock = (ms: number) => nowIn(timeZone, new Date(ms)).time;
  return (
    <Panel title={`Night, ${dateSpan(addDays(date, -1), date)}`} span={2} class="night" sub>
      {night === undefined && <p class="muted">Loading…</p>}
      {night === null && <p class="muted">No night recorded.</p>}
      {night && <NightBody night={night} clock={clock} timeZone={timeZone} />}
    </Panel>
  );
}

function NightBody(props: { night: NightView; clock: (ms: number) => string; timeZone: string }) {
  const { night, clock } = props;
  const totals = stageTotals(night);
  return (
    <>
      <p class="night-times">
        {clock(night.onset)}–{clock(night.wake)}
        <span class="muted">
          {" "}
          · {duration(night.asleepMin)} asleep · score {Math.round(night.sleepScore)}
        </span>
      </p>
      {night.stages.length > 0 && totals ? (
        <>
          <Hypnogram night={night} clock={clock} timeZone={props.timeZone} />
          <p class="night-totals">{totals}</p>
          <p class="night-note muted">
            Estimated
            {night.stagesPlausible === false && (
              <span title="These stages look unlike your usual nights"> · unusual night</span>
            )}
          </p>
        </>
      ) : (
        <p class="muted">No stages for this night.</p>
      )}
    </>
  );
}

const W = 600;
const LANE_H = 30;
const H = LANES.length * LANE_H;

/**
 * Each stage run as a bar in its lane, joined by faint steps. The SVG stretches to the page's
 * width, so the lane names and hours are HTML and stay readable on a phone.
 */
function Hypnogram(props: { night: NightView; clock: (ms: number) => string; timeZone: string }) {
  const { night, clock } = props;
  const start = night.bed;
  const span = Math.max(1, night.wake - start);
  const x = (ms: number) => ((ms - start) / span) * W;
  const lane = (stage: NightView["stages"][number]["stage"]) => LANES.indexOf(stage) * LANE_H;
  const ticks = hourTicks(start, night.wake, props.timeZone);
  return (
    <figure class="hypnogram">
      <div class="hyp-lanes muted" aria-hidden>
        {LANES.map((s) => (
          <span key={s}>{LANE_NAMES[s]}</span>
        ))}
      </div>
      <div class="hyp-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Sleep stages from ${clock(night.bed)} to ${clock(night.wake)}`}
        >
          {ticks.map((t) => (
            <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H} class="hyp-grid" />
          ))}
          <Steps night={night} x={x} lane={lane} />
          {night.stages.map((r) => (
            <rect
              key={r.start}
              x={x(r.start)}
              y={lane(r.stage) + 4}
              width={Math.max(1, x(r.end) - x(r.start))}
              height={LANE_H - 8}
              fill={STAGE_COLORS[r.stage]}
            />
          ))}
        </svg>
        <div class="hyp-hours muted" aria-hidden>
          {ticks.map((t) => (
            <span key={t} style={{ left: `${(x(t) / W) * 100}%` }}>
              {clock(t).slice(0, 2)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

/** A faint line from each run to the next, so the night reads as one path through the lanes. */
function Steps(props: {
  night: NightView;
  x: (ms: number) => number;
  lane: (stage: NightView["stages"][number]["stage"]) => number;
}) {
  const { stages } = props.night;
  return stages.slice(1).map((r, i) => {
    const before = stages[i];
    if (!before || before.stage === r.stage) {
      return null;
    }
    const at = props.x(r.start);
    return (
      <line
        key={r.start}
        x1={at}
        x2={at}
        y1={props.lane(before.stage) + LANE_H / 2}
        y2={props.lane(r.stage) + LANE_H / 2}
        class="hyp-step"
      />
    );
  });
}
