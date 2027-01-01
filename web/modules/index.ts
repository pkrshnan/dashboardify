import { matchPath } from "../lib/router";
import { activity } from "./activity";
import { books } from "./books";
import { guitar } from "./guitar";
import { habits } from "./habits";
import { health } from "./health";
import { journal } from "./journal";
import { lifting } from "./lifting";
import { lists } from "./lists";
import { moreModule } from "./more";
import { settings } from "./settings";
import { today } from "./today";
import type { Module } from "./types";
import { week } from "./week";

export const MODULES: Module[] = [
  today,
  lists,
  habits,
  books,
  health,
  activity,
  lifting,
  journal,
  guitar,
  settings,
];

export const MORE = moreModule(() => MODULES);

const ROUTED = [...MODULES, MORE, week];

export function pageFor(
  path: string,
  modules: Module[] = ROUTED,
): { module: Module; params: Record<string, string> } {
  for (const module of modules) {
    const params = matchPath(module.path, path);
    if (params) {
      return { module, params };
    }
  }
  return { module: today, params: {} };
}
