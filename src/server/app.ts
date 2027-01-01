import { join } from "node:path";
import { Hono } from "hono";
import { DailySummary } from "../health/daily-summary";
import { DerivedStore } from "../health/derived-store";
import { RawStore } from "../health/raw-store";
import { type CalendarSource, noCalendar } from "../home/calendar";
import { storeHomeDeps } from "../home/home";
import { RecordingStore } from "../journal/recording-store";
import { type ReadingCache, readingSource } from "../readwise/cache";
import type { DeviceMatcher } from "../settings/devices";
import type { SetupCode } from "../settings/setup-code";
import { TaskStore } from "../vault/task-store";
import { Vault } from "../vault/vault";
import type { ActivityDeps } from "./api/activity";
import type { ReadingDeps } from "./api/reading";
import { type AuthEnv, bearerAuth } from "./auth";
import type { Config } from "./config";
import { type JournalDeps, type SettingsDeps, v1Services } from "./routes/v1";
import { v1Transport } from "./routes/v1-transport";
import { webRoutes } from "./routes/web";
import type { TailnetAuth } from "./tailnet";

export interface AppDeps {
  devices: DeviceMatcher;
  settings?: SettingsDeps;
  setupCode?: SetupCode;
  tailnet?: () => TailnetAuth | null;
  vault?: Vault;
  onSamples?: (stream: string, day: string) => void;
  calendar?: CalendarSource;
  readwise?: { accounts: ReadingDeps["accounts"]; cache: ReadingCache };
  recompute?: (date: string) => Promise<unknown>;
  journal?: JournalDeps;
  now?: () => Date;
}

export function createApp(config: Config, deps: AppDeps): Hono<AuthEnv> {
  const vault = deps.vault ?? new Vault(config.vaultPath, config.timeZone);
  const general = deps.settings?.general;
  const tasks = new TaskStore(vault, general ? () => general.get().tasksInbox : config.tasksInbox);
  const { raw, derived, activity } = healthStores(config, deps, vault);
  const home = storeHomeDeps({
    vault,
    tasks,
    raw,
    derived,
    calendar: deps.calendar ?? noCalendar,
    timeZone: config.timeZone,
    reading: deps.readwise && readingSource(deps.readwise.accounts, deps.readwise.cache),
  });

  const tailnet = deps.tailnet ?? (() => config.tailnet ?? null);
  const app = new Hono<AuthEnv>();
  app.get("/healthz", (c) => c.json({ ok: true }));
  const v1 = v1Transport(
    v1Services(vault, tasks, raw, home, activity, deps.now, deps.onSamples, deps.settings, {
      journal: deps.journal ?? { store: new RecordingStore(join(config.dataPath, "journal")) },
      readwise: deps.readwise && {
        ...deps.readwise,
        timeZone: config.timeZone,
        now: deps.now ?? (() => new Date()),
      },
    }),
  );
  const api = new Hono<AuthEnv>();
  api.use("*", bearerAuth(deps.devices, tailnet, deps.setupCode));
  api.route("/", v1);
  app.route("/", webRoutes());
  app.route("/", api);
  app.notFound((c) => c.json({ error: "not found" }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal error" }, 500);
  });
  return app;
}

function healthStores(config: Config, deps: AppDeps, vault: Vault) {
  const raw = new RawStore(config.healthRawPath);
  const derived = new DerivedStore(config.healthDerivedPath);
  const summary = new DailySummary(raw, derived, vault, config.timeZone);
  const activity: ActivityDeps = {
    derived,
    raw,
    vault,
    timeZone: config.timeZone,
    recompute: deps.recompute ?? ((date: string) => summary.run(date)),
    now: () => (deps.now?.() ?? new Date()).getTime(),
  };
  return { raw, derived, activity };
}
