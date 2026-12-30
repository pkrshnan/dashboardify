import { describe, expect, test } from "bun:test";
import { render } from "@testing-library/preact";
import { METRICS } from "../../src/home/health-history";
import { trend } from "../../src/home/trends";
import type { BatteryView } from "../../src/home/types";
import { StrapStatus, TrendPanel } from "../../web/components/health";
import { useDom } from "./dom";

useDom();

function batteryLabel(battery: BatteryView | null) {
  const now = new Date().toISOString();
  const { container } = render(
    <StrapStatus sync={{ latestSample: now, upload: now, battery }} timeZone="UTC" />,
  );
  return container.querySelector<HTMLElement>(".battery");
}

describe("strap battery", () => {
  const at = "2026-11-09T12:00:00Z";

  test("shows the latest percent beside the sync time", () => {
    const label = batteryLabel({ percent: 63.6, charging: false, at });

    expect(label?.textContent).toBe("Strap 64%");
    expect(label?.style.color).toBe("");
  });

  test("turns orange once it runs low off the charger", () => {
    expect(batteryLabel({ percent: 6.4, charging: false, at })?.style.color).not.toBe("");
  });

  test("marks charging and drops the warning", () => {
    const label = batteryLabel({ percent: 6.4, charging: true, at });

    expect(label?.textContent).toBe("Strap 6% ⚡");
    expect(label?.style.color).toBe("");
  });

  test("is left out before the strap reports one", () => {
    expect(batteryLabel(null)).toBeNull();
  });
});

const DATE = "2026-11-09";

/** A metric over 70 days, the last week up on the 60 before; or with no data at all. */
function show(key: string, range: "2w" | "1m" = "1m", empty = false) {
  const def = METRICS.find((m) => m.key === key);
  if (!def) {
    throw new Error(`no metric ${key}`);
  }
  const values = Array.from({ length: 70 }, (_, i) => (i >= 63 ? 120 : 100) + (i % 2) * 4);
  const metric = trend(def, empty ? values.map(() => null) : values, DATE);
  return render(<TrendPanel metric={metric} range={range} today={DATE} />).container;
}

const delta = (el: Element) =>
  [...el.querySelectorAll<HTMLElement>(".big-note span")].find((s) =>
    /^[+−]/.test(s.textContent ?? ""),
  );

describe("trend panel", () => {
  test("VO2max is coloured by its change; training load stays grey", () => {
    const vo2max = delta(show("vo2max"));
    const load = delta(show("loadRatio"));

    expect(vo2max?.style.color).not.toBe(load?.style.color);
    expect(load?.textContent).toMatch(/^\+/);
  });

  test("a trend without data shows a dash and no usual number", () => {
    const calories = show("calories", "1m", true);

    expect(calories.querySelector(".big-value")?.textContent).toBe("–");
    expect(calories.querySelector(".big-note")?.textContent).toBe("– yesterday");
  });

  test("the range redraws the chart and leaves the number", () => {
    const read = (el: Element) => [
      el.querySelector(".trend-line")?.getAttribute("d"),
      el.querySelector(".big")?.textContent,
    ];
    const [monthLine, monthWords] = read(show("hrv", "1m"));
    const [weeksLine, weeksWords] = read(show("hrv", "2w"));

    expect(weeksLine).not.toBe(monthLine);
    expect(weeksWords).toBe(monthWords);
  });
});
