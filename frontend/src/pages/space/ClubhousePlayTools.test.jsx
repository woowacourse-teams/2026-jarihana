import { fireEvent, render, screen } from "@testing-library/react";
import { ClubhousePlayTools } from "./ClubhousePlayTools.jsx";

test("desktop greets from the first slot without adding an attack button", () => {
  const onCommand = jest.fn();
  const { rerender } = render(<ClubhousePlayTools canGreet canPlay snow={false} onCommand={onCommand} />);
  const greet = screen.getByRole("button", { name: "인사" });
  expect(screen.getAllByRole("button")[0]).toBe(greet);
  expect(greet).toHaveAttribute("aria-keyshortcuts", "H");
  fireEvent.click(greet);
  expect(onCommand).toHaveBeenLastCalledWith("greet");
  onCommand.mockClear();
  const hand = screen.getByRole("button", { name: "주먹", pressed: true });
  const snow = screen.getByRole("button", { name: "눈덩이", pressed: false });
  expect(hand).toHaveAttribute("aria-keyshortcuts", "1");
  expect(snow).toHaveAttribute("aria-keyshortcuts", "2");
  expect(hand.querySelector("kbd")).toHaveTextContent("1");
  expect(snow.querySelector("kbd")).toHaveTextContent("2");
  fireEvent.click(snow);
  expect(onCommand.mock.calls).toEqual([[{ type: "selectPlayAction", value: "THROW_SNOWBALL" }]]);

  rerender(<ClubhousePlayTools canGreet canPlay snow onCommand={onCommand} />);
  expect(snow).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(snow);
  expect(onCommand).toHaveBeenLastCalledWith({ type: "selectPlayAction", value: "THROW_SNOWBALL" });
  expect(screen.queryByRole("button", { name: "눈 던지기" })).toBeNull();
  expect(screen.queryByRole("button", { name: "때리기" })).toBeNull();
  fireEvent.click(hand);
  expect(onCommand).toHaveBeenLastCalledWith({ type: "selectPlayAction", value: "PUNCH" });
});

test("touch retains the throw and put-away buttons when snow is selected", () => {
  const onCommand = jest.fn();
  render(<ClubhousePlayTools touch canGreet canPlay snow onCommand={onCommand} />);
  fireEvent.click(screen.getByRole("button", { name: "눈 던지기" }));
  fireEvent.click(screen.getByRole("button", { name: "맨손으로 돌아가기" }));
  expect(onCommand.mock.calls).toEqual([["play"], ["toggleSnowball"]]);
});
