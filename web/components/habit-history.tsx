// One habit's history on the Habits page (docs/habits.md#web): its streak over a GitHub-style
// grid of weeks, Monday at the top. A habit done so many times a week has a square per week.

import { dayMonth } from "../lib/format";
import {
  cellLabel,
  type FactView,
  type GridCell,
  gridWeeks,
  type HabitDayView,
  type HabitView,
  monthLabels,
  progressNote,
  type WeekBox,
  weekBoxes,
} from "../lib/habits";

export function HabitHistory(props: {
  habit: HabitView;
  days: HabitDayView[];
  facts: FactView[];
  weeks: number;
  /** Makes each square a button that fixes its day; left out on the phone. */
  onTick?: (date: string, done: boolean) => void;
}) {
  const { habit, days, weeks, onTick } = props;
  const today = habit.progress.day;
  const cells = gridWeeks(days, today, weeks);
  return (
    <section
      class={`habit-card habit-history${habit.state === "active" ? "" : " paused"}`}
      aria-label={`${habit.displayName} history`}
      style={{ "--habit-color": habit.color || "var(--control)" }}
    >
      <header class="habit-history-head">
        <h2>{habit.displayName}</h2>
        <Streak habit={habit} facts={props.facts} />
      </header>
      <div class="habit-months" aria-hidden="true">
        {monthLabels(cells)
          .reverse()
          .map((m, i) => (
            <span key={i}>{m}</span>
          ))}
      </div>
      {habit.schedule.kind === "weekly" ? (
        <WeekGrid
          boxes={weekBoxes(days, today, weeks, habit.schedule.times)}
          times={habit.schedule.times}
          name={habit.displayName}
        />
      ) : (
        <HabitGrid
          cells={cells}
          name={habit.displayName}
          onToggle={onTick && ((cell) => onTick(cell.date, cell.state !== "done"))}
        />
      )}
    </section>
  );
}

function Streak({ habit, facts }: { habit: HabitView; facts: FactView[] }) {
  if (habit.state === "paused") {
    return <span class="habit-note">Paused</span>;
  }
  const { streak, unit, atRisk } = habit.progress;
  const risk = atRisk ? " at-risk" : "";
  return (
    <>
      <span class={`habit-streak${risk}`}>
        <span class="habit-streak-n">{streak}</span> {streak === 1 ? unit : `${unit}s`}
      </span>
      <span class={`habit-note${risk}`}>{progressNote(habit, facts)}</span>
    </>
  );
}

/** A weekly habit's grid: one square per week, filled once the week is met. Read-only. */
function WeekGrid(props: { boxes: WeekBox[]; times: number; name: string }) {
  return (
    <div
      class="habit-grid weeks"
      role="img"
      aria-label={`${props.name}, last ${props.boxes.length} weeks`}
    >
      {props.boxes.map((box) => (
        <span
          key={box.monday}
          class={`habit-cell ${box.state}${box.isCurrent ? " today" : ""}`}
          title={`Week of ${dayMonth(box.monday)} · ${box.done} of ${props.times}`}
        />
      ))}
    </div>
  );
}

/** Weeks as columns, Monday at the top. With `onToggle` each square is a button. */
function HabitGrid(props: {
  cells: GridCell[][];
  name: string;
  onToggle?: (cell: GridCell) => void;
}) {
  const { onToggle } = props;
  const label = `${props.name}, last ${props.cells.length} weeks`;
  const weeks = props.cells.map((week) => (
    <div key={week[0]?.date} class="habit-week">
      {week.map((cell) =>
        onToggle && cell.canTick ? (
          <button
            type="button"
            key={cell.date}
            class={cellClass(cell)}
            title={cellLabel(cell)}
            aria-label={cellLabel(cell)}
            onClick={() => onToggle(cell)}
          />
        ) : (
          <span key={cell.date} class={cellClass(cell)} />
        ),
      )}
    </div>
  ));
  return onToggle ? (
    <fieldset class="habit-grid" aria-label={label}>
      {weeks}
    </fieldset>
  ) : (
    <div class="habit-grid" role="img" aria-label={label}>
      {weeks}
    </div>
  );
}

function cellClass(cell: GridCell): string {
  return `habit-cell ${cell.state}${cell.isToday ? " today" : ""}`;
}
