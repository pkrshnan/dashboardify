import { describe, expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import type { AgendaEvent } from "../../src/home/types";
import { Road } from "../../web/components/road";
import {
  DESKTOP_STOPS,
  desktopStops,
  NARROW_STOPS,
  phoneStops,
  type Stop,
} from "../../web/lib/road";
import { event, useDom } from "./dom";

useDom();

const GYM = event("Gym", 8 * 60, 9 * 60);
const STANDUP = event("Standup", 10 * 60, 10 * 60 + 15, {
  event: "events/standup",
  url: "https://meet.example.com/x",
});
const LUNCH = event("Lunch", 12 * 60, 13 * 60);
const DAY = [GYM, STANDUP, LUNCH];
const NOW = 9 * 60 + 12;

/** Twelve events, on the hour from 08:00. */
const PACKED = Array.from({ length: 12 }, (_, i) =>
  event(`E${i}`, (8 + i) * 60, (8 + i) * 60 + 30),
);

function brief(stop: Stop): string {
  if (stop.kind === "event") {
    return `${stop.event.title} ${stop.state}`;
  }
  return stop.kind === "done" ? `done ${stop.events.length}` : `more ${stop.count}`;
}

describe("stops", () => {
  test("a normal day shows every event across a desktop; the phone folds finished ones", () => {
    expect(desktopStops(DAY, NOW).map(brief)).toEqual(["Gym done", "Standup next", "Lunch later"]);
    expect(phoneStops(DAY, NOW).map(brief)).toEqual(["done 1", "Standup next", "Lunch later"]);
  });

  test("a packed desktop day folds both ends and still accounts for every event", () => {
    const stops = desktopStops(PACKED, 11 * 60).map(brief);

    expect(stops).toHaveLength(DESKTOP_STOPS);
    expect(stops[0]).toBe("done 3");
    expect(stops[1]).toBe("E3 next");
    expect(stops.at(-1)).toBe("more 3");
  });

  test("a packed day never says 1 more, and near its end folds only what is done", () => {
    const labels = [8, 11, 12.5, 13, 14, 19].map((h) => desktopStops(PACKED, h * 60).map(brief));

    expect(labels.flat()).not.toContain("more 1");
    expect(labels.at(-1)).toEqual(["done 11", "E11 next"]);
  });

  test("a narrow window folds sooner", () => {
    expect(desktopStops(PACKED, 11 * 60, NARROW_STOPS).map(brief)).toEqual([
      "done 3",
      "E3 next",
      "E4 later",
      "more 7",
    ]);
  });

  test("the phone shows every event still to come", () => {
    expect(phoneStops(PACKED, 11 * 60)).toHaveLength(10);
    expect(phoneStops([], NOW)).toEqual([]);
  });
});

function show(events: AgendaEvent[], isPhone = false) {
  const opened: string[] = [];
  const view = render(
    <Road
      events={events}
      nowMin={NOW}
      isPhone={isPhone}
      onOpen={(name) => opened.push(name)}
      onMore={() => opened.push("more")}
    />,
  );
  return { ...view, opened };
}

describe("Road", () => {
  test("the next event says how soon it is and has Join; others only their time", () => {
    const { container, getByText } = show(DAY);

    expect(container.querySelector("li.next")?.textContent).toContain("Standup10:00, in 48 min");
    expect(getByText("Join").getAttribute("href")).toBe("https://meet.example.com/x");
    expect(container.querySelector("li.later")?.textContent).toBe("Lunch12:00");
    expect(container.querySelectorAll(".road-link")).toHaveLength(1);
  });

  test("a calendar event opens its panel, and more goes to the calendar", () => {
    const { getByText, opened } = show([...DAY, ...PACKED]);

    fireEvent.click(getByText("Standup"));
    fireEvent.click(getByText(/ more$/));

    expect(opened).toEqual(["events/standup", "more"]);
  });

  test("the phone names one finished event, and a day with none has no list", () => {
    expect(show(DAY, true).container.textContent).toContain("Gym, done");
    expect(show([], true).container.querySelector("ol")).toBeNull();
  });
});
