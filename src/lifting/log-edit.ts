import { isLoadLine, LIFTING_SECTION, type WeightUnit } from "../vault/lifting";
import type { WorkSet } from "./history";
import { exerciseKey } from "./names";

const BULLET = /^(\s*)([-*+])\s+(.*)$/;
const HEADING = /^#{1,2} /;

interface Style {
  bullet: string;
  indent: string;
}

export interface SetRun {
  weight: number | null;
  warmUp: boolean;
  groups: { count: number; reps: number }[];
}

export function setRuns(sets: WorkSet[]): SetRun[] {
  const runs: SetRun[] = [];
  for (const set of sets) {
    const run = runs[runs.length - 1];
    if (run && run.weight === set.weight && run.warmUp === set.warmUp) {
      const group = run.groups[run.groups.length - 1];
      if (group?.reps === set.reps) {
        group.count++;
      } else {
        run.groups.push({ count: 1, reps: set.reps });
      }
    } else {
      runs.push({ weight: set.weight, warmUp: set.warmUp, groups: [{ count: 1, reps: set.reps }] });
    }
  }
  return runs;
}

export function groupsText(run: SetRun): string {
  return run.groups.map((g) => `${g.count}x${g.reps}`).join(", ");
}

export function loadLines(sets: WorkSet[], unit: WeightUnit): string[] {
  return setRuns(sets).map((run) =>
    [
      ...(run.weight === null ? [] : [`${round(run.weight)}${unit === "kg" ? "kg" : "lbs"}`]),
      groupsText(run),
      ...(run.warmUp ? ["warm-up"] : []),
    ].join(", "),
  );
}

export function round(weight: number): number {
  return Number(weight.toFixed(2));
}

export function replaceExercise(
  body: string,
  title: string,
  unit: WeightUnit,
  sets: WorkSet[],
): string {
  const lines = body.split("\n");
  const section = findSection(lines);
  if (!section) {
    return addSection(lines, title, loadLines(sets, unit));
  }
  const style = styleOf(lines.slice(section.start + 1, section.end));
  const loads = loadLines(sets, unit).map((l) => `${style.indent}${style.bullet} ${l}`);
  const block = findExercise(lines, section, title);
  if (!block) {
    const at = lastContent(lines, section);
    lines.splice(at, 0, `${style.bullet} ${title}`, ...loads);
    return lines.join("\n");
  }
  const inside = lines.slice(block.start + 1, block.end);
  const firstLoad = inside.findIndex(isLoad);
  const notes = inside.filter((l) => !isLoad(l));
  const at = firstLoad === -1 ? 0 : firstLoad;
  const kept = [...notes.slice(0, at), ...loads, ...notes.slice(at)];
  lines.splice(block.start + 1, inside.length, ...kept);
  return lines.join("\n");
}

export function removeExercise(body: string, title: string): string {
  const lines = body.split("\n");
  const section = findSection(lines);
  const block = section ? findExercise(lines, section, title) : null;
  if (!block) {
    return body;
  }
  lines.splice(block.start, block.end - block.start);
  return lines.join("\n");
}

interface Span {
  start: number;
  end: number;
}

function findSection(lines: string[]): Span | null {
  const start = lines.findIndex((l) => l.trim() === `## ${LIFTING_SECTION}`);
  if (start === -1) {
    return null;
  }
  const next = lines.findIndex((l, i) => i > start && HEADING.test(l));
  return { start, end: next === -1 ? lines.length : next };
}

function findExercise(lines: string[], section: Span, title: string): Span | null {
  const key = exerciseKey(title);
  for (let i = section.start + 1; i < section.end; i++) {
    if (exerciseName(lines[i] ?? "") === key) {
      let end = i + 1;
      while (end < section.end && isIndented(lines[end] ?? "")) {
        end++;
      }
      return { start: i, end };
    }
  }
  return null;
}

function exerciseName(line: string): string | null {
  const bullet = BULLET.exec(line);
  const text = bullet?.[3] ?? "";
  return bullet && bullet[1] === "" && !isLoadLine(text) ? exerciseKey(text) : null;
}

function isIndented(line: string): boolean {
  return line.trim() !== "" && /^\s/.test(line);
}

function isLoad(line: string): boolean {
  const bullet = BULLET.exec(line);
  return bullet !== null && bullet[1] !== "" && isLoadLine(bullet[3] ?? "");
}

function styleOf(lines: string[]): Style {
  const top = lines.map((l) => BULLET.exec(l)).find((b) => b && b[1] === "");
  const sub = lines.map((l) => BULLET.exec(l)).find((b) => b && (b[1] ?? "") !== "");
  return { bullet: top?.[2] ?? sub?.[2] ?? "-", indent: sub?.[1] ?? "    " };
}

function lastContent(lines: string[], section: Span): number {
  let at = section.end;
  while (at > section.start + 1 && (lines[at - 1] ?? "").trim() === "") {
    at--;
  }
  return at;
}

function addSection(lines: string[], title: string, loads: string[]): string {
  const block = [`## ${LIFTING_SECTION}`, `- ${title}`, ...loads.map((l) => `    - ${l}`), ""];
  const journal = lines.findIndex((l) => l.trim() === "## Journal");
  if (journal !== -1) {
    lines.splice(journal, 0, ...block);
    return lines.join("\n");
  }
  const trimmed = lines.join("\n").replace(/\n*$/, "");
  return `${trimmed === "" ? "" : `${trimmed}\n\n`}${block.join("\n")}`;
}
