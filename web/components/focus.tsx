// The top of Today (docs/scenery.md): the day in a few words, four numbers in one small row over
// when the strap last synced, and the road with the day's events, over the painted scene.

import type { HomeView } from "../../src/home/types";
import type { Now } from "../lib/clock";
import { StrapStatus } from "./health";
import { Road } from "./road";

/** The row's labels, shorter than the health trends' names. */
const NUMBERS: [string, string][] = [
  ["recovery", "Recovery"],
  ["sleepScore", "Sleep"],
  ["hrv", "HRV"],
  ["restingHr", "RHR"],
];

export function Focus(props: {
  view: HomeView;
  now: Now;
  isPhone: boolean;
  onOpenEvent: (event: string) => void;
  onMore: () => void;
}) {
  const { view, now } = props;
  return (
    <section class="focus">
      <header class="focus-head">
        <div>
          <h1 class="focus-title">{view.headline.title}</h1>
          {view.headline.detail && <p class="focus-detail">{view.headline.detail}</p>}
        </div>
        <div class="focus-numbers">
          <Numbers view={view} />
          {!props.isPhone && view.healthSync && (
            <StrapStatus sync={view.healthSync} timeZone={view.timeZone} />
          )}
        </div>
      </header>
      <Road
        events={view.days[0]?.events ?? []}
        nowMin={now.minutes}
        isPhone={props.isPhone}
        onOpen={props.onOpenEvent}
        onMore={props.onMore}
      />
    </section>
  );
}

function Numbers({ view }: { view: HomeView }) {
  return (
    <dl class="numbers">
      {NUMBERS.map(([key, label]) => {
        const metric = view.health.find((m) => m.key === key);
        const unit = metric?.value && metric.unit === "%" ? "%" : "";
        return (
          metric && (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {metric.value ?? "–"}
                {unit}
              </dd>
            </div>
          )
        );
      })}
    </dl>
  );
}
