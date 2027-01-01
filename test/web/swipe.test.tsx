import { describe, expect, mock, test } from "bun:test";
import { fireEvent, render } from "@testing-library/preact";
import { SwipeAction } from "../../web/components/swipe";
import { useDom } from "./dom";

useDom();

function setup(touchOnly = false) {
  const onAction = mock();
  const onTick = mock();
  const page = render(
    <SwipeAction label="Won't do" touchOnly={touchOnly} onAction={onAction}>
      <button type="button" onClick={onTick}>
        Receipt
      </button>
    </SwipeAction>,
  );
  const row = page.getByText("Receipt");
  const swipe = (by: number, pointerType = "touch") => {
    fireEvent.pointerDown(row, { clientX: 300, pointerType });
    fireEvent.pointerMove(row, { clientX: 300 + by, pointerType });
    fireEvent.pointerUp(row, { clientX: 300 + by, pointerType });
    fireEvent.click(row);
  };
  const action = () => page.queryByRole("button", { name: "Won't do" });
  return { row, swipe, action, onAction, onTick };
}

describe("SwipeAction", () => {
  test("a short swipe shows the action, which a tap does", () => {
    const { swipe, action, onAction, onTick } = setup(true);
    expect(action()).toBeNull();

    swipe(-60);
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(action() as HTMLElement);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onTick).not.toHaveBeenCalled();
    expect(action()).toBeNull();
  });

  test("a swipe all the way does it, and isn't taken as a tap on the row", () => {
    const { swipe, onAction, onTick } = setup(true);

    swipe(-200);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onTick).not.toHaveBeenCalled();
  });

  test("a tap on an open row only puts it back; the next one reaches the row", () => {
    const { swipe, action, onTick } = setup(true);
    swipe(-60);

    swipe(0);
    expect(action()).toBeNull();
    expect(onTick).not.toHaveBeenCalled();
    swipe(-3);

    expect(onTick).toHaveBeenCalledTimes(1);
  });

  test("scrolling the page puts the row back without doing anything", () => {
    const { row, action, onAction } = setup(true);

    fireEvent.pointerDown(row, { clientX: 300, pointerType: "touch" });
    fireEvent.pointerMove(row, { clientX: 100, pointerType: "touch" });
    fireEvent.pointerCancel(row, { pointerType: "touch" });

    expect(onAction).not.toHaveBeenCalled();
    expect(action()).toBeNull();
  });

  test("the mouse doesn't swipe when it has a button of its own", () => {
    const { swipe, onAction, onTick } = setup(true);

    swipe(-200, "mouse");

    expect(onAction).not.toHaveBeenCalled();
    expect(onTick).toHaveBeenCalledTimes(1);
  });
});
