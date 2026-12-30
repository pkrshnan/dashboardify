import { expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import type { HomeView } from "../../src/home/types";
import { AppContext } from "../../web/modules/context";
import { week } from "../../web/modules/week";
import { day, event, useDom } from "./dom";

useDom();

const DAYS = ["2026-11-09", "2026-11-10", "2026-11-11"].map((date, i) =>
  day(date, i === 1 ? { events: [event("Dentist", 600, 660)] } : {}),
);
const HOME = {
  view: { days: DAYS, date: "2026-11-09", timeZone: "UTC" } as unknown as HomeView,
  now: { date: "2026-11-09", time: "09:00", minutes: 540 },
  load: () => Promise.resolve(),
};

function show(query: Record<string, string>, isPhone: boolean) {
  const View = week.view;
  return render(
    <AppContext.Provider value={{ token: "t", onUnauthorized: () => undefined, isPhone }}>
      <View route={{ path: "/week", query }} params={{}} home={HOME} />
    </AppContext.Provider>,
  );
}

test("desktop shows every day", () => {
  const page = show({}, false);

  expect(page.container.querySelectorAll(".week-day")).toHaveLength(3);
  expect(page.queryByRole("button", { name: /Next day/ })).toBeNull();
});

test("the phone shows one day and steps to the next and back", () => {
  window.location.hash = "#/week";
  const today = show({}, true);
  expect(today.container.querySelectorAll(".week-day")).toHaveLength(1);
  expect(today.getByRole("button", { name: /Back/ })).toHaveProperty("disabled", true);

  fireEvent.click(today.getByRole("button", { name: /Next day/ }));
  expect(window.location.hash).toBe("#/week?day=2026-11-10");
  today.unmount();

  const next = show({ day: "2026-11-10" }, true);
  expect(next.getByRole("heading", { level: 1 }).textContent).toBe("Tuesday 10 November");
  expect(next.getByText("One event.")).toBeTruthy();
  next.unmount();

  const last = show({ day: "2026-11-11" }, true);
  expect(last.getByRole("button", { name: /Next day/ })).toHaveProperty("disabled", true);
});

test("a day outside the week falls back to today", () => {
  const page = show({ day: "2026-12-25" }, true);

  expect(page.getByRole("heading", { level: 1 }).textContent).toBe("Monday 9 November");
});
