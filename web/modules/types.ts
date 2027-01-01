import type { JSX } from "preact";
import type { HomeView } from "../../src/home/types";
import type { Now } from "../lib/clock";
import type { Address } from "../lib/router";

export interface LoadedHome {
  view: HomeView;
  now: Now;
  load: () => Promise<void>;
}

export interface PageProps {
  route: Address;
  params: Record<string, string>;
  home: LoadedHome | null;
}

export interface Module {
  id: string;
  title: string;
  about?: string;
  path: string;
  key: string;
  nav?: { group: 1 | 2 | 3 | 4 | "bottom"; phone: "tab" | "more" };
  under?: string;
  needsHome: boolean;
  scenery?: "tall";
  view: (props: PageProps) => JSX.Element | null;
}
