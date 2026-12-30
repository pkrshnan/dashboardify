// The one Readwise account, in settings.db. Its access token works for Books and highlights
// alike; it is sealed with the SecretBox (AAD "readwise_account/readwise/token_sealed") and
// only opened to talk to Readwise.

import { SettingsStore } from "../settings/store";

SettingsStore.register("readwise", [
  {
    version: 1,
    up: (db) => {
      db.run(`CREATE TABLE readwise_account (
        id TEXT PRIMARY KEY CHECK (id = 'readwise'),
        token_sealed BLOB NOT NULL,
        last_sync_time TEXT,
        status TEXT NOT NULL DEFAULT 'ok',
        status_detail TEXT,
        create_time TEXT NOT NULL,
        update_time TEXT NOT NULL
      )`);
    },
  },
  {
    version: 2,
    up: (db) => {
      db.run("ALTER TABLE readwise_account ADD COLUMN last_error TEXT");
      db.run("ALTER TABLE readwise_account ADD COLUMN last_error_time TEXT");
    },
  },
]);

SettingsStore.registerSealed("readwise_account", "id", ["token_sealed"]);

const ID = "readwise";
const AAD = `readwise_account/${ID}/token_sealed`;

export type ReadwiseStatus = "ok" | "auth_failed";

/** The account as it can be shown: no token. */
export interface ReadwiseAccount {
  lastSyncTime?: string;
  status: ReadwiseStatus;
  statusDetail?: string;
  /** Why the last pass failed, until one goes through. */
  lastError?: string;
  lastErrorTime?: string;
  createTime: string;
}

interface Row {
  last_sync_time: string | null;
  status: ReadwiseStatus;
  status_detail: string | null;
  last_error: string | null;
  last_error_time: string | null;
  create_time: string;
}

export class AlreadyConnected extends Error {}

export class ReadwiseAccounts {
  constructor(
    private readonly store: SettingsStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get(): ReadwiseAccount | undefined {
    const row = this.store.db
      .query<Row, [string]>("SELECT * FROM readwise_account WHERE id = ?")
      .get(ID);
    return row
      ? {
          lastSyncTime: row.last_sync_time ?? undefined,
          status: row.status,
          statusDetail: row.status_detail ?? undefined,
          lastError: row.last_error ?? undefined,
          lastErrorTime: row.last_error_time ?? undefined,
          createTime: row.create_time,
        }
      : undefined;
  }

  create(token: string): ReadwiseAccount {
    const time = this.now().toISOString();
    try {
      this.store.db
        .query(
          "INSERT INTO readwise_account (id, token_sealed, create_time, update_time) VALUES (?, ?, ?, ?)",
        )
        .run(ID, this.store.box.seal(AAD, token), time, time);
    } catch (error) {
      if (String(error).includes("UNIQUE")) {
        throw new AlreadyConnected("Readwise is already connected. Disconnect it first.");
      }
      throw error;
    }
    return this.get() as ReadwiseAccount;
  }

  /** The token, opened for a request to Readwise. */
  token(): string | undefined {
    const row = this.store.db
      .query<{ token_sealed: Uint8Array }, [string]>(
        "SELECT token_sealed FROM readwise_account WHERE id = ?",
      )
      .get(ID);
    return row ? this.store.box.open(AAD, row.token_sealed) : undefined;
  }

  /** A sync went through: the token works. */
  synced(): void {
    this.store.db
      .query(
        "UPDATE readwise_account SET last_sync_time = ?, status = 'ok', status_detail = NULL, last_error = NULL, last_error_time = NULL WHERE id = ?",
      )
      .run(this.now().toISOString(), ID);
  }

  /** A pass failed; `readwise status` shows why. */
  failed(detail: string): void {
    this.store.db
      .query("UPDATE readwise_account SET last_error = ?, last_error_time = ? WHERE id = ?")
      .run(detail, this.now().toISOString(), ID);
  }

  setStatus(status: ReadwiseStatus, detail?: string): void {
    this.store.db
      .query("UPDATE readwise_account SET status = ?, status_detail = ? WHERE id = ?")
      .run(status, detail ?? null, ID);
  }

  delete(): boolean {
    return this.store.db.query("DELETE FROM readwise_account WHERE id = ?").run(ID).changes > 0;
  }
}
