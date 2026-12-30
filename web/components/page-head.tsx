// The top of every page but Today (docs/scenery.md): its name, a sentence in large type and
// maybe a line under it, on the painted scene. The page's panels follow.

import type { ComponentChildren } from "preact";

export function PageHead(props: {
  /** Left out where the title is the name. */
  name?: string;
  title: string;
  detail?: string;
  /** Buttons and switches at the right; under the words on the phone. */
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
