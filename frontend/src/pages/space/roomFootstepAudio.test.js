import { createRoomFootstepAudio } from "./roomFootstepAudio";

const original = window.AudioContext;
afterEach(() => {
  if (original) window.AudioContext = original;
  else delete window.AudioContext;
  jest.restoreAllMocks();
});

function setup() {
  const audio = {
    canPlayType: () => "probably", pause: jest.fn(), play: jest.fn().mockResolvedValue(),
    removeAttribute: jest.fn()
  };
  jest.spyOn(window, "Audio").mockImplementation(() => audio);
  window.AudioContext = jest.fn(() => { throw new Error("Unavailable"); });
  return { audio, steps: createRoomFootstepAudio() };
}

test("the first control prepares one reusable clip without starting an audio context or playing a step", () => {
  const { audio, steps } = setup();
  steps.unlock();
  steps.unlock();
  expect(window.Audio).toHaveBeenCalledTimes(1);
  expect(audio.src).toContain("footstep-snow.wav");
  expect(audio.play).not.toHaveBeenCalled();
  steps.play();
  audio.currentTime = 0.12;
  steps.play();
  expect(audio.currentTime).toBe(0);
  expect(audio.volume).toBeGreaterThanOrEqual(0.25);
  expect(audio.volume).toBeLessThanOrEqual(0.30);
  steps.setMuted(true);
  steps.play();
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(audio.pause).toHaveBeenCalled();
  expect(window.AudioContext).not.toHaveBeenCalled();
  steps.dispose();
  expect(audio.removeAttribute).toHaveBeenCalledWith("src");
});

test("keeps the gain-controlled audio path when a device ignores volume changes", () => {
  const { audio, steps } = setup();
  Object.defineProperty(audio, "volume", { get: () => 1, set() {} });
  steps.unlock();
  expect(audio.src).toBeUndefined();
  expect(window.AudioContext).toHaveBeenCalledTimes(1);
  steps.dispose();
});

test("retries blocked media playback with Web Audio on the next gesture", async () => {
  const { audio, steps } = setup();
  audio.play.mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
  steps.unlock();
  steps.play();
  await Promise.resolve();
  steps.unlock();
  expect(window.AudioContext).toHaveBeenCalledTimes(1);
  steps.dispose();
});
