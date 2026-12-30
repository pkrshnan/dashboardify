import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { render } from "@testing-library/preact";
import { Night, NightSummary, useNight } from "../../web/components/night";
import { useDom } from "./dom";

useDom();

const at = (time: string) => `2026-11-0${time}:00Z`;

const NIGHT = {
  name: "days/2026-11-03/night",
  bedTime: at("2T23:30"),
  onsetTime: at("2T23:41"),
  wakeTime: at("3T07:05"),
  asleepMinutes: 432,
  sleepScore: 84,
  lightMinutes: 247,
  deepMinutes: 85,
  remMinutes: 100,
  stagesPlausible: false,
  stages: [
    { startTime: at("2T23:30"), endTime: at("2T23:41"), stage: "STAGE_AWAKE" },
    { startTime: at("2T23:41"), endTime: at("3T01:00"), stage: "STAGE_LIGHT" },
    { startTime: at("3T01:00"), endTime: at("3T02:25"), stage: "STAGE_DEEP" },
    { startTime: at("3T02:25"), endTime: at("3T07:05"), stage: "STAGE_REM" },
  ],
};

let status = 200;
let asked: string[];
let original: typeof fetch;

beforeEach(() => {
  status = 200;
  asked = [];
  original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    const body = status === 200 ? NIGHT : { code: 5, message: "night not found" };
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = original;
});

const onUnauthorized = () => undefined;

function LoadedNight({ date }: { date: string }) {
  const night = useNight("t", date, onUnauthorized);
  return (
    <>
      <NightSummary night={night} title="Last night" />
      <Night night={night} date={date} timeZone="Europe/London" />
    </>
  );
}

function showNight(date = "2026-11-03") {
  const page = render(<LoadedNight date={date} />);
  return { page };
}

describe("night view", () => {
  test("shows the night's times, stage totals and that they are estimated", async () => {
    const { page } = showNight();

    expect(await page.findByText("Deep 1h 25m · REM 1h 40m · Light 4h 07m")).toBeTruthy();
    expect(page.getByText("Night, 2–3 Nov")).toBeTruthy();
    expect(page.container.querySelector(".night-times")?.textContent).toStartWith("23:41–07:05");
    expect(page.container.querySelector(".night-note")?.textContent).toBe(
      "Estimated · unusual night",
    );
    expect(asked).toEqual(["/v1/days/2026-11-03/night"]);
  });

  test("draws one bar per stage run, each in its lane", async () => {
    const { page } = showNight();
    await page.findByText(/^Deep 1h 25m/);

    const bars = [...page.container.querySelectorAll(".hypnogram rect")];

    expect(bars).toHaveLength(4);
    expect(bars.map((b) => Number(b.getAttribute("y")))).toEqual([4, 64, 94, 34]);
  });

  test("the summary has the time asleep, the score and each stage's time", async () => {
    const { page } = showNight();

    expect(await page.findByText("7h 12m")).toBeTruthy();
    expect(page.getByText("sleep score 84")).toBeTruthy();
    const stages = [...page.container.querySelectorAll(".stage-list > div")];
    expect(stages.map((s) => s.textContent)).toEqual(["Deep1h 25m", "REM1h 40m", "Light4h 07m"]);
  });

  test("a day with no night says so", async () => {
    status = 404;
    const { page } = showNight();

    expect(await page.findAllByText("No night recorded.")).toHaveLength(2);
  });
});
