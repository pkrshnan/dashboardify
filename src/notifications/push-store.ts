import { createHash } from "node:crypto";
import "../settings/core";
import "../settings/devices";
import { SettingsStore } from "../settings/store";
import { generateKeys, type Subscription, type VapidKeys } from "./web-push";

SettingsStore.register("notifications", [
  {
    version: 1,
    up: (db) => {
      db.run(`CREATE TABLE push_keys (
        id TEXT PRIMARY KEY CHECK (id = 'vapid'),
        public_key TEXT NOT NULL,
        private_key_sealed BLOB NOT NULL,
        create_time TEXT NOT NULL
      )`);
      // why: tailnet sign-ins have no device row to cascade from
      db.run(`CREATE TABLE push_subscriptions (
        id TEXT PRIMARY KEY,
        device_id TEXT REFERENCES devices(id) ON DELETE CASCADE,
        tailnet_login TEXT,
        endpoint_sealed BLOB NOT NULL,
        keys_sealed BLOB NOT NULL,
        display_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        create_time TEXT NOT NULL,
        CHECK ((device_id IS NULL) <> (tailnet_login IS NULL))
      )`);
      db.run(`CREATE TABLE notification_settings (
        id TEXT PRIMARY KEY CHECK (id = 'notifications'),
        event_offsets TEXT NOT NULL,
        task_reminders INTEGER NOT NULL,
        update_time TEXT NOT NULL
      )`);
      db.run("INSERT INTO notification_settings VALUES ('notifications', '[60,10]', 1, ?)", [
        new Date().toISOString(),
      ]);
    },
  },
  {
    version: 2,
    up: (db) => {
      db.run("CREATE TABLE sent_reminders (key TEXT PRIMARY KEY, sent_time TEXT NOT NULL)");
    },
  },
  {
    version: 3,
    up: (db) => {
      db.run(
        "ALTER TABLE notification_settings ADD COLUMN journal_time TEXT NOT NULL DEFAULT '21:00'",
      );
    },
  },
]);

SettingsStore.registerSealed("push_keys", "id", ["private_key_sealed"]);
SettingsStore.registerSealed("push_subscriptions", "id", ["endpoint_sealed", "keys_sealed"]);

// why: a signed-in device could otherwise point the server at the home network
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export interface NotificationPrefs {
  eventOffsets: number[];
  taskReminders: boolean;
  journalTime: string;
}

export interface StoredSubscription {
  id: string;
  device: string;
  displayName: string;
  createTime: string;
}

export interface Target extends StoredSubscription, Subscription {
  subject: string;
}

export class UnknownPushService extends Error {}

interface Row {
  id: string;
  device_id: string | null;
  tailnet_login: string | null;
  display_name: string;
  create_time: string;
}

interface SealedRow extends Row {
  endpoint_sealed: Uint8Array;
  keys_sealed: Uint8Array;
  subject: string;
}

export class PushStore {
  constructor(
    private readonly store: SettingsStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  keys(): VapidKeys {
    const row = this.store.db
      .query<{ public_key: string; private_key_sealed: Uint8Array }, []>(
        "SELECT public_key, private_key_sealed FROM push_keys WHERE id = 'vapid'",
      )
      .get();
    if (row) {
      return {
        publicKey: row.public_key,
        privateKey: this.store.box.open(KEY_AAD, row.private_key_sealed),
      };
    }
    const keys = generateKeys();
    this.store.db
      .query("INSERT INTO push_keys VALUES ('vapid', ?, ?, ?)")
      .run(keys.publicKey, this.store.box.seal(KEY_AAD, keys.privateKey), this.now().toISOString());
    return keys;
  }

  prefs(): NotificationPrefs {
    const row = this.store.db
      .query<{ event_offsets: string; task_reminders: number; journal_time: string }, []>(
        "SELECT event_offsets, task_reminders, journal_time FROM notification_settings",
      )
      .get();
    return {
      eventOffsets: row ? (JSON.parse(row.event_offsets) as number[]) : [],
      taskReminders: row?.task_reminders === 1,
      journalTime: row?.journal_time ?? "",
    };
  }

  setPrefs(prefs: NotificationPrefs): NotificationPrefs {
    const offsets = [...new Set(prefs.eventOffsets)].sort((a, b) => b - a);
    this.store.db
      .query(
        `UPDATE notification_settings SET event_offsets = ?, task_reminders = ?, journal_time = ?,
          update_time = ?`,
      )
      .run(
        JSON.stringify(offsets),
        prefs.taskReminders ? 1 : 0,
        prefs.journalTime,
        this.now().toISOString(),
      );
    return this.prefs();
  }

  subscribe(
    device: string,
    subscription: Subscription & { displayName: string; subject: string },
  ): StoredSubscription {
    checkEndpoint(subscription.endpoint);
    const id = subscriptionId(subscription.endpoint);
    const owner = ownerColumns(device);
    const created =
      this.store.db
        .query<{ create_time: string }, [string]>(
          "SELECT create_time FROM push_subscriptions WHERE id = ?",
        )
        .get(id)?.create_time ?? this.now().toISOString();
    const keys = JSON.stringify({ p256dh: subscription.p256dh, auth: subscription.auth });
    this.store.db
      .query(
        `INSERT OR REPLACE INTO push_subscriptions (id, device_id, tailnet_login, endpoint_sealed,
          keys_sealed, display_name, subject, create_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        owner.deviceId,
        owner.tailnetLogin,
        this.seal(id, "endpoint_sealed", subscription.endpoint),
        this.seal(id, "keys_sealed", keys),
        subscription.displayName.trim(),
        subscription.subject,
        created,
      );
    return {
      id,
      device: deviceName(device),
      displayName: subscription.displayName.trim(),
      createTime: created,
    };
  }

  list(): StoredSubscription[] {
    return this.rows().map(view);
  }

  targets(signedIn?: string): Target[] {
    return this.rows(signedIn).map((row) => ({ ...view(row), ...this.openRow(row) }));
  }

  count(): number {
    return this.rows().length;
  }

  wasSent(key: string): boolean {
    return this.store.db.query("SELECT 1 FROM sent_reminders WHERE key = ?").get(key) !== null;
  }

  markSent(key: string): void {
    const now = this.now();
    this.store.db
      .query("INSERT OR REPLACE INTO sent_reminders VALUES (?, ?)")
      .run(key, now.toISOString());
    this.store.db
      .query("DELETE FROM sent_reminders WHERE sent_time < ?")
      .run(new Date(now.getTime() - SENT_KEPT_MS).toISOString());
  }

  remove(id: string): boolean {
    return this.store.db.query("DELETE FROM push_subscriptions WHERE id = ?").run(id).changes > 0;
  }

  private rows(signedIn?: string): SealedRow[] {
    this.dropRetiredLogins();
    const order = "ORDER BY create_time, rowid";
    if (signedIn === undefined) {
      return this.store.db.query<SealedRow, []>(`SELECT * FROM push_subscriptions ${order}`).all();
    }
    const owner = ownerColumns(signedIn);
    return this.store.db
      .query<SealedRow, [string | null, string | null]>(
        `SELECT * FROM push_subscriptions WHERE device_id IS ? AND tailnet_login IS ? ${order}`,
      )
      .all(owner.deviceId, owner.tailnetLogin);
  }

  private dropRetiredLogins(): void {
    // why: GeneralSettings caches, and the API writes through its own copy
    this.store.db.run(
      `DELETE FROM push_subscriptions WHERE tailnet_login IS NOT NULL AND tailnet_login NOT IN (
        SELECT logins.value FROM settings, json_each(settings.tailnet_logins) AS logins
        WHERE settings.id = 1 AND settings.tailnet_proxy IS NOT NULL)`,
    );
  }

  private openRow(row: SealedRow): Subscription & { subject: string } {
    const keys = JSON.parse(this.open(row.id, "keys_sealed", row.keys_sealed)) as {
      p256dh: string;
      auth: string;
    };
    return {
      endpoint: this.open(row.id, "endpoint_sealed", row.endpoint_sealed),
      p256dh: keys.p256dh,
      auth: keys.auth,
      subject: row.subject,
    };
  }

  private seal(id: string, field: string, value: string): Uint8Array {
    return this.store.box.seal(`push_subscriptions/${id}/${field}`, value);
  }

  private open(id: string, field: string, sealed: Uint8Array): string {
    return this.store.box.open(`push_subscriptions/${id}/${field}`, sealed);
  }
}

const KEY_AAD = "push_keys/vapid/private_key_sealed";
const SENT_KEPT_MS = 2 * 86_400_000;

export function subscriptionId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 16);
}

function checkEndpoint(endpoint: string): void {
  const url = URL.parse(endpoint);
  if (!(url && url.protocol === "https:" && PUSH_HOSTS.some((host) => host.test(url.hostname)))) {
    throw new UnknownPushService(`${url?.hostname ?? "That"} isn't a known push service`);
  }
}

function deviceName(signedIn: string): string {
  return signedIn.startsWith("tailnet:") ? signedIn : `devices/${signedIn}`;
}

function ownerColumns(device: string): { deviceId: string | null; tailnetLogin: string | null } {
  if (device.startsWith("tailnet:")) {
    return { deviceId: null, tailnetLogin: device.slice("tailnet:".length) };
  }
  return { deviceId: device, tailnetLogin: null };
}

function view(row: Row): StoredSubscription {
  return {
    id: row.id,
    device: row.device_id ? `devices/${row.device_id}` : `tailnet:${row.tailnet_login}`,
    displayName: row.display_name,
    createTime: row.create_time,
  };
}
