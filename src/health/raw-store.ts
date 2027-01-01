import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Mutex } from "async-mutex";
import { parquetReadObjects } from "hyparquet";
import { parquetWriteBuffer } from "hyparquet-writer";
import { ok, type Parsed } from "../parsed";
import {
  type Cell,
  type Column,
  mergeColumns,
  mergeSamples,
  type Sample,
  type Upload,
} from "./samples";
import { type HealthSync, nextSync } from "./sync";

const SYNC_FILE = "sync.json";

// why: the app opens more than one RawStore on the same directory
const syncLock = new Mutex();

export interface StoreResult {
  rows: number;
  added: number;
  replaced: number;
}

export class RawStore {
  private readonly locks = new Map<string, Mutex>();

  constructor(
    readonly root: string,
    private readonly now: () => number = Date.now,
  ) {}

  dayPath(stream: string, day: string): string {
    return join(stream, day.slice(0, 4), day.slice(5, 7), `${day}.parquet`);
  }

  store(
    stream: string,
    day: string,
    upload: Upload,
    declared?: Column[],
  ): Promise<Parsed<StoreResult>> {
    return this.lockFor(stream).runExclusive(async () => {
      const known = await this.readColumns(stream);
      const schema = declared?.map((c, i) => ({ ...c, type: known?.[i]?.type ?? c.type }));
      if (
        known &&
        declared &&
        (declared.length !== known.length ||
          declared.some(
            (c, i) => known[i]?.name !== c.name || (known[i]?.type && known[i]?.type !== c.type),
          ))
      ) {
        return { ok: false, error: "column schema does not match stream" };
      }
      const columns = mergeColumns(schema ?? known, upload);
      if (!columns.ok) {
        return columns;
      }
      const path = this.dayPath(stream, day);
      const merged = mergeSamples(await this.readDay(path, columns.value), upload.samples);
      await this.write(path, toParquet(columns.value, merged.samples));
      await this.write(join(stream, "columns.json"), `${JSON.stringify(columns.value, null, 2)}\n`);
      await this.recordSync(upload.samples.map((s) => s.ts));
      return ok({ rows: merged.samples.length, added: merged.added, replaced: merged.replaced });
    });
  }

  async readDay(path: string, columns: Column[]): Promise<Sample[]> {
    const bytes = await this.read(path);
    if (!bytes) {
      return [];
    }
    const rows = await parquetReadObjects({ file: bytes.buffer as ArrayBuffer });
    return rows.map((row) => ({
      ts: Number(row.ts),
      values: columns.map((c) => (row[c.name] ?? null) as Cell),
    }));
  }

  async readRange(stream: string, from: number, to: number): Promise<Row[]> {
    const columns = await this.readColumns(stream);
    if (!columns) {
      return [];
    }
    const rows: Row[] = [];
    for (const day of utcDays(from, to)) {
      for (const sample of await this.readDay(this.dayPath(stream, day), columns)) {
        if (sample.ts >= from && sample.ts < to) {
          rows.push(toRow(columns, sample));
        }
      }
    }
    return rows;
  }

  async readSync(): Promise<HealthSync | null> {
    const bytes = await this.read(SYNC_FILE);
    return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as HealthSync) : null;
  }

  private recordSync(timestamps: number[]): Promise<void> {
    return syncLock.runExclusive(async () => {
      const sync = nextSync(await this.readSync(), timestamps, this.now());
      await this.write(SYNC_FILE, `${JSON.stringify(sync)}\n`);
    });
  }

  async readColumns(stream: string): Promise<Column[] | null> {
    const bytes = await this.read(join(stream, "columns.json"));
    return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as Column[]) : null;
  }

  private async read(rel: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(join(this.root, rel)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  private async write(rel: string, data: string | ArrayBuffer): Promise<void> {
    const abs = join(this.root, rel);
    await mkdir(dirname(abs), { recursive: true });
    const tmp = `${abs}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, typeof data === "string" ? data : new Uint8Array(data));
    await rename(tmp, abs);
  }

  private lockFor(stream: string): Mutex {
    let lock = this.locks.get(stream);
    if (!lock) {
      lock = new Mutex();
      this.locks.set(stream, lock);
    }
    return lock;
  }
}

export type Row = { ts: number } & Record<string, Cell>;

function toRow(columns: Column[], sample: Sample): Row {
  const row: Row = { ts: sample.ts };
  for (const [i, column] of columns.entries()) {
    row[column.name] = sample.values[i] ?? null;
  }
  return row;
}

const DAY_MS = 86_400_000;

export function utcDays(from: number, to: number): string[] {
  const days: string[] = [];
  for (let t = Math.floor(from / DAY_MS) * DAY_MS; t < to; t += DAY_MS) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

function toParquet(columns: Column[], samples: Sample[]): ArrayBuffer {
  return parquetWriteBuffer({
    columnData: [
      { name: "ts", data: samples.map((s) => BigInt(s.ts)), type: "INT64", nullable: false },
      ...columns.map((column, i) => ({
        name: column.name,
        data: samples.map((s) => s.values[i] ?? null),
        type: column.type === "text" ? ("STRING" as const) : ("DOUBLE" as const),
      })),
    ],
  });
}
