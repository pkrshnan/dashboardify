import { join } from "node:path";
import {
  buildConfig,
  type Config,
  DEFAULT_SETTINGS,
  type InForce,
  type Startup,
  tailnetFrom,
} from "../server/config";
import type { TailnetAuth } from "../server/tailnet";
import { GeneralSettings } from "./core";
import { DeviceStore } from "./devices";
import { loadKey } from "./key";
import { warnRetiredEnv } from "./retired-env";
import { SecretBox } from "./secret-box";
import { SetupCode } from "./setup-code";
import { KeyMismatch, SettingsStore } from "./store";

type Env = Record<string, string | undefined>;

export interface Opened {
  store: SettingsStore;
  devices: DeviceStore;
  general: GeneralSettings;
  config: Config;
  tailnet: () => TailnetAuth | null;
  setupCode: SetupCode;
}

export async function openSettings(
  startup: Startup,
  env: Env,
  log: (message: string) => void = console.warn,
): Promise<Opened> {
  const key = await loadKey({ dataPath: startup.dataPath, keyFile: startup.keyFile });
  const store = await openStore(startup, key);
  const devices = new DeviceStore(store);
  const general = new GeneralSettings(store);
  warnRetiredEnv(env, log);

  const config = buildConfig(startup, general.get());
  const setupCode = new SetupCode();
  if (devices.list().length === 0 && !config.tailnet) {
    const code = setupCode.issue();
    log(
      `No devices yet. Open http://localhost:${config.port} and enter setup code ${code} (valid 15 minutes).`,
    );
  }
  const tailnet = liveTailnet(() => general.get());
  return { store, devices, general, config, tailnet, setupCode };
}

export async function configFromSettings(startup: Startup): Promise<Config> {
  if (!(await Bun.file(join(startup.dataPath, "settings.db")).exists())) {
    return buildConfig(startup, DEFAULT_SETTINGS);
  }
  const key = await loadKey({ dataPath: startup.dataPath, keyFile: startup.keyFile });
  const store = await openStore(startup, key);
  try {
    return buildConfig(startup, new GeneralSettings(store).get());
  } finally {
    store.close();
  }
}

async function openStore(startup: Startup, key: Uint8Array): Promise<SettingsStore> {
  try {
    return await SettingsStore.open(startup.dataPath, new SecretBox(key));
  } catch (error) {
    const keyPath = startup.keyFile ?? join(startup.dataPath, "secret.key");
    if (error instanceof KeyMismatch && (await Bun.file(`${keyPath}.new`).exists())) {
      throw new Error(
        `${keyPath} doesn't match settings.db, but ${keyPath}.new does: a rotate-key was interrupted. Move ${keyPath}.new to ${keyPath} and start again.`,
      );
    }
    throw error;
  }
}

function liveTailnet(inForce: () => InForce): () => TailnetAuth | null {
  let seen = "";
  let auth: TailnetAuth | null = null;
  return () => {
    const settings = inForce();
    const now = JSON.stringify([settings.tailnetProxy, settings.tailnetLogins]);
    if (now !== seen) {
      auth = tailnetFrom(settings);
      seen = now;
    }
    return auth;
  };
}
