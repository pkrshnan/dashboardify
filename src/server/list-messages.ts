import { type ListSummary, slugOf } from "../lists/list-store";

export function findList(spoken: string, lists: ListSummary[]): ListSummary | undefined {
  const name = slugOf(
    spoken
      .trim()
      .replace(/^(the|my)\s+/i, "")
      .replace(/\s+list$/i, ""),
  );
  return (
    lists.find((list) => list.slug === name) ??
    lists.find((list) => list.slug.startsWith(name)) ??
    lists.find((list) => list.slug.includes(name))
  );
}

export function spokenEntries(text: string, known: string[]): string[] {
  const onList = new Set(known.map((item) => item.toLowerCase()));
  return text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .flatMap((part) => (onList.has(part.toLowerCase()) ? [part] : part.split(/\s+and\s+/i)))
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

export function addedSentence(list: string, added: string[], already: string[]): string {
  const parts: string[] = [];
  if (added.length > 0) {
    parts.push(`Added ${joined(added)} to ${list}.`);
  }
  if (already.length > 0) {
    const verb = already.length === 1 ? "was" : "were";
    const where = added.length > 0 ? "it" : list;
    parts.push(`${capitalised(joined(already))} ${verb} already on ${where}.`);
  }
  return parts.join(" ");
}

export function noListSentence(spoken: string, lists: ListSummary[]): string {
  const yours = lists.length > 0 ? ` Your lists are ${joined(lists.map((l) => l.title))}.` : "";
  return `There's no list called ${spoken.trim()}.${yours}`;
}

function joined(items: string[]): string {
  if (items.length <= 1) {
    return items.join("");
  }
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
