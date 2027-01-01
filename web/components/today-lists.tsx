import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { DayAgenda, HomeHabit, TaskGroup } from "../../src/home/types";
import type { TaskState } from "../../src/vault/tasks";
import { href } from "../lib/router";
import { EventName } from "./event-open";
import { Panel } from "./panel";
import { WontDo } from "./wont-do";

const SHOWN = 3;

export function Tally({ groups, habits }: { groups: TaskGroup[]; habits: HomeHabit[] }) {
  const count = groups.reduce((sum, g) => sum + g.tasks.length, 0);
  const late = groups.find((g) => g.name === "Overdue")?.tasks.length ?? 0;
  return (
    <div class="today-tally">
      <a href={href("/lists/tasks")}>
        {count} {count === 1 ? "task" : "tasks"}
        {late > 0 && <span>, {late} late</span>}
      </a>
      {habits.length > 0 && (
        <a href={href("/habits")}>
          Habits {habits.filter((h) => h.done).length} of {habits.length}
        </a>
      )}
    </div>
  );
}

interface Tick {
  ticked: Map<string, TaskState>;
  complete: (id: string) => void;
  cancel: (id: string) => void;
  reopen: (id: string) => void;
}

export function TodayTasks({ groups, ticks }: { groups: TaskGroup[]; ticks: Tick }) {
  const all = groups.flatMap((g) =>
    g.tasks.map((task) => ({ ...task, late: g.name === "Overdue" })),
  );
  const more = all.length - SHOWN;
  const wontDo = useWontDo(ticks);
  return (
    <Panel title="Tasks" class="today-list" aside={<More to="/lists/tasks">All tasks</More>}>
      {all.length === 0 && <p class="muted">No tasks left.</p>}
      {all.slice(0, SHOWN).map((task) => (
        <TickRow
          key={task.id}
          text={task.text}
          note={task.meta}
          late={task.late}
          done={ticks.ticked.get(task.id) === "done"}
          onTick={(done) => (done ? ticks.complete : ticks.reopen)(task.id)}
          onWontDo={() => wontDo.drop(task)}
        />
      ))}
      {wontDo.undoRow}
      {more > 0 && <More to="/lists/tasks">{more} more</More>}
    </Panel>
  );
}

export function TodayReminders(props: {
  day: DayAgenda | undefined;
  ticks: Tick;
  onOpen: (event: string) => void;
}) {
  const { day, ticks } = props;
  const allDay = day?.allDay ?? [];
  const reminders = day?.reminders ?? [];
  const wontDo = useWontDo(ticks);
  return (
    <Panel title="Reminders" class="today-list">
      {allDay.length + reminders.length === 0 && <p class="muted">None today.</p>}
      {allDay.map((event) => (
        <div key={event.event ?? event.title} class="tick-row">
          <EventName event={event} onOpen={props.onOpen}>
            {event.title}
          </EventName>
          <span class="tick-note">all day</span>
        </div>
      ))}
      {reminders.map((r) => (
        <TickRow
          key={r.id}
          text={r.text}
          note={r.time}
          done={r.done}
          onTick={(done) => (done ? ticks.complete : ticks.reopen)(r.id)}
          onWontDo={() => wontDo.drop(r)}
        />
      ))}
      {wontDo.undoRow}
    </Panel>
  );
}

function useWontDo(ticks: Tick) {
  const [dropped, setDropped] = useState<{ id: string; text: string } | null>(null);
  const drop = (task: { id: string; text: string }) => {
    setDropped({ id: task.id, text: task.text });
    ticks.cancel(task.id);
  };
  const undo = (id: string) => {
    setDropped(null);
    ticks.reopen(id);
  };
  const undoRow = (
    <div aria-live="polite">
      {dropped && (
        <div class="tick-row wont-do-undo">
          <span class="ell">Won't do: {dropped.text}</span>
          <button type="button" class="link" onClick={() => undo(dropped.id)}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
  return { drop, undoRow };
}

export function TodayHabits(props: {
  habits: HomeHabit[];
  onTick: (habit: HomeHabit, done: boolean) => void;
}) {
  return (
    <Panel title="Habits" class="today-list" aside={<More to="/habits">All habits</More>}>
      {props.habits.length === 0 && <p class="muted">None due today.</p>}
      {props.habits.map((habit) => (
        <button
          type="button"
          key={habit.id}
          class="tick-row today-habit"
          style={{ "--habit-color": habit.color }}
          aria-pressed={habit.done}
          onClick={() => props.onTick(habit, !habit.done)}
        >
          <span class="habit-tick" />
          <span class="ell">{habit.name}</span>
          <span class="tick-note">{habitNote(habit)}</span>
        </button>
      ))}
    </Panel>
  );
}

function habitNote(habit: HomeHabit): string {
  if (habit.done) {
    return "done";
  }
  return habit.auto ? "ticks itself" : "";
}

function More({ to, children }: { to: string; children: ComponentChildren }) {
  return (
    <a class="panel-link" href={href(to)}>
      {children}
    </a>
  );
}

function TickRow(props: {
  text: string;
  note: string;
  late?: boolean;
  done: boolean;
  onTick: (done: boolean) => void;
  onWontDo: () => void;
}) {
  const row = (
    <label class={`tick-row${props.done ? " done" : ""}`}>
      <input
        type="checkbox"
        class="ring"
        checked={props.done}
        onChange={() => props.onTick(!props.done)}
      />
      <span class="ell">{props.text}</span>
      <span class={`tick-note${props.late ? " late" : ""}`}>{props.note}</span>
    </label>
  );
  return (
    <div class="tick-line">
      {props.done ? (
        row
      ) : (
        <WontDo text={props.text} onWontDo={props.onWontDo}>
          {row}
        </WontDo>
      )}
    </div>
  );
}
