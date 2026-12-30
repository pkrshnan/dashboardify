// The few words at the top of Today and the line under them (docs/scenery.md): how to take the
// day, not what is on, since the road below shows that. Rule-based, like the sentence.

import { healthVerdict, overduePart, type Verdict } from "./sentence";
import type { AgendaEvent, Headline, MetricTrend, TaskGroup } from "./types";

export interface HeadlineInput {
  /** Today's timed events. */
  events: AgendaEvent[];
  nowMin: number;
  health: MetricTrend[];
  tasks: TaskGroup[];
}

/** From here on, how hard to push today no longer matters. */
const EVENING = 17 * 60;

const ADVICE: Record<Verdict, Headline> = {
  low: { title: "Take it easy today.", detail: "Recovery is below your usual." },
  high: { title: "A good day to push.", detail: "Recovery is up." },
  tired: { title: "Aim for an early night.", detail: "Sleep has been below your usual." },
};

export function dayHeadline(input: HeadlineInput): Headline {
  const { title, detail } = words(input);
  const overdue = overduePart(input.tasks);
  return { title, detail: [detail, overdue].filter((part) => part).join(" ") };
}

function words({ events, nowMin, health }: HeadlineInput): Headline {
  const left = events.filter((e) => e.endMin > nowMin).length;
  const evening = nowMin >= EVENING;
  if (evening && left === 0) {
    return { title: "Rest well tonight.", detail: "Nothing else on today." };
  }
  const verdict = healthVerdict(health);
  if (verdict && !evening) {
    return ADVICE[verdict];
  }
  if (left === 0) {
    return { title: "Nothing else on today.", detail: "" };
  }
  return { title: `${count(left)} ${left === 1 ? "stop" : "stops"} left.`, detail: "" };
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

function count(n: number): string {
  return WORDS[n] ?? String(n);
}
