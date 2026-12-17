import { fireEvent, render, screen } from "@testing-library/react";
import { entrances, EntranceLinks } from "./EntranceComparison.jsx";

jest.mock("react-router", () => ({
  useLocation: () => ({ pathname: "/groups/10", search: "?tab=announcements&entrance=portal" }),
  Link: ({ to, preventScrollReset: _preventScrollReset, children, ...props }) => <a href={`${to.pathname}?${to.search}`} {...props}>{children}</a>
}));

test.each(Object.keys(entrances))("%s has one deliberate entrance from the photo preview", (id) => {
  const { Component } = entrances[id];
  const onEnter = jest.fn();
  const props = { cover: "/cover.webp", preview: "/room.webp", onEnter };
  const { rerender } = render(<Component {...props} />);
  const entry = screen.getByRole("button", { name: "놀러가기" });
  if (id === "swipe") {
    const slider = screen.getByRole("slider", { name: "아지트 미리보기 조절" });
    fireEvent.change(slider, { target: { value: "15" } });
    expect(slider).toHaveAttribute("aria-valuetext", "아지트 85% 보기");
  }
  expect(onEnter).not.toHaveBeenCalled();
  fireEvent.click(entry);
  expect(onEnter).toHaveBeenCalledTimes(1);
  rerender(<Component {...props} entering />);
  expect(entry).toBeDisabled();
});

test("comparison links change only the entrance and keep the selected detail tab", () => {
  render(<EntranceLinks selected="portal" />);
  expect(screen.getByRole("link", { name: /사진 위 입구/ })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: /걸어 들어가기/ })).toHaveAttribute("href", "/groups/10?tab=announcements&entrance=walk");
});
