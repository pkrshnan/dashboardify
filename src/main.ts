import { rmSync } from "node:fs";
import homepage from "../web/index.html";
import { CalendarAccounts } from "./calendar/accounts";
import { AgendaWriter } from "./calendar/agenda-block";
import { EventCache } from "./calendar/cache";
import { cacheSource } from "./calendar/source";
import { CalendarSync } from "./calendar/sync";
import { DailySummary } from "./health/daily-summary";
import { DerivedStore } from "./health/derived-store";
import { RawStore } from "./health/raw-store";
import { SummaryScheduler } from "./health/scheduler";
import { LiftingStore } from "./lifting/lifting-store";
import { ExerciseNotes } from "./lifting/note-sync";
import { Notifier } from "./notifications/notifier";
import { PushStore } from "./notifications/push-store";
import { ReminderScheduler } from "./notifications/scheduler";
import { PHOTON_URL, Photon } from "./places/photon";
import { ReadwiseAccounts } from "./readwise/account";
import { ReadingCache, readingSource } from "./readwise/cache";
import { ReadwiseClient } from "./readwise/client";
import { ReadwiseSync } from "./readwise/sync";
import { connectICloud } from "./server/api/calendar-accounts";
import { createApp } from "./server/app";
import { type Config, loadStartup } from "./server/config";
import { lockPath } from "./settings/rotate";
import { openSettings } from "./settings/startup";
import type { SettingsStore } from "./settings/store";
import { StravaAccounts } from "./strava/account";
import { RunCache } from "./strava/cache";
import { StravaClient } from "./strava/client";
import { StravaSync } from "./strava/sync";
import { TaskStore } from "./vault/task-store";
import { localDate } from "./vault/time";
import { Vault } from "./vault/vault";

const HOUR_MS = 3_600_000;

/** Health summaries rerun after strap uploads, and hourly for today in case nothing arrives. */
function startHealthSummaries(config: Config, summary: DailySummary): SummaryScheduler {
  const scheduler = new SummaryScheduler(summary, config.timeZone);
  const today = () => localDate(new Date(), config.timeZone);
  scheduler.touchDate(today());
  setInterval(() => scheduler.touchDate(today()), HOUR_MS);
  return scheduler;
}

/** Strava runs are polled into strava-cache.db; a day whose runs changed is recomputed. */
function startStrava(
  store: SettingsStore,
  config: Config,
  cache: RunCache,
  scheduler: SummaryScheduler,
): void {
  const accounts = new StravaAccounts(store);
  new StravaSync({
    accounts,
    cache,
    client: new StravaClient(accounts),
    timeZone: config.timeZone,
    onChanged: (dates) => {
      for (const date of dates) {
        scheduler.touchDate(date);
      }
    },
  }).start();
}

/** Readwise is polled into readwise-cache.db; the habit facts read it on request. */
function startReadwise(store: SettingsStore, config: Config, cache: ReadingCache) {
  const accounts = new ReadwiseAccounts(store);
  new ReadwiseSync({
    accounts,
    cache,
    client: new ReadwiseClient(accounts),
    timeZone: config.timeZone,
  }).start();
  return readingSource(accounts, cache);
}

/** server.lock holds our pid while we run, so `bun run settings rotate-key` refuses. */
async function holdLock(dataPath: string): Promise<void> {
  const path = lockPath(dataPath);
  await Bun.write(path, String(process.pid));
  const release = () => {
    rmSync(path, { force: true });
    process.exit(0);
  };
  process.on("SIGINT", release);
  process.on("SIGTERM", release);
}

if (import.meta.main) {
  const opened = await openSettings(loadStartup(), process.env);
  await holdLock(opened.config.dataPath);
  const { config, devices, general, tailnet } = opened;
  const accounts = new CalendarAccounts(opened.store);
  // The home screen reads the cache; syncing rebuilds it if it is missing.
  const cache = await EventCache.open(config.dataPath);
  const calendar = cacheSource(cache, accounts);
  const vault = new Vault(config.vaultPath, config.timeZone);
  await vault.renameLowercasePaths();
  // Today's events go into the daily note's agenda block after each sync that changes them.
  const agenda = new AgendaWriter(vault, calendar, config.timeZone);
  const calendarSync = new CalendarSync({
    accounts,
    cache,
    connect: connectICloud,
    timeZone: config.timeZone,
    onPass: () => (accounts.list().length > 0 ? agenda.write() : Promise.resolve(false)),
  });
  calendarSync.start();
  const runs = await RunCache.open(config.dataPath);
  const derived = new DerivedStore(config.healthDerivedPath);
  const summary = new DailySummary(
    new RawStore(config.healthRawPath),
    derived,
    vault,
    config.timeZone,
    Date.now,
    runs,
  );
  const scheduler = startHealthSummaries(config, summary);
  startStrava(opened.store, config, runs, scheduler);
  const reading = await ReadingCache.open(config.dataPath);
  const readwise = startReadwise(opened.store, config, reading);
  // Lifting/<Title>.md follows the daily notes' Workouts.
  new ExerciseNotes({
    vault,
    lifting: new LiftingStore(vault),
    setsOn: (date) => derived.readAll("sets", date),
    today: () => localDate(new Date(), config.timeZone),
  }).start();
  // Reminders read the same calendar cache and vault the home screen does. The tasks come from
  // their own store, so its cache of what each note held is never used for an edit.
  const reminderTasks = new TaskStore(vault, () => general.get().tasksInbox);
  const notifier = new Notifier(new PushStore(opened.store));
  new ReminderScheduler({
    notifier,
    calendar,
    tasks: { list: () => reminderTasks.listPolled() },
    timeZone: config.timeZone,
  }).start();
  const app = createApp(config, {
    devices,
    tailnet,
    setupCode: opened.setupCode,
    calendar,
    reading: readwise,
    settings: {
      general,
      devices,
      calendars: { accounts, cache, sync: calendarSync },
      places: new Photon(process.env.PHOTON_URL || PHOTON_URL),
      notifier,
    },
    vault,
    onSamples: (_stream, day) => scheduler.touchUtcDay(day),
    // A review recomputes with the same summary, so Strava runs stay in.
    recompute: (date) => summary.run(date),
  });
  Bun.serve({
    port: config.port,
    // The web app: Bun bundles web/app.tsx and styles.css when the page is first requested.
    routes: { "/": homepage },
    fetch: app.fetch,
    development: process.env.NODE_ENV !== "production",
  });
  console.log(
    `dashboardify listening on :${config.port}, vault ${config.vaultPath}, data ${config.dataPath}, tz ${config.timeZone}`,
  );
}
