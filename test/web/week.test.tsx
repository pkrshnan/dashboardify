import { describe, expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import type { DayAgenda } from "../../src/home/types";
import { WeekGrid } from "../../web/components/week";
import { CATEGORY } from "../../web/lib/colors";
import { allDay, day, event, reminder, useDom } from "./dom";

useDom();

const DATES = [
  "2026-11-09",
  "2026-11-10",
  "2026-11-11",
  "2026-11-12",
  "2026-11-13",
  "2026-11-14",
  "2026-11-15",
];

/** A week from Mon 9 Nov, with the given items on its first day. */
function week(
  first: Partial<DayAgenda> = {},
  rest: Record<number, Partial<DayAgenda>> = {},
): DayAgenda[] {
  return DATES.map((date, i) => day(date, i === 0 ? first : rest[i]));
}

function text(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function columns(days: DayAgenda[], nowMin = 0, onOpen: (event: string) => void = () => undefined) {
  const view = render(<WeekGrid days={days} today="2026-11-09" nowMin={nowMin} onOpen={onOpen} />);
  const cols = [...view.container.querySelectorAll<HTMLElement>(".week-day")];
  const blocks = (i: number) => [...(cols[i]?.querySelectorAll<HTMLElement>(".week-event") ?? [])];
  return { ...view, cols, blocks };
}

describe("WeekGrid", () => {
  test("a panel for each day from today, with today marked", () => {
    const { cols } = columns(week());

    expect(cols.map((c) => text(c.querySelector("h2")))).toEqual([
      "Mon 9",
      "Tue 10",
      "Wed 11",
      "Thu 12",
      "Fri 13",
      "Sat 14",
      "Sun 15",
    ]);
    expect(cols.map((c) => c.classList.contains("today")).indexOf(true)).toBe(0);
    expect(cols.filter((c) => c.classList.contains("today"))).toHaveLength(1);
  });

  test("an event sits at its time from 07:00, 38px an hour", () => {
    const { blocks } = columns(week({ events: [event("Standup", 9 * 60, 10 * 60)] }));
    const [b] = blocks(0);

    expect([b?.style.top, b?.style.height, b?.title, text(b)]).toEqual([
      "76px",
      "35px",
      "09:00 Standup",
      "Standup",
    ]);
    expect([b?.style.left, b?.style.width]).toEqual(["0%", "calc(100% - 0px)"]);
  });

  test("finished events fade", () => {
    const { blocks } = columns(
      week({ events: [event("Standup", 9 * 60, 10 * 60), event("Lunch", 12 * 60, 13 * 60)] }),
      11 * 60,
    );

    expect(blocks(0).map((b) => b.classList.contains("past"))).toEqual([true, false]);
  });

  test("events go in their own day's column", () => {
    const { blocks } = columns(week({}, { 2: { events: [event("Dentist", 15 * 60, 16 * 60)] } }));
    expect(blocks(0)).toHaveLength(0);
    expect(blocks(2).map(text)).toEqual(["Dentist"]);
  });

  test("events at the same time sit side by side", () => {
    const { blocks } = columns(
      week({ events: [event("Design review", 10 * 60, 11 * 60), event("1:1", 10 * 60, 11 * 60)] }),
    );
    expect(blocks(0).map((b) => [b.style.top, b.style.left, b.style.width])).toEqual([
      ["114px", "0%", "calc(50% - 3px)"],
      ["114px", "50%", "calc(50% - 0px)"],
    ]);
  });

  test("events with the same time and title both show", () => {
    const { blocks } = columns(
      week({
        events: [
          event("Focus", 10 * 60, 11 * 60),
          event("Focus", 10 * 60, 11 * 60, { category: "focus" }),
        ],
      }),
    );
    expect(blocks(0)).toHaveLength(2);
  });

  test("an event that overlaps nothing keeps the full width", () => {
    const { blocks } = columns(
      week({
        events: [
          event("A", 10 * 60, 11 * 60),
          event("B", 10 * 60 + 30, 11 * 60 + 30),
          event("C", 14 * 60, 15 * 60),
        ],
      }),
    );
    expect(blocks(0).map((b) => b.style.width)).toEqual([
      "calc(50% - 3px)",
      "calc(50% - 0px)",
      "calc(100% - 0px)",
    ]);
  });

  test("short events are at least 26px, and back-to-back ones don't cover each other", () => {
    const { blocks } = columns(
      week({
        events: [
          event("Call", 10 * 60, 10 * 60 + 15),
          event("Next call", 10 * 60 + 15, 10 * 60 + 30),
        ],
      }),
    );
    expect(blocks(0).map((b) => [b.style.top, b.style.height, b.style.width])).toEqual([
      ["114px", "26px", "calc(50% - 3px)"],
      ["123.5px", "26px", "calc(50% - 0px)"],
    ]);
  });

  test("events outside 07:00–22:00 are clipped to its edges", () => {
    const { blocks } = columns(
      week({
        events: [
          event("Run", 6 * 60, 8 * 60),
          event("Party", 20 * 60, 23 * 60),
          event("Night bus", 23 * 60, 23 * 60 + 30),
        ],
      }),
    );
    expect(blocks(0).map((b) => [b.style.top, b.style.height])).toEqual([
      ["0px", "35px"],
      ["494px", "73px"],
      // After the last hour: at the foot, inside the panel.
      ["544px", "26px"],
    ]);
  });

  test("all-day events and undated tasks go at the top of their day", () => {
    const { cols } = columns(
      week({ allDay: [allDay("Holiday", { category: "personal" })], dated: ["Renew passport"] }),
    );
    const top = cols[0]?.querySelector(".week-untimed");
    expect([...(top?.children ?? [])].map(text)).toEqual(["Holiday", "Renew passport"]);
    expect(top?.firstElementChild?.getAttribute("title")).toBe("Holiday, all day");
    expect(top?.querySelector<HTMLElement>(".week-dot")?.style.background).toBe(CATEGORY.personal);
    expect(cols[0]?.querySelector(".week-body .week-event")).toBeNull();
  });

  test("done tasks stay, struck through, after open ones", () => {
    const { cols } = columns(
      week({
        dated: ["Renew passport"],
        datedDone: ["Book dentist"],
        reminders: [reminder("Pills", 9 * 60, true), reminder("Call the bank", 10 * 60)],
      }),
    );
    const top = cols[0]?.querySelector(".week-untimed");
    expect(
      [...(top?.children ?? [])].map((row) => [text(row), row.classList.contains("done")]),
    ).toEqual([
      ["Renew passport", false],
      ["Book dentist", true],
    ]);
    const pills = [...(cols[0]?.querySelectorAll(".week-reminder") ?? [])];
    expect(pills.map((p) => [text(p), p.classList.contains("done")])).toEqual([
      ["Pills", true],
      ["Call the bank", false],
    ]);
  });

  test("an event shows its location under the title, without a link", () => {
    const { blocks } = columns(
      week({
        events: [
          event("Dentist", 15 * 60, 17 * 60, {
            detail: "Smile Clinic",
            mapsUrl: "https://maps.apple.com/?q=x",
          }),
        ],
      }),
    );
    const [b] = blocks(0);
    expect([...(b?.querySelectorAll(".ell") ?? [])].map(text)).toEqual(["Dentist", "Smile Clinic"]);
    expect(b?.title).toBe("15:00 Dentist, Smile Clinic");
    expect(b?.querySelector("a")).toBeNull();
  });

  test("a block too short for two lines shows the location only in its tooltip", () => {
    const { blocks } = columns(
      week({ events: [event("Lunch", 12 * 60, 12 * 60 + 45, { detail: "Café on Albert St" })] }),
    );
    const [b] = blocks(0);
    expect(text(b)).toBe("Lunch");
    expect(b?.title).toBe("12:00 Lunch, Café on Albert St");
  });

  test("tapping a calendar event or all-day event opens it", () => {
    const opened: string[] = [];
    const page = columns(
      week({
        events: [event("Standup", 9 * 60, 10 * 60, { event: "events/a" })],
        allDay: [allDay("Holiday", { event: "events/b" })],
      }),
      9 * 60,
      (name) => opened.push(name),
    );

    fireEvent.click(page.getByRole("button", { name: "Standup" }));
    fireEvent.click(page.getByRole("button", { name: "Holiday" }));

    expect(opened).toEqual(["events/a", "events/b"]);
  });

  test("events not from a calendar don't open", () => {
    const { blocks } = columns(week({ events: [event("Imported", 9 * 60, 10 * 60)] }));

    expect(blocks(0)[0]?.querySelector("button")).toBeNull();
  });

  test("reminders sit at their time", () => {
    const { cols } = columns(week({ reminders: [reminder("Call the bank", 12 * 60)] }));
    const r = cols[0]?.querySelector<HTMLElement>(".week-reminder");
    expect([r?.style.top, text(r)]).toEqual(["190px", "Call the bank"]);
  });

  test("the now line is only in today's column, and only inside the hours", () => {
    const now = columns(week(), 9 * 60 + 30);
    expect(now.cols.map((c) => c.querySelector(".week-now") !== null)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(now.cols[0]?.querySelector<HTMLElement>(".week-now")?.style.top).toBe("95px");
    now.unmount();
    expect(columns(week(), 23 * 60).container.querySelector(".week-now")).toBeNull();
  });
});
