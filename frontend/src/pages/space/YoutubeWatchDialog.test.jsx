import { act, fireEvent, render, screen } from "@testing-library/react";
import { loadYoutubeApi } from "../../features/group-music/youtubeApi.js";
import { YoutubeWatchDialog } from "./YoutubeWatchDialog.jsx";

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
  const display = (entry) => <YoutubeWatchDialog share={entry} runtime={runtime} canControl={false} onClose={jest.fn()} />;
  const { rerender, unmount } = render(display(share));
  await act(async () => { await Promise.resolve(); events.onReady({ target: player }); });
  expect(player.playVideo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "현재 위치에서 함께 보기" }));
  expect(player.seekTo).toHaveBeenLastCalledWith(24, true);
  expect(player.playVideo).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "같이보기 종료" })).toBeNull();

  rerender(display({ ...share, youtube: { ...share.youtube, playing: false, positionSeconds: 26, anchorTime: 5000 } }));
  expect(player.seekTo).toHaveBeenLastCalledWith(26, true);
  expect(player.pauseVideo).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("status")).toHaveTextContent("모두 일시 정지 중");
  expect(command).not.toHaveBeenCalled();

  unmount();
  expect(player.destroy).toHaveBeenCalledTimes(1);
});
