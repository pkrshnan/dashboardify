import { sectionLines } from "./markdown";

export const LIFTING_SECTION = "Workouts";

export type WeightUnit = "lb" | "kg";

export interface LoadLine {
  weight: number | null;
  unit: WeightUnit | null;
  sets: number;
  reps: number;
  warmUp: boolean;
}

export interface Exercise {
  name: string;
  lines: LoadLine[];
}

export interface LoggedSet {
  exercise: string;
  exerciseIndex: number;
  weight: number | null;
  unit: WeightUnit | null;
  reps: number;
  warmUp: boolean;
}

const WEIGHT = String.raw`(\d+(?:\.\d+)?)\s*(lbs?|kgs?)\b`;
const GROUPS = String.raw`(\d+\s*[x×]\s*\d+(?:[\s,]+\d+\s*[x×]\s*\d+)*)`;
const WARM_UP = String.raw`(?:[\s,]+(warm[\s-]?ups?))?`;
const LOAD = new RegExp(
  String.raw`^(?:${WEIGHT}[\s,]*${GROUPS}|${GROUPS}(?:[\s,]+${WEIGHT})?)${WARM_UP}[\s,]*$`,
  "i",
);
const SETS_REPS = /(\d+)\s*[x×]\s*(\d+)/gi;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;

export function isLoadLine(text: string): boolean {
  return LOAD.test(text.trim());
}

export function parseLiftingLog(body: string): Exercise[] {
  const exercises: Exercise[] = [];
  for (const line of sectionLines(body, LIFTING_SECTION) ?? []) {
    const bullet = BULLET.exec(line);
    if (!bullet) {
      continue;
    }
    const [, indent = "", text = ""] = bullet;
    const load = LOAD.exec(text.trim());
    const current = exercises[exercises.length - 1];
    if (indent.length > 0 && load && current) {
      current.lines.push(...toLoads(load));
    } else if (indent.length === 0 && !load && text.trim() !== "") {
      exercises.push({ name: text.trim(), lines: [] });
    }
  }
  return exercises.filter((e) => e.lines.length > 0);
}

function toLoads(match: RegExpExecArray): LoadLine[] {
  const [, before, beforeUnit, beforeGroups, groups = beforeGroups ?? "", after, afterUnit, warm] =
    match;
  const weight = before ?? after;
  const unit = beforeUnit ?? afterUnit;
  return [...groups.matchAll(SETS_REPS)].map(([, sets, reps]) => ({
    weight: weight === undefined ? null : Number(weight),
    unit: unit === undefined ? null : toUnit(unit),
    sets: Number(sets),
    reps: Number(reps),
    warmUp: warm !== undefined,
  }));
}

function toUnit(written: string): WeightUnit {
  return written.toLowerCase().startsWith("kg") ? "kg" : "lb";
}

export function loggedSets(exercises: Exercise[]): LoggedSet[] {
  return exercises.flatMap((e, exerciseIndex) =>
    e.lines.flatMap((line) =>
      Array.from({ length: line.sets }, () => ({
        exercise: e.name,
        exerciseIndex,
        weight: line.weight,
        unit: line.unit,
        reps: line.reps,
        warmUp: line.warmUp,
      })),
    ),
  );
}
