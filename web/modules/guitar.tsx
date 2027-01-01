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

function OpenApp() {
  useEffect(() => window.location.replace(APP), []);
  return null;
}
