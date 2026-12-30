// More, at `#/more`: on the phone, the pages that don't fit in the tab bar. It has no nav entry
// of its own; the tab bar shows a More tab only while there is something under it. The module
// list is passed in, since index.ts lists this module too.

import { PageHead } from "../components/page-head";
import { href } from "../lib/router";
import { pagePath, phoneTabs } from "./nav";
import type { Module } from "./types";

export function moreModule(all: () => Module[]): Module {
  return {
    id: "more",
    title: "More",
    path: "/more",
    key: "m",
    needsHome: false,
    view: () => <MorePage modules={phoneTabs(all()).more} />,
  };
}

function MorePage({ modules }: { modules: Module[] }) {
  return (
    <main class="page">
      <PageHead title="More" />
      <nav class="more-pages" aria-label="More pages">
        {modules.map((m) => (
          <a key={m.id} href={href(pagePath(m))}>
            <span class="more-name">{m.title}</span>
            {m.about && <span class="more-about">{m.about}</span>}
          </a>
        ))}
      </nav>
    </main>
  );
}
