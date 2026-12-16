import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Camera, ChevronRight, CircleHelp, Eye, Image, Lightbulb, LightbulbOff, Megaphone, MessageCircle, Music, Paintbrush, Volume2, VolumeX
} from "lucide-react";
import { Modal } from "../../shared/ui/Overlay.jsx";
import { NearbyMediaControls } from "./NearbyMediaControls.jsx";
import { RoomChat } from "./RoomChat.jsx";
import { ClubhouseControlGuide } from "./ClubhouseControlGuide.jsx";
import { hasSeenControlGuide, markControlGuideSeen } from "./clubhouseGuideSeen.js";
import { SpaceStudioMenuToggle } from "./SpaceStudioMenuToggle.jsx";
import { ROOM_LIGHT_TOGGLE_ACTION } from "./clubhouseInteractions.js";
import "./clubhouse-play-hud.css";

function MusicButton({ widget, muted, onToggle }) {
  const [open, setOpen] = useState(false);
  const controlsId = useId();
  const toggle = useRef(null);
  const unfolded = Boolean(widget && open);

  useEffect(() => {
    if (!unfolded) return undefined;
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
  }, [unfolded]);

  if (!widget) return <button type="button" className="space-studio__edge-button clubhouse-play-hud__music-mute" aria-label="모임 음악 음소거"
    title={muted ? "음악 켜기" : "음악 끄기"}
    aria-pressed={muted} data-ph-capture-attribute-action="group_music_mute" onClick={onToggle}>
    <Music size={22} aria-hidden="true">{muted && <path d="m3 3 18 18" />}</Music>
    <span>음악</span>
  </button>;

  const { setHudControls, setHudArtwork } = widget;
  return <div className="clubhouse-music">
    <div className="clubhouse-music__bar" data-open={unfolded || undefined}>
      <div id={controlsId} className="clubhouse-music__controls" hidden={!unfolded} ref={setHudControls} />
      <button type="button" className="space-studio__edge-button" ref={toggle} aria-controls={controlsId}
        aria-label={unfolded ? "음악 위젯 접기" : "음악 위젯 펼치기"} aria-expanded={unfolded}
        data-ph-capture-attribute-action={unfolded ? "group_music_widget_collapse" : "group_music_widget_expand"}
        onClick={() => setOpen(!unfolded)}>
        <span className="clubhouse-music__art" ref={setHudArtwork} aria-hidden="true" />
        {unfolded && <><ChevronRight aria-hidden="true" /><span>접기</span></>}
      </button>
    </div>
  </div>;
}

export default function ClubhousePlayHud({
  view, onViewChange, onOpenFeature, canChat, unreadCount, onDecorate,
  musicWidget, musicMuted, onToggleMusicMuted, effectsMuted, onToggleEffectsMuted, postProcessingControl,
  generalLighting, onToggleLighting, inputBlocked, onOverlayChange, ready = true,
  roomMessages, sendRoomChat, roomConnected, roomPlay, nearby, practicePlay, onRequestFullscreen
}) {
  const [overlay, setOverlay] = useState(() => hasSeenControlGuide() ? null : "guide");
  const [fullscreenRejected, setFullscreenRejected] = useState(false);
  const roomChatOpen = overlay === "roomChat";
  const mediaDialog = overlay === "camera" || overlay === "microphone" || overlay === "callSettings";
  if (mediaDialog && (!nearby?.media.enabled || inputBlocked)) setOverlay(null);
  if (roomChatOpen && (!roomMessages || inputBlocked)) setOverlay(null);
  const menuId = useId();
  const settingsId = useId();
  const menuButton = useRef(null);
  const settingsButton = useRef(null);
  const menuOpen = overlay === "menu";
  const settingsOpen = overlay === "settings";
  const guideOpen = overlay === "guide" && ready && !inputBlocked;
  const visibleOverlay = overlay === "guide" && !guideOpen ? null : overlay;
  const overlayOpen = visibleOverlay !== null;
  const hasUnread = unreadCount > 0;

  useLayoutEffect(() => {
    if (!visibleOverlay) return;
    onOverlayChange?.(visibleOverlay);
    return () => onOverlayChange?.(null);
  }, [onOverlayChange, visibleOverlay]);

  useEffect(() => {
    if (!menuOpen && !settingsOpen) return;
    function onKeyDown(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOverlay(null);
      (menuOpen ? menuButton : settingsButton).current?.focus();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [menuOpen, settingsOpen]);

  function openFeature(feature) {
    menuButton.current?.focus();
    setOverlay(null);
    onOpenFeature(feature);
  }

  function changeView(nextView) {
    settingsButton.current?.focus();
    setOverlay(null);
    onViewChange(nextView);
  }

  async function enterFullscreen() {
    setFullscreenRejected(false);
    if (await onRequestFullscreen()) setOverlay(null);
    else setFullscreenRejected(true);
  }

  function closeGuide() {
    markControlGuideSeen();
    setOverlay(null);
  }

  return <div className="clubhouse-play-hud" data-guide-open={guideOpen || undefined}>
    <div inert={guideOpen}>
    {(menuOpen || settingsOpen) && <div className="clubhouse-play-hud__dismiss-layer" role="presentation"
      onClick={() => setOverlay(null)} onPointerDown={(event) => event.preventDefault()} />}

    {onDecorate && <button type="button" className="space-button clubhouse-play-hud__decorate"
      data-ph-capture-attribute-action="space_mode_edit" onClick={onDecorate}>
      <Paintbrush size={18} aria-hidden="true" />꾸미기
    </button>}

    {onOpenFeature && <div className={`space-studio__editor-menu clubhouse-play-hud__menu${menuOpen ? " space-studio__editor-menu--open" : ""}`}>
      <SpaceStudioMenuToggle menuId={menuId} open={menuOpen} action="group_playbar_toggle" iconSize={22}
        buttonRef={menuButton} onToggle={() => setOverlay(menuOpen ? null : "menu")} />
      <nav className="space-studio__rail" id={menuId} aria-label="아지트 메뉴" aria-hidden={!menuOpen || undefined} inert={!menuOpen}>
        <button type="button" aria-label="공지사항" title="공지사항" aria-haspopup="dialog" data-ph-capture-attribute-action="group_dashboard_open" onClick={() => openFeature("dashboard")}>
          <Megaphone size={22} aria-hidden="true" /><span>공지</span>
        </button>
        <button type="button" aria-label="활동 기록" title="활동 기록" aria-haspopup="dialog" data-ph-capture-attribute-action="group_activities_open" onClick={() => openFeature("activities")}>
          <Image size={22} aria-hidden="true" /><span>활동</span>
        </button>
        <button type="button" aria-label="재생목록" title="재생목록" data-ph-capture-attribute-action="space_music_open" onClick={() => openFeature("music")}>
          <Music size={22} aria-hidden="true" /><span>목록</span>
        </button>
        {canChat && <button type="button" className="clubhouse-play-hud__group-chat" aria-haspopup="dialog"
          aria-label={hasUnread ? `모임 채팅, 읽지 않은 메시지 ${unreadCount}개` : "모임 채팅"}
          data-ph-capture-attribute-action="group_chat_open" onClick={() => openFeature("chat")}>
          <MessageCircle size={22} aria-hidden="true" /><span>모임 채팅</span>
          {hasUnread && <span className="clubhouse-play-hud__unread" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>}
        </button>}
      </nav>
    </div>}

    <div className="space-studio__view-tools clubhouse-play-hud__view-tools">
      {nearby?.media.enabled && <NearbyMediaControls {...nearby} firstPerson={view === "firstPerson"}
        disabled={!ready || inputBlocked} settingsOpen={settingsOpen}
        dialog={mediaDialog ? overlay : null} onDialogChange={setOverlay} />}
      {onToggleMusicMuted && <MusicButton widget={musicWidget} muted={musicMuted} onToggle={onToggleMusicMuted} />}
      <button ref={settingsButton} type="button" className="space-studio__view-toggle" aria-expanded={settingsOpen}
        aria-label="시점 설정" title="시점 설정" aria-controls={settingsId} data-ph-capture-attribute-action="space_play_settings_toggle"
        onClick={() => setOverlay(settingsOpen ? null : "settings")}>
        <Camera size={22} aria-hidden="true" /><span>시점</span>
      </button>
      <div className="space-studio__view-content clubhouse-play-hud__settings" id={settingsId} role="group" aria-label="시점 설정" hidden={!settingsOpen}>
        <button type="button" className="space-studio__view-toggle" aria-pressed={view === "firstPerson"}
          data-ph-capture-attribute-action="space_mode_first_person" onClick={() => changeView("firstPerson")}>
          <Eye size={22} aria-hidden="true" /><span>1인칭</span>
        </button>
        <button type="button" className="space-studio__view-toggle" aria-pressed={view === "thirdPerson"}
          data-ph-capture-attribute-action="space_mode_third_person" onClick={() => changeView("thirdPerson")}>
          <Camera size={22} aria-hidden="true" /><span>3인칭</span>
        </button>
        {onToggleLighting && <button type="button" className="space-studio__view-toggle" aria-label="전체 조명" aria-pressed={generalLighting}
          title={generalLighting ? "전체 조명 끄기" : "전체 조명 켜기"}
          data-ph-capture-attribute-action={ROOM_LIGHT_TOGGLE_ACTION} onClick={onToggleLighting}>
          {generalLighting ? <Lightbulb size={22} aria-hidden="true" /> : <LightbulbOff size={22} aria-hidden="true" />}
          <span>조명</span>
        </button>}
        {postProcessingControl}
      </div>
      {onToggleEffectsMuted && <button type="button" className="space-studio__edge-button" aria-label="효과음 음소거"
        title={effectsMuted ? "효과음 켜기" : "효과음 끄기"}
        aria-pressed={effectsMuted} data-ph-capture-attribute-action="space_play_effects_mute" onClick={onToggleEffectsMuted}>
        {effectsMuted ? <VolumeX size={22} aria-hidden="true" /> : <Volume2 size={22} aria-hidden="true" />}
        <span>효과음</span>
      </button>}
      <button type="button" className="space-studio__edge-button" aria-label="조작 도움말" title="조작 도움말"
        aria-haspopup="dialog" data-guide-target="help" data-ph-capture-attribute-action="space_play_help_open" onClick={() => { setFullscreenRejected(false); setOverlay("help"); }}>
        <CircleHelp size={22} aria-hidden="true" /><span>도움말</span>
      </button>
    </div>

    <div className="clubhouse-play-hud__chat">
      {roomMessages && !inputBlocked && (!overlayOpen || roomChatOpen) && <RoomChat
        messages={roomMessages} sendChat={sendRoomChat} connected={roomConnected} open={roomChatOpen}
        onOpen={() => setOverlay("roomChat")} onClose={() => setOverlay(null)} />}
    </div>

    </div>
    {guideOpen && <ClubhouseControlGuide roomConnected={roomConnected} roomPlay={roomPlay} practicePlay={practicePlay}
      onClose={closeGuide} />}

    <Modal panelClassName="clubhouse-play-help-dialog" open={overlay === "help"} onClose={() => setOverlay(null)} title="조작 도움말" closeAction="space_play_help_close"
      description="1인칭과 3인칭 모두 같은 조작으로 아지트를 둘러볼 수 있어요.">
      <dl className="clubhouse-play-help">
        <dt>이동</dt><dd><span className="clubhouse-play-hud__keyboard-copy">WASD로 걷기 · Shift를 누른 채 달리기 · Space로 점프</span><span className="clubhouse-play-hud__touch-copy">왼쪽을 누른 채 살짝 밀면 걷고, 끝까지 밀면 달려요. 오른쪽 아래에 점프 버튼이 있어요.</span></dd>
        <dt>둘러보기</dt><dd><span className="clubhouse-play-hud__keyboard-copy">마우스를 움직여 둘러보세요. Q를 누르면 커서가 나타나서 버튼을 클릭할 수 있어요. 빈 곳을 클릭하면 다시 둘러볼 수 있어요.</span><span className="clubhouse-play-hud__touch-copy">오른쪽 화면을 밀어 시선을 돌려요.</span></dd>
        {roomMessages && <><dt>아지트 대화</dt><dd><span className="clubhouse-play-hud__keyboard-copy">Enter로 입력·전송하고 Esc로 접어요.</span><span className="clubhouse-play-hud__touch-copy">왼쪽 아래 대화 안내를 탭하세요.</span> 새로고침하거나 나가면 내역이 사라져요.</dd></>}
        <dt className={roomConnected ? undefined : "clubhouse-play-hud__touch-copy"}>인사</dt><dd className={roomConnected ? undefined : "clubhouse-play-hud__touch-copy"}>{roomConnected && <span className="clubhouse-play-hud__keyboard-copy">H를 눌러 인사해요.</span>}<span className="clubhouse-play-hud__touch-copy">오른쪽 손 아이콘을 눌러 인사해요.</span></dd>
        <dt>상호작용</dt><dd><span className="clubhouse-play-hud__keyboard-copy">대상 가까이에서 바라보고 E · 숫자키로 행동 선택 · R로 소품 내려놓기</span><span className="clubhouse-play-hud__touch-copy">가까이에서 대상을 바라보고 화면에 나타나는 행동을 눌러요.</span></dd>
        {(roomPlay || practicePlay) && <>
          <dt className={roomPlay ? undefined : "clubhouse-play-hud__touch-copy"}>맨손과 눈덩이</dt>
          <dd className={roomPlay ? undefined : "clubhouse-play-hud__touch-copy"}>
            {roomPlay && <span className="clubhouse-play-hud__keyboard-copy">1은 맨손, 2는 눈덩이예요. 좌클릭하면 때리거나 던져요.</span>}
            <span className="clubhouse-play-hud__touch-copy">오른쪽 빈 공간을 짧게 탭하면 맨손으로 쳐요. 눈송이 버튼을 눌러 눈덩이를 들면 같은 곳을 탭해 던질 수 있어요. 다시 누르면 맨손으로 돌아가요.</span>
          </dd>
        </>}
        <dt>손에 든 물건</dt><dd><span className="clubhouse-play-hud__keyboard-copy">마우스 왼쪽 클릭으로 먹기 · 마시기 · 사진 찍기. 화면의 좌클릭 안내도 누를 수 있어요.</span><span className="clubhouse-play-hud__touch-copy">화면에 나타나는 먹기 · 마시기 · 사진 찍기 버튼을 눌러요.</span></dd>
        <dt className="clubhouse-play-hud__touch-copy clubhouse-play-help__browser">브라우저 화면</dt>
        <dd className="clubhouse-play-hud__touch-copy clubhouse-play-help__browser">
          {onRequestFullscreen ? <>
            <button type="button" className="space-button" onClick={enterFullscreen}
              data-ph-capture-attribute-action="space_fullscreen_retry">전체화면 켜기</button>
            {fullscreenRejected && <p role="status">브라우저가 전체화면을 허용하지 않았어요.</p>}
          </> : <>Safari 탭에서는 페이지 메뉴 → ‘도구 막대 가리기’를 누르면 주소창을 접을 수 있어요. 도구 막대 없이 계속 열려면 공유 → 홈 화면에 추가 → ‘웹 앱으로 열기’를 켜고, 홈 화면에 생긴 아이콘을 눌러요.</>}
        </dd>
      </dl>
      <button type="button" className="space-button clubhouse-play-help__guide" onClick={() => setOverlay("guide")}
        data-ph-capture-attribute-action="space_control_guide_reopen">화살표 가이드 다시 보기</button>
    </Modal>
  </div>;
}
