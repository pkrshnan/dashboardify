import { useCallback, useEffect, useState } from "preact/hooks";
import {
  type CheckinView,
  createJournalEntry,
  deleteJournalEntry,
  fetchCheckin,
  fetchJournalEntries,
  type JournalEntryView,
  Unauthorized,
  updateCheckin,
  updateJournalEntry,
} from "../api";
import { Checkin } from "../components/journal-checkin";
import { Composer } from "../components/journal-composer";
import { Entry, type EntryActions } from "../components/journal-entry";
import { PageHead } from "../components/page-head";
import { Panel } from "../components/panel";
import { Stepper } from "../components/stepper";
import { nowIn } from "../lib/clock";
import { addDays, dayLabel } from "../lib/format";
import { checkinDue, shownDay } from "../lib/journal";
import { countWord } from "../lib/page-words";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

const SKIP_KEY = "journal-checkin-skipped";

export const journal: Module = {
  id: "journal",
  title: "Journal",
  about: "Today's entries and check-in",
  path: "/journal/:date?",
  key: "j",
  nav: { group: 4, phone: "more" },
  needsHome: true,
  view: JournalPage,
};

function JournalPage({ params, home }: PageProps) {
  if (!home) {
    return null;
  }
  const day = shownDay(params.date, home.view.date);
  return <JournalDay key={day} day={day} home={home} />;
}

function JournalDay({ day, home }: { day: string; home: LoadedHome }) {
  const today = home.view.date;
  const { entries, error, add, actions } = useEntries(day);
  const checkin = useCheckin(day, today, home.now.minutes);
  const go = (to: string) =>
    navigate(href(to === today ? "/journal" : `/journal/${to}`), { replace: true });
  return (
    <main class="page journal-page">
      <PageHead name="Journal" title={title(entries, day === today)}>
        <Stepper
          label={day === today ? "Today" : dayLabel(day)}
          before="Day before"
          after="Day after"
          onBefore={() => go(addDays(day, -1))}
          onAfter={day < today ? () => go(addDays(day, 1)) : undefined}
        />
      </PageHead>
      {checkin.due && <Checkin onSave={checkin.save} onSkip={checkin.skip} />}
      {error && <p class="journal-failed">{error}</p>}
      {entries && entries.length > 0 && (
        <Panel title="Entries" class="journal-entries">
          <ul>
            {entries.map((entry) => (
              <Entry
                key={entry.name}
                entry={entry}
                time={nowIn(home.view.timeZone, new Date(entry.entryTime)).time}
                actions={actions}
              />
            ))}
          </ul>
        </Panel>
      )}
      {day === today && <Composer day={day} add={add} />}
    </main>
  );
}

function title(entries: JournalEntryView[] | null, isToday: boolean): string {
  if (!entries) {
    return "Journal";
  }
  const when = isToday ? " today" : "";
  if (entries.length === 0) {
    return `Nothing written${when}.`;
  }
  return `${countWord(entries.length)} ${entries.length === 1 ? "entry" : "entries"}${when}.`;
}

function useGuard() {
  const { onUnauthorized } = useApp();
  const [error, setError] = useState<string | null>(null);
  const guard = useCallback(
    async (run: () => Promise<unknown>) => {
      try {
        await run();
        setError(null);
        return true;
      } catch (e) {
        if (e instanceof Unauthorized) {
          onUnauthorized(e.setup);
        } else {
          setError((e as Error).message);
        }
        return false;
      }
    },
    [onUnauthorized],
  );
  return { error, guard };
}

function useEntries(day: string) {
  const { token } = useApp();
  const { error, guard } = useGuard();
  const [entries, setEntries] = useState<JournalEntryView[] | null>(null);
  const load = useCallback(
    () => guard(async () => setEntries(await fetchJournalEntries(token, day))),
    [token, day, guard],
  );
  useEffect(() => {
    load();
  }, [load]);
  const change = async (run: () => Promise<unknown>) => {
    const done = await guard(run);
    if (done) {
      await load();
    }
    return done;
  };
  const actions: EntryActions = {
    save: (entry, text) => change(() => updateJournalEntry(token, entry, text)),
    remove: (entry) => change(() => deleteJournalEntry(token, entry)),
  };
  const add = (text: string, requestId: string) =>
    change(() => createJournalEntry(token, day, text, requestId));
  return { entries, error, add, actions };
}

function useCheckin(day: string, today: string, minutes: number) {
  const { token } = useApp();
  const { guard } = useGuard();
  const [rated, setRated] = useState<boolean | null>(null);
  const [skipped, setSkipped] = useState(readSkipped);
  const morning = checkinDue({ day, today, minutes, rated: false, skipped });
  useEffect(() => {
    if (morning) {
      guard(async () => setRated((await fetchCheckin(token, day)).feel !== undefined));
    }
  }, [token, day, morning, guard]);
  return {
    due: morning && rated === false,
    save: (checkin: CheckinView) =>
      guard(async () => {
        await updateCheckin(token, day, checkin);
        setRated(true);
      }),
    skip: () => {
      writeSkipped(today);
      setSkipped(today);
    },
  };
}

function readSkipped(): string | null {
  try {
    return localStorage.getItem(SKIP_KEY);
  } catch {
    return null;
  }
}

function writeSkipped(day: string): void {
  try {
    localStorage.setItem(SKIP_KEY, day);
  } catch {
    // why: private mode refuses storage, so the skip lasts until the page closes
  }
}
