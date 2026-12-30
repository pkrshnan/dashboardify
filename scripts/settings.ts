// bun run settings <command>: manage settings.db from the terminal. It opens the same database
// as the server (DATA_PATH, default ./data), so it needs the same access to the server's files.
//
//   export [--out file]   settings, devices and calendars as TOML, without secrets
//   devices add <name>    add a device and print its token, once
//   devices list          names, when added and last used
//   devices revoke <id>   its token stops working on the server's next request
//   key show              the key as base64, for your password manager
//   rotate-key            a new key; every secret is re-sealed. Stop the server first.
//   strava connect        asks for your Strava API app, then the address Strava sends you to
//   strava disconnect     revokes the app's access and forgets the account
//   strava status         who is connected and whether it is working
//   readwise connect      asks for your Readwise access token and checks it
//   readwise disconnect   forgets the token
//   readwise status       whether it is working, when it last synced, its last error, and what
//                         is cached
//   readwise sync         one pass now, as the server would, printing what it got

import { join, resolve } from "node:path";
import "../src/calendar/accounts";
import { ReadwiseAccounts } from "../src/readwise/account";
import { ReadingCache } from "../src/readwise/cache";
import { ReadwiseAuthFailed, ReadwiseClient, ReadwiseUnavailable } from "../src/readwise/client";
import { ReadwiseSync } from "../src/readwise/sync";
import { GeneralSettings } from "../src/settings/core";
import { DeviceStore } from "../src/settings/devices";
import { exportToml } from "../src/settings/export";
import { loadKey } from "../src/settings/key";
import { rotateKey, serverRunning } from "../src/settings/rotate";
import { SecretBox } from "../src/settings/secret-box";
import { SettingsStore } from "../src/settings/store";
import { StravaAccounts } from "../src/strava/account";
import {
  authorizeUrl,
  codeFrom,
  StravaAuthFailed,
  StravaClient,
  StravaUnavailable,
} from "../src/strava/client";
import { localDate } from "../src/vault/time";

const dataPath = resolve(process.env.DATA_PATH ?? "data");
const keyFile = process.env.SECRET_KEY_FILE ? resolve(process.env.SECRET_KEY_FILE) : undefined;
const [command, ...args] = process.argv.slice(2);

async function main(): Promise<number> {
  const key = await loadKey({ dataPath, keyFile });
  const store = await SettingsStore.open(dataPath, new SecretBox(key));
  try {
    return await run(store, key);
  } finally {
    store.close();
  }
}

async function run(store: SettingsStore, key: Uint8Array): Promise<number> {
  if (command === "export") {
    return exportCommand(store);
  }
  switch (`${command ?? ""} ${args[0] ?? ""}`.trim()) {
    case "devices add":
      return devicesAdd(store, args.slice(1).join(" "));
    case "devices list":
      return devicesList(store);
    case "devices revoke":
      return devicesRevoke(store, args[1] ?? "");
    case "key show":
      console.log(Buffer.from(key).toString("base64"));
      return 0;
    case "rotate-key":
      return rotate(store);
    case "strava connect":
      return stravaConnect(store);
    case "strava disconnect":
      return stravaDisconnect(store);
    case "strava status":
      return stravaStatus(store);
    case "readwise connect":
      return readwiseConnect(store);
    case "readwise disconnect":
      return readwiseDisconnect(store);
    case "readwise status":
      return readwiseStatus(store);
    case "readwise sync":
      return readwiseSync(store);
    default:
      console.error(
        "Usage: bun run settings export [--out file] | devices add <name> | devices list | devices revoke <id> | key show | rotate-key | strava connect | strava disconnect | strava status | readwise connect | readwise disconnect | readwise status | readwise sync",
      );
      return 2;
  }
}

async function exportCommand(store: SettingsStore): Promise<number> {
  const toml = exportToml(store);
  const out = args[0] === "--out" ? args[1] : undefined;
  if (out) {
    await Bun.write(out, toml);
    console.log(`Wrote ${out}`);
  } else {
    process.stdout.write(toml);
  }
  return 0;
}

function devicesAdd(store: SettingsStore, name: string): number {
  if (!name.trim()) {
    console.error("Usage: bun run settings devices add <name>");
    return 2;
  }
  const { device, token } = new DeviceStore(store).add(name);
  console.log(`Added ${device.displayName} (${device.id}). Its token, shown only now:`);
  console.log(token);
  return 0;
}

function devicesList(store: SettingsStore): number {
  for (const device of new DeviceStore(store).list()) {
    const used = device.lastUsedTime ? `last used ${device.lastUsedTime}` : "never used";
    console.log(`${device.id}\t${device.displayName}\tadded ${device.createTime}\t${used}`);
  }
  return 0;
}

function devicesRevoke(store: SettingsStore, id: string): number {
  if (!new DeviceStore(store).revoke(id)) {
    console.error(`No device ${id}. See: bun run settings devices list`);
    return 1;
  }
  console.log(`Revoked ${id}.`);
  return 0;
}

async function rotate(store: SettingsStore): Promise<number> {
  const pid = await serverRunning(dataPath);
  if (pid) {
    console.error(`The server is running (pid ${pid}). Stop it, then run rotate-key again.`);
    return 1;
  }
  const keyPath = keyFile ?? join(dataPath, "secret.key");
  const { values, key } = await rotateKey(store, keyPath);
  console.log(`Re-sealed ${values} secret${values === 1 ? "" : "s"} with a new key in ${keyPath}.`);
  console.log("Save the new key in your password manager:");
  console.log(Buffer.from(key).toString("base64"));
  return 0;
}

async function stravaConnect(store: SettingsStore): Promise<number> {
  const accounts = new StravaAccounts(store);
  const current = accounts.get();
  if (current) {
    console.error(`Strava is already connected as ${current.athleteName}. Disconnect it first.`);
    return 1;
  }
  console.log("Make an app at https://www.strava.com/settings/api with callback domain localhost.");
  const clientId = prompt("Client ID:")?.trim() ?? "";
  const clientSecret = prompt("Client secret:")?.trim() ?? "";
  if (!(clientId && clientSecret)) {
    console.error("Both the client ID and secret are needed.");
    return 2;
  }
  console.log("Open this, approve, and copy the address you land on (the page won't load):");
  console.log(authorizeUrl(clientId));
  const pasted = prompt("Address:") ?? "";
  return stravaErrors(async () => {
    const app = { clientId, clientSecret };
    const { athlete, tokens } = await new StravaClient(accounts).exchange(app, codeFrom(pasted));
    accounts.create(athlete, app, tokens);
    console.log(`Connected ${athlete.name}.`);
  });
}

async function stravaDisconnect(store: SettingsStore): Promise<number> {
  const accounts = new StravaAccounts(store);
  if (!accounts.get()) {
    console.error("Strava isn't connected.");
    return 1;
  }
  try {
    await new StravaClient(accounts).deauthorize();
  } catch (error) {
    // Forget it anyway: you can revoke the app on strava.com/settings/apps.
    console.error(`Couldn't revoke access (${(error as Error).message}); forgetting it anyway.`);
  }
  accounts.delete();
  console.log("Disconnected Strava.");
  return 0;
}

function stravaStatus(store: SettingsStore): number {
  const account = new StravaAccounts(store).get();
  if (!account) {
    console.log("Strava isn't connected. Run: bun run settings strava connect");
    return 0;
  }
  const synced = account.lastSyncTime ? `last synced ${account.lastSyncTime}` : "not synced yet";
  const state = account.status === "ok" ? "working" : `${account.status}: ${account.statusDetail}`;
  console.log(`${account.athleteName} (athlete ${account.athleteId}), ${state}, ${synced}`);
  return 0;
}

async function stravaErrors(fn: () => Promise<void>): Promise<number> {
  try {
    await fn();
    return 0;
  } catch (error) {
    if (error instanceof StravaAuthFailed || error instanceof StravaUnavailable) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

async function readwiseConnect(store: SettingsStore): Promise<number> {
  const accounts = new ReadwiseAccounts(store);
  if (accounts.get()) {
    console.error("Readwise is already connected. Disconnect it first.");
    return 1;
  }
  console.log("Copy your access token from https://readwise.io/access_token.");
  const token = prompt("Token:")?.trim() ?? "";
  if (!token) {
    console.error("The token is needed.");
    return 2;
  }
  try {
    await new ReadwiseClient(accounts).check(token);
  } catch (error) {
    if (error instanceof ReadwiseAuthFailed || error instanceof ReadwiseUnavailable) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
  accounts.create(token);
  console.log("Connected Readwise.");
  return 0;
}

function readwiseDisconnect(store: SettingsStore): number {
  if (!new ReadwiseAccounts(store).delete()) {
    console.error("Readwise isn't connected.");
    return 1;
  }
  // The token stays valid on Readwise's side; a new one at readwise.io/access_token revokes it.
  console.log("Disconnected Readwise.");
  return 0;
}

async function readwiseStatus(store: SettingsStore): Promise<number> {
  const account = new ReadwiseAccounts(store).get();
  if (!account) {
    console.log("Readwise isn't connected. Run: bun run settings readwise connect");
    return 0;
  }
  const synced = account.lastSyncTime ? `last synced ${account.lastSyncTime}` : "not synced yet";
  const state = account.status === "ok" ? "working" : `${account.status}: ${account.statusDetail}`;
  console.log(`Readwise, ${state}, ${synced}`);
  if (account.lastError) {
    console.log(`Last error (${account.lastErrorTime}): ${account.lastError}`);
  }
  const cache = await ReadingCache.open(dataPath);
  try {
    const { books, daysRead, highlights } = cache.counts();
    const shelf = Object.entries(books).map(([status, n]) => `${n} ${status}`);
    const year = Number(localDate(new Date(), serverTimeZone(store)).slice(0, 4));
    console.log(`Books: ${shelf.length > 0 ? shelf.join(", ") : "none"}`);
    console.log(
      `Finished in ${year}: ${cache.finishedIn(year).length}, goal ${cache.goal(year) ?? "none"}`,
    );
    console.log(`Days with reading: ${daysRead}; highlights: ${highlights}`);
  } finally {
    cache.close();
  }
  return 0;
}

/** The time zone the server's days follow. */
function serverTimeZone(store: SettingsStore): string {
  return (
    new GeneralSettings(store).get().timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  );
}

/** One pass from the terminal, logging as the server would; the server sees the result. */
async function readwiseSync(store: SettingsStore): Promise<number> {
  const accounts = new ReadwiseAccounts(store);
  if (!accounts.get()) {
    console.error("Readwise isn't connected.");
    return 1;
  }
  const cache = await ReadingCache.open(dataPath);
  try {
    const timeZone = serverTimeZone(store);
    await new ReadwiseSync({
      accounts,
      cache,
      client: new ReadwiseClient(accounts),
      timeZone,
      log: (message) => console.log(message),
    }).tick();
  } finally {
    cache.close();
  }
  return readwiseStatus(store);
}

process.exit(await main());
