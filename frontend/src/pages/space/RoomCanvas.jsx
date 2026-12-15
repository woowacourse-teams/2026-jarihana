import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Mouse, MousePointerClick } from "lucide-react";
import { isFixedMapItem } from "./roomState";
import { activeSpeechMessages } from "./clubhouseInteractions";
import "./room-canvas-play.css";

const PREVIEW_CONTROLS = "화면을 클릭한 뒤 W/S로 전진·후진, A/D로 좌우 이동, Q/E로 하강·상승할 수 있어요. 마우스 드래그로 방향을 돌리고 Home 키로 처음 구도로 돌아갈 수 있어요.";
const PLAY_FEATURE_LABELS = { dashboard: "공지 보기", activities: "활동 사진 보기", music: "재생목록 보기" };
const PLAY_TOOLS = [
  { action: "PUNCH", label: "맨손", shortcut: "1", capture: "space_play_select_hand" },
  { action: "THROW_SNOWBALL", label: "눈덩이", shortcut: "2", capture: "space_play_select_snowball" },
];

export function RoomCanvas({ room, catalogData, signName, selectedId, onSelect, onMove, onInvalid, view, zoom, onThumbnails, onTemplateTransition, onZoomChange, cameraReset = 0,
  visitPointerLockRef, walkMovementRef, walkCommand, onExitWalk, onWalkPosition, floorView = "all", editable = true, focusBuilding = false, interactive = true, speechMessages, greetingMembers, cameraFlight, activityExhibit, outdoorLight, generalLighting = true, previewExterior = true, previewWideAngle = 0,
  avatarAppearance, playMode = false, walkInputBlocked = false, effectsMuted = false, roomChatEnabled = false, preserveWalkPose = false, studioWideAngle = 0, studioCameraTurn, onStatusChange, realtime, onCapture, onSharedLighting, projection, nearbyVideos, presentingScreen = false, onOpenPresentation, christmasEvent, onChristmasInteraction }) {
  const host = useRef(null);
  const scene = useRef(null);
  const interactionMenu = useRef(null);
  const callbacks = useRef({ onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction });
  const current = useRef({ room, selectedId, view, zoom, floorView, cameraReset, activityExhibit });
  const currentAvatarAppearance = useRef(avatarAppearance);
  const currentOutdoorLight = useRef(outdoorLight);
  const currentGeneralLighting = useRef(generalLighting);
  const currentChristmasEvent = useRef(christmasEvent);
  const currentWideAngle = useRef(previewWideAngle);
  const currentStudioWideAngle = useRef(studioWideAngle);
  const lastStudioTurn = useRef(null);
  const lastCommand = useRef(null);
  const generatedThumbnails = useRef(false);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [interaction, setInteraction] = useState(null);
  const [lookMode, setLookMode] = useState("free");
  const wasPresentingScreen = useRef(false);
  const wasWalkInputBlocked = useRef(walkInputBlocked);
  const hasMouseLook = lookMode === "locked" || lookMode === "hover";
  const menu = interaction?.menu;
  const contextTarget = interaction?.target?.primaryChoice && interaction.target.choices?.length ? interaction.target : null;
  const choices = menu?.choices || interaction?.poseChoices || contextTarget?.choices;
  const exterior = view === "exterior";
  const preview = view === "front";
  const walking = interactive && (view === "firstPerson" || view === "thirdPerson");
  const walkingReady = walking && status === "ready" && !walkInputBlocked;
  const playAction = playMode && interaction?.playAction && realtime?.connection.ready() ? interaction.playAction : null;
  const seatScreen = realtime?.canShareScreen && interaction?.seatScreen && realtime.connection.ready() ? interaction.seatScreen : null;
  const secondaryInteraction = seatScreen ? {
    command: seatScreen,
    label: seatScreen.type === "startSeatScreenShare" ? "화면 공유하기" : "화면 공유 종료",
    action: seatScreen.type === "startSeatScreenShare" ? "space_screen_share_start" : "space_screen_share_stop"
  } : interaction?.target?.screenShareSettings ? {
    command: "screenShareSettings", label: "공유 설정", action: "space_screen_share_settings_open"
  } : null;

  useImperativeHandle(visitPointerLockRef, () => () => {
    if (status === "ready") scene.current?.requestVisitPointerLock();
  }, [status]);
  useImperativeHandle(walkMovementRef, () => (forward, sideways) => scene.current?.setWalkStick(forward, sideways), []);

  useLayoutEffect(() => { callbacks.current = { onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction }; },
    [onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction]);
  useLayoutEffect(() => {
    scene.current?.setWalkInputBlocked?.(walkInputBlocked);
  }, [walkInputBlocked]);
  useLayoutEffect(() => {
    current.current = { room, selectedId, view, zoom, floorView, cameraReset, activityExhibit };
    scene.current?.setActivityExhibit?.(activityExhibit);
    scene.current?.update(room, selectedId, view, zoom, floorView, cameraReset, ...(cameraFlight ? [cameraFlight] : []));
  }, [room, selectedId, view, zoom, floorView, cameraReset, focusBuilding, interactive, cameraFlight, activityExhibit, previewExterior, signName, playMode, preserveWalkPose]);

  useLayoutEffect(() => {
    scene.current?.refreshCatalog?.();
  }, [catalogData]);

  useLayoutEffect(() => {
    currentAvatarAppearance.current = avatarAppearance;
    scene.current?.setPlayerAppearance?.(avatarAppearance);
  }, [avatarAppearance]);

  useLayoutEffect(() => {
    currentOutdoorLight.current = outdoorLight;
    scene.current?.setOutdoorLight?.(outdoorLight);
  }, [outdoorLight]);

  useLayoutEffect(() => {
    currentChristmasEvent.current = christmasEvent;
    scene.current?.setChristmasEvent?.(christmasEvent);
  }, [christmasEvent]);

  useLayoutEffect(() => {
    currentGeneralLighting.current = generalLighting;
    scene.current?.setGeneralLighting?.(generalLighting);
  }, [generalLighting]);

  useLayoutEffect(() => {
    currentWideAngle.current = previewWideAngle;
    scene.current?.setPreviewWideAngle?.(previewWideAngle);
  }, [previewWideAngle]);

  useLayoutEffect(() => {
    currentStudioWideAngle.current = studioWideAngle;
    scene.current?.setStudioWideAngle?.(studioWideAngle);
  }, [studioWideAngle]);

  useLayoutEffect(() => {
    if (walkingReady && menu && lookMode !== "hover" && document.pointerLockElement !== host.current) {
      interactionMenu.current?.querySelector("button[aria-keyshortcuts='1']")?.focus({ preventScroll: true });
    }
  }, [menu, walkingReady, lookMode]);

  function interactionCommand(action) {
    host.current?.focus({ preventScroll: true });
    scene.current?.command(action);
  }

  function chooseInteraction(selection) {
    scene.current?.chooseWalkInteraction?.(selection, menu ? undefined : contextTarget?.id);
    host.current?.focus({ preventScroll: true });
  }

  function interactionKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const action = event.code === "KeyE" ? "interact" : event.code === "KeyR" && interaction.held ? "putAway" :
      event.code === "KeyF" && secondaryInteraction ? secondaryInteraction.command :
      event.key === "Escape" && menu ? "cancelInteraction" : null;
    if (action || (/^[1-9]$/.test(event.key) && Number(event.key) <= choices?.length)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (action) interactionCommand(action);
      else chooseInteraction(Number(event.key) - 1);
    } else if (menu && ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(event.key)) {
      const buttons = [...interactionMenu.current.querySelectorAll(".space-studio__interaction-choices button")];
      const index = buttons.indexOf(event.currentTarget);
      if (index < 0) return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      buttons[(index + direction + buttons.length) % buttons.length].focus();
    }
  }

  useEffect(() => {
    if (walking && status === "ready" && !callbacks.current.walkInputBlocked) host.current?.focus({ preventScroll: true });
  }, [walking, view, status]);

  useEffect(() => { onStatusChange?.(status); }, [onStatusChange, status]);
  useEffect(() => { if (status === "ready") scene.current?.setRealtime?.(realtime); }, [realtime, status]);
  useLayoutEffect(() => { if (status === "ready") scene.current?.setEffectsMuted?.(effectsMuted); }, [effectsMuted, status]);
  useEffect(() => { if (status === "ready") scene.current?.setScreenProjection?.(projection); }, [projection, status]);
  useEffect(() => {
    if (status !== "ready") return;
    const selfId = realtime?.store?.getState().selfId;
    const visible = view === "firstPerson" && selfId
      ? nearbyVideos?.filter(entry => entry.memberId !== selfId) : nearbyVideos;
    scene.current?.setNearbyVideos?.(visible);
  }, [nearbyVideos, realtime, status, view]);

  useEffect(() => {
    if (status !== "ready" || !studioCameraTurn || lastStudioTurn.current === studioCameraTurn.id) return;
    lastStudioTurn.current = studioCameraTurn.id;
    scene.current?.turnStudioCamera?.(studioCameraTurn.direction);
  }, [studioCameraTurn, status]);

  useEffect(() => {
    if (status !== "ready") return undefined;
    let timer;
    function refreshSpeech() {
      const messages = activeSpeechMessages(speechMessages);
      scene.current?.setSpeech?.(messages);
      if (messages.length) timer = window.setTimeout(refreshSpeech,
        Math.max(1, Math.min(...messages.map((message) => message.expiresAt)) - Date.now()));
    }
    refreshSpeech();
    return () => window.clearTimeout(timer);
  }, [speechMessages, status]);

  useEffect(() => {
    if (status === "ready") scene.current?.setGreetingMembers?.(greetingMembers);
  }, [greetingMembers, status]);

  useEffect(() => {
    const presentationChanged = presentingScreen !== wasPresentingScreen.current;
    const inputRestored = wasWalkInputBlocked.current && !walkInputBlocked;
    wasPresentingScreen.current = presentingScreen;
    wasWalkInputBlocked.current = walkInputBlocked;
    if (!playMode || !walkingReady || (!inputRestored && !presentationChanged)) return undefined;
    // Wait for focus to settle. A dialog can return it to the button that opened it.
    const frame = requestAnimationFrame(() => {
      if (!presentationChanged && document.activeElement !== document.body && document.activeElement !== host.current) return;
      scene.current?.command("resumeMouseLook");
    });
    return () => cancelAnimationFrame(frame);
  }, [playMode, presentingScreen, walkInputBlocked, walkingReady]);

  useEffect(() => {
    if (!walkCommand || lastCommand.current === walkCommand.id) return;
    if (!walkInputBlocked && (!walking || status !== "ready")) return;
    lastCommand.current = walkCommand.id;
    if (walkInputBlocked) return;
    scene.current?.command(walkCommand.action);
    host.current?.focus({ preventScroll: true });
  }, [walkCommand, walking, status, walkInputBlocked]);

  useEffect(() => {
    let cancelled = false;
    let runtime;
    import("./roomScene").then(({ createRoomScene }) => {
      if (cancelled) return;
      runtime = createRoomScene(host.current, {
        canInteract: () => callbacks.current.interactive,
        canEdit: () => callbacks.current.editable,
        preserveWalkPose: () => callbacks.current.preserveWalkPose,
        isPlayMode: () => callbacks.current.playMode,
        focusBuilding: () => callbacks.current.focusBuilding,
        showPreviewExterior: () => callbacks.current.previewExterior,
        getSignName: () => callbacks.current.signName,
        onSelect: (id, action) => callbacks.current.onSelect(id, action),
        onChristmasInteraction: (kind, id) => callbacks.current.onChristmasInteraction?.(kind, id),
        onMove: (...values) => callbacks.current.onMove(...values),
        onInvalid: () => callbacks.current.onInvalid(),
        onWalkInteraction: setInteraction,
        onCapture: (file) => callbacks.current.onCapture?.(file),
        onSharedLighting: (enabled) => callbacks.current.onSharedLighting?.(enabled),
        onWalkPointerLock: setLookMode,
        onWalkPosition: (position) => callbacks.current.onWalkPosition?.(position),
        onExitWalk: () => callbacks.current.onExitWalk?.(),
        onZoomChange: (value) => callbacks.current.onZoomChange?.(value),
        onTemplateTransition: callbacks.current.onTemplateTransition && ((pending) => callbacks.current.onTemplateTransition?.(pending)),
        onError: () => setStatus("error")
      });
      scene.current = runtime;
      const state = current.current;
      runtime.setActivityExhibit?.(state.activityExhibit);
      runtime.setPlayerAppearance?.(currentAvatarAppearance.current);
      runtime.setOutdoorLight?.(currentOutdoorLight.current);
      runtime.setGeneralLighting?.(currentGeneralLighting.current);
      runtime.setPreviewWideAngle?.(currentWideAngle.current);
      runtime.setStudioWideAngle?.(currentStudioWideAngle.current);
      runtime.setWalkInputBlocked?.(callbacks.current.walkInputBlocked);
      runtime.update(state.room, state.selectedId, state.view, state.zoom, state.floorView, state.cameraReset);
      runtime.setChristmasEvent?.(currentChristmasEvent.current);
      setStatus("ready");
    }).catch(() => { if (!cancelled) setStatus("error"); });
    return () => { cancelled = true; runtime?.dispose(); scene.current = null; };
  }, [attempt]);

  useEffect(() => {
    if (status !== "ready" || !onThumbnails || generatedThumbnails.current) return undefined;
    const controller = new AbortController();
    import("./roomScene").then(async ({ createFurnitureThumbnails }) => {
      if (controller.signal.aborted) return;
      const thumbnails = await createFurnitureThumbnails(controller.signal);
      if (controller.signal.aborted) return;
      generatedThumbnails.current = true;
      onThumbnails(thumbnails);
    }).catch(() => { /* Catalog icons remain usable without GPU previews. */ });
    return () => controller.abort();
  }, [onThumbnails, status]);

  return (
    <>
      {/* WebGL is a custom keyboard surface; the equivalent native controls are in the furniture toolbar. */}
      <div className="room-canvas" ref={host} data-canvas-status={status}
        data-mouse-look={playMode && walkingReady && hasMouseLook ? "active" : undefined}
        role={interactive ? "application" : "img"} tabIndex={interactive ? 0 : cameraFlight && view === "firstPerson" ? -1 : undefined}
        aria-roledescription={!interactive ? "3D 공간 미리보기" : walking || !editable ? "3D 공간 둘러보기" : "3D 공간 편집기"}
        title={preview && interactive ? PREVIEW_CONTROLS : undefined}
        aria-label={!interactive ? "모임 아지트 미리보기." : preview ? `모임 아지트 미리보기. ${PREVIEW_CONTROLS}` : walking ? `모임 공간 둘러보기. WASD로 이동, Shift와 함께 누르면 달리기, Space로 점프하세요. E로 앉기, 일어서기 또는 가까운 물건 사용, 숫자키로 자세나 행동 선택, R로 소품 내려놓기. 손에 든 음식이나 음료는 마우스 왼쪽 클릭으로 먹거나 마시고, 카메라는 사진을 찍어요. Q를 누르면 커서가 나타나요. 빈 곳을 클릭하면 다시 둘러볼 수 있어요. ${roomChatEnabled ? "Enter로 아지트 대화를 열어요." : "Enter로도 시선 조작을 시작할 수 있어요."} 터치 화면에서는 드래그하고 행동 버튼을 누르세요.` :
          editable ? "모임 공간. 빈 공간 드래그로 회전, 우클릭 또는 Shift와 드래그로 화면 이동, 휠로 확대·축소하세요. 가구는 드래그하거나 목록에서 선택한 뒤 방향키로 이동하세요. Escape는 선택 해제입니다." : "모임 공간 둘러보기. 드래그로 회전, 우클릭 또는 Shift와 드래그로 화면 이동, 휠로 확대·축소하세요. 추억 액자를 눌러 읽거나 1인칭과 3인칭으로 걸어 보세요."}
        data-ph-capture-attribute-action={interactive ? walking ? "space_walk_look" : "space_object_select" : undefined}
        onKeyDown={interactive && !preview ? (event) => {
          if (walking) return;
          if (exterior) {
            if (event.key === "Escape") { event.preventDefault(); onExitWalk?.(); }
            return;
          }
          if (event.key === "Escape") { onSelect(null); return; }
          if (!editable || isFixedMapItem(room, selectedId)) return;
          const offsets = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] };
          const offset = offsets[event.key];
          const selected = room.items.find((item) => item.id === selectedId);
          if (offset && selected) { event.preventDefault(); onMove(selected.id, selected.x + offset[0], selected.z + offset[1]); }
        } : undefined} />
      {walkingReady && playMode && view === "firstPerson" && !menu && (
        <span className="room-canvas__reticle" data-aimed={Boolean(interaction?.target)} aria-hidden="true" />
      )}
      {walkingReady && playMode && interaction?.feedback && interaction.feedbackKind === "snowball-return" && (
        <div className="room-canvas__snowball-return" aria-hidden="true" />
      )}
      {walkingReady && !menu && (
        <div className="space-studio__look-mode">
          {hasMouseLook ? (
            <span role="status"><Mouse size={17} aria-hidden="true" /><span><kbd>Q</kbd>를 누르면 커서가 나타나요</span></span>
          ) : lookMode === "drag" && !playMode ? (
            <span role="status">드래그로 시선 조작</span>
          ) : (
            <button type="button" data-ph-capture-attribute-action="space_walk_lock_pointer"
              onClick={() => scene.current?.command("lockPointer")}>
              <MousePointerClick size={17} aria-hidden="true" />{playMode ? "클릭해서 둘러보기" : "시선 조작 시작"}
            </button>
          )}
        </div>
      )}
      {walkingReady && (interaction?.target || choices || interaction?.held || interaction?.feedback) && (
        <div className={`space-studio__interaction${playMode ? " room-canvas__play-interaction" : ""}`}>
          {!menu && interaction.target && (
            <div className="space-studio__interaction-actions">
              <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="E"
                data-ph-capture-attribute-action={interaction.target.action || "space_walk_interact"}
                onKeyDown={interactionKey} onClick={() => interactionCommand("interact")}>
                <kbd>E</kbd>{(playMode && PLAY_FEATURE_LABELS[interaction.target.feature]) || interaction.target.label}
              </button>
              {secondaryInteraction && (
                <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="F"
                  data-ph-capture-attribute-action={secondaryInteraction.action}
                  onKeyDown={interactionKey} onClick={() => interactionCommand(secondaryInteraction.command)}>
                  <kbd>F</kbd>{secondaryInteraction.label}
                </button>
              )}
            </div>
          )}
          {!menu && (interaction.consumable || interaction.camera) && (
            <button type="button" className="space-studio__interaction-prompt space-studio__held-action"
              disabled={interaction.pending}
              data-ph-capture-attribute-action={interaction.camera ? "space_camera_capture" : "space_item_consume"}
              onKeyDown={interactionKey} onClick={() => interactionCommand(interaction.camera ? "capture" : "consume")}>
              <svg viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="3" y="1" width="14" height="22" rx="7" />
                <path d="M10 2v9H4V8a6 6 0 0 1 6-6Z" fill="currentColor" stroke="none" />
                <path d="M3 11h14M10 1v10" />
              </svg>
              <small>좌클릭</small> · {interaction.camera ? "사진 찍기" : interaction.held === "cookie" ? "쿠키 먹기" : "마시기"}
            </button>
          )}
          {choices && (
            <div className={menu ? "space-studio__interaction-menu" : "space-studio__interaction-poses"} role="group"
              aria-label={menu?.target.label || contextTarget?.name || "앉은 자세"} ref={menu ? interactionMenu : undefined}>
              <div className="space-studio__interaction-choices">
                {choices.map((choice, index) => (
                  <button type="button" key={choice.id} data-ph-capture-attribute-action={choice.action}
                    aria-keyshortcuts={index < 9 ? String(index + 1) : undefined} onKeyDown={interactionKey} onClick={() => chooseInteraction(choice.id)}>
                    {index < 9 && <kbd>{index + 1}</kbd>}
                    {choice.color && <span className="space-studio__flower-swatch" style={{ background: choice.color }} aria-hidden="true" />}
                    <span>{choice.label}</span>
                  </button>
                ))}
                {menu && <button type="button" data-ph-capture-attribute-action="space_walk_interact_cancel"
                  aria-keyshortcuts="E Escape" onKeyDown={interactionKey} onClick={() => interactionCommand("interact")}><kbd>E</kbd>닫기</button>}
              </div>
            </div>
          )}
          {interaction.held && (
            <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="R"
              data-ph-capture-attribute-action="space_item_put_away" onKeyDown={interactionKey} onClick={() => interactionCommand("putAway")}>
              <kbd>R</kbd>내려놓기
            </button>
          )}
          {interaction.feedback && <span className="space-studio__interaction-feedback" role="status">{interaction.feedback}</span>}
        </div>
      )}
      {walkingReady && realtime && <div className="room-canvas__shared-tools">
        <span>함께 있는 아지트</span>
        {onOpenPresentation && <button type="button" data-ph-capture-attribute-action="space_projector_open" onClick={onOpenPresentation}>공유 중인 화면</button>}
        <button type="button" data-ph-capture-attribute-action="space_member_greet" onClick={() => interactionCommand("greet")}>인사 H</button>
        {playAction && <>
          <div className="room-canvas__play-slots" role="group" aria-label="놀이 도구">
            {PLAY_TOOLS.map(({ action, label, shortcut, capture }) => <button type="button" key={action}
              aria-pressed={playAction === action} aria-keyshortcuts={shortcut} aria-label={label}
              data-ph-capture-attribute-action={capture} onClick={(event) => {
                interactionCommand({ type: "selectPlayAction", value: action });
                if (event.detail && (event.nativeEvent.pointerType === "mouse" ||
                  (!event.nativeEvent.pointerType && window.matchMedia?.("(pointer: fine)")?.matches))) {
                  scene.current?.command("resumeMouseLook");
                }
              }}>
              {playAction === action && <span aria-hidden="true">✓ </span>}<kbd aria-hidden="true">{shortcut} </kbd>{label}
            </button>)}
          </div>
          <button type="button" disabled={interaction.pending || interaction.playRecovering} data-ph-capture-attribute-action={playAction === "PUNCH" ? "space_play_punch" : "space_play_throw_snowball"}
            onClick={() => interactionCommand("play")}><span className="room-canvas__mouse-hint">좌클릭 · </span>{playAction === "PUNCH" ? "때리기" : "눈 던지기"}</button>
        </>}
        {interaction?.throwable && <button type="button" data-ph-capture-attribute-action="space_item_throw" onClick={() => interactionCommand("throw")}>던지기 G</button>}
      </div>}
      {status === "loading" && <div className="space-studio__scene-state" role="status">우리 공간을 펼치는 중…</div>}
      {status === "error" && (
        <div className="space-studio__scene-state" role="alert">
          <strong>3D 공간을 표시하지 못했어요.</strong>
          <p>브라우저의 그래픽 가속을 확인해 주세요. 편집 내용은 그대로 남아 있어요.</p>
          <button type="button" data-ph-capture-attribute-action="space_scene_retry" onClick={() => { setStatus("loading"); setAttempt((value) => value + 1); }}>다시 불러오기</button>
        </div>
      )}
    </>
  );
}
