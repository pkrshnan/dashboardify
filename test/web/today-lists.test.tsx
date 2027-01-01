import { describe, expect, mock, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import type { HomeHabit, TaskGroup } from "../../src/home/types";
import type { TaskState } from "../../src/vault/tasks";
import { Tally, TodayHabits, TodayReminders, TodayTasks } from "../../web/components/today-lists";
import { Tomorrow } from "../../web/components/week-ahead";
import { allDay, day, event, reminder, useDom } from "./dom";

useDom();

const task = (id: string, meta = "") => ({ id, text: id, meta });
const GROUPS = [
  { name: "Overdue", tasks: [task("Renew lease", "3d late")] },
  { name: "Today", tasks: [task("Receipt"), task("Lenses"), task("Boots")] },
] as unknown as TaskGroup[];
const HABITS = [
  { id: "read", name: "Read", color: "#9CC8FF", done: true, auto: false },
  { id: "lift", name: "Lift", color: "#FFB77A", done: false, auto: true },
] as unknown as HomeHabit[];

function ticks() {
  return { ticked: new Map<string, TaskState>(), complete: mock(), cancel: mock(), reopen: mock() };
}

describe("tasks", () => {
  test("shows the first three, late ones marked, and how many more", () => {
    const page = render(<TodayTasks groups={GROUPS} ticks={ticks()} />);

    expect(page.getAllByRole("checkbox")).toHaveLength(3);
    expect(page.getByText("3d late").className).toBe("tick-note late");
    expect(page.getByText("1 more").getAttribute("href")).toBe("#/lists/tasks");
  });

  test("ticking completes a task, and ticking it again reopens it", () => {
    const sent = ticks();
    const page = render(<TodayTasks groups={GROUPS} ticks={sent} />);
    fireEvent.click(page.getByRole("checkbox", { name: /Receipt/ }));
    page.rerender(
      <TodayTasks groups={GROUPS} ticks={{ ...sent, ticked: new Map([["Receipt", "done"]]) }} />,
    );
    fireEvent.click(page.getByRole("checkbox", { name: /Receipt/ }));

    expect(sent.complete).toHaveBeenCalledWith("Receipt");
    expect(sent.reopen).toHaveBeenCalledWith("Receipt");
  });

  test("Won't do cancels a task without ticking it, and names it with Undo", () => {
    const sent = ticks();
    const page = render(<TodayTasks groups={GROUPS} ticks={sent} />);

    fireEvent.click(page.getByRole("button", { name: "Won't do: Receipt" }));
    expect(page.getByText("Won't do: Receipt")).toBeTruthy();
    fireEvent.click(page.getByRole("button", { name: "Undo" }));

    expect(sent.cancel).toHaveBeenCalledWith("Receipt");
    expect(sent.complete).not.toHaveBeenCalled();
    expect(sent.reopen).toHaveBeenCalledWith("Receipt");
    expect(page.queryByText("Won't do: Receipt")).toBeNull();
  });

  test("none left says so", () => {
    expect(
      render(<TodayTasks groups={[]} ticks={ticks()} />).getByText("No tasks left."),
    ).toBeTruthy();
  });
});

describe("reminders", () => {
  const today = day("2026-11-09", {
    allDay: [allDay("Birthday", { event: "events/b" })],
    reminders: [reminder("Pills", 540, true), reminder("Call Mum", 1110)],
  });
  test("all-day events, which open, then reminders, which tick", () => {
    const onOpen = mock();
    const sent = ticks();
    const page = render(<TodayReminders day={today} ticks={sent} onOpen={onOpen} />);

    fireEvent.click(page.getByRole("button", { name: "Birthday" }));
    fireEvent.click(page.getByRole("checkbox", { name: /Call Mum/ }));

    expect(onOpen).toHaveBeenCalledWith("events/b");
    expect(sent.complete).toHaveBeenCalledWith("Call Mum");
    expect(page.getByRole("checkbox", { name: /Pills/ })).toHaveProperty("checked", true);
  });
});

test("a habit's button ticks and unticks it", () => {
  const onTick = mock();
  const page = render(<TodayHabits habits={HABITS} onTick={onTick} />);

  fireEvent.click(page.getByRole("button", { name: /Read/, pressed: true }));
  fireEvent.click(page.getByRole("button", { name: /Lift/, pressed: false }));

  expect(page.getByText("ticks itself")).toBeTruthy();
  expect(onTick.mock.calls).toEqual([
    [HABITS[0], false],
    [HABITS[1], true],
  ]);
});

test("the phone's tally counts tasks, late ones and habits done", () => {
  const page = render(<Tally groups={GROUPS} habits={HABITS} />);

  expect([...page.container.querySelectorAll("a")].map((a) => a.textContent)).toEqual([
    "4 tasks, 1 late",
    "Habits 1 of 2",
  ]);
});

test("tomorrow lists what's on by name and time, and leads to its day", () => {
  const tomorrow = day("2026-11-10", {
    allDay: [allDay("Holiday")],
    events: [event("Dentist", 600, 660, { event: "events/d" })],
  });
  const onOpen = mock();
  const page = render(<Tomorrow day={tomorrow} onOpen={onOpen} />);
  const rows = [...page.container.querySelectorAll(".tick-row")];

  fireEvent.click(page.getByRole("button", { name: "Dentist" }));

  expect(rows.map((r) => r.textContent)).toEqual(["Holidayall day", "Dentist10:00"]);
  expect(onOpen).toHaveBeenCalledWith("events/d");
  expect(page.getByText("See the day").getAttribute("href")).toBe("#/week?day=2026-11-10");
});

test("tomorrow with only reminders lists them", () => {
  const tomorrow = day("2026-11-10", { reminders: [reminder("Call Mum", 1110)], dated: ["Boots"] });
  const page = render(<Tomorrow day={tomorrow} onOpen={mock()} />);
  const rows = [...page.container.querySelectorAll(".tick-row")];

  expect(rows.map((r) => r.textContent)).toEqual(["Call Mum18:30", "Boots"]);
  expect(page.queryByText("Nothing planned.")).toBeNull();
});

test("a clear tomorrow says so", () => {
  const page = render(<Tomorrow day={day("2026-11-10")} onOpen={mock()} />);

  expect(page.getByText("Nothing planned.")).toBeTruthy();
});
