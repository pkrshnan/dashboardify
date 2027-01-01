import type { ComponentChildren } from "preact";

export function PageHead(props: {
  name?: string;
  title: string;
  detail?: string;
  children?: ComponentChildren;
}) {
  return (
    <header class="page-head">
      <div>
        {props.name && <p class="page-name">{props.name}</p>}
        <h1>{props.title}</h1>
        {props.detail && <p class="page-detail">{props.detail}</p>}
      </div>
      {props.children && <div class="page-actions">{props.children}</div>}
    </header>
  );
}
