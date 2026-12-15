import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createScreenShare } from "../../features/group-space/realtime/screenShare.js";
import { screenSharesOf } from "../../features/group-space/realtime/protocol.js";
import { Button, Modal } from "../../shared/ui/index.js";

const emptySubscription = () => () => {};

export function useScreenShare(runtime) {
  const controller = useMemo(() => createScreenShare(runtime), [runtime]);
  useEffect(() => controller.observe(), [controller]);
  const media = useSyncExternalStore(controller.subscribe, controller.getState);
  const shares = useSyncExternalStore(runtime?.store?.subscribe ?? emptySubscription, () => screenSharesOf(runtime?.store?.getState()));
  return { controller, media, shares };
}

export function ScreenShareList({ shares, participants, onSelect, onClose }) {
  return <Modal open title="공유 중인 화면" closeAction="space_projector_close" onClose={onClose}>
    <div className="room-photo-actions">{shares.map(share => {
      const name = participants.find(actor => actor.memberId === share.presenterMemberId)?.displayName ?? "참여자";
      return <Button key={share.shareId} data-ph-capture-attribute-action="space_projector_open" onClick={() => onSelect(share)}>
        {name} · {share.seatSlot === undefined ? "발표 스크린" : `맥북 (좌석 ${share.seatSlot + 1})`}
      </Button>;
    })}</div>
  </Modal>;
}

export function ProjectorDialog({ assetId, memberId, connected, canPresent, share, media, controller, onClose, onInfo }) {
  const ownScreen = share?.assetId === assetId;
  const laptop = ownScreen && share.seatSlot !== undefined;
  const canCapture = Boolean(navigator.mediaDevices?.getDisplayMedia);
  const preparing = share?.status === "PREPARING";
  const live = ownScreen && !preparing;
  const phase = share && !ownScreen ? "idle" : media.phase;
  const ownReservation = ownScreen && share.presenterMemberId === memberId;
  const viewer = live && !ownReservation;
  const playing = phase === "presenting" || phase === "watching";
  const status = { connecting: "화면 공유 서버에 연결하고 있어요.",
    selecting: "브라우저에서 화면을 선택해 주세요.", presenting: "내 화면을 공유하고 있어요.",
    watching: "발표 화면을 시청하고 있어요.", waiting: "발표 영상을 기다리고 있어요." };
  return <Modal open title={laptop ? "좌석 화면 공유" : "발표 스크린"} closeAction="space_projector_close" onClose={onClose}>
    <p role="status">{status[phase] ?? (!connected ? "아지트 연결을 기다리고 있어요."
      : share && !ownScreen ? (share.seatSlot !== undefined ? "내 좌석에서 화면을 공유하고 있어요." : "다른 스크린에서 발표를 진행하고 있어요.")
      : preparing ? "발표자가 화면을 준비하고 있어요." : live ? "발표가 진행 중이에요."
      : !canPresent ? "진행 중인 발표가 없어요."
      : canCapture ? "아지트에 들어온 사람에게 화면을 공유할 수 있어요." : "이 브라우저에서는 발표 시청만 가능해요.")}</p>
    {media.error && <p role="alert">{media.error}</p>}
    <div className="room-photo-actions">
      {connected && viewer && phase === "idle" &&
        <Button data-ph-capture-attribute-action="space_screen_share_watch" onClick={() => controller.join(assetId, share.shareId)}>다시 시청</Button>}
      {connected && canPresent && ownReservation && phase === "idle" &&
        <Button variant="secondary" data-ph-capture-attribute-action="space_screen_share_stop" onClick={() => controller.release(share.shareId)}>발표 종료</Button>}
      {playing && <Button data-ph-capture-attribute-action="space_screen_share_view" onClick={onClose}>{laptop ? "맥북 화면 보기" : "스크린 보기"}</Button>}
      {phase !== "idle" && <Button variant="secondary" data-ph-capture-attribute-action="space_screen_share_stop" onClick={() => controller.stop(share?.shareId)}>
        {phase === "presenting" ? "발표 종료" : phase === "watching" ? "시청 종료" : "취소"}</Button>}
      {!laptop && onInfo && <Button variant="secondary" data-ph-capture-attribute-action="space_projector_info" onClick={() => { onClose(); onInfo(); }}>모임 정보 보기</Button>}
    </div>
  </Modal>;
}
