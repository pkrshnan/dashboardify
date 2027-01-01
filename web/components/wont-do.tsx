import type { ComponentChildren } from "preact";
import { SwipeAction } from "./swipe";

export function WontDo(props: { text: string; onWontDo: () => void; children: ComponentChildren }) {
  return (
    <>
      <SwipeAction label="Won't do" touchOnly onAction={props.onWontDo}>
        {props.children}
      </SwipeAction>
      <WontDoButton text={props.text} onClick={props.onWontDo} />
    </>
  );
}

function WontDoButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      class="wont-do"
      aria-label={`Won't do: ${text}`}
      title="Won't do"
      onClick={onClick}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="8" cy="8" r="6" />
        <path d="M3.8 12.2 12.2 3.8" />
      </svg>
    </button>
  );
}
