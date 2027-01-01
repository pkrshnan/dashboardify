import type { ComponentChildren } from "preact";

export function Panel(props: {
  title: string;
  sub?: boolean;
  span?: 1 | 2 | 3;
  class?: string;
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

export function Group(props: { title: string; class?: string; children: ComponentChildren }) {
  return (
    <section class="group" aria-label={props.title}>
      <h2 class="group-title">{props.title}</h2>
      <div class={props.class ?? "panels"}>{props.children}</div>
    </section>
  );
}

export function Big(props: { value: string; children?: ComponentChildren }) {
  return (
    <p class="big">
      <span class="big-value">{props.value}</span>
      <span class="big-note">{props.children}</span>
    </p>
  );
}
