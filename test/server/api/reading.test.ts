import { describe, expect, test } from "bun:test";
import { ReadwiseAccounts } from "../../../src/readwise/account";
import { useApi } from "./helpers";

describe("ReadingService", () => {
  const api = useApi({ readwise: true });

  test("asks you to connect Readwise first", async () => {
    const { status, body } = await api.call("/v1/readingYears/2026");

    expect(status).toBe(400);
    expect(JSON.stringify(body)).toContain("readwise connect");
  });

  test("a year: finished books against the goal, reading now, minutes by month", async () => {
    new ReadwiseAccounts(api.settings).create("rw-token");
    const cache = api.reading;
    cache.setBooks("2026-01-05", 1800);
    cache.setBooks("2026-01-06", 0);
    cache.setBooks("2026-11-02", 2700);
    cache.setBooks("2025-12-31", 6000);
    cache.putBook({
      id: 1,
      title: "Early",
      author: "A",
      status: "finished",
      finished: "2026-02-01",
    });
    cache.putBook({
      id: 2,
      title: "Late",
      author: "B",
      status: "finished",
      finished: "2026-10-09",
    });
    cache.putBook({ id: 3, title: "Old", author: "C", status: "finished", finished: "2025-06-01" });
    cache.putBook({ id: 4, title: "Now", author: "D", status: "currently_reading", progress: 0.4 });
    cache.setGoal(2026, 12);

    const { status, body } = await api.call("/v1/readingYears/2026");

    expect(status).toBe(200);
    expect(body).toMatchObject({ name: "readingYears/2026", goal: 12, readingDays: 2 });
    expect(body.finished.map((b: { title: string }) => b.title)).toEqual(["Late", "Early"]);
    expect(body.finished[0].finishDate).toEqual({ year: 2026, month: 10, day: 9 });
    expect(body.reading).toMatchObject([{ title: "Now", progress: 0.4 }]);
    expect(body.monthMinutes).toHaveLength(12);
    expect(body.monthMinutes[0]).toBe(30);
    expect(body.monthMinutes[10]).toBe(45);
  });

  test("a past year has no books being read now and no goal unless one was set", async () => {
    new ReadwiseAccounts(api.settings).create("rw-token");
    api.reading.putBook({ id: 4, title: "Now", author: "D", status: "currently_reading" });

    const { body } = await api.call("/v1/readingYears/2025");

    expect(body.reading ?? []).toEqual([]);
    expect(body.goal ?? 0).toBe(0);
  });

  test("refuses a name that isn't a year", async () => {
    new ReadwiseAccounts(api.settings).create("rw-token");

    const { status } = await api.call("/v1/readingYears/next");

    expect(status).toBe(400);
  });
});
