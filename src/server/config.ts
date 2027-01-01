import { dirname, join, resolve } from "node:path";
import { checkTimeZone, type StoredSettings } from "../settings/core";
import { parseTailnet, type TailnetAuth } from "./tailnet";

export interface Config {
  vaultPath: string;
  port: number;
  timeZone: string;
  healthRawPath: string;
  healthDerivedPath: string;
  tasksInbox: string;
  dataPath: string;
  keyFile?: string;
  tailnet?: TailnetAuth | null;
}

export type Startup = Pick<
  Config,
  "vaultPath" | "port" | "healthRawPath" | "healthDerivedPath" | "dataPath" | "keyFile"
>;

export type InForce = Pick<
  StoredSettings,
  "timeZone" | "tasksInbox" | "tailnetProxy" | "tailnetLogins"
>;

export function loadStartup(env: Record<string, string | undefined> = process.env): Startup {
  const vault = env.VAULT_PATH;
  if (!vault) {
    throw new Error("VAULT_PATH is required");
  }
  return {
    vaultPath: resolve(vault),
    port: Number(env.PORT ?? 8787),
    healthRawPath: resolve(env.HEALTH_RAW_PATH ?? join(dirname(resolve(vault)), "health-raw")),
    healthDerivedPath: resolve(
      env.HEALTH_DERIVED_PATH ?? join(dirname(resolve(vault)), "health-derived"),
    ),
    dataPath: resolve(env.DATA_PATH ?? "data"),
    keyFile: env.SECRET_KEY_FILE ? resolve(env.SECRET_KEY_FILE) : undefined,
  };
}

export function buildConfig(startup: Startup, settings: InForce): Config {
  const timeZone = settings.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  checkTimeZone(timeZone, "Settings time zone");
  return {
    ...startup,
    timeZone,
    tasksInbox: settings.tasksInbox,
    tailnet: tailnetFrom(settings),
  };
}

export function tailnetFrom(settings: InForce): TailnetAuth | null {
  return parseTailnet(settings.tailnetProxy, settings.tailnetLogins.join(","));
}

export const DEFAULT_SETTINGS: InForce = { tasksInbox: "Inbox.md", tailnetLogins: [] };
