import { describe, expect, test } from "bun:test";
import { chunks, isFaithful, ollama } from "../../src/journal/tidy";

const RAW =
  "um so today was was a long one and I keep thinking I should call her more but then I do not";
const answers = (content: string) =>
  ollama("http://ollama.test", "model", async () => Response.json({ message: { content } }));

describe("tidying", () => {
  test("accepts fillers and repeats removed", async () => {
    const clean =
      "So today was a long one, and I keep thinking I should call her more, but then I do not.";

    expect(await answers(clean)(RAW)).toBe(clean);
  });

  test("keeps the raw text when a thought is cut", async () => {
    const cut = "So today was a long one and I keep thinking.";

    expect(await answers(cut)(RAW)).toBe(RAW);
  });

  test("rejects a run of eight missing words even in a long text", () => {
    const filler = "one two three four five six seven eight";
    const rest = "the gym felt heavy and work was fine ".repeat(5);

    expect(isFaithful(`${rest}${filler} ${rest}`, `${rest}${rest}`)).toBe(false);
  });

  test("rejects text that grew", () => {
    expect(isFaithful("short entry here", "short entry here and much more besides")).toBe(false);
  });

  test("splits a long transcript between sentences", () => {
    const long = "This sentence has exactly six words. ".repeat(250);

    const parts = chunks(long);

    expect(parts.map((part) => part.split(" ").length)).toEqual([600, 600, 300]);
  });
});
