// Talks to the server's v1 API. Opened through Tailscale, the server knows who you are and no
// token is needed. Anywhere else (local development, the demo) the server answers 401, and the
// sign-in screen asks for a device token, which is kept in localStorage.

import { fromJson, type JsonValue } from "@bufbuild/protobuf";
import {
  DayTraceSchema,
  ListActivityDaysResponseSchema,
  NightSchema,
  StageRun_Stage,
  type TraceSeries,
  TraceSeries_Kind,
  TraceSpan_Kind,
  type Workout,
  WorkoutSchema,
  WorkoutStatus,
} from "../src/gen/dashboardify/v1/activity_pb";
import {
  type AgendaEvent as AgendaEventMessage,
  type HealthSync,
  HomeSchema,
} from "../src/gen/dashboardify/v1/home_pb";
import type { AgendaEvent, Headline, HealthSyncView, HomeView } from "../src/home/types";
import type { ActivityDayView, WorkoutDetail, WorkoutView } from "./lib/activity";
import type { DayMark, FactView, HabitDayView, HabitSchedule, HabitView } from "./lib/habits";

const TOKEN_KEY = "dashboardify.token";

export class Unauthorized extends Error {
  /** The server is waiting for its first-run setup code. */
  constructor(readonly setup = false) {
    super("unauthorized");
  }
}

export function savedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Private mode: the token lasts until the page closes.
  }
}

export type Token = string | null;

async function call<T>(token: Token, path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(path, { ...init, headers });
  if (response.status === 401) {
    const body = (await response.json().catch(() => ({}))) as { setup?: boolean };
    throw new Unauthorized(body.setup === true);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string };
    throw new ServiceError(body.message || `${path}: ${response.status}`);
  }
  return (await response.json()) as T;
}

function healthSyncView(s: HealthSync): HealthSyncView {
  return {
    latestSample: isoTime(s.latestSampleTime),
    upload: isoTime(s.uploadTime),
    battery: s.battery
      ? {
          percent: s.battery.percent,
          charging: s.battery.charging,
          at: isoTime(s.battery.reportTime),
        }
      : null,
  };
}

function headline(h: { title: string; detail: string } | undefined): Headline {
  return { title: h?.title ?? "", detail: h?.detail ?? "" };
}

/** The home view; with `asOf` (YYYY-MM-DD), its health metrics end on that day instead. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: explicit conversion from protobuf dates, times and enums into the existing presentation model
export async function fetchHome(token: Token, asOf?: string): Promise<HomeView> {
  const path = asOf ? `/v1/home?${dateQuery("asOfDate", asOf)}` : "/v1/home";
  const v = fromJson(HomeSchema, await call<JsonValue>(token, path));
  const date = (d: { year: number; month: number; day: number } | undefined) =>
    d ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : "";
  const time = (t: { hours: number; minutes: number } | undefined) =>
    t ? `${String(t.hours).padStart(2, "0")}:${String(t.minutes).padStart(2, "0")}` : "";
  return {
    timeZone: v.timeZone,
    date: date(v.date),
    generatedAt: isoTime(v.generateTime),
    sentence: v.sentence,
    headline: headline(v.headline),
    next: v.nextEvent
      ? {
          title: v.nextEvent.title,
          start: time(v.nextEvent.startTime),
          detail: v.nextEvent.detail,
          inMin: v.nextEvent.minutesUntil,
          url: v.nextEvent.url || null,
          mapsUrl: v.nextEvent.mapsUri || null,
        }
      : null,
    days: v.days.map((d) => ({
      date: date(d.date),
      events: d.events.map((e) => agendaEvent(e, time)),
      allDay: d.allDayEvents.map((e) => agendaEvent(e, time)),
      reminders: d.reminders.map((r) => ({
        id: r.task.slice(6),
        text: r.text,
        time: time(r.time),
        minutes: r.minute,
        done: r.done,
      })),
      dated: d.datedTasks,
      datedDone: d.doneDatedTasks,
    })),
    tasks: v.taskGroups.map((g) => ({
      name: g.displayName as HomeView["tasks"][number]["name"],
      tasks: g.tasks.map((t) => ({ id: t.task.slice(6), text: t.text, meta: t.meta })),
    })),
    health: v.metrics.map((m) => ({
      key: m.key,
      name: m.displayName,
      unit: m.unit,
      group: m.group as HomeView["health"][number]["group"],
      value: m.value ?? null,
      raw: m.rawValue ?? null,
      delta: m.delta ?? null,
      tone: ({ 1: "good", 2: "bad" } as const)[m.tone as 1 | 2] ?? "neutral",
      partial: m.partialToday,
      yesterdayValue: m.yesterdayValue ?? null,
      baseline: m.baseline ?? null,
      values: m.dailyValues.map((v, i) => (m.missingDays.includes(i) ? null : v)),
      lastDate: date(m.lastDate),
    })),
    healthSync: v.healthSync ? healthSyncView(v.healthSync) : null,
    calendarSync: v.calendarSync
      ? {
          lastSync: v.calendarSync.lastSyncTime ? isoTime(v.calendarSync.lastSyncTime) : null,
          hasErrors: v.calendarSync.hasErrors,
        }
      : null,
    habits: v.habits.map((h) => ({
      id: h.habit.replace(/^habits\//, ""),
      name: h.displayName,
      color: h.color,
      day: date(h.day),
      done: h.done,
      auto: h.auto,
    })),
    captureHints: v.captureHints
      ? {
          calendars: v.captureHints.calendars.map((c) => ({
            name: c.name,
            displayName: c.displayName,
            category: c.category as AgendaEvent["category"],
          })),
          defaultCalendar: v.captureHints.defaultCalendar || undefined,
          rules: v.captureHints.rules.map((r) => ({ words: r.words, calendar: r.calendar })),
          titles: v.captureHints.titles.map((t) => ({
            titleKey: t.titleKey,
            calendar: t.calendar,
            count: t.count,
            lastTime: isoTime(t.lastTime),
          })),
        }
      : null,
  };
}

type Time = (t: { hours: number; minutes: number } | undefined) => string;

function agendaEvent(e: AgendaEventMessage, time: Time): AgendaEvent {
  return {
    title: e.title,
    start: time(e.startTime),
    end: time(e.endTime),
    startMin: e.startMinute,
    endMin: e.endMinute,
    detail: e.detail,
    category: e.category as AgendaEvent["category"],
    url: e.url || null,
    mapsUrl: e.mapsUri || null,
    event: e.event || null,
    calendar: e.calendar || null,
    writable: e.writable,
    allDay: e.allDay,
  };
}

function isoTime(t: { seconds: bigint; nanos: number } | undefined): string {
  return new Date(
    Number(t?.seconds ?? 0n) * 1000 + Math.floor((t?.nanos ?? 0) / 1e6),
  ).toISOString();
}

export function completeTask(token: Token, id: string): Promise<unknown> {
  return call(token, `/v1/tasks/${encodeURIComponent(id)}:complete`, {
    method: "POST",
    body: "{}",
  });
}

export function reopenTask(token: Token, id: string): Promise<unknown> {
  return call(token, `/v1/tasks/${encodeURIComponent(id)}:reopen`, {
    method: "POST",
    body: "{}",
  });
}

export interface CaptureResult {
  /** "events/{id}" or "tasks/{id}", for Undo. */
  name: string;
  kind: "event" | "reminder";
  message: string;
}

/**
 * One line from the capture box. The server parses it again with its own clock; `kind` and
 * `calendar` are sent only when picked by hand. The same request id makes one event or task.
 */
export async function capture(
  token: Token,
  request: {
    text: string;
    requestId: string;
    kind?: "event" | "reminder";
    calendar?: string;
    /** The place the box showed for the line's "at …". */
    place?: PlaceView;
  },
): Promise<CaptureResult> {
  const kind =
    request.kind &&
    { event: "CAPTURE_KIND_EVENT", reminder: "CAPTURE_KIND_REMINDER" }[request.kind];
  const result = await call<{ event?: { name: string }; task?: { name: string }; message: string }>(
    token,
    "/dashboardify.v1.CaptureService/Capture",
    {
      method: "POST",
      body: JSON.stringify({ ...request, kind }),
    },
  );
  return result.event
    ? { name: result.event.name, kind: "event", message: result.message }
    : { name: result.task?.name ?? "", kind: "reminder", message: result.message };
}

/** One event as the event panel shows and edits it. */
export interface EventDetail {
  /** "events/{id}". */
  name: string;
  title: string;
  /** ISO times. */
  startTime: string;
  endTime: string;
  allDay: boolean;
  location: string;
  notes: string;
  writable: boolean;
  recurring: boolean;
  etag: string;
}

type EventJson = Partial<EventDetail> & { name: string };

function eventDetail(json: EventJson): EventDetail {
  return {
    name: json.name,
    title: json.title ?? "",
    startTime: json.startTime ?? "",
    endTime: json.endTime ?? "",
    allDay: json.allDay ?? false,
    location: json.location ?? "",
    notes: json.notes ?? "",
    writable: json.writable ?? false,
    recurring: json.recurring ?? false,
    etag: json.etag ?? "",
  };
}

export async function getEvent(token: Token, name: string): Promise<EventDetail> {
  return eventDetail(
    await call<EventJson>(token, "/dashboardify.v1.EventService/GetEvent", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  );
}

/** Changes only the fields in `change`, and only if the event is still at `etag`. */
export async function updateEvent(
  token: Token,
  event: { name: string; etag: string },
  change: Partial<Pick<EventDetail, "title" | "startTime" | "endTime" | "location" | "notes">>,
): Promise<EventDetail> {
  return eventDetail(
    await call<EventJson>(token, "/dashboardify.v1.EventService/UpdateEvent", {
      method: "POST",
      body: JSON.stringify({
        event: { ...change, name: event.name, etag: event.etag },
        updateMask: Object.keys(change).join(","),
      }),
    }),
  );
}

/**
 * Deletes an event: Undo for one the capture box just added, or Delete in the event panel.
 * `name` is "events/{id}"; with `etag`, only if it hasn't changed since.
 */
export function deleteEvent(token: Token, name: string, etag?: string): Promise<unknown> {
  return call(token, "/dashboardify.v1.EventService/DeleteEvent", {
    method: "POST",
    body: JSON.stringify({ name, etag }),
  });
}

/** Undo for a task the capture box just added. `name` is "tasks/{id}". */
export function deleteTask(token: Token, name: string): Promise<unknown> {
  return call(token, "/dashboardify.v1.TaskService/DeleteTask", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

/** The server's settings, as the Settings page shows them. */
export interface SettingsView {
  timeZone: string;
  tasksInbox: string;
  tailnet: { proxy: string; allowedLogins: string[] };
  /** Place searches look near here first. */
  placesNear?: PlaceView;
  etag: string;
  /** Fields the last change needs a restart for. */
  restartRequired: string[];
}

type SettingsJson = Partial<Omit<SettingsView, "tailnet">> & {
  tailnet?: { proxy?: string; allowedLogins?: string[] };
};

function settingsView(json: SettingsJson): SettingsView {
  return {
    timeZone: json.timeZone ?? "",
    tasksInbox: json.tasksInbox ?? "",
    tailnet: { proxy: json.tailnet?.proxy ?? "", allowedLogins: json.tailnet?.allowedLogins ?? [] },
    placesNear: json.placesNear && placeView(json.placesNear),
    etag: json.etag ?? "",
    restartRequired: json.restartRequired ?? [],
  };
}

export async function getSettings(token: Token): Promise<SettingsView> {
  return settingsView(
    await call<SettingsJson>(token, "/dashboardify.v1.SettingsService/GetSettings", {
      method: "POST",
      body: JSON.stringify({ name: "settings" }),
    }),
  );
}

/** Changes the given fields only, e.g. `{ timeZone: "Europe/London" }`. */
export async function updateSettings(
  token: Token,
  change: Partial<Pick<SettingsView, "timeZone" | "tasksInbox" | "tailnet" | "placesNear">>,
): Promise<SettingsView> {
  return settingsView(
    await call<SettingsJson>(token, "/dashboardify.v1.SettingsService/UpdateSettings", {
      method: "POST",
      body: JSON.stringify({
        settings: { name: "settings", ...change },
        updateMask: Object.keys(change).join(","),
      }),
    }),
  );
}

/** A real place, from place search. */
export interface PlaceView {
  displayName: string;
  address: string;
  location: { latitude: number; longitude: number };
  mapsUri: string;
}

function placeView(json: Partial<PlaceView>): PlaceView {
  return {
    displayName: json.displayName ?? "",
    address: json.address ?? "",
    location: {
      latitude: json.location?.latitude ?? 0,
      longitude: json.location?.longitude ?? 0,
    },
    mapsUri: json.mapsUri ?? "",
  };
}

/** Places matching what was typed, nearest to Settings' places_near first. */
export async function searchPlaces(token: Token, query: string): Promise<PlaceView[]> {
  const { places } = await call<{ places?: Partial<PlaceView>[] }>(
    token,
    "/dashboardify.v1.PlaceService/SearchPlaces",
    { method: "POST", body: JSON.stringify({ query }) },
  );
  return (places ?? []).map(placeView);
}

export interface DeviceView {
  /** "devices/{id}" */
  name: string;
  displayName: string;
  createTime: string;
  lastUsedTime?: string;
  /** The device making this request. */
  current: boolean;
}

export async function listDevices(token: Token): Promise<DeviceView[]> {
  const { devices } = await call<{ devices?: Partial<DeviceView>[] }>(
    token,
    "/dashboardify.v1.DeviceService/ListDevices",
    { method: "POST", body: "{}" },
  );
  return (devices ?? []).map((d) => ({
    name: d.name ?? "",
    displayName: d.displayName ?? "",
    createTime: d.createTime ?? "",
    lastUsedTime: d.lastUsedTime,
    current: d.current ?? false,
  }));
}

/** Adds a device; the response's token is the only time it is shown. */
export async function createDevice(
  token: Token,
  displayName: string,
  requestId: string,
): Promise<{ name: string; displayName: string; token: string }> {
  return call(token, "/dashboardify.v1.DeviceService/CreateDevice", {
    method: "POST",
    body: JSON.stringify({ device: { displayName }, requestId }),
  });
}

export function deleteDevice(token: Token, name: string): Promise<unknown> {
  return call(token, "/dashboardify.v1.DeviceService/DeleteDevice", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export type CalendarCategory =
  | "work"
  | "fitness"
  | "personal"
  | "relationships"
  | "family"
  | "focus";

export interface CalendarAccountView {
  /** "calendarAccounts/{id}" */
  name: string;
  kind: "KIND_CALDAV" | "KIND_ICS";
  /** Links: the URL's host, the only part of it shown. */
  feedHost?: string;
  displayName: string;
  username: string;
  status: "STATUS_OK" | "STATUS_AUTH_FAILED" | "STATUS_UNREACHABLE";
  statusDetail?: string;
  lastSyncTime?: string;
}

export interface CalendarView {
  /** "calendarAccounts/{a}/calendars/{c}"; empty in a preview */
  name: string;
  displayName: string;
  serverColor?: string;
  category: CalendarCategory;
  enabled: boolean;
  forceReadOnly: boolean;
  writable: boolean;
}

export interface CalendarPreferencesView {
  defaultCalendar: string;
  keywordRules: { words: string[]; calendar: string }[];
}

type Json = Record<string, unknown>;

function rpc<T>(token: Token, method: string, body: Json): Promise<T> {
  return call<T>(token, `/dashboardify.v1.CalendarAccountService/${method}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function calendarView(c: Partial<CalendarView>): CalendarView {
  return {
    name: c.name ?? "",
    displayName: c.displayName ?? "",
    serverColor: c.serverColor,
    category: c.category ?? "personal",
    enabled: c.enabled ?? false,
    forceReadOnly: c.forceReadOnly ?? false,
    writable: c.writable ?? false,
  };
}

function accountView(a: Partial<CalendarAccountView>): CalendarAccountView {
  return {
    name: a.name ?? "",
    kind: a.kind ?? "KIND_CALDAV",
    feedHost: a.feedHost,
    displayName: a.displayName ?? "iCloud",
    username: a.username ?? "",
    status: a.status ?? "STATUS_OK",
    statusDetail: a.statusDetail,
    lastSyncTime: a.lastSyncTime,
  };
}

export async function listCalendarAccounts(token: Token): Promise<CalendarAccountView[]> {
  const r = await rpc<{ calendarAccounts?: Partial<CalendarAccountView>[] }>(
    token,
    "ListCalendarAccounts",
    {},
  );
  return (r.calendarAccounts ?? []).map(accountView);
}

/** Signs in to iCloud. With `validateOnly`, saves nothing and returns what it found. */
export async function connectICloud(
  token: Token,
  login: { username: string; password: string },
  validateOnly: boolean,
): Promise<{ account: CalendarAccountView; calendars: CalendarView[] }> {
  const r = await rpc<Partial<CalendarAccountView> & { calendars?: Partial<CalendarView>[] }>(
    token,
    "CreateCalendarAccount",
    { calendarAccount: { kind: "KIND_CALDAV", provider: "icloud", ...login }, validateOnly },
  );
  return { account: accountView(r), calendars: (r.calendars ?? []).map(calendarView) };
}

/** Checks a calendar link (`validateOnly`) or adds it. The URL is never sent back. */
export async function addCalendarLink(
  token: Token,
  link: { feedUrl: string; displayName?: string },
  validateOnly: boolean,
): Promise<{ account: CalendarAccountView; calendars: CalendarView[]; eventCount: number }> {
  const r = await rpc<
    Partial<CalendarAccountView> & { calendars?: Partial<CalendarView>[]; eventCount?: number }
  >(token, "CreateCalendarAccount", {
    calendarAccount: { kind: "KIND_ICS", ...link },
    validateOnly,
  });
  return {
    account: accountView(r),
    calendars: (r.calendars ?? []).map(calendarView),
    eventCount: r.eventCount ?? 0,
  };
}

export async function replaceLink(
  token: Token,
  account: string,
  feedUrl: string,
): Promise<CalendarAccountView> {
  return accountView(
    await rpc(token, "UpdateCalendarAccount", {
      calendarAccount: { name: account, feedUrl },
      updateMask: "feedUrl",
    }),
  );
}

export async function replacePassword(
  token: Token,
  account: string,
  password: string,
): Promise<CalendarAccountView> {
  return accountView(
    await rpc(token, "UpdateCalendarAccount", {
      calendarAccount: { name: account, password },
      updateMask: "password",
    }),
  );
}

export async function syncCalendarAccount(
  token: Token,
  account: string,
): Promise<CalendarAccountView> {
  return accountView(await rpc(token, "SyncCalendarAccount", { name: account }));
}

export function deleteCalendarAccount(token: Token, account: string): Promise<unknown> {
  return rpc(token, "DeleteCalendarAccount", { name: account });
}

export async function listCalendars(token: Token, account: string): Promise<CalendarView[]> {
  const r = await rpc<{ calendars?: Partial<CalendarView>[] }>(token, "ListCalendars", {
    parent: account,
  });
  return (r.calendars ?? []).map(calendarView);
}

export async function updateCalendar(
  token: Token,
  name: string,
  change: Partial<Pick<CalendarView, "category" | "enabled" | "forceReadOnly">>,
): Promise<CalendarView> {
  return calendarView(
    await rpc(token, "UpdateCalendar", {
      calendar: { name, ...change },
      updateMask: Object.keys(change).join(","),
    }),
  );
}

export async function getCalendarPreferences(token: Token): Promise<CalendarPreferencesView> {
  const r = await rpc<Partial<CalendarPreferencesView>>(token, "GetCalendarSettings", {
    name: "calendarSettings",
  });
  return { defaultCalendar: r.defaultCalendar ?? "", keywordRules: r.keywordRules ?? [] };
}

export async function updateCalendarPreferences(
  token: Token,
  change: Partial<CalendarPreferencesView>,
): Promise<CalendarPreferencesView> {
  const r = await rpc<Partial<CalendarPreferencesView>>(token, "UpdateCalendarSettings", {
    calendarSettings: { name: "calendarSettings", ...change },
    updateMask: Object.keys(change).join(","),
  });
  return { defaultCalendar: r.defaultCalendar ?? "", keywordRules: r.keywordRules ?? [] };
}

/** The error a service sent ("tasks_inbox must be a .md file…"), to show beside a field. */
export class ServiceError extends Error {}

/**
 * First run: adds this device using the setup code the server printed, and returns the new
 * device's token to keep.
 */
export async function setUpDevice(code: string, displayName: string): Promise<string> {
  const device = await call<{ token: string }>(
    code,
    "/dashboardify.v1.DeviceService/CreateDevice",
    {
      method: "POST",
      body: JSON.stringify({ device: { displayName }, requestId: randomKey() }),
    },
  );
  return device.token;
}

/** randomUUID needs HTTPS; over plain HTTP on the tailnet fall back to random bytes. */
export function randomKey(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Each day's workouts and walks from `start` to `end` (YYYY-MM-DD, inclusive). */
export async function fetchActivity(
  token: Token,
  start: string,
  end: string,
): Promise<ActivityDayView[]> {
  const query = [dateQuery("startDate", start), dateQuery("endDate", end)].join("&");
  const v = fromJson(
    ListActivityDaysResponseSchema,
    await call<JsonValue>(token, `/v1/activityDays?${query}`),
  );
  return v.days.map((d) => ({
    date: `${d.date?.year}-${pad(d.date?.month)}-${pad(d.date?.day)}`,
    steps: d.steps,
    wornMin: d.wornMinutes,
    workouts: d.workouts.map(workoutView),
    walks: d.walks.map((w) => ({
      start: ms(w.startTime),
      end: ms(w.endTime),
      minutes: w.durationMinutes,
      steps: w.steps,
      cadence: w.cadence,
      briskMin: w.briskMinutes,
    })),
    lifting: d.lifting
      ? {
          exercises: d.lifting.exercises,
          sets: d.lifting.sets,
          volumeLb: d.lifting.volumePounds,
          matched: d.lifting.matched,
        }
      : null,
  }));
}

/** One workout with its heart rate and, for lifting, its sets. */
export async function fetchWorkout(token: Token, name: string): Promise<WorkoutDetail> {
  return workoutDetail(fromJson(WorkoutSchema, await call<JsonValue>(token, `/v1/${name}`)));
}

/** Say what a workout was: a kind, "none" for not a workout, or "" to take it back. */
export async function reviewWorkout(
  token: Token,
  name: string,
  kind: string,
): Promise<WorkoutDetail> {
  const body = JSON.stringify({ kind });
  const v = await call<JsonValue>(token, `/v1/${name}:review`, { method: "POST", body });
  return workoutDetail(fromJson(WorkoutSchema, v));
}

export type SleepStage = "awake" | "light" | "deep" | "rem";

/** A night's sleep; times are epoch ms. Stage fields are null for a night without stages. */
export interface NightView {
  name: string;
  bed: number;
  onset: number;
  wake: number;
  asleepMin: number;
  sleepScore: number;
  lightMin: number | null;
  deepMin: number | null;
  remMin: number | null;
  stagesPlausible: boolean | null;
  stages: { start: number; end: number; stage: SleepStage }[];
}

const STAGES: Record<number, SleepStage> = {
  [StageRun_Stage.AWAKE]: "awake",
  [StageRun_Stage.LIGHT]: "light",
  [StageRun_Stage.DEEP]: "deep",
  [StageRun_Stage.REM]: "rem",
};

/** The night you woke from on `date` (YYYY-MM-DD), with its stage runs. */
export async function fetchNight(token: Token, date: string): Promise<NightView> {
  const n = fromJson(NightSchema, await call<JsonValue>(token, `/v1/days/${date}/night`));
  return {
    name: n.name,
    bed: ms(n.bedTime),
    onset: ms(n.onsetTime),
    wake: ms(n.wakeTime),
    asleepMin: n.asleepMinutes,
    sleepScore: n.sleepScore,
    lightMin: n.lightMinutes ?? null,
    deepMin: n.deepMinutes ?? null,
    remMin: n.remMinutes ?? null,
    stagesPlausible: n.stagesPlausible ?? null,
    // An unspecified stage would be a server bug; leaving it out keeps the hypnogram honest.
    stages: n.stages.flatMap((r) => {
      const stage = STAGES[r.stage];
      return stage ? [{ start: ms(r.startTime), end: ms(r.endTime), stage }] : [];
    }),
  };
}

/** One signal over the day: a value per bucket from the day's start, null where none came. */
export interface TraceSeriesView {
  bucketMin: number;
  values: (number | null)[];
}

export type TraceSpanKind = "sleep" | "workout" | "walk" | "notWorn";

export interface DayTraceView {
  start: number;
  /** The next midnight, or now for today. */
  end: number;
  heartRate: TraceSeriesView & { low: (number | null)[]; high: (number | null)[] };
  steps: TraceSeriesView;
  skinTemp: TraceSeriesView;
  /** What zones are measured against; null without a profile. */
  maxHr: number | null;
  spans: { kind: TraceSpanKind; start: number; end: number; workoutKind: string }[];
}

const SPAN_KINDS: Record<number, TraceSpanKind> = {
  [TraceSpan_Kind.SLEEP]: "sleep",
  [TraceSpan_Kind.WORKOUT]: "workout",
  [TraceSpan_Kind.WALK]: "walk",
  [TraceSpan_Kind.NOT_WORN]: "notWorn",
};

/** A day of heart rate, steps and skin temperature (docs/day-trace.md). */
export async function fetchDayTrace(token: Token, date: string): Promise<DayTraceView> {
  const t = fromJson(DayTraceSchema, await call<JsonValue>(token, `/v1/days/${date}/trace`));
  const kind = (k: TraceSeries_Kind) => t.series.find((s) => s.kind === k);
  const hr = kind(TraceSeries_Kind.HEART_RATE);
  const missing = new Set(hr?.missingIndexes ?? []);
  const withGaps = (values: number[] = []) => values.map((v, i) => (missing.has(i) ? null : v));
  return {
    start: ms(t.startTime),
    end: ms(t.endTime),
    heartRate: { ...seriesView(hr), low: withGaps(hr?.low), high: withGaps(hr?.high) },
    steps: seriesView(kind(TraceSeries_Kind.STEPS)),
    skinTemp: seriesView(kind(TraceSeries_Kind.SKIN_TEMPERATURE)),
    maxHr: t.maxHeartRate ?? null,
    spans: t.spans.flatMap((s) => {
      const spanKind = SPAN_KINDS[s.kind];
      return spanKind
        ? [
            {
              kind: spanKind,
              start: ms(s.startTime),
              end: ms(s.endTime),
              workoutKind: s.workoutKind,
            },
          ]
        : [];
    }),
  };
}

function seriesView(series: TraceSeries | undefined): TraceSeriesView {
  const missing = new Set(series?.missingIndexes ?? []);
  return {
    bucketMin: (series?.bucketSeconds ?? 60) / 60,
    values: (series?.values ?? []).map((v, i) => (missing.has(i) ? null : v)),
  };
}

const STATUSES = {
  [WorkoutStatus.DETECTED]: "detected",
  [WorkoutStatus.POSSIBLE]: "possible",
  [WorkoutStatus.CONFIRMED]: "confirmed",
  [WorkoutStatus.DISMISSED]: "dismissed",
} as const;

function workoutView(w: Workout): WorkoutView {
  return {
    name: w.name,
    kind: w.kind,
    status: STATUSES[w.status as keyof typeof STATUSES] ?? "detected",
    start: ms(w.startTime),
    end: ms(w.endTime),
    minutes: w.durationMinutes,
    avgHr: w.averageHeartRate,
    maxHr: w.maxHeartRate,
    strain: w.strain,
    calories: w.calories,
    distanceMeters: w.distanceMeters,
    stravaActivityId: w.stravaActivityId?.toString(),
  };
}

function workoutDetail(w: Workout): WorkoutDetail {
  return {
    ...workoutView(w),
    heartRate: w.heartRate,
    heartRateStart: ms(w.heartRateStartTime),
    sets: w.sets.map((s) => ({
      exercise: s.exercise,
      exerciseIndex: s.exerciseIndex,
      weight: s.weight ?? null,
      unit: s.unit,
      reps: s.reps,
      warmUp: s.warmUp,
      start: s.startTime ? ms(s.startTime) : null,
      peak: s.peakTime ? ms(s.peakTime) : null,
      end: s.endTime ? ms(s.endTime) : null,
      peakHr: s.peakHeartRate ?? null,
    })),
  };
}

function dateQuery(field: string, date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${field}.year=${year}&${field}.month=${month}&${field}.day=${day}`;
}

function pad(n: number | undefined): string {
  return String(n ?? 0).padStart(2, "0");
}

function ms(t: { seconds: bigint; nanos: number } | undefined): number {
  return Number(t?.seconds ?? 0n) * 1000 + Math.floor((t?.nanos ?? 0) / 1e6);
}

// ---- Lists (docs/lists.md) ----

export interface ListItemView {
  /** "lists/shopping/items/k3f9a2"; changes when the text does. */
  name: string;
  text: string;
  note: string;
  done: boolean;
  section: string;
}

export interface ListView {
  /** "shopping", for the address: #/lists/shopping. */
  slug: string;
  title: string;
  path: string;
  openCount: number;
  /** Empty in fetchLists; the sections in note order otherwise. Title "" is before any heading. */
  sections: { title: string; items: ListItemView[] }[];
  etag: string;
}

interface ListJson {
  name: string;
  title?: string;
  path?: string;
  openCount?: number;
  sections?: { title?: string; items?: Partial<ListItemView>[] }[];
  etag?: string;
}

function listView(json: ListJson): ListView {
  return {
    slug: json.name.replace(/^lists\//, ""),
    title: json.title ?? "",
    path: json.path ?? "",
    openCount: json.openCount ?? 0,
    sections: (json.sections ?? []).map((s) => ({
      title: s.title ?? "",
      items: (s.items ?? []).map(listItemView),
    })),
    etag: json.etag ?? "",
  };
}

function listItemView(json: Partial<ListItemView>): ListItemView {
  return {
    name: json.name ?? "",
    text: json.text ?? "",
    note: json.note ?? "",
    done: json.done ?? false,
    section: json.section ?? "",
  };
}

export async function fetchLists(token: Token): Promise<ListView[]> {
  const body = await call<{ lists?: ListJson[] }>(token, "/v1/lists");
  return (body.lists ?? []).map(listView);
}

export async function fetchList(token: Token, slug: string): Promise<ListView> {
  return listView(await call<ListJson>(token, `/v1/lists/${encodeURIComponent(slug)}`));
}

export async function createList(token: Token, title: string): Promise<ListView> {
  const body = JSON.stringify({ title });
  return listView(await call<ListJson>(token, "/v1/lists", { method: "POST", body }));
}

/** Adds what was typed; commas add several. `section` "" is before the first heading. */
export async function addListItems(
  token: Token,
  slug: string,
  text: string,
  section = "",
): Promise<unknown> {
  const body = JSON.stringify({ texts: [text], section });
  return call(token, `/v1/lists/${encodeURIComponent(slug)}/items`, { method: "POST", body });
}

/** Moves an item to the end of `section` ("" is before the first heading). */
export function moveListItem(token: Token, name: string, section: string): Promise<unknown> {
  return call(token, `/v1/${name}?updateMask=section`, {
    method: "PATCH",
    body: JSON.stringify({ section }),
  });
}

export function setListItemDone(token: Token, name: string, done: boolean): Promise<unknown> {
  return call(token, `/v1/${name}?updateMask=done`, {
    method: "PATCH",
    body: JSON.stringify({ done }),
  });
}

export async function clearDoneItems(token: Token, slug: string): Promise<ListView> {
  return listView(
    await call<ListJson>(token, `/v1/lists/${encodeURIComponent(slug)}:clearDone`, {
      method: "POST",
      body: "{}",
    }),
  );
}

// ---- Habits (docs/habits.md) ----

interface DateJson {
  year?: number;
  month?: number;
  day?: number;
}

interface HabitJson {
  name: string;
  displayName?: string;
  schedule?: { kind?: string; timesPerWeek?: number; days?: string[] };
  auto?: string;
  color?: string;
  state?: string;
  startDate?: DateJson;
  progress?: Partial<Omit<HabitView["progress"], "day" | "unit">> & {
    day?: DateJson;
    unit?: string;
  };
  etag?: string;
}

const DAY_NAMES = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const MARKS: Record<string, DayMark> = {
  MARK_DONE: "done",
  MARK_OPEN: "open",
  MARK_PENDING: "pending",
  MARK_BEFORE_START: "before",
};

function isoDate(date: DateJson | undefined): string {
  const { year = 1970, month = 1, day = 1 } = date ?? {};
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function dateJson(date: string): DateJson {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function habitView(json: HabitJson): HabitView {
  return {
    name: json.name,
    id: json.name.replace(/^habits\//, ""),
    displayName: json.displayName ?? "",
    schedule: scheduleView(json.schedule),
    auto: json.auto ?? "",
    color: json.color ?? "",
    state: (json.state?.replace("STATE_", "").toLowerCase() ?? "active") as HabitView["state"],
    startDate: isoDate(json.startDate),
    progress: progressView(json.progress ?? {}),
    etag: json.etag ?? "",
  };
}

/** Protobuf JSON leaves out zeros and falses. */
function progressView(p: NonNullable<HabitJson["progress"]>): HabitView["progress"] {
  return {
    day: isoDate(p.day),
    streak: p.streak ?? 0,
    unit: p.unit === "UNIT_WEEK" ? "week" : "day",
    atRisk: p.atRisk ?? false,
    recentDone: p.recentDone ?? 0,
    recentOf: p.recentOf ?? 0,
    thisWeek: p.thisWeek ?? 0,
    due: p.due ?? false,
    done: p.done ?? false,
  };
}

function scheduleView(json: HabitJson["schedule"]): HabitSchedule {
  const days = (json?.days ?? []).map((d) => DAY_NAMES.indexOf(d) + 1).filter((d) => d > 0);
  if (json?.kind === "KIND_WEEKLY") {
    return { kind: "weekly", times: json.timesPerWeek ?? 1, days };
  }
  return { kind: json?.kind === "KIND_DAYS" ? "days" : "daily", times: 3, days };
}

function scheduleJson(schedule: HabitSchedule) {
  if (schedule.kind === "weekly") {
    return { kind: "KIND_WEEKLY", timesPerWeek: schedule.times };
  }
  if (schedule.kind === "days") {
    return { kind: "KIND_DAYS", days: schedule.days.map((d) => DAY_NAMES[d - 1]) };
  }
  return { kind: "KIND_DAILY" };
}

/** What the form sends when adding or editing a habit. */
export interface HabitInput {
  displayName: string;
  schedule: HabitSchedule;
  auto: string;
  color: string;
}

function habitJson(input: Partial<HabitInput> & { state?: HabitView["state"] }) {
  return {
    ...(input.displayName !== undefined && { displayName: input.displayName }),
    ...(input.schedule && { schedule: scheduleJson(input.schedule) }),
    ...(input.auto !== undefined && { auto: input.auto }),
    ...(input.color !== undefined && { color: input.color }),
    ...(input.state && { state: `STATE_${input.state.toUpperCase()}` }),
  };
}

export async function fetchHabits(token: Token): Promise<HabitView[]> {
  const body = await call<{ habits?: HabitJson[] }>(token, "/v1/habits");
  return (body.habits ?? []).map(habitView);
}

/** How each day went from `from` to `to`, for the grid. */
export async function fetchHabitDays(
  token: Token,
  id: string,
  from: string,
  to: string,
): Promise<HabitDayView[]> {
  const [fy, fm, fd] = from.split("-");
  const [ty, tm, td] = to.split("-");
  const query = `start_date.year=${fy}&start_date.month=${fm}&start_date.day=${fd}&end_date.year=${ty}&end_date.month=${tm}&end_date.day=${td}`;
  const body = await call<{
    days?: { date?: DateJson; mark?: string; scheduled?: boolean; ticked?: boolean }[];
  }>(token, `/v1/habits/${encodeURIComponent(id)}/days?${query}`);
  return (body.days ?? []).map((d) => ({
    date: isoDate(d.date),
    mark: MARKS[d.mark ?? ""] ?? "open",
    scheduled: d.scheduled ?? false,
    ticked: d.ticked ?? false,
  }));
}

/** Ticks or unticks a day by hand. */
export async function markHabit(
  token: Token,
  id: string,
  day: string,
  done: boolean,
): Promise<HabitView> {
  const body = JSON.stringify({ day: dateJson(day), done });
  return habitView(
    await call<HabitJson>(token, `/v1/habits/${encodeURIComponent(id)}:mark`, {
      method: "POST",
      body,
    }),
  );
}

export async function createHabit(token: Token, input: HabitInput): Promise<HabitView> {
  const body = JSON.stringify(habitJson(input));
  return habitView(await call<HabitJson>(token, "/v1/habits", { method: "POST", body }));
}

/** Changes the fields given; a masked field left empty (no rule, no colour) clears it. */
export async function updateHabit(
  token: Token,
  id: string,
  change: Partial<HabitInput> & { state?: HabitView["state"] },
): Promise<HabitView> {
  const mask = Object.keys(change).join(",");
  return habitView(
    await call<HabitJson>(token, `/v1/habits/${encodeURIComponent(id)}?updateMask=${mask}`, {
      method: "PATCH",
      body: JSON.stringify({ name: `habits/${id}`, ...habitJson(change) }),
    }),
  );
}

export async function fetchHabitFacts(token: Token): Promise<FactView[]> {
  const body = await call<{ facts?: Partial<FactView>[] }>(token, "/v1/habitFacts");
  return (body.facts ?? []).map((f) => ({
    name: f.name ?? "",
    label: f.label ?? "",
    kind: f.kind ?? "count",
    night: f.night ?? false,
    defaultRule: f.defaultRule ?? "",
  }));
}

// ---- Lifting (docs/lifting.md) ----

export interface WorkSetView {
  /** Null for bodyweight. */
  weight: number | null;
  reps: number;
  warmUp: boolean;
}

export interface SessionView {
  /** YYYY-MM-DD */
  date: string;
  sets: WorkSetView[];
  topWeight: number | null;
  repsAtTop: number[];
  est1rm: number | null;
  progress: "weight" | "reps" | "same" | "down" | "";
  restSeconds: number | null;
  peakHr: number | null;
  /** "heaviest", "est_one_rep_max", "at_top": the records first reached that day. */
  records: string[];
}

export interface ExerciseView {
  /** "chest-press", for the address: #/lifting/chest-press. */
  slug: string;
  title: string;
  aliases: string[];
  path: string;
  unit: "lb" | "kg";
  range: { low: number; high: number; step: number };
  /** Newest first; only the last one in fetchExercises. */
  sessions: SessionView[];
  records: {
    heaviest: { value: number; date: string } | null;
    est1rm: { value: number; date: string } | null;
    atTop: { reps: number[]; date: string } | null;
  };
  next: { sets: WorkSetView[]; reason: string } | null;
}

interface SetJson {
  weight?: number;
  reps?: number;
  warmUp?: boolean;
}

interface ExerciseJson {
  name: string;
  title?: string;
  aliases?: string[];
  path?: string;
  unit?: string;
  repRange?: { low?: number; high?: number; step?: number };
  sessions?: {
    date?: DateJson;
    sets?: SetJson[];
    topWeight?: number;
    repsAtTop?: number[];
    estOneRepMax?: number;
    progress?: string;
    restSeconds?: number;
    peakHeartRate?: number;
    records?: string[];
  }[];
  records?: {
    heaviest?: number;
    heaviestDate?: DateJson;
    estOneRepMax?: number;
    estOneRepMaxDate?: DateJson;
    repsAtTop?: number[];
    repsAtTopDate?: DateJson;
  };
  nextTime?: { sets?: SetJson[]; reason?: string };
}

function workSetView(s: SetJson): WorkSetView {
  return { weight: s.weight ?? null, reps: s.reps ?? 0, warmUp: s.warmUp ?? false };
}

function exerciseView(json: ExerciseJson): ExerciseView {
  return {
    slug: json.name.replace(/^exercises\//, ""),
    title: json.title ?? "",
    aliases: json.aliases ?? [],
    path: json.path ?? "",
    unit: json.unit === "kg" ? "kg" : "lb",
    range: { low: 8, high: 12, step: 5, ...json.repRange },
    sessions: (json.sessions ?? []).map(sessionView),
    records: recordsView(json.records ?? {}),
    next: nextView(json.nextTime),
  };
}

function nextView(next: ExerciseJson["nextTime"]): ExerciseView["next"] {
  return next ? { sets: (next.sets ?? []).map(workSetView), reason: next.reason ?? "" } : null;
}

type SessionJson = NonNullable<ExerciseJson["sessions"]>[number];

function sessionView(s: SessionJson): SessionView {
  return {
    date: isoDate(s.date),
    sets: (s.sets ?? []).map(workSetView),
    topWeight: s.topWeight ?? null,
    repsAtTop: s.repsAtTop ?? [],
    est1rm: s.estOneRepMax ?? null,
    progress: (s.progress ?? "") as SessionView["progress"],
    restSeconds: s.restSeconds ?? null,
    peakHr: s.peakHeartRate ?? null,
    records: s.records ?? [],
  };
}

function recordsView(r: NonNullable<ExerciseJson["records"]>): ExerciseView["records"] {
  const best = (value: number | undefined, date: DateJson | undefined) =>
    value === undefined ? null : { value, date: isoDate(date) };
  return {
    heaviest: best(r.heaviest, r.heaviestDate),
    est1rm: best(r.estOneRepMax, r.estOneRepMaxDate),
    atTop: r.repsAtTop?.length ? { reps: r.repsAtTop, date: isoDate(r.repsAtTopDate) } : null,
  };
}

/** With `before` (YYYY-MM-DD), only sessions before that day count, as the log screen needs. */
export async function fetchExercises(token: Token, before?: string): Promise<ExerciseView[]> {
  const [year, month, day] = (before ?? "").split("-");
  const query = before
    ? `?before.year=${year}&before.month=${Number(month)}&before.day=${Number(day)}`
    : "";
  const body = await call<{ exercises?: ExerciseJson[] }>(token, `/v1/exercises${query}`);
  return (body.exercises ?? []).map(exerciseView);
}

export async function fetchExercise(token: Token, slug: string): Promise<ExerciseView> {
  return exerciseView(await call<ExerciseJson>(token, `/v1/exercises/${encodeURIComponent(slug)}`));
}

/** Writes `reps` and `step` to the exercise's note. */
export async function setRepRange(
  token: Token,
  slug: string,
  range: ExerciseView["range"],
): Promise<ExerciseView> {
  const body = JSON.stringify({ repRange: range });
  return exerciseView(
    await call<ExerciseJson>(token, `/v1/exercises/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body,
    }),
  );
}

export interface LoggedExerciseView {
  /** "chest-press" */
  slug: string;
  title: string;
  unit: "lb" | "kg";
  sets: WorkSetView[];
}

export interface WorkoutLogView {
  /** YYYY-MM-DD */
  date: string;
  exercises: LoggedExerciseView[];
  etag: string;
}

interface WorkoutLogJson {
  name: string;
  exercises?: { name: string; title?: string; unit?: string; sets?: SetJson[] }[];
  etag?: string;
}

function workoutLogView(json: WorkoutLogJson): WorkoutLogView {
  return {
    date: json.name.split("/")[1] ?? "",
    exercises: (json.exercises ?? []).map((e) => ({
      slug: e.name.split("/").pop() ?? "",
      title: e.title ?? "",
      unit: e.unit === "kg" ? "kg" : "lb",
      sets: (e.sets ?? []).map(workSetView),
    })),
    etag: json.etag ?? "",
  };
}

export async function fetchWorkoutLog(token: Token, date: string): Promise<WorkoutLogView> {
  return workoutLogView(await call<WorkoutLogJson>(token, `/v1/days/${date}/lifting`));
}

/** Replaces one exercise's sets in the day's note; `title` adds one never logged before. */
export async function saveLoggedExercise(
  token: Token,
  date: string,
  exercise: { slug: string; title: string; unit: string; sets: WorkSetView[] },
  etag: string,
): Promise<WorkoutLogView> {
  const sets = exercise.sets.map((s) => ({
    ...(s.weight === null ? {} : { weight: s.weight }),
    reps: s.reps,
    warmUp: s.warmUp,
  }));
  const body = JSON.stringify({ title: exercise.title, unit: exercise.unit, sets });
  const path = `/v1/days/${date}/lifting/exercises/${exercise.slug}?etag=${encodeURIComponent(etag)}`;
  return workoutLogView(await call<WorkoutLogJson>(token, path, { method: "PATCH", body }));
}

export async function removeLoggedExercise(
  token: Token,
  date: string,
  slug: string,
  etag: string,
): Promise<WorkoutLogView> {
  const path = `/v1/days/${date}/lifting/exercises/${slug}?etag=${encodeURIComponent(etag)}`;
  return workoutLogView(await call<WorkoutLogJson>(token, path, { method: "DELETE" }));
}

/** When reminders go, for every device; `publicKey` is what a browser subscribes with. */
export interface NotificationSettingsView {
  eventOffsetMinutes: number[];
  taskReminders: boolean;
  publicKey: string;
}

/** A browser that gets reminders. Its endpoint and keys are never returned. */
export interface PushSubscriptionView {
  /** "pushSubscriptions/{id}" */
  name: string;
  displayName: string;
  /** `devices/<id>` or `tailnet:<login>`. */
  device: string;
  createTime: string;
}

function notifications<T>(token: Token, method: string, body: Json): Promise<T> {
  return call<T>(token, `/dashboardify.v1.NotificationService/${method}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function notificationSettingsView(json: Partial<NotificationSettingsView>) {
  return {
    eventOffsetMinutes: json.eventOffsetMinutes ?? [],
    taskReminders: json.taskReminders ?? false,
    publicKey: json.publicKey ?? "",
  };
}

export async function getNotificationSettings(token: Token): Promise<NotificationSettingsView> {
  return notificationSettingsView(
    await notifications(token, "GetNotificationSettings", { name: "notificationSettings" }),
  );
}

/** Changes the given fields only; empty offsets turn event reminders off. */
export async function updateNotificationSettings(
  token: Token,
  change: Partial<Pick<NotificationSettingsView, "eventOffsetMinutes" | "taskReminders">>,
): Promise<NotificationSettingsView> {
  return notificationSettingsView(
    await notifications(token, "UpdateNotificationSettings", {
      notificationSettings: { name: "notificationSettings", ...change },
      updateMask: Object.keys(change).join(","),
    }),
  );
}

export async function listPushSubscriptions(token: Token): Promise<PushSubscriptionView[]> {
  const { pushSubscriptions } = await notifications<{
    pushSubscriptions?: Partial<PushSubscriptionView>[];
  }>(token, "ListPushSubscriptions", {});
  return (pushSubscriptions ?? []).map((s) => ({
    name: s.name ?? "",
    displayName: s.displayName ?? "",
    device: s.device ?? "",
    createTime: s.createTime ?? "",
  }));
}

/** Adds this browser for the signed-in device; the same endpoint again replaces its keys. */
export function createPushSubscription(
  token: Token,
  subscription: { endpoint: string; p256dh: string; auth: string; displayName: string },
): Promise<PushSubscriptionView> {
  return notifications(token, "CreatePushSubscription", { pushSubscription: subscription });
}

export function deletePushSubscription(token: Token, name: string): Promise<unknown> {
  return notifications(token, "DeletePushSubscription", { name });
}

/** Sends "Notifications work" to the signed-in device's browsers. */
export async function testNotification(token: Token): Promise<{ sent: number; failed: number }> {
  const result = await notifications<{ sent?: number; failed?: number }>(
    token,
    "TestNotification",
    {},
  );
  return { sent: result.sent ?? 0, failed: result.failed ?? 0 };
}

/** A book from Readwise Books. Dates are YYYY-MM-DD. */
export interface BookView {
  title: string;
  author: string;
  progress: number;
  started: string | null;
  finished: string | null;
  cover: string | null;
}

/** A year of reading (docs/readwise.md#books-page). */
export interface ReadingYearView {
  year: number;
  goal: number;
  finished: BookView[];
  reading: BookView[];
  /** Minutes read in each month, January first. */
  monthMinutes: number[];
  readingDays: number;
}

interface BookJson {
  title?: string;
  author?: string;
  progress?: number;
  startDate?: DateJson;
  finishDate?: DateJson;
  coverUri?: string;
}

/** The year, or null while Readwise isn't connected. */
export async function fetchReadingYear(
  token: Token,
  year: number,
): Promise<ReadingYearView | null> {
  let body: {
    goal?: number;
    finished?: BookJson[];
    reading?: BookJson[];
    monthMinutes?: number[];
    readingDays?: number;
  };
  try {
    body = await call(token, `/v1/readingYears/${year}`);
  } catch (error) {
    if (error instanceof ServiceError && /readwise connect/i.test(error.message)) {
      return null;
    }
    throw error;
  }
  const months = body.monthMinutes ?? [];
  return {
    year,
    goal: body.goal ?? 0,
    finished: (body.finished ?? []).map(bookView),
    reading: (body.reading ?? []).map(bookView),
    monthMinutes: Array.from({ length: 12 }, (_, i) => months[i] ?? 0),
    readingDays: body.readingDays ?? 0,
  };
}

function bookView(b: BookJson): BookView {
  return {
    title: b.title ?? "",
    author: b.author ?? "",
    progress: b.progress ?? 0,
    started: b.startDate ? isoDate(b.startDate) : null,
    finished: b.finishDate ? isoDate(b.finishDate) : null,
    cover: b.coverUri || null,
  };
}
