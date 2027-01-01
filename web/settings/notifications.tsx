import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import {
  createPushSubscription,
  deletePushSubscription,
  getNotificationSettings,
  listPushSubscriptions,
  type NotificationSettingsView,
  type PushSubscriptionView,
  testNotification,
  Unauthorized,
  updateNotificationSettings,
} from "../api";
import {
  browserEnv,
  browserName,
  currentSubscription,
  offsetLabel,
  type PushSupport,
  pushSupport,
  subscribeBrowser,
  subscriptionId,
} from "../lib/push";
import { Switch } from "./controls";
import { whenLabel } from "./device-dialog";
import { ErrorNote, Row } from "./general";
import type { SectionProps } from "./settings";

const OFFSETS = [5, 10, 15, 30, 60, 120, 1440];
const MAX_OFFSETS = 3;

const SUPPORT_NOTE: Record<Exclude<PushSupport, "ready">, string> = {
  "home-screen":
    "On an iPhone, only the app added to the home screen gets notifications. In Safari, tap Share › Add to Home Screen, then open it from there.",
  blocked: "Notifications are blocked for this app. Allow them in the browser's settings.",
  unsupported: "This browser can't get notifications. Open the app over https in a current one.",
};

type Fail = (field: string) => (e: Error) => void;
type Change = Parameters<typeof updateNotificationSettings>[1];

export function Notifications({ token, onUnauthorized }: SectionProps) {
  const [settings, setSettings] = useState<NotificationSettingsView | null>(null);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const fail: Fail = useCallback(
    (field) => (e) =>
      e instanceof Unauthorized ? onUnauthorized(e.setup) : setError({ field, message: e.message }),
    [onUnauthorized],
  );
  const browsers = useBrowsers(token, fail, () => setError(null));
  useEffect(() => {
    getNotificationSettings(token).then(setSettings, fail(""));
  }, [token, fail]);
  if (!settings) {
    return <p class="muted">{error ? error.message : "Loading…"}</p>;
  }
  const save = async (field: string, change: Change) => {
    try {
      setSettings(await updateNotificationSettings(token, change));
      setError(null);
    } catch (e) {
      fail(field)(e as Error);
    }
  };
  const errorFor = (field: string) => (error?.field === field ? error.message : undefined);
  return (
    <div class="settings-pane">
      <h2>Notifications</h2>
      <HereGroup
        token={token}
        browsers={browsers}
        publicKey={settings.publicKey}
        fail={fail}
        errorFor={errorFor}
      />
      <RemindersGroup settings={settings} save={save} errorFor={errorFor} />
      <BrowsersGroup browsers={browsers} errorFor={errorFor} />
      <p class="settings-foot">Changes save as you make them.</p>
    </div>
  );
}

function useBrowsers(token: SectionProps["token"], fail: Fail, cleared: () => void) {
  const [list, setList] = useState<PushSubscriptionView[]>([]);
  const [hereId, setHereId] = useState<string | null>(null);
  const [support] = useState(() => pushSupport(browserEnv()));
  const [busy, setBusy] = useState(false);
  const loads = useRef(0);
  // why: the first load finishing late can't undo turning on
  const load = useCallback(async () => {
    const n = ++loads.current;
    const next = await listPushSubscriptions(token);
    const here = support === "ready" ? await currentSubscription() : null;
    const id = here ? await subscriptionId(here.endpoint) : null;
    if (n === loads.current) {
      setList(next);
      setHereId(id);
    }
  }, [token, support]);
  useEffect(() => {
    load().catch(fail("browsers"));
  }, [load, fail]);
  const hereName = hereId ? `pushSubscriptions/${hereId}` : undefined;
  const run = async (field: string, change: () => Promise<unknown>) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await change();
      await load();
      cleared();
    } catch (e) {
      fail(field)(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return {
    list,
    support,
    hereName,
    on: list.some((b) => b.name === hereName),
    turnOn: (publicKey: string) => run("here", () => addThisBrowser(token, publicKey)),
    remove: (name: string) => {
      const here = name === hereName;
      return run(here ? "here" : "browsers", () => removeBrowser(token, name, here));
    },
  };
}

async function addThisBrowser(token: SectionProps["token"], publicKey: string): Promise<void> {
  // why: Safari asks for permission only during a tap, so this comes first
  const subscription = await subscribeBrowser(publicKey);
  await createPushSubscription(token, { ...subscription, displayName: browserName(browserEnv()) });
}

async function removeBrowser(token: SectionProps["token"], name: string, here: boolean) {
  if (here) {
    await (await currentSubscription())?.unsubscribe();
  }
  await deletePushSubscription(token, name);
}

type Browsers = ReturnType<typeof useBrowsers>;
type ErrorFor = (field: string) => string | undefined;

function HereGroup(props: {
  token: SectionProps["token"];
  browsers: Browsers;
  publicKey: string;
  fail: Fail;
  errorFor: ErrorFor;
}) {
  const { browsers, errorFor } = props;
  const [tested, setTested] = useState<string | null>(null);
  const test = () =>
    testNotification(props.token).then(({ sent, failed }) => {
      setTested(
        failed === 0 ? "Sent. It should appear in a moment." : `Sent to ${sent}; ${failed} failed.`,
      );
    }, props.fail("test"));
  return (
    <section class="settings-group">
      <h3>This device</h3>
      <Row label="Reminders here" id="here">
        {browsers.support === "ready" ? (
          <Switch
            on={browsers.on}
            label="Reminders on this device"
            onChange={(next) => {
              setTested(null);
              if (next) {
                browsers.turnOn(props.publicKey);
              } else if (browsers.hereName) {
                browsers.remove(browsers.hereName);
              }
            }}
          />
        ) : (
          <span class="settings-note">{SUPPORT_NOTE[browsers.support]}</span>
        )}
        <ErrorNote error={errorFor("here")} />
      </Row>
      {browsers.on && (
        <Row label="Test" id="test">
          <button type="button" class="pill-button small" onClick={test}>
            Send a test
          </button>
          {tested && <span class="settings-note">{tested}</span>}
          <ErrorNote error={errorFor("test")} />
        </Row>
      )}
    </section>
  );
}

function RemindersGroup(props: {
  settings: NotificationSettingsView;
  save: (field: string, change: Change) => Promise<void>;
  errorFor: ErrorFor;
}) {
  const { settings, save, errorFor } = props;
  return (
    <section class="settings-group">
      <h3>Reminders</h3>
      <Row label="Before events" id="offsets">
        <OffsetChips
          offsets={settings.eventOffsetMinutes}
          onChange={(eventOffsetMinutes) => save("offsets", { eventOffsetMinutes })}
        />
        <span class="settings-note">
          {settings.eventOffsetMinutes.length === 0
            ? "No event reminders. All-day events never get one."
            : "Timed events only. A later reminder replaces the earlier one."}
        </span>
        <ErrorNote error={errorFor("offsets")} />
      </Row>
      <Row label="Tasks" id="tasks">
        <Switch
          on={settings.taskReminders}
          label="Remind me at a task's due time"
          onChange={(taskReminders) => save("tasks", { taskReminders })}
        />
        <span class="settings-note">At the due time, for tasks that have one.</span>
        <ErrorNote error={errorFor("tasks")} />
      </Row>
      <JournalRow
        time={settings.journalReminderTime}
        save={(journalReminderTime) => save("journal", { journalReminderTime })}
        error={errorFor("journal")}
      />
      <p class="settings-note">These apply to every device.</p>
    </section>
  );
}

function JournalRow(props: { time: string; save: (time: string) => void; error?: string }) {
  const { time, save } = props;
  return (
    <Row label="Journal" id="journal">
      <Switch
        on={time !== ""}
        label="Remind me to write"
        onChange={(on) => save(on ? "21:00" : "")}
      />
      {time !== "" && (
        <input
          id="journal"
          type="time"
          class="settings-input"
          aria-label="Journal reminder time"
          value={time}
          onChange={(e) => e.currentTarget.value && save(e.currentTarget.value)}
        />
      )}
      <span class="settings-note">Only on days with no entry.</span>
      <ErrorNote error={props.error} />
    </Row>
  );
}

function BrowsersGroup({ browsers, errorFor }: { browsers: Browsers; errorFor: ErrorFor }) {
  return (
    <section class="settings-group">
      <h3>Getting reminders</h3>
      {browsers.list.map((b) => (
        <BrowserRow
          key={b.name}
          browser={b}
          here={b.name === browsers.hereName}
          onRemove={() => browsers.remove(b.name)}
        />
      ))}
      {browsers.list.length === 0 && <p class="muted">No devices get reminders yet.</p>}
      <ErrorNote error={errorFor("browsers")} />
    </section>
  );
}

function OffsetChips(props: { offsets: number[]; onChange: (offsets: number[]) => void }) {
  const { offsets, onChange } = props;
  const left = OFFSETS.filter((m) => !offsets.includes(m));
  return (
    <div class="settings-chips">
      {offsets.map((m) => (
        <span key={m} class="settings-chip">
          {offsetLabel(m)}
          <button
            type="button"
            aria-label={`Remove ${offsetLabel(m)}`}
            onClick={() => onChange(offsets.filter((x) => x !== m))}
          >
            ×
          </button>
        </span>
      ))}
      {offsets.length < MAX_OFFSETS && left.length > 0 && (
        <select
          id="offsets"
          class="settings-input settings-chip-input"
          aria-label="Add a time before events"
          value=""
          onChange={(e) => {
            const value = Number(e.currentTarget.value);
            if (value > 0) {
              onChange([...offsets, value]);
            }
          }}
        >
          <option value="">Add a time…</option>
          {left.map((m) => (
            <option key={m} value={m}>
              {offsetLabel(m)} before
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function BrowserRow(props: { browser: PushSubscriptionView; here: boolean; onRemove: () => void }) {
  const { browser, here, onRemove } = props;
  const owner = browser.device.replace(/^devices\//, "").replace(/^tailnet:/, "");
  return (
    <div class="device-row">
      <div class="device-main">
        <div>
          <span class="device-name">{browser.displayName}</span>
          {here && <span class="device-tag">This device</span>}
        </div>
        <div class="settings-note">
          Added {whenLabel(browser.createTime, new Date())} · {owner}
        </div>
      </div>
      <button
        type="button"
        class="device-revoke"
        aria-label={`Stop reminders to ${browser.displayName}`}
        onClick={onRemove}
      >
        Remove
      </button>
    </div>
  );
}
