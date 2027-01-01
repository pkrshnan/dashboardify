import type { HomeView, TaskGroupName } from "../../src/home/types";
import type { ListItemView, ListView } from "../api";

export interface Section {
  title: string;
  items: ListItemView[];
}

export function withTicks(list: ListView, ticked: Map<string, boolean>): ListView {
  return {
    ...list,
    sections: list.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({ ...item, done: ticked.get(item.name) ?? item.done })),
    })),
  };
}

export function openSections(list: ListView): Section[] {
  return list.sections
    .map((section) => ({ ...section, items: section.items.filter((item) => !item.done) }))
    .filter((section) => section.items.length > 0);
}

export function doneItems(list: ListView): ListItemView[] {
  return list.sections.flatMap((section) => section.items.filter((item) => item.done));
}

export function leftLabel(count: number): string {
  return count === 0 ? "All done" : `${count} left`;
}

export function sectionTitles(list: ListView): string[] {
  return list.sections.map((section) => section.title).filter((title) => title !== "");
}

export function dropSections(list: ListView): Section[] {
  const open = list.sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.done),
  }));
  return open[0]?.title === "" ? open : [{ title: "", items: [] }, ...open];
}

export function sectionAt(boxes: { title: string; top: number; bottom: number }[], y: number) {
  let best: { title: string; distance: number } | null = null;
  for (const box of boxes) {
    const distance = Math.max(box.top - y, y - box.bottom, 0);
    if (!best || distance < best.distance) {
      best = { title: box.title, distance };
    }
  }
  return best?.title ?? null;
}

export function edgeScroll(y: number, height: number): number {
  if (y < 60) {
    return -12;
  }
  return y > height - 60 ? 12 : 0;
}

export function stepSection(titles: string[], from: string, step: -1 | 1): string | null {
  const all = ["", ...titles];
  return all[all.indexOf(from) + step] ?? null;
}

export function withMove(list: ListView, name: string, to: string): ListView {
  const item = list.sections.flatMap((section) => section.items).find((i) => i.name === name);
  if (!item) {
    return list;
  }
  const moved = { ...item, section: to };
  const sections = list.sections.map((section) => ({
    ...section,
    items: section.items.filter((i) => i.name !== name),
  }));
  const target = sections.find((section) => section.title === to);
  if (target) {
    target.items.push(moved);
  } else if (to === "") {
    sections.unshift({ title: "", items: [moved] });
  } else {
    sections.push({ title: to, items: [moved] });
  }
  return { ...list, sections };
}

export const TASKS_SLUG = "tasks";

const TASK_GROUPS: TaskGroupName[] = ["Overdue", "Today", "This week", "Later", "Someday"];

export function taskList(view: HomeView, done: ListItemView[] = []): ListView {
  const items = new Map(TASK_GROUPS.map((group) => [group, [] as ListItemView[]]));
  const reminders = view.days.find((day) => day.date === view.date)?.reminders ?? [];
  for (const r of [...reminders].sort((a, b) => a.minutes - b.minutes)) {
    items
      .get("Today")
      ?.push({ name: r.id, text: r.text, note: r.time, done: r.done, section: "Today" });
  }
  for (const group of view.tasks) {
    for (const t of group.tasks) {
      items
        .get(group.name)
        ?.push({ name: t.id, text: t.text, note: t.meta, done: false, section: group.name });
    }
  }
  const shown = new Set([...items.values()].flat().map((item) => item.name));
  for (const item of done) {
    if (!shown.has(item.name)) {
      items.get(item.section as TaskGroupName)?.push({ ...item, done: true });
    }
  }
  const sections = TASK_GROUPS.map((title) => ({ title, items: items.get(title) ?? [] }));
  return {
    slug: TASKS_SLUG,
    title: "Tasks",
    path: "",
    openCount: sections.flatMap((s) => s.items).filter((item) => !item.done).length,
    sections: sections.filter((s) => s.items.length > 0),
    etag: "",
  };
}
