// Guitar, at `#/guitar`: opens the guitar practice app (pkrshnan/eartraining), which the home
// server puts beside this one at /ear.

import { useEffect } from "preact/hooks";
import type { Module } from "./types";

const APP = "/ear/";

export const guitar: Module = {
  id: "guitar",
  title: "Guitar",
  about: "Ear training",
  path: "/guitar",
  key: "e",
  nav: { group: 4, phone: "more" },
  needsHome: false,
  view: () => <OpenApp />,
};

/** Takes this address's place in the history, so Back returns to the page before it. */
function OpenApp() {
  useEffect(() => window.location.replace(APP), []);
  return null;
}
