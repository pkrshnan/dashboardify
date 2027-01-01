import { describe, expect, test } from "bun:test";
import { defined } from "../../src/defined";
import { entryLines, journalEntries, replaceEntry } from "../../src/journal/entries";

const BODY = `# 2026-11-03

## Journal

- 07:55 Gym felt heavy. <!-- id:aaa111 -->

  Second paragraph.
- 07:55 Typed in Obsidian
\t- a sub-bullet
- 22:10 Long day. <!-- request:abc123 -->

## Workouts
- Chest Press
`;

describe("journal entries", () => {
  test("reads paragraphs whose blank line lost its spaces", () => {
    const [first] = journalEntries(BODY);

    expect(first?.text).toBe("Gym felt heavy.\n\nSecond paragraph.");
  });

  test("names an entry by its id, or by time and order", () => {
    expect(journalEntries(BODY).map((entry) => entry.key)).toEqual(["aaa111", "0755-2", "2210-1"]);
  });

  test("keeps sub-bullets with their entry and hides old retry markers", () => {
    expect(
      journalEntries(BODY)
        .map((entry) => entry.text)
        .slice(1),
    ).toEqual(["Typed in Obsidian\n- a sub-bullet", "Long day."]);
  });

  test("changes only the entry asked for", () => {
    const [, second] = journalEntries(BODY);

    const next = replaceEntry(BODY, defined(second), entryLines("07:55", "bbb222", "Edited"));

    expect(next).toBe(
      BODY.replace("Typed in Obsidian\n\t- a sub-bullet", "Edited <!-- id:bbb222 -->"),
    );
  });

  test("removes the whole entry", () => {
    const [first] = journalEntries(BODY);

    const next = replaceEntry(BODY, defined(first), null);

    expect(next).toBe(
      BODY.replace("- 07:55 Gym felt heavy. <!-- id:aaa111 -->\n\n  Second paragraph.\n", ""),
    );
  });
});
