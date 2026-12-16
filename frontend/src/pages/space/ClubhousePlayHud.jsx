import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft, ChevronDown, ChevronRight, CircleHelp, House, Megaphone, Menu, MessageCircle, MonitorUp,
  Music, Paintbrush, Settings2, Snowflake, Users
} from "lucide-react";
import { Modal } from "../../shared/ui/index.js";
import { ClubhouseHint } from "./ClubhouseHint.jsx";
import { clubhouseLayout } from "./clubhouseLayouts.js";
import { ClubhouseConfirm, MenuBack, MenuRow } from "./ClubhouseMenu.jsx";
import { NearbyMediaControls } from "./NearbyMediaControls.jsx";
import { ChatTool, ClubhouseTool } from "./ClubhousePlayTools.jsx";
import { RoomChat } from "./RoomChat.jsx";
import { ClubhouseControlGuide } from "./ClubhouseControlGuide.jsx";
import { ClubhouseSettings } from "./ClubhouseSettings.jsx";
import { hasSeenControlGuide, markControlGuideSeen } from "./clubhouseGuideSeen.js";
import "./clubhouse-play-hud.css";

function MusicButton({ widget }) {
  const [open, setOpen] = useState(false);
  const controlsId = useId();
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (!toggle.current?.parentElement.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  const { setHudControls, setHudArtwork } = widget;
  return <div className="clubhouse-music">
    <div className="clubhouse-music__bar" data-open={open || undefined}>
      <div id={controlsId} className="clubhouse-music__controls" hidden={!open} ref={setHudControls} />
      <button type="button" className="clubhouse-tool" ref={toggle} aria-controls={controlsId}
        aria-label={open ? "음악 위젯 접기" : "음악 위젯 펼치기"} aria-expanded={open}
        data-ph-capture-attribute-action={open ? "group_music_widget_collapse" : "group_music_widget_expand"}
        onClick={() => setOpen(!open)}>
        <span className="clubhouse-music__art" ref={setHudArtwork} aria-hidden="true" />
        {open && <ChevronRight aria-hidden="true" />}
      </button>
    </div>
  </div>;
}

const MEDIA_DIALOGS = new Set(["camera", "microphone"]);
const MENU_TITLES = { menu: "아지트 메뉴", settings: "화면과 소리", help: "조작 도움말" };

function RoomLocation({ name, dropdown, store, connected, open, onOpen, onClose }) {
  const count = useSyncExternalStore(store.subscribe, () => store.getState().participants.length);
  // Movement frames change positions, but only room updates change who is here.
  useSyncExternalStore(store.subscribe, () => open ? store.getState().controlSeq : null);
  const { participants, selfId } = store.getState();
  return <>
    <ClubhouseTool icon={dropdown ? House : Snowflake} className="clubhouse-surface clubhouse-hud-name"
      label={connected ? `${name} 참여자 ${count}명` : name} caption={name} action="space_participants_open"
      aria-haspopup="dialog" onClick={onOpen}>
      {dropdown ? <ChevronDown aria-hidden="true" /> : connected &&
        <span className="clubhouse-hud-count"><Users aria-hidden="true" />{count}</span>}
    </ClubhouseTool>
    <Modal panelClassName="clubhouse-dialog clubhouse-people" open={open} title="함께 있는 사람"
      onClose={onClose} closeAction="space_participants_close">
      {connected && participants.length ? participants.map(person =>
        <div className="clubhouse-person" key={person.memberId} data-ph-private>
          {person.displayName}<span>{person.memberId === selfId ? "나" : "접속 중"}</span>
        </div>) : <p>현재 접속한 사람을 확인할 수 없어요.</p>}
    </Modal>
  </>;
}

export default function ClubhousePlayHud({
  name, onExit, onResetView, roomStore, dragLook, playToolsRef, hudLayout, onHudLayoutChange, touch,
  view, onViewChange, onOpenFeature, screenShare, canChat, unreadCount, onDecorate,
  musicWidget, musicMuted, onToggleMusicMuted, effectsMuted, onToggleEffectsMuted, postProcessingControl,
  generalLighting, onToggleLighting, inputBlocked, onOverlayChange, ready = true,
  roomMessages, sendRoomChat, roomConnected, roomPlay, nearby, practicePlay, onRequestFullscreen
}) {
  const { location, tools } = clubhouseLayout(hudLayout);
  const toolLayout = touch ? "touch" : tools;
  const [overlay, setOverlay] = useState(() => !dragLook && !hasSeenControlGuide() ? "guide" : null);
  const [noticeTarget, setNoticeTarget] = useState(null);
  const menuAction = useRef(null);
  const resetPending = useRef(false);
  useEffect(() => {
    if (resetPending.current && !overlay && onResetView) {
      resetPending.current = false;
      onResetView();
    }
  }, [overlay, onResetView]);
  const [fullscreenRejected, setFullscreenRejected] = useState(false);
  const roomChatOpen = overlay === "roomChat";
  const mediaDialog = MEDIA_DIALOGS.has(overlay);
  const shareDialog = overlay === "startShare" || overlay === "stopShare";
  const guideOpen = overlay === "guide" && ready && !inputBlocked;
  const visibleOverlay = overlay === "guide" && !guideOpen ? null : overlay;
  const hasUnread = unreadCount > 0;
  const roomChatAvailable = Boolean(roomMessages);
  const setPlayToolsOutlet = useCallback((node) => {
    playToolsRef(node ? { node, layout: toolLayout, openChat: roomChatAvailable ? () => setOverlay("roomChat") : undefined } : null);
  }, [playToolsRef, roomChatAvailable, toolLayout]);

  if (shareDialog && screenShare?.active !== (overlay === "stopShare")) setOverlay(null);
  if (overlay && overlay !== "guide" && (inputBlocked || (mediaDialog && !nearby?.media.enabled) || (roomChatOpen && !roomMessages))) setOverlay(null);

  useLayoutEffect(() => {
    if (!visibleOverlay) return;
    onOverlayChange?.(visibleOverlay);
    return () => onOverlayChange?.(null);
  }, [onOverlayChange, visibleOverlay]);

  useLayoutEffect(() => {
    if (MENU_TITLES[overlay]) menuAction.current?.focus({ preventScroll: true });
  }, [overlay]);

  function close() { setOverlay(null); }
  function openFeature(feature) {
    close();
    onOpenFeature(feature);
  }

  async function enterFullscreen() {
    setFullscreenRejected(false);
    if (await onRequestFullscreen()) close();
    else setFullscreenRejected(true);
  }

  function closeGuide() {
    markControlGuideSeen();
    close();
  }

  return <>
    <div className="clubhouse-media-notices" ref={setNoticeTarget} inert={guideOpen || inputBlocked || roomChatOpen} />
    <div className="clubhouse-play-hud" data-guide-open={guideOpen || undefined}>
      <div inert={guideOpen}>
        {onExit && <div className="clubhouse-play-hud__identity">
          <ClubhouseTool icon={ArrowLeft} className="clubhouse-surface clubhouse-circle"
            label="웹 상세로 돌아가기" action="group_space_collapse" onClick={() => setOverlay("leave")} />
          <RoomLocation name={name} dropdown={location === "house"} store={roomStore} connected={roomConnected}
            open={overlay === "people"} onOpen={() => setOverlay("people")} onClose={close} />
        </div>}
        <nav className="clubhouse-play-hud__corner" aria-label="아지트 도구 메뉴">
          {onDecorate && <ClubhouseTool icon={Paintbrush} className="clubhouse-surface" label="꾸미기"
            caption="꾸미기" action="space_mode_edit" onClick={onDecorate} />}
          <ClubhouseTool icon={Menu} className="clubhouse-surface clubhouse-circle" label="메뉴 펼치기" aria-haspopup="dialog"
            aria-expanded={Boolean(MENU_TITLES[overlay])} data-guide-target="help" action="group_playbar_toggle" onClick={() => setOverlay("menu")} />
        </nav>
        {musicWidget && <MusicButton widget={musicWidget} />}
        <ClubhouseHint ready={dragLook && ready} hidden={visibleOverlay || inputBlocked} />

        <div className="clubhouse-play-hud__bar" inert={inputBlocked || roomChatOpen}>
          <div className="clubhouse-play-hud__dock clubhouse-surface" role="group" aria-label="아지트 도구">
            {nearby?.media.enabled && <NearbyMediaControls {...nearby} noticeTarget={noticeTarget} firstPerson={view === "firstPerson"} docked
              disabled={!ready}
              dialog={mediaDialog ? overlay : null} onDialogChange={setOverlay} />}
            <div className="clubhouse-play-hud__social">
              {roomChatAvailable && toolLayout !== "pocket" && <ChatTool onClick={() => setOverlay("roomChat")} />}
              <div className="clubhouse-play-hud__play-target" ref={setPlayToolsOutlet} />
            </div>
          </div>
        </div>
        {roomMessages && <RoomChat hideToggle touch={touch} blocked={inputBlocked || (visibleOverlay && !roomChatOpen)}
          messages={roomMessages} sendChat={sendRoomChat} connected={roomConnected} open={roomChatOpen}
          onOpen={() => setOverlay("roomChat")} onClose={close} />}
      </div>

      {guideOpen && <ClubhouseControlGuide dragLook={dragLook} roomConnected={roomConnected} roomPlay={roomPlay} practicePlay={practicePlay} onClose={closeGuide} />}

      <ClubhouseConfirm open={overlay === "leave"} icon={Users} title="아지트에서 나갈까요?"
        description="아지트 대화가 사라지고 영상과 소리 공유가 끝나요."
        onClose={close} closeAction="space_visit_exit_cancel" confirmLabel="나가기"
        confirmAction="space_group_return" onConfirm={() => { close(); onExit(); }} />

      <Modal panelClassName="clubhouse-dialog clubhouse-hud-menu"
        open={Boolean(MENU_TITLES[overlay])} onClose={close} title={MENU_TITLES[overlay]}
        closeAction={overlay === "help" ? "space_play_help_close" : overlay === "settings" ? "space_play_settings_toggle" : "group_playbar_toggle"}>
        {(overlay === "settings" || overlay === "help") &&
          <MenuBack ref={menuAction} onClick={() => setOverlay("menu")} />}
        {overlay === "menu" && <nav aria-label="아지트 메뉴">
          <MenuRow ref={menuAction} icon={Settings2} title="화면과 소리"
            detail={[onHudLayoutChange && "화면 디자인", "시점", onToggleMusicMuted && "음악", nearby?.media.enabled && "통화 설정"].filter(Boolean).join(" · ")}
            action="space_play_settings_toggle" onClick={() => setOverlay("settings")} />
          {onOpenFeature && <>
            <MenuRow icon={Megaphone} title="모임 소식" detail="공지 · 활동 기록"
              action="group_dashboard_open" onClick={() => openFeature("dashboard")} />
            <MenuRow icon={Music} title="재생목록" action="space_music_open" onClick={() => openFeature("music")} />
          </>}
          {screenShare && <MenuRow icon={MonitorUp} title={screenShare.active ? "화면 공유 종료" : "화면 공유"}
            action="space_projector_open" onClick={() => setOverlay(screenShare.active ? "stopShare" : "startShare")} />}
          <MenuRow icon={CircleHelp} title="조작 도움말" action="space_play_help_open"
            onClick={() => { setFullscreenRejected(false); setOverlay("help"); }} />
          {onOpenFeature && canChat && <MenuRow icon={MessageCircle} title="모임 채팅" detail={hasUnread ? `읽지 않은 메시지 ${unreadCount > 99 ? "99+" : unreadCount}개` : null}
            aria-label={hasUnread ? `모임 채팅, 읽지 않은 메시지 ${unreadCount}개` : "모임 채팅"}
            action="group_chat_open" onClick={() => openFeature("chat")} />}
        </nav>}
        {overlay === "settings" && <ClubhouseSettings view={view} onViewChange={onViewChange}
          onResetView={() => { resetPending.current = true; close(); }}
          lighting={{ value: generalLighting, change: onToggleLighting }} postProcessingControl={postProcessingControl}
          music={{ value: musicMuted, change: onToggleMusicMuted }}
          effects={{ value: effectsMuted, change: onToggleEffectsMuted }}
          layout={hudLayout} onLayoutChange={onHudLayoutChange} nearby={nearby} />}
        {overlay === "help" && <>
        <dl className="clubhouse-play-help">
          <dt>이동</dt>
          <dd><span className="clubhouse-play-hud__keyboard-copy">WASD로 걷고 Shift를 누르면 달려요. Space로 점프해요.</span>
            <span className="clubhouse-play-hud__touch-copy">왼쪽 조이스틱을 밀어 걸어요. 끝까지 밀면 달려요.</span></dd>
          <dt>둘러보기</dt><dd>빈 곳을 끌어 시선을 돌려요.</dd>
          <dt>상호작용</dt><dd>물건에 다가가 표시된 행동을 누르세요. <span className="clubhouse-play-hud__keyboard-copy">E로도 할 수 있어요.</span></dd>
          <dt>놀이</dt><dd>{roomPlay || practicePlay ? <>눈덩이를 들고 빈 곳을 누르면 던져요. <span className="clubhouse-play-hud__keyboard-copy">H 인사 · 1 맨손 · 2 눈덩이</span></> :
            <>인사를 눌러 손을 흔들어요. <span className="clubhouse-play-hud__keyboard-copy">H로도 할 수 있어요.</span></>}</dd>
          {roomMessages && <><dt>대화</dt><dd>대화는 나가면 사라져요. <span className="clubhouse-play-hud__touch-copy">화면 아래 가운데의 ‘대화’를 눌러 입력해요.</span> <span className="clubhouse-play-hud__keyboard-copy">Enter로 입력하고 보내요. 빈칸에서 Enter를 누르거나 Esc를 누르면 접혀요.</span></dd></>}
          <dt className="clubhouse-play-hud__touch-copy clubhouse-play-help__browser">브라우저 화면</dt>
          <dd className="clubhouse-play-hud__touch-copy clubhouse-play-help__browser">
            {onRequestFullscreen ? <>
              <button type="button" className="space-button" onClick={enterFullscreen}
                data-ph-capture-attribute-action="space_fullscreen_retry">전체화면 켜기</button>
              {fullscreenRejected && <p role="status">브라우저가 전체화면을 허용하지 않았어요.</p>}
            </> : <>Safari 탭에서는 페이지 메뉴 → ‘도구 막대 가리기’를 누르면 주소창을 접을 수 있어요. 공유 → 홈 화면에 추가에서 웹 앱으로 열 수도 있어요.</>}
          </dd>
        </dl>
        <details className="clubhouse-help-more">
          <summary data-ph-capture-attribute-action="space_play_help_more">손에 든 물건과 추가 조작</summary>
          <p>물건을 들면 먹기·마시기·사진 찍기 같은 행동이 나타나요.
            <span className="clubhouse-play-hud__keyboard-copy"> 숫자키로 행동을 선택하고 R로 내려놔요. 던질 수 있는 물건은 G로 던져요.</span></p>
        </details>
        <button type="button" className="space-button clubhouse-play-help__guide" onClick={() => setOverlay("guide")}
          data-ph-capture-attribute-action="space_control_guide_reopen">화살표 가이드 다시 보기</button>
        </>}
      </Modal>
      <ClubhouseConfirm open={shareDialog && Boolean(screenShare)} icon={MonitorUp} title="화면 공유"
        description={screenShare?.active ? "함께 보던 화면이 닫혀요." : "이 공간에 있는 사람에게 선택한 화면을 보여줘요. 다음 창에서 공유할 화면을 선택해 주세요."}
        onBack={() => setOverlay("menu")} onClose={close} closeAction="space_projector_close"
        confirmLabel={screenShare?.active ? "공유 종료" : "공유 시작"}
        confirmAction={screenShare?.active ? "space_screen_share_stop" : "space_screen_share_start"}
        onConfirm={() => { close(); screenShare.confirm(); }} />
    </div>
  </>;
}
