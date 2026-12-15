import { act, renderHook } from "@testing-library/react";
import { useClubhouseLandscape } from "./useClubhouseLandscape.js";

let orientation;
let fullscreenElement;
let requestFullscreen;
let exitFullscreen;
const restore = [];

function replace(target, name, descriptor) {
  const original = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  restore.push(() => {
    if (original) Object.defineProperty(target, name, original);
    else delete target[name];
  });
}

beforeEach(() => {
  fullscreenElement = null;
  orientation = { lock: jest.fn().mockResolvedValue(undefined), unlock: jest.fn() };
  requestFullscreen = jest.fn(async () => { fullscreenElement = document.documentElement; });
  exitFullscreen = jest.fn(async () => { fullscreenElement = null; });
  replace(window, "matchMedia", { value: (query) => ({
    matches: query.includes("pointer: coarse"),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  }) });
  replace(window.screen, "orientation", { value: orientation });
  replace(document, "fullscreenEnabled", { value: true });
  replace(document, "fullscreenElement", { get: () => fullscreenElement });
  replace(document.documentElement, "requestFullscreen", { value: requestFullscreen });
  replace(document, "exitFullscreen", { value: exitFullscreen });
});

afterEach(() => {
  while (restore.length) restore.pop()();
});

test("requests fullscreen from the visit gesture, locks landscape, and releases both on exit", async () => {
  const { result } = renderHook(useClubhouseLandscape);
  const pending = result.current.lockLandscape();
  expect(requestFullscreen).toHaveBeenCalledWith({ navigationUI: "hide" });
  expect(orientation.lock).not.toHaveBeenCalled();
  await pending;
  expect(orientation.lock).toHaveBeenCalledWith("landscape");

  result.current.releaseLandscape();
  expect(orientation.unlock).toHaveBeenCalledTimes(1);
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
});

test("keeps fullscreen until the visit ends when landscape lock is rejected", async () => {
  orientation.lock.mockRejectedValueOnce(new Error("Not supported"));
  const { result } = renderHook(useClubhouseLandscape);
  await result.current.lockLandscape();
  expect(exitFullscreen).not.toHaveBeenCalled();

  result.current.releaseLandscape();
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
  expect(orientation.unlock).not.toHaveBeenCalled();
});

test("can use fullscreen on browsers without orientation lock", async () => {
  replace(window.screen, "orientation", { value: undefined });
  const { result } = renderHook(useClubhouseLandscape);
  await result.current.lockLandscape();
  expect(requestFullscreen).toHaveBeenCalledTimes(1);

  result.current.releaseLandscape();
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
});

test("still exits fullscreen when the browser rejects unlock", async () => {
  const { result } = renderHook(useClubhouseLandscape);
  await result.current.lockLandscape();
  orientation.unlock.mockImplementationOnce(() => { throw new DOMException("Document is hidden", "SecurityError"); });
  result.current.releaseLandscape();
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
});

test("requests fullscreen again after the browser exited it during a visit", async () => {
  const { result } = renderHook(useClubhouseLandscape);
  expect(result.current.fullscreenSupported).toBe(true);
  expect(await result.current.lockLandscape()).toBe(true);
  fullscreenElement = null;
  expect(await result.current.lockLandscape()).toBe(true);
  expect(requestFullscreen).toHaveBeenCalledTimes(2);
  expect(orientation.lock).toHaveBeenCalledTimes(2);

  result.current.releaseLandscape();
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
});

test("reports a denied fullscreen request while keeping landscape available", async () => {
  requestFullscreen.mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"));
  const { result } = renderHook(useClubhouseLandscape);
  expect(await result.current.lockLandscape()).toBe(false);
  expect(orientation.lock).toHaveBeenCalledWith("landscape");
  expect(await result.current.lockLandscape()).toBe(true);
});

test("releases a native lock that completes after leaving the page", async () => {
  let finishLock;
  orientation.lock.mockImplementationOnce(() => new Promise((resolve) => { finishLock = resolve; }));
  const { result, unmount } = renderHook(useClubhouseLandscape);
  const pending = result.current.lockLandscape();
  await Promise.resolve();
  await Promise.resolve();
  expect(orientation.lock).toHaveBeenCalledWith("landscape");

  unmount();
  finishLock();
  await pending;
  expect(orientation.unlock).toHaveBeenCalledTimes(1);
  expect(exitFullscreen).toHaveBeenCalledTimes(1);
});

test.each([
  ["iPhone Safari tab", "Version/26.5 Mobile/15E148 Safari/604.1", false, true],
  ["iPhone home screen app", "Version/26.5 Mobile/15E148 Safari/604.1", true, false],
  ["Chrome on iPhone", "CriOS/142.0 Mobile/15E148 Safari/604.1", false, false]
])("prefers device rotation only in an iPhone Safari tab: %s", (_, browser, standalone, expected) => {
  replace(window.navigator, "userAgent", {
    value: `Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 ${browser}`
  });
  replace(window.navigator, "standalone", { value: standalone });

  const { result } = renderHook(useClubhouseLandscape);
  expect(result.current.preferNativeLandscape).toBe(expected);
});

test("moves the iPhone camera edge when flipping between landscape directions", () => {
  replace(window.navigator, "userAgent", { value: "Mozilla/5.0 (iPhone)" });
  replace(window, "matchMedia", { value: (query) => ({
    matches: query.includes("pointer: coarse") && !query.includes("orientation: portrait"),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  }) });
  const screenOrientation = new EventTarget();
  screenOrientation.type = "landscape-primary";
  replace(window.screen, "orientation", { value: screenOrientation });
  const { result } = renderHook(useClubhouseLandscape);
  expect(result.current.iPhoneTop).toBe("left");

  act(() => {
    screenOrientation.type = "landscape-secondary";
    screenOrientation.dispatchEvent(new Event("change"));
  });
  expect(result.current.iPhoneTop).toBe("right");
});
