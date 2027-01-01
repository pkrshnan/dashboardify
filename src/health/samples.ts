import { fail, ok, type Parsed } from "../parsed";

export type Cell = number | string | null;
export type ColumnType = "number" | "text";

export interface Column {
  name: string;
  type: ColumnType | null;
}

export interface Sample {
  ts: number;
  values: Cell[];
}

export interface Upload {
  header: string[];
  samples: Sample[];
}

export function mergeColumns(known: Column[] | null, upload: Upload): Parsed<Column[]> {
  const names = upload.header.slice(1);
  const columns = known ?? names.map((name) => ({ name, type: null }));
  if (columns.map((c) => c.name).join(",") !== names.join(",")) {
    return fail(`header must be ts,${columns.map((c) => c.name).join(",")}`);
  }
  const merged = columns.map((column) => ({ ...column }));
  for (const sample of upload.samples) {
    const error = typeColumns(merged, sample);
    if (error) {
      return fail(error);
    }
  }
  return ok(merged);
}

function typeColumns(columns: Column[], sample: Sample): string | null {
  for (const [i, value] of sample.values.entries()) {
    const column = columns[i];
    if (!column || value === null) {
      continue;
    }
    const type = typeOf(value);
    if (column.type && column.type !== type) {
      return `column ${column.name} holds ${column.type}, got ${type} at ts ${sample.ts}`;
    }
    column.type = type;
  }
  return null;
}

function typeOf(value: number | string): ColumnType {
  return typeof value === "number" ? "number" : "text";
}

export interface MergeResult {
  samples: Sample[];
  added: number;
  replaced: number;
}

export function mergeSamples(existing: Sample[], incoming: Sample[]): MergeResult {
  const byTs = new Map(existing.map((s) => [s.ts, s]));
  let added = 0;
  let replaced = 0;
  for (const sample of incoming) {
    if (byTs.has(sample.ts)) {
      replaced++;
    } else {
      added++;
    }
    byTs.set(sample.ts, sample);
  }
  const samples = [...byTs.values()].sort((a, b) => a.ts - b.ts);
  return { samples, added, replaced };
}
