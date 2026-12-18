import { fireEvent, render, screen } from "@testing-library/react";
import { MediaScrubber, MediaStepButton, MediaVolume } from "./MediaWidgetControls.jsx";

test("seeks once on release, discards a cancelled drag and allows keyboard seeking", () => {
  const seek = jest.fn();
  render(<MediaScrubber label="모두의 재생 위치" duration={120} position={30} onSeek={seek} title="모두의 재생 위치" />);
  const range = screen.getByRole("slider");
  fireEvent.pointerDown(range);
  fireEvent.change(range, { target: { value: "54.3" } });
  fireEvent.change(range, { target: { value: "64" } });
  expect(seek).not.toHaveBeenCalled();
  expect(range).toHaveAttribute("aria-valuetext", "1:04 / 2:00");
  fireEvent.pointerUp(range);
  expect(seek.mock.calls).toEqual([[64]]);
  fireEvent.pointerDown(range);
  fireEvent.change(range, { target: { value: "80" } });
  fireEvent.pointerCancel(range);
  expect(seek).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(range, { key: "ArrowLeft" });
  expect(seek).toHaveBeenLastCalledWith(29);
});

test("the ten-second controls and the personal volume use different actions", () => {
  const step = jest.fn();
  const volume = jest.fn();
  const mute = jest.fn();
  const { rerender } = render(<>
    <MediaStepButton seconds={-10} onClick={() => step(-10)} />
    <MediaStepButton seconds={10} onClick={() => step(10)} />
    <MediaVolume label="내 영상 음량" value={60} onChange={volume} onMute={mute} capture="video_volume" />
  </>);
  fireEvent.click(screen.getByRole("button", { name: "모두 10초 뒤로" }));
  fireEvent.click(screen.getByRole("button", { name: "모두 10초 앞으로" }));
  expect(step.mock.calls).toEqual([[-10], [10]]);
  expect(screen.getByRole("slider")).toHaveValue("60");
  fireEvent.change(screen.getByRole("slider", { name: "내 영상 음량" }), { target: { value: "31" } });
  expect(volume).toHaveBeenCalledWith(31);
  expect(step).toHaveBeenCalledTimes(2);
  rerender(<MediaVolume label="내 영상 음량" value={31} muted onChange={volume} onMute={mute} capture="video_volume" />);
  expect(screen.getByRole("slider")).toHaveValue("0");
  fireEvent.click(screen.getByRole("button", { name: "내 소리 켜기" }));
  expect(mute).toHaveBeenCalledTimes(1);
});
