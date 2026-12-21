import { act, fireEvent, render, screen } from "@testing-library/react";
import { loadYoutubeApi } from "../../features/group-music/youtubeApi.js";
import { YoutubeStageWatch } from "./YoutubeWatchDialog.jsx";

jest.mock("../../features/group-music/youtubeApi.js", () => ({ loadYoutubeApi: jest.fn() }));

test("a late viewer follows the room position and pause without presenter permissions", async () => {
  let events;
  let state = -1;
  let position = 0;
  const player = {
    getCurrentTime: () => position,
    getPlayerState: () => state,
    getDuration: () => 180,
    seekTo: jest.fn(time => { position = time; }),
    playVideo: jest.fn(() => { state = 1; }),
    pauseVideo: jest.fn(() => { state = 2; }),
    mute: jest.fn(),
    unMute: jest.fn(),
    setVolume: jest.fn(),
    destroy: jest.fn()
  };
  loadYoutubeApi.mockResolvedValue({ Player: function Player(_mount, options) {
    events = options.events;
    return player;
  } });
  const command = jest.fn();
  const runtime = { store: { serverNow: () => 5000 }, connection: { command } };
  const share = { shareId: "share", youtube: {
    videoId: "dQw4w9WgXcQ", playing: true, positionSeconds: 20, anchorTime: 1000
  } };
  const close = jest.fn();
  const display = (entry, visibility = "mostly", controlsOpen = true) =>
    <YoutubeStageWatch share={entry} runtime={runtime} visibility={visibility} controlsOpen={controlsOpen} canControl={false} onClose={close} />;
  const { rerender, unmount } = render(display(share));
  await act(async () => { await Promise.resolve(); events.onReady({ target: player }); });
  expect(player.mute).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "현재 위치에서 함께 보기" })).toBeNull();
  const embed = screen.getByLabelText("대형 스크린 유튜브 영상");
  expect(screen.getByRole("dialog")).not.toContainElement(embed);
  expect(player.seekTo).toHaveBeenLastCalledWith(24, true);
  expect(player.playVideo).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "같이보기 중단" })).toBeNull();
  expect(close).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "모두 10초 뒤로" })).toBeNull();
  fireEvent.change(screen.getByRole("slider", { name: "내 영상 음량" }), { target: { value: "37" } });
  expect(player.setVolume).toHaveBeenLastCalledWith(37);
  expect(player.unMute).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole("slider", { name: "내 영상 음량" }), { target: { value: "0" } });
  expect(player.mute).toHaveBeenCalledTimes(1);
  expect(command).not.toHaveBeenCalled();
  expect(embed).toHaveAttribute("inert");
  rerender(display(share, "nearby", false));
  expect(player.pauseVideo).not.toHaveBeenCalled();
  rerender(display(share, "partial", false));
  expect(player.pauseVideo).not.toHaveBeenCalled();
  rerender(display(share, "hidden", false));
  expect(screen.getByLabelText("대형 스크린 유튜브 영상")).toBe(embed);
  expect(player.pauseVideo).toHaveBeenCalledTimes(1);
  rerender(display(share, "partial", true));
  expect(player.playVideo).toHaveBeenCalledTimes(2);
  rerender(display(share, "mostly", true));
  expect(player.playVideo).toHaveBeenCalledTimes(2);

  rerender(display({ ...share, youtube: { ...share.youtube, playing: false, positionSeconds: 26, anchorTime: 5000 } }));
  expect(player.seekTo).toHaveBeenLastCalledWith(26, true);
  expect(player.pauseVideo).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent("일시 정지");
  expect(command).not.toHaveBeenCalled();

  unmount();
  expect(player.destroy).toHaveBeenCalledTimes(1);
});


test("the dialog mirrors the widget controls while only the owner can stop sharing", async () => {
  let events;
  const player = { getCurrentTime: () => 10, getPlayerState: () => 2, getDuration: () => 150,
    seekTo: jest.fn(), playVideo: jest.fn(), mute: jest.fn(), setVolume: jest.fn(), destroy: jest.fn() };
  loadYoutubeApi.mockResolvedValue({ Player: function Player(_mount, options) {
    events = options.events;
    return player;
  } });
  const command = jest.fn().mockResolvedValue({});
  const runtime = { store: { serverNow: () => 2000 }, connection: { command } };
  const share = { shareId: "shared", youtube: { videoId: "M7lc1UVf-VE",
    positionSeconds: 10, anchorTime: 2000, playing: false } };
  const widgetTarget = document.createElement("div");
  document.body.append(widgetTarget);
  const close = jest.fn();
  const open = jest.fn();
  const display = (controlsOpen, canStop = false) => <YoutubeStageWatch share={share} runtime={runtime} visibility="mostly"
    controlsOpen={controlsOpen} canControl canStop={canStop} onClose={close} onOpenControls={open} widgetTarget={widgetTarget} />;
  const { rerender, unmount } = render(display(true));
  await act(async () => { await Promise.resolve(); events.onReady({ target: player }); });
  expect(screen.queryByRole("button", { name: "같이보기 중단" })).toBeNull();
  expect(screen.getByRole("button", { name: "모두 10초 뒤로" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "모두 재생" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "모두 10초 앞으로" })).toBeEnabled();
  const slider = screen.getByRole("slider", { name: "모두의 영상 재생 위치" });
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: "42" } });
  fireEvent.change(slider, { target: { value: "54" } });
  expect(command).not.toHaveBeenCalled();
  await act(async () => fireEvent.pointerUp(slider));
  expect(command).toHaveBeenCalledTimes(1);
  expect(command).toHaveBeenCalledWith({ action: "UPDATE_YOUTUBE_WATCH", shareId: "shared", playing: false, positionSeconds: 54 });

  rerender(display(false));
  const expand = screen.getByRole("button", { name: "영상 위젯 펼치기" });
  expect(expand).toHaveAttribute("aria-expanded", "false");
  expect(expand.querySelector("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/M7lc1UVf-VE/mqdefault.jpg");
  expect(screen.queryByRole("slider")).toBeNull();
  fireEvent.click(expand);
  expect(screen.getByRole("button", { name: "영상 위젯 접기" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "영상 설정 열기" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "영상 설정 열기" }));
  expect(open).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "영상 위젯 접기" }));
  expect(screen.queryByRole("slider")).toBeNull();
  expect(command).toHaveBeenCalledTimes(1);

  rerender(display(true, true));
  const stop = screen.getByRole("button", { name: "같이보기 중단" });
  expect(stop).toHaveClass("ui-button--danger");
  await act(async () => fireEvent.click(stop));
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "shared" });
  expect(close).toHaveBeenCalledTimes(1);
  unmount();
  widgetTarget.remove();
});


test("restarts personally interrupted audio by gesture without muting or changing shared playback", async () => {
  let events, state = 2;
  const player = { getCurrentTime: () => 10, getPlayerState: () => state, getDuration: () => 180,
    seekTo: jest.fn(), playVideo: jest.fn(() => { state = 1; }), pauseVideo: jest.fn(), mute: jest.fn(),
    unMute: jest.fn(), setVolume: jest.fn(), destroy: jest.fn() };
  loadYoutubeApi.mockResolvedValue({ Player: function Player(_mount, config) {
    events = config.events;
    expect(config).toMatchObject({ width: 480, height: 270 });
    return player;
  } });
  const runtime = { store: { serverNow: () => 1000 }, connection: { command: jest.fn() } };
  render(<YoutubeStageWatch share={{ shareId: "a", youtube: { videoId: "M7lc1UVf-VE",
    playing: true, positionSeconds: 10, anchorTime: 1000 } }} runtime={runtime}
    visibility="mostly" controlsOpen onClose={jest.fn()} />);
  await act(async () => { await Promise.resolve(); events.onReady({ target: player }); });
  fireEvent.change(screen.getByRole("slider", { name: "내 영상 음량" }), { target: { value: "31" } });
  act(() => events.onStateChange({ data: 1 }));
  state = 2;
  act(() => events.onStateChange({ data: 2 }));
  const resume = screen.getByRole("button", { name: "내 영상 재생 다시 시도" });
  fireEvent.click(resume);
  expect(player.playVideo).toHaveBeenCalledTimes(2);
  expect(player.mute).not.toHaveBeenCalled();
  expect(player.unMute).toHaveBeenCalledTimes(2);
  expect(runtime.connection.command).not.toHaveBeenCalled();
});
