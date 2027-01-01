import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";

const ACTION_PX = 76;
const GAP_PX = 12;
const OPEN_PX = ACTION_PX + GAP_PX;
const SLOP_PX = 8;

interface Props {
  label: string;
  danger?: boolean;
  touchOnly?: boolean;
  onAction: () => void;
  children: ComponentChildren;
}

export function SwipeAction(props: Props) {
  const { offset, act, handlers } = useSwipe(props);
  const isOpen = offset < 0;
  return (
    <div class={`swipe${isOpen ? " open" : ""}${offset === -OPEN_PX ? " settled" : ""}`}>
      {(isOpen || !props.touchOnly) && (
        <button
          type="button"
          class={`swipe-action${props.danger ? " danger" : ""}`}
          style={{ width: `${Math.max(ACTION_PX, -offset - GAP_PX)}px` }}
          onClick={act}
        >
          {props.label}
        </button>
      )}
      <div
        class="swipe-row"
        style={isOpen ? { transform: `translateX(${offset}px)` } : undefined}
        {...handlers}
      >
        {props.children}
      </div>
    </div>
  );
}

function useSwipe({ touchOnly, onAction }: Pick<Props, "touchOnly" | "onAction">) {
  const [offset, setOffset] = useState(0);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const act = () => {
    setOffset(0);
    onAction();
  };
  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      moved.current = false;
      if (!(touchOnly && e.pointerType === "mouse")) {
        start.current = e.clientX - offset;
      }
    },
    onPointerMove: (e: PointerEvent) => {
      if (start.current === null) {
        return;
      }
      const to = Math.min(0, e.clientX - start.current);
      if (moved.current || Math.abs(to - offset) >= SLOP_PX) {
        moved.current = true;
        setOffset(to);
      }
    },
    onPointerUp: () => {
      start.current = null;
      if (offset <= -2 * OPEN_PX) {
        act();
      } else {
        setOffset(offset < -OPEN_PX / 2 ? -OPEN_PX : 0);
      }
    },
    // why: browsers cancel the pointer when they take a touch to scroll the page
    onPointerCancel: () => {
      start.current = null;
      setOffset(0);
    },
    onClickCapture: (e: MouseEvent) => {
      if (moved.current || offset < 0) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (!moved.current) {
        setOffset(0);
      }
      moved.current = false;
    },
  };
  return { offset, act, handlers };
}
