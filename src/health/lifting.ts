import { type Exercise, type LoggedSet, loggedSets } from "../vault/lifting";
import { alignSets, sessionRun } from "./metrics/set-align";
import { type SetSpan, setSpans } from "./metrics/set-edges";
import { climbs as findClimbs, type SetClimb } from "./metrics/sets";
import type { HeartRate, Motion, Span, StepCounter } from "./metrics/types";
import type { Workout } from "./metrics/workouts";

const LB_PER_KG = 2.20462;

export interface LiftingSet extends LoggedSet {
  climb: SetClimb | null;
  span: SetSpan | null;
}

export interface LiftingDay {
  exercises: number;
  sets: LiftingSet[];
  volumeLb: number;
  session: Span | null;
  found: "workout" | "movement" | null;
  matched: boolean;
}

export function liftingDay(
  exercises: Exercise[],
  workouts: Workout[],
  moving: Span | null,
  strap: { heartRate: HeartRate[]; motion: Motion[]; steps: StepCounter[] },
): LiftingDay | null {
  const logged = loggedSets(exercises);
  if (logged.length === 0) {
    return null;
  }
  const workout = longest(workouts, "lifting") ?? longest(workouts, "workout");
  const session = workout ?? moving;
  const climbs = session ? matchSets(strap.heartRate, session, logged) : null;
  const spans = climbs ? setSpans(climbs, strap.motion, strap.steps) : null;
  return {
    exercises: exercises.length,
    sets: logged.map((set, i) => ({
      ...set,
      climb: climbs?.[i] ?? null,
      span: spans?.[i] ?? null,
    })),
    volumeLb: logged.reduce((sum, s) => sum + pounds(s) * s.reps, 0),
    session: session ? { start: session.start, end: session.end } : null,
    found: foundBy(workout, moving),
    matched: climbs !== null,
  };
}

const REACH_MS = 25 * 60_000;

function matchSets(heartRate: HeartRate[], session: Span, logged: LoggedSet[]): SetClimb[] | null {
  const near = findClimbs(heartRate, {
    start: session.start - REACH_MS,
    end: session.end + REACH_MS,
  });
  return alignSets(sessionRun(session, near), logged);
}

function foundBy(workout: Workout | null, moving: Span | null): LiftingDay["found"] {
  if (workout) {
    return "workout";
  }
  return moving ? "movement" : null;
}

function longest(workouts: Workout[], kind: Workout["kind"]): Workout | null {
  return workouts
    .filter((w) => w.kind === kind)
    .reduce<Workout | null>((best, w) => (best && best.minutes >= w.minutes ? best : w), null);
}

function pounds(set: LoggedSet): number {
  return set.unit === "kg" ? (set.weight ?? 0) * LB_PER_KG : (set.weight ?? 0);
}
