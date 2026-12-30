// Settings at a glance: what each section is set to, with a link to change it. Each panel loads on
// its own, so one that fails leaves the rest readable.

import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import {
  type CalendarAccountView,
  type CalendarView,
  getNotificationSettings,
  getSettings,
  listCalendarAccounts,
  listCalendars,
  listDevices,
  type Token,
  Unauthorized,
} from "../api";
import { Panel } from "../components/panel";
import { offsetLabel } from "../lib/push";
import { href } from "../lib/router";
import { calendarNote, statusLine } from "./calendar-helpers";
import { whenLabel } from "./device-dialog";
import type { SectionProps } from "./settings";

export function Overview(props: SectionProps) {
  return (
    <div class="panels">
      <General {...props} />
      <Calendars {...props} />
      <Notifications {...props} />
      <Devices {...props} />
    </div>
  );
}

/** Loaded once; null until then, and `failed` when the server can't say. */
function useLoaded<T>(load: (token: Token) => Promise<T>, props: SectionProps) {
  const { token, onUnauthorized } = props;
  const [loaded, setLoaded] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    load(token).then(setLoaded, (error) => {
      if (error instanceof Unauthorized) {
        onUnauthorized(error.setup);
      }
      setFailed(true);
    });
  }, [load, token, onUnauthorized]);
  return { loaded, failed };
}

function Section(props: {
  id: string;
  title: string;
  span?: 3;
  failed: boolean;
  children: ComponentChildren;
}) {
  return (
    <Panel
      title={props.title}
      span={props.span}
      aside={
        <a
          class="panel-link"
          href={href(`/settings/${props.id}`)}
          aria-label={`Change ${props.title}`}
        >
          Change
        </a>
      }
    >
      {props.failed ? <p class="muted">Couldn't load.</p> : props.children}
    </Panel>
  );
}

function Line({ name, value, lit }: { name: string; value: string; lit?: boolean }) {
  return (
    <div class="line-row">
      <span class="ell">{name}</span>
      <span class={`line-value${lit ? " lit" : ""}`}>{value}</span>
    </div>
  );
}

function General(props: SectionProps) {
  const { loaded, failed } = useLoaded(getSettings, props);
  return (
    <Section id="general" title="General" failed={failed}>
      {loaded && (
        <>
          <Line name="Time zone" value={loaded.timeZone || "The server's"} />
          <Line name="Inbox note" value={loaded.tasksInbox} />
          <Line name="Search near" value={loaded.placesNear?.displayName ?? "Not set"} />
        </>
      )}
    </Section>
  );
}

interface AccountCalendars {
  account: CalendarAccountView;
  calendars: CalendarView[];
}

function loadCalendars(token: Token): Promise<AccountCalendars[]> {
  return listCalendarAccounts(token).then((accounts) =>
    Promise.all(
      accounts.map(async (account) => ({
        account,
        calendars: await listCalendars(token, account.name),
      })),
    ),
  );
}

function Calendars(props: SectionProps) {
  const { loaded, failed } = useLoaded(loadCalendars, props);
  const shown = (loaded ?? []).flatMap(({ account, calendars }) =>
    calendars
      .filter((calendar) => calendar.enabled)
      .map((calendar) => ({ calendar, status: statusLine(account) })),
  );
  return (
    <Section id="calendars" title="Calendars" failed={failed}>
      {loaded && shown.length === 0 && <p class="muted">None connected.</p>}
      {shown.map(({ calendar, status }) => (
        <Line
          key={calendar.name}
          name={calendar.displayName}
          value={status.warn ? "Needs attention" : calendarNote(calendar) || status.text}
          lit={status.warn}
        />
      ))}
    </Section>
  );
}

function Notifications(props: SectionProps) {
  const { loaded, failed } = useLoaded(getNotificationSettings, props);
  const offsets = loaded?.eventOffsetMinutes ?? [];
  return (
    <Section id="notifications" title="Notifications" failed={failed}>
      {loaded && (
        <>
          <Line
            name="Before events"
            value={
              [...offsets]
                .sort((a, b) => a - b)
                .map(offsetLabel)
                .join(", ") || "Off"
            }
          />
          <Line name="Task reminders" value={loaded.taskReminders ? "On" : "Off"} />
        </>
      )}
    </Section>
  );
}

function Devices(props: SectionProps) {
  const { loaded, failed } = useLoaded(listDevices, props);
  const now = new Date();
  return (
    <Section id="devices" title="Devices" span={3} failed={failed}>
      {loaded?.length === 0 && <p class="muted">None added. Tailscale sign-in still works.</p>}
      {loaded?.map((device) => (
        <Line
          key={device.name}
          name={device.displayName}
          value={device.current ? "This device" : whenLabel(device.lastUsedTime, now)}
          lit={device.current}
        />
      ))}
      <a class="soft-button" href={href("/settings/devices")}>
        Add a device
      </a>
    </Section>
  );
}
