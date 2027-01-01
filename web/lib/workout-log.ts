import { exerciseSlug } from "../../src/lifting/names";
import type { ExerciseView, WorkoutLogView, WorkSetView } from "../api";

export interface Draft {
  slug: string;
  title: string;
  unit: "lb" | "kg";
  sets: WorkSetView[];
}

export function startingSets(exercise: ExerciseView | undefined): WorkSetView[] {
  return exercise?.next?.sets.map((s) => ({ ...s })) ?? [{ weight: null, reps: 0, warmUp: false }];
}

export function newDraft(title: string, exercise: ExerciseView | undefined): Draft {
  return {
    slug: exercise?.slug ?? exerciseSlug(title),
    title: exercise?.title ?? title.trim(),
    unit: exercise?.unit ?? "lb",
    sets: startingSets(exercise),
  };
}

export function setLabels(sets: WorkSetView[]): string[] {
  let n = 0;
  return sets.map((s) => {
    if (s.warmUp) {
      return "W";
    }
    n += 1;
    return String(n);
  });
}

export function toggleWarmUp(sets: WorkSetView[], i: number): WorkSetView[] {
  return sets.map((s, j) => (j === i ? { ...s, warmUp: !s.warmUp } : s));
}

export function weightStep(unit: "lb" | "kg"): number {
  return unit === "kg" ? 1 : 2.5;
}

export function stepWeight(sets: WorkSetView[], i: number, by: number): WorkSetView[] {
  return sets.map((s, j) => {
    if (j !== i) {
      return s;
    }
    const weight = Math.max(0, Math.round(((s.weight ?? 0) + by) * 100) / 100);
    return { ...s, weight: weight === 0 ? null : weight };
  });
}

export function setWeight(sets: WorkSetView[], i: number, weight: number | null): WorkSetView[] {
  return sets.map((s, j) => (j === i ? { ...s, weight: weight && weight > 0 ? weight : null } : s));
}

export function stepReps(sets: WorkSetView[], i: number, by: number): WorkSetView[] {
  return sets.map((s, j) => (j === i ? { ...s, reps: Math.max(0, s.reps + by) } : s));
}

export function removeSet(sets: WorkSetView[], i: number): WorkSetView[] {
  return sets.filter((_, j) => j !== i);
}

export function addSet(sets: WorkSetView[]): WorkSetView[] {
  const last = sets.filter((s) => !s.warmUp).pop() ?? sets[sets.length - 1];
  return [...sets, { weight: last?.weight ?? null, reps: last?.reps ?? 0, warmUp: false }];
}

export function toSave(sets: WorkSetView[]): WorkSetView[] {
  return sets.filter((s) => s.reps > 0);
}

export function draftsOf(log: WorkoutLogView): Draft[] {
  return log.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) }));
}

export function usuallyNext(
  current: string | undefined,
  exercises: ExerciseView[],
  logged: string[],
): ExerciseView[] {
  const day = exercises.find((e) => e.slug === current)?.sessions[0]?.date;
  if (!day) {
    return [];
  }
  return exercises.filter(
    (e) => e.sessions[0]?.date === day && e.slug !== current && !logged.includes(e.slug),
  );
}

export function addChoices(
  exercises: ExerciseView[],
  query: string,
  logged: string[],
): { matches: ExerciseView[]; newTitle: string | null } {
  const q = query.trim().toLowerCase();
  if (q === "") {
    return { matches: [], newTitle: null };
  }
  const open = exercises.filter((e) => !logged.includes(e.slug));
  const matches = open.filter((e) =>
    [e.title, ...e.aliases].some((n) => n.toLowerCase().includes(q)),
  );
  const exact = exercises.some((e) => exerciseSlug(e.title) === exerciseSlug(query));
  return { matches, newTitle: exact ? null : query.trim() };
}
