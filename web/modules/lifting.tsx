// Lifting, at `#/lifting/<exercise>`: each exercise's history from the daily notes' Workouts
// (docs/lifting.md). Desktop shows the exercises, grouped by the day last done, beside the open
// one; the phone shows the list at `#/lifting` and one exercise at `#/lifting/<exercise>`.

import { useCallback, useEffect, useState } from "preact/hooks";
import {
  type ExerciseView,
  fetchExercise,
  fetchExercises,
  type SessionView,
  setRepRange,
  Unauthorized,
} from "../api";
import { PageHead } from "../components/page-head";
import { Big, Panel } from "../components/panel";
import { type Segment, Segmented } from "../components/segmented";
import { WorkoutLog } from "../components/workout-log";
import {
  byLastDay,
  type ChartRange,
  dayMonth,
  estimateChart,
  inRange,
  matching,
  nextTarget,
  PLOT,
  progressLabel,
  type RepsChart,
  repsChart,
  restLabel,
  runTexts,
  setLines,
  type WeightChart,
  weightChart,
  workingText,
} from "../lib/lifting";
import { liftingWords } from "../lib/page-words";
import { href } from "../lib/router";
import { setQuery } from "../lib/use-route";
import { useApp } from "./context";
import type { Module, PageProps } from "./types";

export const lifting: Module = {
  id: "lifting",
  title: "Lifting",
  about: "Log a workout, see your progress",
  path: "/lifting/:exercise?",
  key: "w",
  nav: { group: 3, phone: "more" },
  needsHome: true,
  view: LiftingPage,
};

const RANGES: Segment<ChartRange>[] = [
  { value: "3m", label: "3M" },
  { value: "1y", label: "1Y" },
  { value: "all", label: "All" },
];

function LiftingPage({ params, route, home }: PageProps) {
  const { isPhone } = useApp();
  const all = useExercises();
  if (!home) {
    return null;
  }
  if (params.exercise === "log") {
    return <WorkoutLog date={home.view.date} />;
  }
  const slug = params.exercise ?? (isPhone ? undefined : all?.[0]?.slug);
  const range = chartRange(route.query.range);
  const screen = slug && (
    <ExerciseScreen key={slug} slug={slug} range={range} today={home.view.date} back={isPhone} />
  );
  const open = all?.find((e) => e.slug === slug) ?? null;
  return (
    <main class={isPhone ? "page lifting-page phone" : "page lifting-page"}>
      <PageHead name="Lifting" title={liftingWords(open)}>
        <a class="main-button" href={href("/lifting/log")}>
          Log a workout
        </a>
      </PageHead>
      <div class="panels">
        {!(isPhone && screen) && <ExerciseIndex all={all} current={slug} />}
        {screen}
      </div>
    </main>
  );
}

/** `?range=`; three months when it is missing or unknown. */
export function chartRange(value: string | undefined): ChartRange {
  return value === "1y" || value === "all" ? value : "3m";
}

function useExercises(): ExerciseView[] | null {
  const { token, onUnauthorized } = useApp();
  const [all, setAll] = useState<ExerciseView[] | null>(null);
  useEffect(() => {
    fetchExercises(token)
      .then(setAll)
      .catch((error) => {
        if (error instanceof Unauthorized) {
          onUnauthorized(error.setup);
        }
      });
  }, [token, onUnauthorized]);
  return all;
}

function ExerciseIndex({ all, current }: { all: ExerciseView[] | null; current?: string }) {
  const [query, setQueryText] = useState("");
  const groups = byLastDay(matching(all ?? [], query));
  return (
    <Panel title="Exercises, last weight" class="lift-list">
      <nav aria-label="Exercises">
        {all?.length === 0 && <p class="muted">Nothing logged yet.</p>}
        {groups.map((group) => (
          <section key={group.date}>
            <h3 class="lift-group">{group.label}</h3>
            {group.exercises.map((e) => (
              <ExerciseRow key={e.slug} exercise={e} current={e.slug === current} />
            ))}
          </section>
        ))}
      </nav>
      <input
        class="list-input"
        type="search"
        aria-label="Find an exercise"
        placeholder="Find an exercise"
        value={query}
        onInput={(e) => setQueryText((e.currentTarget as HTMLInputElement).value)}
      />
    </Panel>
  );
}

function ExerciseRow({ exercise, current }: { exercise: ExerciseView; current: boolean }) {
  const top = exercise.sessions[0]?.topWeight ?? null;
  return (
    <a
      class="lift-link"
      href={href(`/lifting/${exercise.slug}`)}
      aria-current={current ? "page" : undefined}
    >
      <span class="ell">{exercise.title}</span>
      <span class="line-value">{top === null ? "bodyweight" : `${top} ${exercise.unit}`}</span>
    </a>
  );
}

function ExerciseScreen(props: { slug: string; range: ChartRange; today: string; back: boolean }) {
  const { token, onUnauthorized } = useApp();
  const [exercise, setExercise] = useState<ExerciseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setExercise(await fetchExercise(token, props.slug));
    } catch (err) {
      if (err instanceof Unauthorized) {
        onUnauthorized(err.setup);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }, [token, props.slug, onUnauthorized]);
  useEffect(() => {
    load();
  }, [load]);
  if (!exercise) {
    return <div class="span-2">{error && <p class="muted">{error}</p>}</div>;
  }
  return (
    <div class="span-2 lift-panels">
      <Panel
        title={exercise.title}
        aside={
          props.back && (
            <a class="panel-link" href={href("/lifting")}>
              ‹ Lifting
            </a>
          )
        }
      >
        <div class="lift-now">
          <NextTime exercise={exercise} onChanged={setExercise} />
          <LastSession exercise={exercise} today={props.today} />
        </div>
        <Estimate exercise={exercise} range={props.range} today={props.today} />
      </Panel>
      <Progress exercise={exercise} range={props.range} today={props.today} />
      <Panel title="Records">
        <Records exercise={exercise} />
      </Panel>
      <Panel title={sessionsTitle(exercise.sessions)}>
        <History exercise={exercise} />
        {exercise.path && <p class="lift-note muted">{exercise.path}</p>}
      </Panel>
    </div>
  );
}

/** "13 sessions since 5 Oct" */
function sessionsTitle(sessions: SessionView[]): string {
  const first = sessions.at(-1);
  const count = `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`;
  return first && sessions.length > 1 ? `${count} since ${dayMonth(first.date)}` : count;
}

/** The weight and reps to try, why, and the rep range they come from. */
function NextTime(props: { exercise: ExerciseView; onChanged: (e: ExerciseView) => void }) {
  const { exercise } = props;
  const [editing, setEditing] = useState(false);
  const target = nextTarget(exercise);
  if (!target) {
    return null;
  }
  const { low, high, step } = exercise.range;
  return (
    <div>
      <h3 class="lift-label">Next time</h3>
      <Big value={target.value}>{target.note}</Big>
      <p>{target.why}</p>
      {editing ? (
        <RangeForm
          exercise={exercise}
          onDone={(changed) => {
            setEditing(false);
            if (changed) {
              props.onChanged(changed);
            }
          }}
        />
      ) : (
        <button type="button" class="lift-range" onClick={() => setEditing(true)}>
          {low}–{high} reps · +{step} {exercise.unit}
        </button>
      )}
    </div>
  );
}

/** Low, high and step; Return or Save writes them to the exercise's note. */
function RangeForm(props: { exercise: ExerciseView; onDone: (e: ExerciseView | null) => void }) {
  const { token } = useApp();
  const [error, setError] = useState<string | null>(null);
  const { low, high, step } = props.exercise.range;
  const submit = async (event: Event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const value = (name: string) =>
      Number((form.elements.namedItem(name) as HTMLInputElement | null)?.value);
    try {
      const range = { low: value("low"), high: value("high"), step: value("step") };
      props.onDone(await setRepRange(token, props.exercise.slug, range));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <form class="lift-range-form" onSubmit={submit}>
      <label>
        Reps{" "}
        <input
          name="low"
          aria-label="Fewest reps"
          type="number"
          min="1"
          defaultValue={String(low)}
        />
      </label>
      <label>
        to{" "}
        <input
          name="high"
          aria-label="Most reps"
          type="number"
          min="1"
          defaultValue={String(high)}
        />
      </label>
      <label>
        +
        <input
          name="step"
          aria-label="Weight step"
          type="number"
          min="0.5"
          step="0.5"
          defaultValue={String(step)}
        />{" "}
        {props.exercise.unit}
      </label>
      <button type="submit" class="lift-form-button">
        Save
      </button>
      <button type="button" class="lift-form-button" onClick={() => props.onDone(null)}>
        Cancel
      </button>
      {error && <span class="muted">{error}</span>}
    </form>
  );
}

/** The last session set by set, with how it went; "Today" once today's is logged. */
function LastSession({ exercise, today }: { exercise: ExerciseView; today: string }) {
  const session = exercise.sessions[0];
  if (!session) {
    return null;
  }
  const progress = progressLabel(session.progress);
  const facts = [
    session.restSeconds === null ? null : `rest ${restLabel(session.restSeconds)}`,
    session.peakHr === null ? null : `peak ${session.peakHr} bpm`,
  ].filter((f): f is string => f !== null);
  return (
    <div>
      <h3 class="lift-label">
        {session.date === today ? "Today" : `Last time, ${dayMonth(session.date)}`}
        {progress && (
          <span class={progress.startsWith("↑") ? "lift-up" : undefined}>{progress}</span>
        )}
      </h3>
      {setLines(session.sets, exercise.unit).map((line) => (
        <div key={line.name} class={`line-row${line.warmUp ? " muted" : ""}`}>
          <span>{line.name}</span>
          <span class="line-value">{line.text}</span>
        </div>
      ))}
      <p class="lift-facts">
        {facts.join(" · ")}
        {session.peakHr !== null && (
          <a class="panel-link" href={href("/activity", { day: session.date })}>
            HR on Activity
          </a>
        )}
      </p>
    </div>
  );
}

/** The estimated one-rep max as one wide area. */
function Estimate(props: { exercise: ExerciseView; range: ChartRange; today: string }) {
  const chart = estimateChart(inRange(props.exercise.sessions, props.range, props.today));
  if (!chart) {
    return null;
  }
  return (
    <figure class="trend-chart lift-estimate" style={{ "--trend": "var(--accent)" }}>
      <h3 class="lift-label">Estimated one-rep max, {props.exercise.unit}</h3>
      <svg
        viewBox="0 0 600 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Estimated one-rep max, from ${chart.first} to ${chart.last}`}
      >
        <path class="trend-area" d={chart.area} />
        <path class="trend-line" d={chart.line} />
        <path class="trend-latest" d={chart.latest} />
      </svg>
      <figcaption>
        {chart.labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </figcaption>
    </figure>
  );
}

function Progress(props: { exercise: ExerciseView; range: ChartRange; today: string }) {
  const shown = inRange(props.exercise.sessions, props.range, props.today);
  const weight = weightChart(shown);
  const reps = repsChart(shown, props.exercise.unit);
  return (
    <Panel
      title="Progress"
      aside={
        <Segmented
          label="Range"
          segments={RANGES}
          value={props.range}
          onChange={(range) => setQuery({ range: range === "3m" ? "" : range })}
        />
      }
    >
      <div class="lift-charts">
        {weight && <WeightFigure chart={weight} />}
        {reps && <RepsFigure chart={reps} />}
      </div>
    </Panel>
  );
}

function WeightFigure({ chart: weight }: { chart: WeightChart }) {
  return (
    <figure>
      <figcaption>
        Weight <span class="lift-key top">— top set</span>
        <span class="lift-key est">— est. 1RM</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
        role="img"
        aria-label="Top weight and estimated one-rep max over time"
      >
        {weight.ticks.map((t) => (
          <g key={t.label}>
            <path class="lift-grid" d={`M${PLOT.left} ${t.y}H${PLOT.width}`} />
            <text class="lift-axis" x="0" y={t.y + 4}>
              {t.label}
            </text>
          </g>
        ))}
        <polyline class="lift-est" points={weight.estimate} />
        <path class="lift-step" d={weight.steps} />
        {weight.dots.map((d) => (
          <circle
            key={`${d.x}`}
            class={d.heaviest ? "lift-dot heaviest" : "lift-dot"}
            cx={d.x}
            cy={d.y}
            r={d.heaviest ? 5 : 3.5}
          />
        ))}
        {weight.months.map((m) => (
          <text key={m.label + m.x} class="lift-axis" x={m.x} y={PLOT.height - 4}>
            {m.label}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function RepsFigure({ chart: reps }: { chart: RepsChart }) {
  return (
    <figure>
      <figcaption>Reps at top weight</figcaption>
      <svg
        viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
        role="img"
        aria-label="Reps at the top weight per session, grouped by weight"
      >
        {reps.bars.map((b) => (
          <rect
            key={`${b.x}`}
            class={`lift-bar shade-${b.shade}`}
            x={b.x - b.width / 2}
            y={b.y}
            width={b.width}
            height={b.height}
            rx="3"
          />
        ))}
        {reps.dividers.map((x) => (
          <path key={x} class="lift-divider" d={`M${x} 20V${PLOT.height - PLOT.bottom}`} />
        ))}
        {reps.groups.map((g) => (
          <text key={g.label + g.x} class="lift-axis" x={g.x} y="12" text-anchor="middle">
            {g.label}
          </text>
        ))}
        {reps.months.map((m) => (
          <text key={m.label + m.x} class="lift-axis" x={m.x} y={PLOT.height - 4}>
            {m.label}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function Records({ exercise }: { exercise: ExerciseView }) {
  const { heaviest, est1rm, atTop } = exercise.records;
  const top = exercise.sessions[0]?.topWeight ?? null;
  const unit = exercise.unit;
  // Reps only: the weight is in the label.
  const atTopSets = atTop?.reps.map((reps) => ({ weight: null, reps, warmUp: false })) ?? [];
  return (
    <dl class="lift-records">
      {heaviest && (
        <div>
          <dt>Heaviest</dt>
          <dd>
            {heaviest.value} {unit} <span class="muted">{dayMonth(heaviest.date)}</span>
          </dd>
        </div>
      )}
      {est1rm && (
        <div>
          <dt>Best est. 1RM</dt>
          <dd>
            {Math.round(est1rm.value)} {unit} <span class="muted">{dayMonth(est1rm.date)}</span>
          </dd>
        </div>
      )}
      {atTop && (
        <div>
          <dt>{top === null ? "Most reps" : `Best at ${top} ${unit}`}</dt>
          <dd>
            {workingText(atTopSets, unit)} <span class="muted">{dayMonth(atTop.date)}</span>
          </dd>
        </div>
      )}
    </dl>
  );
}

const RECORD_TAGS: Record<string, string> = {
  heaviest: "heaviest",
  est_one_rep_max: "best est. 1RM",
};

function History({ exercise }: { exercise: ExerciseView }) {
  return (
    <div class="lift-history">
      <table>
        <thead>
          <tr>
            <th>Day</th>
            <th>Sets</th>
            <th class="num">Est. 1RM</th>
            <th class="num">Rest</th>
            <th class="num">Peak HR</th>
            <th class="num">vs last</th>
          </tr>
        </thead>
        <tbody>
          {exercise.sessions.map((s) => (
            <tr key={s.date}>
              <td>{dayMonth(s.date)}</td>
              <td>
                {runTexts(s.sets, exercise.unit).map((run, i) => (
                  <span key={run.text} class={run.warmUp ? "muted" : undefined}>
                    {i > 0 ? " · " : ""}
                    {run.text}
                  </span>
                ))}
                {s.records
                  .filter((r) => RECORD_TAGS[r])
                  .map((r) => (
                    <span key={r} class="lift-tag">
                      {RECORD_TAGS[r]}
                    </span>
                  ))}
              </td>
              <td class="num">{s.est1rm === null ? "" : Math.round(s.est1rm)}</td>
              <td class="num">{s.restSeconds === null ? "" : restLabel(s.restSeconds)}</td>
              <td class="num">{s.peakHr ?? ""}</td>
              <td
                class={s.progress.startsWith("w") || s.progress === "reps" ? "num lift-up" : "num"}
              >
                {progressLabel(s.progress)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
