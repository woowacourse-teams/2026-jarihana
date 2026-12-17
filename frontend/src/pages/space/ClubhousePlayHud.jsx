import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronRight, CircleHelp, Megaphone, MessageCircle, MonitorUp,
  Code2, Gauge, Music, Paintbrush, ScanLine, Settings2, Telescope, Users
} from "lucide-react";
import { Modal } from "../../shared/ui/index.js";
import { ClubhouseHint } from "./ClubhouseHint.jsx";
import { ClubhouseConfirm, ClubhouseMenuButton, ExitMenuRow, MenuBack, MenuRow, MenuSwitch } from "./ClubhouseMenu.jsx";
import { ChatToolsToggle, NearbyMediaControls } from "./NearbyMediaControls.jsx";
import { ClubhouseTool } from "./ClubhousePlayTools.jsx";
import { RoomChat } from "./RoomChat.jsx";
import { VisitGuideAnchor, VisitGuideDialog, VisitGuideSkip } from "./ClubhouseVisitDiscovery.jsx";
import { ClubhouseControlGuide } from "./ClubhouseControlGuide.jsx";
import { ClubhouseSettings } from "./ClubhouseSettings.jsx";
import { hasSeenControlGuide, markControlGuideSeen } from "./clubhouseGuideSeen.js";
import "./clubhouse-play-hud.css";

const MEDIA_DIALOGS = new Set(["camera", "microphone"]);
const MENU_TITLES = { menu: "아지트 메뉴", people: "함께 있는 사람", settings: "화면과 소리", help: "조작 도움말", developer: "개발자 모드" };

function MusicButton({ widget, guide, onOpenGuide }) {
  const [open, setOpen] = useState(false);
  const controlsId = useId();
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (!toggle.current?.closest(".clubhouse-music")?.contains(event.target)) setOpen(false);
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
      <VisitGuideAnchor kind={!open && guide ? "music" : null} align="below" onOpen={onOpenGuide}>
        <button type="button" className="clubhouse-tool" ref={toggle} aria-controls={controlsId}
          aria-label={open ? "음악 위젯 접기" : "음악 위젯 펼치기"} aria-expanded={open}
          data-ph-capture-attribute-action={open ? "group_music_widget_collapse" : "group_music_widget_expand"}
          onClick={() => {
            if (!open && onOpenGuide?.("music")) return;
            setOpen(!open);
          }}>
          <span className="clubhouse-music__art" ref={setHudArtwork} aria-hidden="true" />
          {open && <ChevronRight aria-hidden="true" />}
        </button>
      </VisitGuideAnchor>
    </div>
  </div>;
}

function RoomPeople({ store, connected }) {
  // Re-render on membership updates, not movement frames.
  useSyncExternalStore(store.subscribe, () => store.getState().controlSeq);
  const { participants, selfId } = store.getState();
  if (!connected || !participants.length) return <p>현재 접속한 사람을 확인할 수 없어요.</p>;
  return participants.map(person =>
    <div className="clubhouse-person" key={person.memberId} data-ph-private>
      {person.displayName}<span>{person.memberId === selfId ? "나" : "접속 중"}</span>
    </div>);
}

export default function ClubhousePlayHud({
  name, onExit, onResetView, roomStore, dragLook, playToolsRef, hudLayout, onHudLayoutChange, touch,
  view, onViewChange, onOpenFeature, screenShare, canChat, unreadCount, onDecorate,
  musicWidget, musicMuted, onToggleMusicMuted, effectsMuted, onToggleEffectsMuted, postProcessingControl,
  generalLighting, onToggleLighting, inputBlocked, onOverlayChange, ready = true,
  roomMessages, sendRoomChat, roomConnected, roomPlay, nearby, practicePlay, onRequestFullscreen, developer, onDeveloperChange,
  visitDiscovery, visitHint
}) {
  const count = useSyncExternalStore(roomStore.subscribe, () => roomStore.getState().participants.length);
  const [overlay, setOverlay] = useState(() => hasSeenControlGuide() ? null : "guide");
  const [noticeTarget, setNoticeTarget] = useState(null);
  const menuAction = useRef(null);
  const menuButton = useRef(null);
  const guideClosed = useRef(false);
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
  const discoveryOpen = Boolean(visitDiscovery?.lesson);
  const visibleOverlay = overlay === "guide" && !guideOpen ? null : overlay;
  const hasUnread = unreadCount > 0;
  const [toolsOpen, setToolsOpen] = useState(false);
  const media = nearby?.media.enabled ? nearby.media : null;
  const hasTools = Boolean(media || (touch && roomMessages));
  const setPlayToolsOutlet = useCallback((node) => {
    playToolsRef(node ? { node, touch } : null);
  }, [playToolsRef, touch]);

  if (shareDialog && screenShare?.active !== (overlay === "stopShare")) setOverlay(null);
  if (overlay && overlay !== "guide" && (inputBlocked || (mediaDialog && !nearby?.media.enabled) || (roomChatOpen && !roomMessages))) setOverlay(null);

  useLayoutEffect(() => {
    if (!visibleOverlay) return;
    onOverlayChange?.(visibleOverlay);
    return () => onOverlayChange?.(null);
  }, [onOverlayChange, visibleOverlay]);

  useLayoutEffect(() => {
    if (!overlay && guideClosed.current) {
      guideClosed.current = false;
      menuButton.current?.focus({ preventScroll: true });
      return;
    }
    const target = overlay === "menu" ? menuAction.current?.querySelector("button") : menuAction.current;
    target?.focus({ preventScroll: true });
  }, [overlay]);

  function close() { setOverlay(null); }
  function openFeature(feature) {
    close();
    if (feature === "music" && visitDiscovery?.open("music")) return;
    onOpenFeature(feature);
  }

  async function enterFullscreen() {
    setFullscreenRejected(false);
    if (await onRequestFullscreen()) close();
    else setFullscreenRejected(true);
  }

  function closeGuide(skipped) {
    if (skipped) visitDiscovery?.skip();
    else visitDiscovery?.start();
    markControlGuideSeen();
    guideClosed.current = true;
    close();
  }

  return <>
    <div className="clubhouse-media-notices" ref={setNoticeTarget} inert={guideOpen || discoveryOpen || inputBlocked || roomChatOpen} />
    <div className="clubhouse-play-hud" data-guide-open={guideOpen || undefined} data-desktop={!touch || undefined}>
      <div inert={guideOpen || discoveryOpen}>
        <div className="clubhouse-play-hud__identity">
          <ClubhouseMenuButton ref={menuButton} name={name || "아지트"} count={roomConnected ? count : null} unread={canChat && hasUnread}
            open={Boolean(MENU_TITLES[overlay])} data-guide-target="help" onClick={() => setOverlay("menu")} />
        </div>
        {musicWidget && <MusicButton widget={musicWidget} guide={visitHint === "musicWidget"} onOpenGuide={visitDiscovery?.open} />}
        {visitDiscovery?.active && !visibleOverlay && !inputBlocked && ready &&
          <VisitGuideSkip className="clubhouse-visit-skip clubhouse-visit-skip--hud" onSkip={visitDiscovery.skip} />}
        <ClubhouseHint ready={dragLook && ready} hidden={visibleOverlay || discoveryOpen || inputBlocked} />

        <div className="clubhouse-play-hud__bar" inert={inputBlocked || roomChatOpen}>
          <div className="clubhouse-play-hud__dock clubhouse-surface" role="group" aria-label="아지트 도구"
            data-folded={(hasTools && !toolsOpen) || undefined}>
            {hasTools && <VisitGuideAnchor kind={visitHint === "media" ? "media" : null} onOpen={visitDiscovery?.open}>
              <ChatToolsToggle open={toolsOpen} hasChat={Boolean(touch && roomMessages)} media={media} onClick={() => {
                if (!toolsOpen && media && ready && visitDiscovery?.open("media")) return;
                setToolsOpen(!toolsOpen);
              }} />
            </VisitGuideAnchor>}
            {media && <NearbyMediaControls {...nearby} noticeTarget={noticeTarget} firstPerson={view === "firstPerson"} docked
              collapsed={!toolsOpen} disabled={!ready}
              dialog={mediaDialog ? overlay : null} onDialogChange={setOverlay} />}
            {touch && toolsOpen && roomMessages && <ClubhouseTool icon={MessageCircle} label="아지트 대화 열기" caption="대화"
              action="space_chat_open" aria-keyshortcuts="Enter" onClick={() => setOverlay("roomChat")} />}
            {touch && <div className="clubhouse-play-hud__play-target" ref={setPlayToolsOutlet} />}
          </div>
        </div>
        {!touch && <div className="clubhouse-desktop-play" ref={setPlayToolsOutlet} />}
        {roomMessages && <RoomChat hideToggle={touch} touch={touch} blocked={inputBlocked || discoveryOpen || (visibleOverlay && !roomChatOpen)}
          messages={roomMessages} sendChat={sendRoomChat} connected={roomConnected} open={roomChatOpen}
          onOpen={() => setOverlay("roomChat")} onClose={close} />}
      </div>

      {guideOpen && <ClubhouseControlGuide dragLook={dragLook} onClose={() => closeGuide(false)} onSkip={() => closeGuide(true)} />}
      {visitDiscovery && <VisitGuideDialog kind={visitDiscovery.lesson} onClose={visitDiscovery.finish} onSkip={visitDiscovery.skip}
        onTry={visitDiscovery.lesson === "media" && media ? () => { visitDiscovery.finish(); setToolsOpen(true); } : undefined} />}

      <ClubhouseConfirm open={overlay === "leave"} icon={Users} title="아지트에서 나갈까요?"
        description="아지트 대화가 사라지고 영상과 소리 공유가 끝나요."
        onClose={close} closeAction="space_visit_exit_cancel" confirmLabel="나가기"
        confirmAction="space_group_return" onConfirm={() => { close(); onExit(); }} />

      <Modal panelClassName="clubhouse-dialog clubhouse-hud-menu"
        open={Boolean(MENU_TITLES[overlay])} onClose={close} title={MENU_TITLES[overlay]}
        closeAction={overlay === "people" ? "space_participants_close" : overlay === "help" ? "space_play_help_close" : overlay === "settings" ? "space_play_settings_toggle" : "group_playbar_toggle"}>
        {MENU_TITLES[overlay] && overlay !== "menu" &&
          <MenuBack ref={menuAction} onClick={() => setOverlay("menu")} />}
        {overlay === "people" && <RoomPeople store={roomStore} connected={roomConnected} />}
        {overlay === "menu" && <nav aria-label="아지트 메뉴" ref={menuAction}>
          {roomConnected && <MenuRow icon={Users} title="함께 있는 사람" detail={`${count}명 접속 중`}
            action="space_participants_open" onClick={() => setOverlay("people")} />}
          {onDecorate && <MenuRow icon={Paintbrush} title="아지트 꾸미기"
            action="space_mode_edit" onClick={() => { close(); onDecorate(); }} />}
          <MenuRow icon={Settings2} title="화면과 소리"
            detail={[onHudLayoutChange && "화면 디자인", "시점", onToggleMusicMuted && "음악", nearby?.media.enabled && "통화 설정"].filter(Boolean).join(" · ")}
            action="space_play_settings_toggle" onClick={() => setOverlay("settings")} />
          {onOpenFeature && <>
            <MenuRow icon={Megaphone} title="모임 소식" detail="공지 · 활동 기록"
              action="group_dashboard_open" onClick={() => openFeature("dashboard")} />
            <MenuRow icon={Music} title="재생목록" action="space_music_open" onClick={() => openFeature("music")} />
          </>}
          {screenShare && <MenuRow icon={MonitorUp} title={screenShare.active ? "화면 공유 종료" : "화면 공유"}
            action="space_projector_open" onClick={() => {
              if (!screenShare.active && visitDiscovery?.open("projector")) close();
              else setOverlay(screenShare.active ? "stopShare" : "startShare");
            }} />}
          <MenuRow icon={CircleHelp} title="조작 도움말" action="space_play_help_open"
            onClick={() => { setFullscreenRejected(false); setOverlay("help"); }} />
          {onOpenFeature && canChat && <MenuRow icon={MessageCircle} title="모임 채팅" detail={hasUnread ? `읽지 않은 메시지 ${unreadCount > 99 ? "99+" : unreadCount}개` : null}
            aria-label={hasUnread ? `모임 채팅, 읽지 않은 메시지 ${unreadCount}개` : "모임 채팅"}
            data-unread={hasUnread || undefined} action="group_chat_open" onClick={() => openFeature("chat")} />}
          {onDeveloperChange && <MenuRow icon={Code2} title="개발자 모드" detail={developer.enabled ? "켜짐" : "꺼짐"}
            action="space_developer_menu_open" onClick={() => setOverlay("developer")} />}
          {onExit && <ExitMenuRow onClick={() => setOverlay("leave")} />}
        </nav>}
        {overlay === "developer" && <>
          <MenuSwitch icon={Code2} label="개발자 모드" value={developer.enabled}
            action="space_developer_toggle" onClick={() => onDeveloperChange("enabled")} />
          {developer.enabled && <>
            <MenuSwitch icon={Telescope} label="망원경 (최대 50배)" value={developer.scope}
              action="space_developer_scope_toggle" onClick={() => onDeveloperChange("scope")} />
            <MenuSwitch icon={ScanLine} label="LOD 단계 표시" value={developer.lod}
              action="space_developer_lod_toggle" onClick={() => onDeveloperChange("lod")} />
            <MenuSwitch icon={Gauge} label="FPS와 삼각형 수 표시" value={developer.performance}
              action="space_developer_performance_toggle" onClick={() => onDeveloperChange("performance")} />
          </>}
        </>}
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
          <dt>둘러보기</dt><dd>{touch
            ? "빈 곳을 끌어 시선을 돌려요."
            : "빈 곳을 한 번 클릭한 뒤 마우스를 움직여 둘러봐요. Q를 누르면 커서가 나타나요."}</dd>
          <dt>상호작용</dt><dd>물건에 다가가 표시된 행동을 누르세요. <span className="clubhouse-play-hud__keyboard-copy">E로도 할 수 있어요.</span></dd>
          <dt>놀이</dt><dd>{roomPlay || practicePlay ? <>눈덩이를 들고 빈 곳을 누르면 던져요. <span className="clubhouse-play-hud__keyboard-copy">H 인사 · 1 맨손 · 2 눈덩이</span></> :
            <>인사를 눌러 손을 흔들어요. <span className="clubhouse-play-hud__keyboard-copy">H로도 할 수 있어요.</span></>}</dd>
          {roomMessages && <><dt>대화</dt><dd>대화는 나가면 사라져요. <span className="clubhouse-play-hud__touch-copy">아래쪽 말풍선을 누른 뒤 ‘대화’를 눌러 입력해요.</span> <span className="clubhouse-play-hud__keyboard-copy">Enter로 입력하고 보내요. 빈칸에서 Enter를 누르거나 Esc를 누르면 접혀요.</span></dd></>}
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
          data-ph-capture-attribute-action="space_control_guide_reopen">튜토리얼 다시 보기</button>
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
