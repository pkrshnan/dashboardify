import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import { booksWords } from "../../web/lib/page-words";
import { books, finishedByMonth, monthsSoFar, shownYear } from "../../web/modules/books";
import { AppContext } from "../../web/modules/context";
import type { LoadedHome } from "../../web/modules/types";
import { useDom } from "./dom";

useDom();

const YEAR = {
  name: "readingYears/2026",
  goal: 24,
  finished: [
    {
      title: "The Salt Road",
      author: "Mira Okafor",
      progress: 1,
      finishDate: { year: 2026, month: 12, day: 18 },
    },
    {
      title: "Small Engines",
      author: "Tom Lindqvist",
      finishDate: { year: 2026, month: 11, day: 3 },
    },
  ],
  reading: [{ title: "Notes on Making", author: "Felix Grant", progress: 0.18 }],
  monthMinutes: [60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 90, 30],
  readingDays: 7,
};

let urls: string[];
let status: number;
let original: typeof fetch;

beforeEach(() => {
  urls = [];
  status = 200;
  original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    const body =
      status === 200
        ? YEAR
        : { message: "Connect Readwise with: bun run settings readwise connect" };
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
});

const HOME = { view: { date: "2026-12-30", timeZone: "UTC" } } as unknown as LoadedHome;

function showBooks(params: Record<string, string> = {}) {
  const View = books.view;
  return render(
    <AppContext.Provider value={{ token: "t", onUnauthorized: () => undefined, isPhone: false }}>
      <View route={{ path: "/books", query: {} }} params={params} home={HOME} />
    </AppContext.Provider>,
  );
}

describe("Books page", () => {
  test("the year's finished books against the goal, reading now, and books by month", async () => {
    const page = showBooks();

    await page.findByText("2 of 24 books in 2026.");

    expect(urls).toEqual(["/v1/readingYears/2026"]);
    expect(page.getByText("18 Dec")).toBeTruthy();
    expect(page.getByText("18%")).toBeTruthy();
    const counts = [...page.container.querySelectorAll(".book-month-count")];
    expect(counts.map((c) => c.textContent).join(",")).toBe(",,,,,,,,,,1,1");
    expect(page.getByText("3h 00m timed in the Books app, over 7 days")).toBeTruthy();
    expect(page.container.querySelectorAll(".book-month-bar.later")).toHaveLength(0);
  });

  test("another year from the address, without reading now", async () => {
    const page = showBooks({ year: "2025" });

    await page.findByText("Finished");

    expect(urls).toEqual(["/v1/readingYears/2025"]);
    expect(page.queryByText("Reading now")).toBeNull();
  });

  test("arrows step a year each way, stopping at this one", async () => {
    const page = showBooks();
    await page.findByText("Finished");
    const button = (name: string) => page.getByRole("button", { name });

    expect(button("Year after").hasAttribute("disabled")).toBe(true);
    fireEvent.click(button("Year before"));

    expect(window.location.hash).toBe("#/books/2025");
  });

  test("a past year steps forward", async () => {
    const page = showBooks({ year: "2025" });
    await page.findByText("Finished");

    fireEvent.click(page.getByRole("button", { name: "Year after" }));

    expect(window.location.hash).toBe("#/books/2026");
  });

  test("says so while Readwise isn't connected", async () => {
    status = 400;
    const page = showBooks();

    expect(await page.findByText("Readwise isn't connected.")).toBeTruthy();
  });
});

describe("books helpers", () => {
  test("words with and without a goal, and before the first", () => {
    expect(booksWords(9, 24, 2026)).toBe("9 of 24 books in 2026.");
    expect(booksWords(1, 0, 2026)).toBe("1 book in 2026.");
    expect(booksWords(0, 24, 2027)).toBe("No books yet in 2027.");
  });

  test("the year shown is the address's, never one to come", () => {
    expect(shownYear(undefined, 2026)).toBe(2026);
    expect(shownYear("2025", 2026)).toBe(2025);
    expect(shownYear("2027", 2026)).toBe(2026);
    expect(shownYear("next", 2026)).toBe(2026);
  });

  test("books finished in each month, leaving out any without a date", () => {
    const books = ["2026-01-06", "2026-01-30", "2026-12-18", null].map((finished) => ({
      finished,
    }));
    expect(finishedByMonth(books)).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  test("months so far: up to today's, or all of a past year", () => {
    expect(monthsSoFar(2026, "2026-03-04")).toBe(3);
    expect(monthsSoFar(2025, "2026-03-04")).toBe(12);
  });
});
