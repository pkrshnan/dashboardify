export type Fields = Record<string, string>;

const FIELD = /^\s+[-*] ([A-Za-z]+):[ \t]*(.*)$/;
const TAB_WIDTH = 4;

export function fieldLines(lines: string[], item: number, keys: readonly string[]): number[] {
  const own: number[] = [];
  for (const index of childLines(lines, item)) {
    const key = FIELD.exec(lines[index] ?? "")?.[1]?.toLowerCase();
    if (key && keys.includes(key)) {
      own.push(index);
    }
  }
  return own;
}

export function readFields(lines: string[], item: number, keys: readonly string[]): Fields {
  const fields: Fields = {};
  for (const index of fieldLines(lines, item, keys)) {
    const match = FIELD.exec(lines[index] ?? "");
    const key = match?.[1]?.toLowerCase() ?? "";
    const value = match?.[2]?.trim() ?? "";
    if (!(key in fields) && value !== "") {
      fields[key] = value;
    }
  }
  return fields;
}

export function formatFields(
  fields: Partial<Fields>,
  keys: readonly string[],
  indent: string,
): string[] {
  return keys.flatMap((key) => (fields[key] ? [`${indent}\t- ${key}: ${fields[key]}`] : []));
}

export function replaceItem(
  lines: string[],
  item: number,
  keys: readonly string[],
  replacement: string[],
): void {
  for (const index of fieldLines(lines, item, keys).reverse()) {
    lines.splice(index, 1);
  }
  lines.splice(item, 1, ...replacement);
}

export function itemEnd(lines: string[], item: number): number {
  const base = width(lines[item] ?? "");
  let index = item + 1;
  while (
    index < lines.length &&
    (lines[index] ?? "").trim() !== "" &&
    width(lines[index] ?? "") > base
  ) {
    index++;
  }
  return index;
}

function childLines(lines: string[], item: number): number[] {
  const children: number[] = [];
  let childWidth: number | null = null;
  const end = itemEnd(lines, item);
  for (let index = item + 1; index < end; index++) {
    const indent = width(lines[index] ?? "");
    childWidth ??= indent;
    if (indent <= childWidth) {
      childWidth = indent;
      children.push(index);
    }
  }
  return children;
}

function width(line: string): number {
  let total = 0;
  for (const char of /^\s*/.exec(line)?.[0] ?? "") {
    total += char === "\t" ? TAB_WIDTH : 1;
  }
  return total;
}
