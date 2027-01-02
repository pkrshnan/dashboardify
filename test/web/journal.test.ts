import { describe, expect, test } from "bun:test";
import { shownDay, tagOf } from "../../web/lib/journal";

describe("the journal's rules", () => {
  test("never shows a day after today", () => {
    expect(shownDay("2026-11-04", "2026-11-03")).toBe("2026-11-03");
  });

  test("turns typed words into a tag", () => {
    expect(tagOf(" Poor Sleep! ")).toBe("poor-sleep");
  });
});
