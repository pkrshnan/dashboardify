import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import {
  createHabit,
  fetchHabitDays,
  fetchHabitFacts,
  fetchHabits,
  type HabitInput,
  markHabit,
  type Token,
  Unauthorized,
  updateHabit,
} from "../api";
import { HabitForm } from "../components/habit-form";
import { HabitHistory } from "../components/habit-history";
import { HabitWeek } from "../components/habit-week";
import { PageHead } from "../components/page-head";
import { nowIn } from "../lib/clock";
import {
  cellLabel,
  type FactView,
  gridStart,
  gridWeeks,
  type HabitDays,
  type HabitView,
  withTick,
} from "../lib/habits";
import { habitsWords } from "../lib/page-words";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useApp } from "./context";
import type { Module, PageProps } from "./types";

export const habits: Module = {
  id: "habits",
  title: "Habits",
  about: "Streaks and history",
  path: "/habits/:habit?",
  key: "b",
  nav: { group: 2, phone: "more" },
  needsHome: false,
  view: HabitsPage,
};

const DESKTOP_WEEKS = 36;
const PHONE_WEEKS = 23;
const LONG_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function HabitsPage({ params, home }: PageProps) {
  const { isPhone } = useApp();
  const { all, facts, reload } = useHabitList();
  if (!(all && facts)) {
    return null;
  }
  const selected = params.habit;
  const timeZone = home?.view.timeZone ?? "UTC";
  const habit = all.find((h) => h.id === selected) ?? null;
  const open = selected === "new" || habit !== null;
  const panel = (
    <HabitPanel key={selected} habit={habit} facts={facts} back={isPhone} onSaved={reload} />
  );
  if (isPhone) {
    return (
      <main class="page habits phone">
        {selected ? (
          panel
        ) : (
          <HabitList all={all} facts={facts} reload={reload} timeZone={timeZone} />
        )}
      </main>
    );
  }
  return (
    <main class={`page habits${open ? " open" : ""}`}>
      <HabitList
        all={all}
        facts={facts}
        current={selected}
        reload={reload}
        panel={open && panel}
        timeZone={timeZone}
      />
    </main>
  );
}

function useHabitList() {
  const { token, onUnauthorized } = useApp();
  const [all, setAll] = useState<HabitView[] | null>(null);
  const [facts, setFacts] = useState<FactView[] | null>(null);
  const reload = useCallback(async () => {
    try {
      const [habits, known] = await Promise.all([fetchHabits(token), fetchHabitFacts(token)]);
      setAll(habits);
      setFacts(known);
    } catch (error) {
      if (error instanceof Unauthorized) {
        onUnauthorized(error.setup);
      }
    }
  }, [token, onUnauthorized]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { all, facts, reload };
}

function HabitList(props: {
  all: HabitView[];
  facts: FactView[];
  current?: string;
  reload: () => Promise<void>;
  panel?: ComponentChildren;
  timeZone: string;
}) {
  const { token, isPhone } = useApp();
  const { all, facts } = props;
  const weeks = isPhone ? PHONE_WEEKS : DESKTOP_WEEKS;
  const { days, tick } = useHabitDays(token, all, weeks, props.reload);
  return (
    <>
      <PageHead name="Habits" title={habitsWords(dueToday(all), nowIn(props.timeZone).minutes)}>
        <a class="soft-button" href={href("/habits/new")}>
          New habit
        </a>
      </PageHead>
      {all.length === 0 && <p class="habit-card">No habits yet.</p>}
      {all.length > 0 && (
        <HabitWeek habits={all} days={days} facts={facts} current={props.current} onTick={tick} />
      )}
      {props.panel}
      <div class="habit-histories">
        {all.map((habit) => (
          <HabitHistory
            key={habit.name}
            habit={habit}
            days={days[habit.id] ?? []}
            facts={facts}
            weeks={weeks}
            onTick={isPhone ? undefined : (date, done) => tick(habit, date, done)}
          />
        ))}
      </div>
    </>
  );
}

function dueToday(all: HabitView[]): { done: boolean }[] {
  return all
    .filter((h) => h.state === "active" && (h.progress.due || h.progress.done))
    .map((h) => ({ done: h.progress.done }));
}

function useHabitDays(token: Token, habits: HabitView[], weeks: number, onChanged: () => void) {
  const [days, setDays] = useState<HabitDays>({});
  const today = habits[0]?.progress.day ?? "";
  const ids = habits.map((h) => h.id).join(" ");
  const load = useCallback(
    async (id: string) => {
      const loaded = await fetchHabitDays(token, id, gridStart(today, weeks), today);
      setDays((shown) => ({ ...shown, [id]: loaded }));
    },
    [token, today, weeks],
  );
  useEffect(() => {
    for (const id of ids.split(" ").filter(Boolean)) {
      load(id).catch(() => undefined);
    }
  }, [load, ids]);
  const tick = async (habit: HabitView, date: string, done: boolean) => {
    setDays((shown) => ({ ...shown, [habit.id]: withTick(shown[habit.id] ?? [], date, done) }));
    try {
      await markHabit(token, habit.id, date, done);
    } finally {
      await load(habit.id);
      onChanged();
    }
  };
  return { days, tick };
}

function HabitPanel(props: {
  habit: HabitView | null;
  facts: FactView[];
  back: boolean;
  onSaved: () => Promise<void>;
}) {
  const { token } = useApp();
  const { habit } = props;
  const [added, setAdded] = useState<{ name: string; count: number } | null>(null);
  const save = async (input: HabitInput) => {
    if (habit) {
      await updateHabit(token, habit.id, input);
      await props.onSaved();
      return;
    }
    const created = await createHabit(token, input);
    await props.onSaved();
    setAdded({ name: created.displayName, count: (added?.count ?? 0) + 1 });
    navigate(href("/habits/new"));
  };
  const setState = async (state: HabitView["state"]) => {
    if (habit) {
      await updateHabit(token, habit.id, { state });
      await props.onSaved();
      if (state === "archived") {
        navigate(href("/habits"));
      }
    }
  };
  useEscapeCloses(!props.back);
  return (
    <aside
      class="habit-panel"
      aria-label="Habit settings"
      style={{ "--habit-color": habit?.color || "var(--control)" }}
    >
      {props.back ? (
        <a class="habit-back" href={href("/habits")}>
          ‹ Habits
        </a>
      ) : (
        <a class="habit-close" href={href("/habits")} aria-label="Close" title="Close (Esc)">
          ×
        </a>
      )}
      <h2 class="habit-panel-title">{habit ? habit.displayName : "New habit"}</h2>
      <p class="habit-path">Habits.md</p>
      {props.back && habit && <ThisWeek habit={habit} onChanged={props.onSaved} />}
      <HabitForm key={added?.count ?? 0} habit={habit} facts={props.facts} onSave={save} />
      {added && !habit && (
        <p class="habit-added" role="status">
          Added {added.name}.
        </p>
      )}
      {habit && (
        <div class="habit-actions">
          <button
            type="button"
            class="habit-action"
            onClick={() => setState(habit.state === "paused" ? "active" : "paused")}
          >
            {habit.state === "paused" ? "Resume" : "Pause"}
          </button>
          <button type="button" class="habit-action" onClick={() => setState("archived")}>
            Archive
          </button>
        </div>
      )}
    </aside>
  );
}

function useEscapeCloses(enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        navigate(href("/habits"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

function ThisWeek(props: { habit: HabitView; onChanged: () => void }) {
  const { token } = useApp();
  const { habit } = props;
  const { days, tick } = useHabitDays(token, [habit], 1, props.onChanged);
  const [week] = gridWeeks(days[habit.id] ?? [], habit.progress.day, 1);
  return (
    <div class="habit-field">
      <span>This week</span>
      <fieldset class="habit-this-week" aria-label="This week">
        {week?.map((cell, i) => (
          <button
            type="button"
            key={cell.date}
            class={`habit-week-day ${cell.state}${cell.isToday ? " today" : ""}`}
            disabled={!cell.canTick}
            aria-pressed={cell.state === "done"}
            aria-label={cellLabel(cell)}
            onClick={() => tick(habit, cell.date, cell.state !== "done")}
          >
            {LONG_DAYS[i]?.charAt(0)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
