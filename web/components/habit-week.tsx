// "This week" on the Habits page (docs/habits.md#web): a row per habit with a dot for each day,
// Monday first. Tapping a day up to today ticks or unticks it.

import {
  cellLabel,
  doneThisWeek,
  type FactView,
  gridWeeks,
  type HabitDays,
  type HabitView,
  ruleLabel,
  scheduleLabel,
} from "../lib/habits";
import { href } from "../lib/router";

interface Props {
  habits: HabitView[];
  days: HabitDays;
  facts: FactView[];
  /** The habit whose settings are open. */
  current?: string;
  onTick: (habit: HabitView, date: string, done: boolean) => void;
}

export function HabitWeek(props: Props) {
  return (
    <section class="habit-card habit-week-card" aria-label="This week">
      <div class="habit-week-head">
        <h2>This week</h2>
        <div class="habit-week-days" aria-hidden="true">
          {[..."MTWTFSS"].map((letter, i) => (
            <span key={i}>{letter}</span>
          ))}
        </div>
      </div>
      {props.habits.map((habit) => (
        <WeekRow key={habit.name} {...props} habit={habit} />
      ))}
    </section>
  );
}

function WeekRow({ habit, days, facts, current, onTick }: Props & { habit: HabitView }) {
  const selected = habit.id === current;
  const shown = days[habit.id] ?? [];
  const [week] = gridWeeks(shown, habit.progress.day, 1);
  return (
    <div
      class={`habit-row${selected ? " selected" : ""}${habit.state === "active" ? "" : " paused"}`}
      style={{ "--habit-color": habit.color || "var(--control)" }}
    >
      <a class="habit-name" href={href(selected ? "/habits" : `/habits/${habit.id}`)}>
        <span class="habit-title">{habit.displayName}</span>
        <span class="habit-sub">
          {subLine(habit, facts, doneThisWeek(shown, habit.progress.day))}
        </span>
      </a>
      <fieldset class="habit-week-days" aria-label={`${habit.displayName} this week`}>
        {week?.map((cell) => (
          <button
            type="button"
            key={cell.date}
            class={`habit-dot ${cell.state}${cell.isToday ? " today" : ""}`}
            disabled={!cell.canTick}
            aria-pressed={cell.state === "done"}
            aria-label={`${habit.displayName}, ${cellLabel(cell)}`}
            title={cellLabel(cell)}
            onClick={() => onTick(habit, cell.date, cell.state !== "done")}
          >
            <span />
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/** "Every day · Steps 8,000+", "2 of 3 · Lifting" for three a week, or "Paused". */
function subLine(habit: HabitView, facts: FactView[], done: number): string {
  if (habit.state === "paused") {
    return "Paused";
  }
  const { schedule } = habit;
  const cadence =
    schedule.kind === "weekly" ? `${done} of ${schedule.times}` : scheduleLabel(schedule);
  return [cadence, ruleLabel(habit.auto, facts)].filter(Boolean).join(" · ");
}
