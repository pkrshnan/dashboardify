import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import {
  type CheckinView,
  createJournalEntry,
  deleteJournalEntry,
  deleteRecording,
  fetchCheckin,
  fetchJournalEntries,
  fetchRecordings,
  finishRecording,
  type JournalEntryView,
  type RecordingView,
  retryRecording,
  ServiceError,
  Unauthorized,
  updateCheckin,
  updateJournalEntry,
  uploadClip,
} from "../api";
import { Checkin } from "../components/journal-checkin";
import { Composer } from "../components/journal-composer";
import { Entry, type EntryActions } from "../components/journal-entry";
import { RecordingPanel, UnsentRow, VoiceControls, VoiceRow } from "../components/journal-voice";
import { PageHead } from "../components/page-head";
import { Panel } from "../components/panel";
import { Stepper } from "../components/stepper";
import { Refused, type Server } from "../lib/clip-upload";
import { nowIn } from "../lib/clock";
import { addDays, dayLabel } from "../lib/format";
import { checkinDue, shownDay } from "../lib/journal";
import { inProgress, journalRows, type Row } from "../lib/journal-rows";
import { countWord } from "../lib/page-words";
import { href } from "../lib/router";
import { navigate } from "../lib/use-route";
import { useVoice, type Voice } from "../lib/use-voice";
import { useApp } from "./context";
import type { LoadedHome, Module, PageProps } from "./types";

const SKIP_KEY = "journal-checkin-skipped";
const POLL_MS = 3000;

export const journal: Module = {
  id: "journal",
  title: "Journal",
  about: "Today's entries and check-in",
  path: "/journal/:date?",
  key: "j",
  nav: { group: 4, phone: "tab" },
  needsHome: true,
  view: JournalPage,
};

function JournalPage({ params, home }: PageProps) {
  const server = useServer();
  // why: kept above the day, so stepping to another day doesn't end a recording
  const voice = useVoice(server);
  if (!home) {
    return null;
  }
  const day = shownDay(params.date, home.view.date);
  return <JournalDay key={day} day={day} home={home} voice={voice} />;
}

function useServer(): Server {
  const { token } = useApp();
  return useMemo(
    () => ({
      finish: (day, recording) => finishRecording(token, day, recording),
      upload: async (day, recording, clip) => {
        try {
          await uploadClip(token, day, recording, clip);
        } catch (error) {
          if (error instanceof ServiceError && error.status === 409) {
            throw new Refused(error.message);
          }
          throw error;
        }
      },
    }),
    [token],
  );
}

function JournalDay({ day, home, voice }: { day: string; home: LoadedHome; voice: Voice }) {
  const today = home.view.date;
  const data = useEntries(day, voice.sent);
  const checkin = useCheckin(day, today, home.now.minutes);
  const go = (to: string) =>
    navigate(href(to === today ? "/journal" : `/journal/${to}`), { replace: true });
  const canRecord = data.canRecord && voice.supported;
  return (
    <main class="page journal-page">
      <PageHead name="Journal" title={title(data.entries, day === today)}>
        <Stepper
          label={day === today ? "Today" : dayLabel(day)}
          before="Day before"
          after="Day after"
          onBefore={() => go(addDays(day, -1))}
          onAfter={day < today ? () => go(addDays(day, 1)) : undefined}
        />
      </PageHead>
      <div class="journal-body">
        {checkin.due && <Checkin onSave={checkin.save} onSkip={checkin.skip} />}
        <div class="journal-main">
          {data.error && <p class="journal-failed">{data.error}</p>}
          {voice.refused && <p class="journal-failed">The microphone isn't allowed here.</p>}
          <Entries day={day} timeZone={home.view.timeZone} data={data} voice={voice} />
          {voice.phase !== "idle" && <RecordingPanel voice={voice} />}
          {voice.phase === "idle" && day === today && (
            <Composer
              day={day}
              add={data.add}
              onRecord={
                canRecord
                  ? () => voice.start(nowIn(home.view.timeZone, new Date()).date)
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </main>
  );
}

function Entries(props: {
  day: string;
  timeZone: string;
  data: ReturnType<typeof useEntries>;
  voice: Voice;
}) {
  const { data, voice, timeZone } = props;
  const waiting = voice.unsent.filter(
    (u) => nowIn(timeZone, new Date(u.startTime)).date === props.day,
  );
  const rows = journalRows(data.entries ?? [], data.recordings, waiting);
  if (rows.length === 0) {
    return data.entries && <div class="journal-none" />;
  }
  return (
    <Panel title="Entries" class="journal-entries">
      <ul>
        {rows.map((row) => (
          <JournalRow
            key={row.key}
            row={row}
            time={nowIn(timeZone, new Date(row.at)).time}
            data={data}
            voice={voice}
          />
        ))}
      </ul>
    </Panel>
  );
}

function JournalRow(props: {
  row: Row;
  time: string;
  data: ReturnType<typeof useEntries>;
  voice: Voice;
}) {
  const { token } = useApp();
  const { row, time, data, voice } = props;
  if (row.kind === "unsent") {
    return (
      <UnsentRow time={time} retry={voice.retry} discard={() => voice.discard(row.recording)} />
    );
  }
  if (row.kind === "voice") {
    return (
      <VoiceRow
        token={token}
        time={time}
        voice={row.voice}
        retry={() => data.retry(row.voice)}
        remove={() => data.discard(row.voice)}
      />
    );
  }
  return (
    <Entry entry={row.entry} time={time} actions={data.actions}>
      {row.voice && <VoiceControls token={token} voice={row.voice} />}
      {row.voice?.state === "tidying" && <p class="muted">Tidying…</p>}
    </Entry>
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

function useEntries(day: string, sent: number) {
  const { token } = useApp();
  const { error, guard } = useGuard();
  const [entries, setEntries] = useState<JournalEntryView[] | null>(null);
  const { recordings, canRecord, loadRecordings } = useRecordings(day, guard);
  const load = useCallback(async () => {
    await loadRecordings();
    await guard(async () => setEntries(await fetchJournalEntries(token, day)));
  }, [token, day, guard, loadRecordings]);
  // why: `sent` counts uploads, so a finished recording appears at once
  useEffect(() => {
    load();
  }, [load, sent]);
  const pending = inProgress(recordings);
  useEffect(() => {
    if (!pending) {
      return;
    }
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, load]);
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
  return {
    entries,
    recordings,
    canRecord,
    error,
    actions,
    add: (text: string, requestId: string) =>
      change(() => createJournalEntry(token, day, text, requestId)),
    retry: (voice: RecordingView) => change(() => retryRecording(token, voice.name)),
    discard: (voice: RecordingView) => change(() => deleteRecording(token, voice.name)),
  };
}

function useRecordings(day: string, guard: ReturnType<typeof useGuard>["guard"]) {
  const { token } = useApp();
  const [state, setState] = useState<{ recordings: RecordingView[]; canRecord: boolean }>({
    recordings: [],
    canRecord: false,
  });
  const loadRecordings = useCallback(
    () =>
      guard(async () => {
        const found = await fetchRecordings(token, day);
        setState({ recordings: found.recordings, canRecord: found.transcriptionEnabled });
      }),
    [token, day, guard],
  );
  return { ...state, loadRecordings };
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
