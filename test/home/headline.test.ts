import { describe, expect, test } from "bun:test";
import { dayHeadline } from "../../src/home/headline";
import type { AgendaEvent, MetricTrend, TaskGroup } from "../../src/home/types";

const recovery = (raw: number, tone: MetricTrend["tone"]) =>
  ({ key: "recovery", raw, tone }) as MetricTrend;
const ending = (...hours: number[]) => hours.map((h) => ({ endMin: h * 60 }) as AgendaEvent);
const LATE: TaskGroup[] = [
  { name: "Overdue", tasks: [{ id: "a", text: "Renew lease", meta: "3d late" }] },
];

function headline(
  hour: number,
  events: AgendaEvent[],
  health: MetricTrend[] = [],
  tasks = [] as TaskGroup[],
) {
  return dayHeadline({ events, nowMin: hour * 60, health, tasks });
}

describe("dayHeadline", () => {
  test("by day it says how hard to push, why, and what is overdue", () => {
    expect(headline(9, ending(10, 15), [recovery(62, "bad")], LATE)).toEqual({
      title: "Take it easy today.",
      detail: "Recovery is below your usual. Renew lease is 3 days late.",
    });
    expect(headline(9, ending(10), [recovery(80, "good")]).title).toBe("A good day to push.");
  });

  test("with nothing to say about recovery it counts what is left", () => {
    expect(headline(9, ending(8, 10, 15)).title).toBe("Two stops left.");
    expect(headline(9, ending(10)).title).toBe("One stop left.");
    expect(headline(9, [])).toEqual({ title: "Nothing else on today.", detail: "" });
  });

  test("in the evening recovery advice gives way to what is left", () => {
    const low = [recovery(62, "bad")];

    expect(headline(17, ending(18, 21), low).title).toBe("Two stops left.");
    expect(headline(21, ending(18, 21), low)).toEqual({
      title: "Rest well tonight.",
      detail: "Nothing else on today.",
    });
  });
});
