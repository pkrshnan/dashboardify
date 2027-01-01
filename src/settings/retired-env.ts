type Env = Record<string, string | undefined>;

const GENERAL = "set it in Settings › General";

const RETIRED_ENV: Record<string, string> = {
  INGEST_TOKENS: "add devices in Settings › Devices or with bun run settings devices add",
  TZ_NAME: GENERAL,
  TASKS_INBOX: GENERAL,
  TAILSCALE_PROXY: GENERAL,
  TAILNET_USERS: GENERAL,
};

export function warnRetiredEnv(env: Env, log: (message: string) => void = console.warn): void {
  for (const [name, instead] of Object.entries(RETIRED_ENV)) {
    if (env[name]?.trim()) {
      log(`${name} is no longer read. Remove it from .env and ${instead}.`);
    }
  }
}
