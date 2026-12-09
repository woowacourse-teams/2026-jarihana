import { fireEvent, render, screen } from "@testing-library/react";
import { WalkJoystick } from "./WalkJoystick";

function setup() {
  const move = jest.fn(), step = jest.fn();
  const { unmount } = render(<WalkJoystick movementRef={{ current: move }} onStep={step} />);
  const pad = screen.getByRole("button", { name: "이동 조이스틱" });
  Object.defineProperty(pad, "clientWidth", { value: 100 });
  pad.setPointerCapture = jest.fn();
  pad.hasPointerCapture = jest.fn(() => true);
  pad.releasePointerCapture = jest.fn();
  function touch(type, pointerId, x, y) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(event, "pointerId", { value: pointerId });
    fireEvent(pad, event);
  }
  return { pad, move, step, touch, unmount };
}

test("the stick ignores a slight touch and other fingers, then releases a capped diagonal drag", () => {
  const { pad, move, step, touch } = setup();
  touch("pointerdown", 1, 80, 80);
  expect(pad.setPointerCapture).toHaveBeenCalledWith(1);
  touch("pointermove", 1, 82, 82);
  expect(move).toHaveBeenLastCalledWith(0, 0);
  touch("pointermove", 1, 95, 80);
  expect(move.mock.lastCall[1]).toBeGreaterThan(0);
  expect(move.mock.lastCall[1]).toBeLessThan(0.5);
  touch("pointermove", 1, 120, 40);
  const [forward, sideways] = move.mock.lastCall;
  expect(forward).toBeCloseTo(Math.SQRT1_2);
  expect(sideways).toBeCloseTo(Math.SQRT1_2);
  touch("pointerdown", 2, 10, 10);
  touch("pointermove", 2, 10, 35);
  touch("pointerup", 2, 10, 35);
  expect(move).toHaveBeenLastCalledWith(forward, sideways);
  touch("pointerup", 1, 120, 40);
  fireEvent.click(pad, { detail: 1 });
  expect(step).not.toHaveBeenCalled();
  expect(move).toHaveBeenLastCalledWith(0, 0);
  expect(pad.style.getPropertyValue("--stick-x")).toBe("0px");
});

test("the stick stops on pointer cancellation, window blur and removal", () => {
  const { pad, move, touch, unmount } = setup();
  touch("pointerdown", 1, 50, 50);
  touch("pointermove", 1, 50, 20);
  expect(move).toHaveBeenLastCalledWith(1, 0);
  touch("pointercancel", 1, 50, 20);
  expect(move).toHaveBeenLastCalledWith(0, 0);
  touch("pointerdown", 2, 50, 50);
  touch("pointermove", 2, 50, 20);
  fireEvent(window, new Event("blur"));
  touch("pointermove", 2, 50, 15);
  expect(move).toHaveBeenLastCalledWith(0, 0);
  fireEvent.keyDown(pad, { key: "ArrowUp" });
  expect(move).toHaveBeenLastCalledWith(1, 0);
  unmount();
  expect(move).toHaveBeenLastCalledWith(0, 0);
});

test("a focused stick moves with arrow keys and supports keyboard activation", () => {
  const { pad, move, step } = setup();
  fireEvent.keyDown(pad, { key: "ArrowRight" });
  expect(move.mock.lastCall[1]).toBe(1);
  fireEvent.keyUp(pad, { key: "ArrowRight" });
  expect(move).toHaveBeenLastCalledWith(0, 0);
  fireEvent.click(pad, { detail: 0 });
  expect(step).toHaveBeenCalledWith("forward");
});
