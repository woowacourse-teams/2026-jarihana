import { useRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ClubhouseTour, useClubhouseTour } from "./ClubhouseTour.jsx";
import { TOUR_SHOTS } from "../../space/roomPreviewTourTiming.js";

const originalObserver = global.IntersectionObserver;
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
let observeIntersection;

function Demo({ ready }) {
  const scene = useRef(null);
  const tour = useClubhouseTour(true, ready, scene);
  return <>
    <div ref={scene} aria-label="3D 미리보기" />
    <ClubhouseTour tour={tour} />
  </>;
}

function visibility(visible) {
  act(() => observeIntersection([{ isIntersecting: visible, intersectionRatio: visible ? 1 : 0 }]));
}

function chooser() {
  return screen.getByRole("combobox", { name: "아지트 구도 선택" });
}

function tick(ms) {
  act(() => jest.advanceTimersByTime(ms));
}

beforeEach(() => {
  jest.useFakeTimers();
  global.IntersectionObserver = class {
    constructor(callback) { observeIntersection = callback; }
    observe() {}
    disconnect() {}
  };
  Object.defineProperty(window, "matchMedia", { configurable: true, value: jest.fn(() => ({ matches: false })) });
});
afterEach(() => {
  jest.useRealTimers();
  global.IntersectionObserver = originalObserver;
  Object.defineProperty(window, "matchMedia", originalMatchMedia);
});

test("plays a single cycle once the loaded scene is visible", () => {
  const { rerender } = render(<Demo ready={false} />);
  tick(10000);
  expect(chooser()).toHaveValue("");
  rerender(<Demo ready />);
  visibility(true);
  tick(0);
  for (const shot of TOUR_SHOTS) {
    expect(chooser()).toHaveValue(shot.id);
    tick(shot.duration - 1);
    expect(chooser()).toHaveValue(shot.id);
    tick(51);
  }
  expect(screen.getByRole("button", { name: "다시 보기" })).toBeInTheDocument();
  expect(chooser()).toHaveValue("screen");
});

test.each(["pointer", "keyboard", "scroll"])("stops autoplay on %s without preventing manual shot selection", reason => {
  render(<Demo ready />);
  visibility(true);
  tick(0);
  const scene = screen.getByLabelText("3D 미리보기");
  if (reason === "pointer") fireEvent.pointerDown(scene);
  if (reason === "keyboard") fireEvent.keyDown(scene, { code: "KeyW" });
  if (reason === "scroll") { visibility(false); visibility(true); }
  tick(5000);
  expect(chooser()).toHaveValue("exterior");
  fireEvent.change(chooser(), { target: { value: "screen" } });
  expect(chooser()).toHaveValue("screen");
});

test("keeps the original framing with reduced motion until the user picks a shot", () => {
  window.matchMedia.mockReturnValue({ matches: true });
  render(<Demo ready />);
  visibility(true);
  tick(3300);
  expect(chooser()).toHaveValue("");
  expect(screen.queryByRole("button", { name: "다시 보기" })).not.toBeInTheDocument();
  fireEvent.change(chooser(), { target: { value: "lounge" } });
  expect(chooser()).toHaveValue("lounge");
});

test("hiding the tab stops playback even after returning", () => {
  let hidden = false;
  const originalHidden = Object.getOwnPropertyDescriptor(document, "hidden");
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  try {
    render(<Demo ready />);
    visibility(true);
    tick(0);
    hidden = true;
    fireEvent(document, new Event("visibilitychange"));
    hidden = false;
    fireEvent(document, new Event("visibilitychange"));
    tick(5000);
    expect(chooser()).toHaveValue("exterior");
    expect(screen.getByRole("button", { name: "다시 보기" })).toBeInTheDocument();
  } finally {
    if (originalHidden) Object.defineProperty(document, "hidden", originalHidden);
    else delete document.hidden;
  }
});
