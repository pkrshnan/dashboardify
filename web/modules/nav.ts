import type { Module } from "./types";

export const MAX_TABS = 5;

export function pagePath(module: Module): string {
  const fixed = module.path.split("/").filter((part) => part !== "" && !part.startsWith(":"));
  return `/${fixed.join("/")}`;
}

export function sidebarGroups(modules: Module[]): { groups: Module[][]; bottom: Module[] } {
  const groups = ([1, 2, 3, 4] as const)
    .map((group) => modules.filter((m) => m.nav?.group === group))
    .filter((group) => group.length > 0);
  return { groups, bottom: modules.filter((m) => m.nav?.group === "bottom") };
}

export function phoneTabs(modules: Module[]): { tabs: Module[]; more: Module[] } {
  const listed = modules.filter((m) => m.nav);
  if (listed.length <= MAX_TABS) {
    return { tabs: listed, more: [] };
  }
  const tabs = listed.filter((m) => m.nav?.phone === "tab").slice(0, MAX_TABS - 1);
  return { tabs, more: listed.filter((m) => !tabs.includes(m)) };
}
