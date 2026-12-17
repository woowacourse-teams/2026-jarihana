import { Button, Modal } from "../../shared/ui/index.js";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";

export function ScreenShareList({ shares, participants, onSelect, onClose }) {
  return <Modal open panelClassName="clubhouse-dialog" title="공유 중인 화면" closeAction="space_projector_close" onClose={onClose}>
    <div className="room-photo-actions">{shares.map(share => {
      const name = participants.find(actor => actor.memberId === share.presenterMemberId)?.displayName ?? "참여자";
      return <Button key={share.shareId} data-ph-capture-attribute-action="space_projector_open" onClick={() => onSelect(share)}>
        {name} · {share.youtube ? "유튜브 같이보기" : share.seatSlot === undefined ? "발표 스크린" : `맥북 (좌석 ${share.seatSlot + 1})`}
      </Button>;
    })}</div>
  </Modal>;
}

export function ProjectorDialog({ assetId, memberId, connected, canPresent, share, media, controller, onClose, onInfo, onYoutube }) {
  const ownScreen = share?.assetId === assetId;
  const laptop = ownScreen && share.seatSlot !== undefined;
  const canCapture = Boolean(navigator.mediaDevices?.getDisplayMedia);
  const canStart = connected && canPresent && !share && media.phase === "idle";
  const preparing = share?.status === "PREPARING";
  const live = ownScreen && !preparing;
  const phase = share && !ownScreen ? "idle" : media.phase;
  const ownReservation = ownScreen && share.presenterMemberId === memberId;
  const viewer = live && !ownReservation;
  const playing = phase === "presenting" || phase === "watching";
  const status = { connecting: "화면 공유 서버에 연결하고 있어요.",
    selecting: "브라우저에서 화면을 선택해 주세요.", presenting: "내 화면을 공유하고 있어요.",
    watching: "발표 화면을 시청하고 있어요.", waiting: "발표 영상을 기다리고 있어요." };
  return <Modal open panelClassName="clubhouse-dialog clubhouse-confirm" title={laptop ? "좌석 화면 공유" : "발표 스크린"} closeAction="space_projector_close" onClose={onClose}>
    <ClubhouseNotice as="p">{status[phase] ?? (!connected ? "아지트 연결을 기다리고 있어요."
      : share && !ownScreen ? (share.seatSlot !== undefined ? "내 좌석에서 화면을 공유하고 있어요." : "다른 스크린에서 발표를 진행하고 있어요.")
      : preparing ? "발표자가 화면을 준비하고 있어요." : live ? "발표가 진행 중이에요."
      : !canPresent ? "진행 중인 발표가 없어요."
      : "화면을 공유하거나 유튜브 영상을 함께 볼 수 있어요.")}</ClubhouseNotice>
    {canStart && canCapture && <p>소리를 보내려면 브라우저에서 소리가 나는 탭을 선택하고 탭 오디오 공유를 켜 주세요.</p>}
    {media.error && <ClubhouseNotice as="p" tone="error">{media.error}</ClubhouseNotice>}
    <div className="room-photo-actions clubhouse-confirm-actions">
      {canStart && canCapture && <Button data-ph-capture-attribute-action="space_screen_share_start"
        onClick={() => { void controller.start(assetId); onClose(); }}>화면 공유 시작</Button>}
      {canStart && <Button variant="secondary" data-ph-capture-attribute-action="space_youtube_watch_open"
        onClick={onYoutube}>유튜브 같이보기</Button>}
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
