// Today, the home screen (docs/scenery.md): the words, numbers and road, the capture box, then
// tasks, reminders and habits, then the week (tomorrow on the phone), all from the home view the shell loads.

import { useRef, useState } from "preact/hooks";
import type { CaptureHints } from "../../src/home/calendar";
import type { CalendarSyncView, HomeHabit, HomeView } from "../../src/home/types";
import {
  capture,
  completeTask,
  deleteEvent,
  deleteTask,
  markHabit,
  randomKey,
  reopenTask,
  type Token,
} from "../api";
import { Capture } from "../components/capture";
import { useEventPanel } from "../components/event-open";
import { Focus } from "../components/focus";
import { StrapStatus } from "../components/health";
import { Tally, TodayHabits, TodayReminders, TodayTasks } from "../components/today-lists";
import { Tomorrow, WeekAhead } from "../components/week-ahead";
import { type Pending, pendingEvent, withPending } from "../lib/capture";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

export const today: Module = {
  id: "today",
  title: "Today",
  path: "/",
  key: "t",
  nav: { group: 1, phone: "tab" },
  needsHome: true,
  scenery: "tall",
  view: TodayPage,
};

function TodayPage({ route, home }: PageProps) {
  // The shell shows a module with needsHome only once the home view is loaded.
  return home ? <HomeScreen home={home} query={route.query} /> : null;
}

function HomeScreen({ home, query }: { home: LoadedHome; query: Record<string, string> }) {
  const { view, now, load } = home;
  const { token, isPhone } = useApp();
  const ticks = useTicks(token, load);
  const habits = useHabitTicks(token, view.habits, load);
  const [pending, setPending] = useState<Pending[]>([]);
  const [panel, openEvent] = useEventPanel(token, view.timeZone, load, query.event);
  const shown = withPending(withTicked(view, ticks.ticked), pending);
  const tomorrow = shown.days[1];
  return (
    <main class="home">
      <Focus
        view={shown}
        now={now}
        isPhone={isPhone}
        onOpenEvent={openEvent}
        onMore={() => navigate(href("/week"))}
      />
      {isPhone && <Tally groups={view.tasks} habits={habits.shown} />}
      <div class="today-capture">
        <HomeCapture
          token={token}
          timeZone={view.timeZone}
          hints={view.captureHints}
          isPhone={isPhone}
          reload={load}
          onPending={setPending}
        />
        <CalendarTrouble sync={view.calendarSync} />
        {/* Under the numbers on desktop, but there the phone's sun and moon would cross it. */}
        {isPhone && view.healthSync && (
          <StrapStatus sync={view.healthSync} timeZone={view.timeZone} />
        )}
      </div>
      <div class="today-lists">
        <TodayTasks groups={view.tasks} ticks={ticks} />
        <TodayReminders day={shown.days[0]} ticks={ticks} onOpen={openEvent} />
        <TodayHabits habits={habits.shown} onTick={habits.tick} />
        {isPhone && tomorrow && <Tomorrow day={tomorrow} onOpen={openEvent} />}
      </div>
      {!isPhone && <WeekAhead days={shown.days} nowMin={now.minutes} onOpen={openEvent} />}
      {panel}
    </main>
  );
}

/** Calendars older than this may be missing something. */
const STALE_MS = 15 * 60_000;

/** Says so only when the calendars are behind or an account needs attention. */
function CalendarTrouble({ sync }: { sync: CalendarSyncView | null }) {
  if (sync?.hasErrors) {
    return (
      <a class="today-trouble" href={href("/settings/calendars")}>
        A calendar needs attention in Settings
      </a>
    );
  }
  const age = sync?.lastSync ? Date.now() - new Date(sync.lastSync).getTime() : 0;
  if (age <= STALE_MS) {
    return null;
  }
  return <p class="today-trouble">Calendars last synced {Math.round(age / 60_000)} min ago</p>;
}

/** Habits ticked here show at once and last until the refresh after them. */
function useHabitTicks(token: Token, habits: HomeHabit[], reload: () => Promise<void>) {
  const [ticked, setTicked] = useState(new Map<string, boolean>());
  const tick = async (habit: HomeHabit, done: boolean) => {
    setTicked((t) => new Map(t).set(habit.id, done));
    try {
      await markHabit(token, habit.id, habit.day, done);
      await reload();
    } finally {
      setTicked((t) => new Map([...t].filter(([id]) => id !== habit.id)));
    }
  };
  return { shown: habits.map((h) => ({ ...h, done: ticked.get(h.id) ?? h.done })), tick };
}

/**
 * The capture box. An event is on the road at once ("Saving to iCloud…") until the
 * refresh after saving brings the real one. Undo deletes the event or the task again.
 */
function HomeCapture(props: {
  token: Token;
  timeZone: string;
  hints: CaptureHints | null;
  isPhone: boolean;
  reload: () => Promise<void>;
  onPending: (update: (pending: Pending[]) => Pending[]) => void;
}) {
  const { token, reload, onPending } = props;
  return (
    <Capture
      token={token}
      timeZone={props.timeZone}
      hints={props.hints}
      isPhone={props.isPhone}
      newRequestId={randomKey}
      onAdd={async (box, shown, requestId) => {
        const drawn = pendingEvent(shown, props.timeZone, requestId);
        if (drawn) {
          onPending((list) => [...list.filter((p) => p.key !== requestId), drawn]);
        }
        try {
          const result = await capture(token, {
            text: box.text,
            requestId,
            kind: box.override,
            calendar: box.calendar,
            place: shown.place,
          });
          await reload();
          return result;
        } finally {
          onPending((list) => list.filter((p) => p.key !== requestId));
        }
      }}
      onUndo={async (result) => {
        await (result.kind === "event"
          ? deleteEvent(token, result.name)
          : deleteTask(token, result.name));
        await reload();
      }}
    />
  );
}

/**
 * Ticks and unticks sent to the vault. Each shows at once and lasts until the refresh after it
 * brings the vault's answer. A task's requests wait for the one before, so a quick tick then
 * untick reaches the vault in that order.
 */
function useTicks(token: Token, load: () => Promise<void>) {
  const [ticked, setTicked] = useState(new Map<string, boolean>());
  const queue = useRef(new Map<string, Promise<void>>());
  const send = (id: string, done: boolean) => {
    setTicked((t) => new Map(t).set(id, done));
    const request = () => (done ? completeTask(token, id) : reopenTask(token, id));
    const last = queue.current.get(id) ?? Promise.resolve();
    const next: Promise<void> = last
      .then(request, request)
      .then(load, load)
      .then(() => {
        if (queue.current.get(id) !== next) {
          return;
        }
        queue.current.delete(id);
        setTicked((t) => {
          const left = new Map(t);
          left.delete(id);
          return left;
        });
      });
    queue.current.set(id, next);
  };
  return {
    ticked,
    complete: (id: string) => send(id, true),
    reopen: (id: string) => send(id, false),
  };
}

/** Reminders ticked or unticked in this session show that way before the refresh confirms it. */
function withTicked(view: HomeView, ticked: Map<string, boolean>): HomeView {
  const days = view.days.map((d) => ({
    ...d,
    reminders: d.reminders.map((r) => ({ ...r, done: ticked.get(r.id) ?? r.done })),
  }));
  return { ...view, days };
}
