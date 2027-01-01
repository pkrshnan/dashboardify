export interface Entry {
  time: string;
  id: string | undefined;
  text: string;
  key: string;
  start: number;
  end: number;
}

const FIRST_LINE = /^- (\d{2}:\d{2}) (.*)$/;
const ID_MARKER = / ?<!-- id:([A-Za-z0-9_]+) -->$/;
const REQUEST_MARKER = / ?<!-- request:[a-f0-9]+ -->$/;
const INDENT = /^(\t| {2})/;

export function journalEntries(body: string): Entry[] {
  const lines = body.split("\n");
  const heading = lines.findIndex((line) => line.trim() === "## Journal");
  if (heading === -1) {
    return [];
  }
  const entries: Entry[] = [];
  const counts = new Map<string, number>();
  for (let i = heading + 1; i < lines.length && !/^#{1,2} /.test(lines[i] ?? ""); i++) {
    const entry = entryAt(lines, i, counts);
    if (entry) {
      entries.push(entry);
      i = entry.end - 1;
    }
  }
  return entries;
}

function entryAt(lines: string[], start: number, counts: Map<string, number>): Entry | null {
  const match = FIRST_LINE.exec(lines[start] ?? "");
  if (!match) {
    return null;
  }
  const [, time = "", first = ""] = match;
  const occurrence = (counts.get(time) ?? 0) + 1;
  counts.set(time, occurrence);
  const end = entryEnd(lines, start);
  const id = ID_MARKER.exec(first)?.[1];
  const rest = lines.slice(start + 1, end).map((line) => line.replace(INDENT, "").trimEnd());
  const text = [first.replace(ID_MARKER, ""), ...rest].join("\n").replace(REQUEST_MARKER, "");
  const key = id ?? `${time.replace(":", "")}-${occurrence}`;
  return { time, id, text, key, start, end };
}

// why: editors strip trailing spaces, so a blank line stays in the entry if indented text follows
function entryEnd(lines: string[], start: number): number {
  let end = start + 1;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") {
      continue;
    }
    if (!INDENT.test(line)) {
      break;
    }
    end = i + 1;
  }
  return end;
}

export function entryLines(time: string, id: string, text: string): string {
  const [first = "", ...rest] = text.trim().split(/\r?\n/);
  return [`- ${time} ${first} <!-- id:${id} -->`, ...rest.map((line) => `  ${line}`)].join("\n");
}

export function replaceEntry(body: string, entry: Entry, replacement: string | null): string {
  const lines = body.split("\n");
  const added = replacement === null ? [] : replacement.split("\n");
  lines.splice(entry.start, entry.end - entry.start, ...added);
  if (replacement === null && isBlank(lines[entry.start - 1]) && isBlank(lines[entry.start])) {
    lines.splice(entry.start, 1);
  }
  return lines.join("\n");
}

function isBlank(line: string | undefined): boolean {
  return line !== undefined && line.trim() === "";
}
