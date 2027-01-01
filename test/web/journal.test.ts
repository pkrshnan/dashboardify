import { describe, expect, test } from "bun:test";
import { checkinDue, shownDay, tagOf } from "../../web/lib/journal";

const MORNING = {
  day: "2026-11-03",
  today: "2026-11-03",
  minutes: 9 * 60,
  rated: false,
  skipped: null,
};

describe("the journal's rules", () => {
  test("asks for a check-in on an unrated morning", () => {
    expect(checkinDue(MORNING)).toBe(true);
  });

  test.each([
    ["from midday", { minutes: 12 * 60 }],
    ["once rated", { rated: true }],
    ["after Skip", { skipped: "2026-11-03" }],
    ["on a past day", { day: "2026-11-02" }],
  ])("doesn't ask %s", (_, change) => {
    expect(checkinDue({ ...MORNING, ...change })).toBe(false);
  });

  test("never shows a day after today", () => {
    expect(shownDay("2026-11-04", "2026-11-03")).toBe("2026-11-03");
  });

  test("turns typed words into a tag", () => {
    expect(tagOf(" Poor Sleep! ")).toBe("poor-sleep");
  });
});
