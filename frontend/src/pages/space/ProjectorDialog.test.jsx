import { fireEvent, render, screen } from "@testing-library/react";
import { ProjectorDialog } from "./ProjectorDialog.jsx";

const share = { assetId: "screen", shareId: "active", presenterMemberId: "1", status: "LIVE" };

function props() {
  return { assetId: "screen", memberId: "2", connected: true, share: null, media: { phase: "idle" },
    controller: { join: jest.fn(), stop: jest.fn(), release: jest.fn() }, onClose: jest.fn(), onInfo: jest.fn() };
}

test("closing the projector while automatic viewing connects leaves the subscription running", () => {
  const p = props();
  const { rerender } = render(<ProjectorDialog {...p} />);
  expect(screen.getByRole("status")).toHaveTextContent("진행 중인 발표가 없어요.");
  expect(screen.queryByRole("button", { name: "발표 시작" })).not.toBeInTheDocument();
  rerender(<ProjectorDialog {...p} share={{ ...share, status: "PREPARING" }} />);
  expect(screen.queryByRole("button", { name: "발표 시청" })).not.toBeInTheDocument();
  rerender(<ProjectorDialog {...p} share={share} media={{ phase: "connecting" }} />);
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(p.controller.stop).not.toHaveBeenCalled();
  rerender(<ProjectorDialog {...p} share={share} />);
  const watch = screen.getByRole("button", { name: "다시 시청" });
  expect(watch).toHaveAttribute("data-ph-capture-attribute-action", "space_screen_share_watch");
  fireEvent.click(watch);
  expect(p.controller.join).toHaveBeenCalledWith("screen", "active");
});

test("closing presentation details keeps the stream running", () => {
  const p = { ...props(), memberId: share.presenterMemberId };
  const { rerender } = render(<ProjectorDialog {...p} share={share} media={{ phase: "selecting" }} />);
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(p.controller.stop).not.toHaveBeenCalled();
  rerender(<ProjectorDialog {...p} share={share} media={{ phase: "presenting" }} />);
  fireEvent.click(screen.getByRole("button", { name: "스크린 보기" }));
  expect(p.controller.stop).not.toHaveBeenCalled();
  expect(p.onClose).toHaveBeenCalledTimes(2);
});
