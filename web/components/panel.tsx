// A solid panel over the scene (docs/scenery.md), in a page's three-column grid: one column at
// the phone's width. `Big` is the large number most of them open with.

import type { ComponentChildren } from "preact";

export function Panel(props: {
  title: string;
  /** Inside a Group, whose heading is a level up. */
  sub?: boolean;
  /** Columns it takes, of three. */
  span?: 1 | 2 | 3;
  class?: string;
  /** Beside the title: a switch or a link. */
  aside?: ComponentChildren;
  children: ComponentChildren;
}) {
  const extra = props.class ? ` ${props.class}` : "";
  return (
    <section class={`panel span-${props.span ?? 1}${extra}`} aria-label={props.title}>
      <header class="panel-title">
        {props.sub ? <h3>{props.title}</h3> : <h2>{props.title}</h2>}
        {props.aside}
      </header>
      {props.children}
    </section>
  );
}

/** Panels that belong together, under one heading. */
export function Group(props: { title: string; class?: string; children: ComponentChildren }) {
  return (
    <section class="group" aria-label={props.title}>
      <h2 class="group-title">{props.title}</h2>
      <div class={props.class ?? "panels"}>{props.children}</div>
    </section>
  );
}

/** "62%", then "15 under your usual" and the like in small type. */
export function Big(props: { value: string; children?: ComponentChildren }) {
  return (
    <p class="big">
      <span class="big-value">{props.value}</span>
      <span class="big-note">{props.children}</span>
    </p>
  );
}
