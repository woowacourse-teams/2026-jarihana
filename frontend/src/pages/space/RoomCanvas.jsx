import { Camera, Coffee, Cookie, Crosshair, Hand, MonitorPlay, Mouse, MousePointerClick, Pointer, Send, Snowflake } from "lucide-react";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useClubhouseTouch } from "./clubhouseViewport.js";
import { isFixedMapItem } from "./roomState";
import { activeSpeechMessages } from "./clubhouseInteractions";
import { clubhouseLayout } from "./clubhouseLayouts.js";
import { YoutubeStageWatch } from "./YoutubeWatchDialog.jsx";
import { ClubhousePlayTools } from "./ClubhousePlayTools.jsx";
import { VisitGuideAnchor } from "./ClubhouseVisitDiscovery.jsx";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";
import "./room-canvas-play.css";
import "./clubhouse-interaction.css";

const PREVIEW_CONTROLS = "화면을 클릭한 뒤 W/S로 전진·후진, A/D로 좌우 이동, Q/E로 하강·상승할 수 있어요. 마우스 드래그로 방향을 돌리고 Home 키로 처음 구도로 돌아갈 수 있어요.";
const PLAY_FEATURE_LABELS = { dashboard: "공지 보기", activities: "활동 사진 보기", music: "재생목록 보기" };
const PLAY_TOOLS = [
  { action: "PUNCH", label: "맨손", Icon: Crosshair, shortcut: "1", capture: "space_play_select_hand" },
  { action: "THROW_SNOWBALL", label: "눈덩이", Icon: Snowflake, shortcut: "2", capture: "space_play_select_snowball" },
];

function TouchAction({ action, label, icon: Icon, capture, disabled, pressed, onAction }) {
  const snowball = action === "toggleSnowball";
  return <button type="button" className={`room-canvas__touch-action${snowball ? " room-canvas__touch-action--snowball" : ""}`}
    aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} data-ph-capture-attribute-action={capture}
    onClick={() => onAction(action)}>
    <Icon size={snowball ? 23 : 18} aria-hidden="true" />
  </button>;
}

function visitGuideForTarget(target) {
  if (target?.projector) return "projector";
  if (target?.aimedSeat) return "seat";
  return target?.feature === "music" ? "music" : null;
}

export function RoomCanvas({ room, catalogData, signName, selectedId, onSelect, onMove, onInvalid, view, zoom, onThumbnails, thumbnailKind, onTemplateTransition, onZoomChange, cameraReset = 0,
  visitPointerLockRef, walkMovementRef, walkCommand, dragLook = false, playToolsTarget, hudLayout, onExitWalk, onWalkPosition, onWalkTravel, onVisitTarget, visitHint, onOpenVisitHint, floorView = "all", editable = true, focusBuilding = false, interactive = true, speechMessages, greetingMembers, cameraFlight, activityExhibit, outdoorLight, generalLighting = true, previewExterior = true, previewWideAngle = 0,
  avatarAppearance, playMode = false, postProcessing, walkInputBlocked = false, youtubeProjectionBlocked = walkInputBlocked, walkGuideOpen = false, effectsMuted = false, roomChatEnabled = false, preserveWalkPose = false, studioWideAngle = 0, studioCameraTurn, onStatusChange, realtime, onCapture, onSharedLighting, projection, youtube, youtubeWidgetTarget, onYoutubeWidgetAvailable, nearbyVideos, presentingScreen = false, onOpenPresentation, christmasEvent, onChristmasInteraction, developer }) {
  const host = useRef(null);
  const youtubeMount = useRef(null);
  const [youtubeVisibility, setYoutubeVisibility] = useState("hidden");
  const [youtubeNearby, setYoutubeNearby] = useState(false);
  const youtubeAsset = youtube?.share.assetId;
  const scene = useRef(null);
  const interactionMenu = useRef(null);
  const callbacks = useRef({ dragLook, onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onWalkTravel, onOpenVisitHint, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction });
  const current = useRef({ room, selectedId, view, zoom, floorView, cameraReset, activityExhibit });
  const currentAvatarAppearance = useRef(avatarAppearance);
  const currentOutdoorLight = useRef(outdoorLight);
  const currentGeneralLighting = useRef(generalLighting);
  const currentChristmasEvent = useRef(christmasEvent);
  const currentWideAngle = useRef(previewWideAngle);
  const currentStudioWideAngle = useRef(studioWideAngle);
  const currentPostProcessing = useRef(postProcessing);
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
  const primaryAction = interaction?.camera ? { command: "capture", label: "사진 찍기", Icon: Camera, capture: "space_camera_capture" }
    : interaction?.consumable ? { command: "consume", label: interaction.held === "cookie" ? "쿠키 먹기" : "마시기",
      Icon: interaction.held === "cookie" ? Cookie : Coffee, capture: "space_item_consume" }
    : playAction === "PUNCH" && !playToolsTarget ? { command: "play", label: "때리기", Icon: Crosshair, capture: "space_play_punch" }
    : playAction === "THROW_SNOWBALL" && !playToolsTarget ? { command: "play", label: "눈 던지기", Icon: Snowflake, capture: "space_play_throw_snowball" }
    : null;
  const showPlayTools = walking && status === "ready" && playMode && !menu;
  const seatScreen = realtime?.canShareScreen && interaction?.seatScreen && realtime.connection.ready() ? interaction.seatScreen : null;
  const secondaryInteraction = seatScreen ? {
    command: seatScreen,
    label: seatScreen.type === "startSeatScreenShare" ? "화면 공유하기" : "화면 공유 종료",
    action: seatScreen.type === "startSeatScreenShare" ? "space_screen_share_start" : "space_screen_share_stop"
  } : interaction?.target?.screenShareSettings ? {
    command: "screenShareSettings", label: "공유 설정", action: "space_screen_share_settings_open"
  } : null;

  const touch = useClubhouseTouch();
  const { prompt } = clubhouseLayout(hudLayout);
  const showReticle = view === "firstPerson" || (prompt === "reticle" && interaction?.target);

  useImperativeHandle(visitPointerLockRef, () => () => {
    if (status === "ready") scene.current?.requestVisitPointerLock();
  }, [status]);
  useImperativeHandle(walkMovementRef, () => (forward, sideways, running) => scene.current?.setWalkStick(forward, sideways, running), []);

  useLayoutEffect(() => { callbacks.current = { dragLook, onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onWalkTravel, onOpenVisitHint, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction }; },
    [dragLook, onSelect, onMove, onInvalid, onExitWalk, onWalkPosition, onWalkTravel, onOpenVisitHint, onZoomChange, onTemplateTransition, editable, focusBuilding, interactive, previewExterior, signName, playMode, walkInputBlocked, preserveWalkPose, onCapture, onSharedLighting, onChristmasInteraction]);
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
    currentPostProcessing.current = postProcessing;
    scene.current?.setPostProcessing?.(postProcessing);
  }, [postProcessing]);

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
    if (openInteractionGuide(action, target)) return;
    host.current?.focus({ preventScroll: true });
    scene.current?.command(action);
  }

  function openInteractionGuide(action, target) {
    const lesson = action === "interact" ? visitGuideForTarget(target)
      : action?.type === "startSeatScreenShare" ? "seatScreen" : null;
    return Boolean(lesson && callbacks.current.onOpenVisitHint?.(lesson));
  }

  function touchCommand(action) {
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
  useEffect(() => {
    if (!developer || status !== "ready") return undefined;
    const runtime = scene.current;
    if (!runtime?.installDeveloperTools) return undefined;
    let active = true;
    let cleanup;
    import("./roomDeveloperTools").then(({ createRoomDeveloperTools }) => {
      if (active) cleanup = runtime.installDeveloperTools(context => createRoomDeveloperTools(context, developer));
    }).catch(() => {});
    return () => { active = false; cleanup?.(); };
  }, [developer, status]);
  useEffect(() => { if (status === "ready") scene.current?.setRealtime?.(realtime); }, [realtime, status]);
  useLayoutEffect(() => { if (status === "ready") scene.current?.setEffectsMuted?.(effectsMuted); }, [effectsMuted, status]);
  useEffect(() => { if (status === "ready") scene.current?.setScreenProjection?.(projection); }, [projection, status]);
  const youtubeEnabled = status === "ready" && playMode && interactive && !youtubeProjectionBlocked && Boolean(youtubeAsset);
  useLayoutEffect(() => {
    if (!youtubeEnabled) return;
    const runtime = scene.current;
    runtime?.setYoutubeScreen?.(youtubeAsset, youtubeMount.current, setYoutubeVisibility, setYoutubeNearby);
    return () => runtime?.setYoutubeScreen?.(null);
  }, [youtubeAsset, youtubeEnabled]);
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
    let failed = false;
    import("./roomScene").then(async ({ createRoomScene }) => {
      const deferred = current.current.view === "front";
      if (deferred) await new Promise(resolve => setTimeout(resolve, 0));
      if (cancelled || !host.current) return;
      runtime = createRoomScene(host.current, {
        canInteract: () => callbacks.current.interactive,
        dragLook: () => callbacks.current.dragLook,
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
        onWalkShortcut: openInteractionGuide,
        onCapture: (file) => callbacks.current.onCapture?.(file),
        onSharedLighting: (enabled) => callbacks.current.onSharedLighting?.(enabled),
        onWalkPointerLock: setLookMode,
        onWalkPosition: (position) => callbacks.current.onWalkPosition?.(position),
        onWalkTravel: (distance) => callbacks.current.onWalkTravel?.(distance),
        onExitWalk: () => callbacks.current.onExitWalk?.(),
        onZoomChange: (value) => callbacks.current.onZoomChange?.(value),
        onTemplateTransition: callbacks.current.onTemplateTransition && ((pending) => callbacks.current.onTemplateTransition?.(pending)),
        postProcessing: currentPostProcessing.current,
        deferInitialPreview: deferred,
        onError: () => { failed = true; setStatus("error"); }
      });
      const state = current.current;
      runtime.setActivityExhibit?.(state.activityExhibit);
      runtime.setPlayerAppearance?.(currentAvatarAppearance.current);
      const initialLight = currentOutdoorLight.current;
      runtime.setOutdoorLight?.(initialLight);
      runtime.setGeneralLighting?.(currentGeneralLighting.current);
      runtime.setPreviewWideAngle?.(currentWideAngle.current);
      runtime.setStudioWideAngle?.(currentStudioWideAngle.current);
      runtime.setWalkInputBlocked?.(callbacks.current.walkInputBlocked);
      if (deferred) await runtime.prepareInitialPreview(state.room, state.selectedId, state.view, state.zoom, state.floorView, state.cameraReset);
      else runtime.update(state.room, state.selectedId, state.view, state.zoom, state.floorView, state.cameraReset);
      if (cancelled || failed) return;
      scene.current = runtime;
      if (deferred) {
        // A notice or scene option can change while the initial model is being built.
        const fresh = current.current;
        if (fresh.activityExhibit !== state.activityExhibit) runtime.setActivityExhibit?.(fresh.activityExhibit);
        if (fresh.room !== state.room || fresh.view !== state.view || fresh.zoom !== state.zoom ||
            fresh.floorView !== state.floorView || fresh.cameraReset !== state.cameraReset) {
          runtime.update(fresh.room, fresh.selectedId, fresh.view, fresh.zoom, fresh.floorView, fresh.cameraReset);
        }
        if (initialLight !== currentOutdoorLight.current) runtime.setOutdoorLight?.(currentOutdoorLight.current);
      }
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
      const thumbnails = await createFurnitureThumbnails(controller.signal, { kind: thumbnailKind, onPreview: onThumbnails });
      if (controller.signal.aborted) return;
      generatedThumbnails.current = !thumbnailKind;
      onThumbnails(thumbnails);
    }).catch(() => { /* Catalog icons remain usable without GPU previews. */ });
    return () => controller.abort();
  }, [onThumbnails, status, thumbnailKind]);

  const showYoutubeWidget = Boolean(youtube && youtubeEnabled && youtubeNearby && walkingReady && !menu && onOpenPresentation);
  useEffect(() => { onYoutubeWidgetAvailable?.(showYoutubeWidget); }, [onYoutubeWidgetAvailable, showYoutubeWidget]);
  const showPresentationButton = onOpenPresentation && !(showYoutubeWidget && youtubeWidgetTarget && youtube.singleShare);
  const target = !menu && interaction?.target;
  const targetGuide = visitGuideForTarget(target);
  const secondaryGuide = target && secondaryInteraction?.action === "space_screen_share_start" ? "seatScreen" : null;
  const sceneGuide = walkingReady ? secondaryGuide || targetGuide : null;
  useLayoutEffect(() => { onVisitTarget?.(sceneGuide); }, [onVisitTarget, sceneGuide]);

  const targetPrompt = target && (
    <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="E"
      data-ph-capture-attribute-action={interaction.target.action || "space_walk_interact"}
      onKeyDown={interactionKey} onClick={() => interactionCommand("interact")}>
      {playMode && touch
        ? <span className="room-canvas__tap" aria-hidden="true"><Pointer size={16} strokeWidth={2.3} /></span>
        : <kbd aria-hidden="true">E</kbd>}
      {(playMode && PLAY_FEATURE_LABELS[interaction.target.feature]) || interaction.target.label}
    </button>
  );
  const separatePrompt = playMode && Boolean(hudLayout) && prompt === "bubble";
  const guidedPrompt = visitHint && visitHint === targetGuide
    ? <VisitGuideAnchor kind={visitHint} onOpen={onOpenVisitHint}>{targetPrompt}</VisitGuideAnchor>
    : targetPrompt;
  const inlinePrompt = !separatePrompt && guidedPrompt;
  const secondaryPrompt = target && secondaryInteraction && (
    <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="F"
      data-ph-capture-attribute-action={secondaryInteraction.action}
      onKeyDown={interactionKey} onClick={() => interactionCommand(secondaryInteraction.command)}>
      <kbd aria-hidden="true">F</kbd>{secondaryInteraction.label}
    </button>
  );
  const guidedSecondary = visitHint && visitHint === secondaryGuide
    ? <VisitGuideAnchor kind={visitHint} onOpen={onOpenVisitHint}>{secondaryPrompt}</VisitGuideAnchor>
    : secondaryPrompt;

  return (
    <>
      {/* WebGL is a custom keyboard surface; the equivalent native controls are in the furniture toolbar. */}
      <div className="room-canvas" ref={host} data-canvas-status={status}
        data-mouse-look={playMode && walkingReady && hasMouseLook ? "active" : undefined}
        role={interactive ? "application" : "img"} tabIndex={interactive ? 0 : cameraFlight && view === "firstPerson" ? -1 : undefined}
        aria-roledescription={!interactive ? "3D 공간 미리보기" : walking || !editable ? "3D 공간 둘러보기" : "3D 공간 편집기"}
        title={preview && interactive ? PREVIEW_CONTROLS : undefined}
        aria-label={!interactive ? "모임 아지트 미리보기." : preview ? `모임 아지트 미리보기. ${PREVIEW_CONTROLS}` : walking ? `모임 공간 둘러보기. WASD${dragLook && playMode ? "나 방향키" : ""}로 이동, Shift와 함께 누르면 달리기, Space로 점프하세요. E로 앉기, 일어서기 또는 가까운 물건 사용, 숫자키로 자세나 행동 선택, R로 소품 내려놓기. 손에 든 음식이나 음료는 마우스 왼쪽 클릭으로 먹거나 마시고, 카메라는 사진을 찍어요. ${dragLook ? touch ? "빈 곳을 드래그해서 둘러보세요." : view === "thirdPerson" ? "빈 곳을 클릭하거나 마우스로 둘러보기 버튼을 눌러 시선을 조작하세요. Q로 커서를 표시해요." : "빈 곳을 드래그하거나 마우스로 둘러보기 버튼을 누르세요. Q로 커서를 표시해요." : "Q를 누르면 커서가 나타나요. 빈 곳을 클릭하면 다시 둘러볼 수 있어요."} ${roomChatEnabled ? "Enter로 아지트 대화를 열어요." : dragLook ? "" : "Enter로도 시선 조작을 시작할 수 있어요."} 터치 화면에서는 드래그하고 행동 버튼을 누르세요.` :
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
        } : undefined}>
        {youtube && <div className="youtube-stage">
          <div className="youtube-stage__surface" ref={youtubeMount}>
            <YoutubeStageWatch key={youtube.share.shareId} {...youtube}
              visibility={youtubeEnabled ? youtubeVisibility : "hidden"}
              widgetTarget={showYoutubeWidget ? youtubeWidgetTarget : null} />
          </div>
        </div>}
      </div>
      {walkingReady && playMode && showReticle && !menu && (
        <span className="room-canvas__reticle" data-aimed={Boolean(interaction?.target)}
          data-snowball={Boolean(interaction?.snowballSelected && (playAction || interaction?.canPracticeSnowball))} aria-hidden="true" />
      )}
      {walkingReady && playMode && interaction?.feedback && interaction.feedbackKind === "snowball-return" && (
        <div className="room-canvas__snowball-return" aria-hidden="true" />
      )}
      {walkingReady && !menu && (!dragLook || (playMode && !touch)) && (
        <div className="space-studio__look-mode">
          {hasMouseLook ? (
            <span role="status"><Mouse size={17} aria-hidden="true" /><span><kbd>Q</kbd>를 누르면 커서가 나타나요</span></span>
          ) : lookMode === "drag" && !playMode ? (
            <span role="status">드래그로 시선 조작</span>
          ) : (
            <button type="button" data-ph-capture-attribute-action="space_walk_lock_pointer"
              onClick={() => scene.current?.command("lockPointer")}>
              <MousePointerClick size={17} aria-hidden="true" />{playMode ? dragLook ? "마우스로 둘러보기" : "클릭해서 둘러보기" : "시선 조작 시작"}
            </button>
          )}
        </div>
      )}
      {walkingReady && separatePrompt && targetPrompt && (
        <div className="space-studio__interaction room-canvas__play-interaction" data-anchored>
          {guidedPrompt}
        </div>
      )}
      {walkingReady && (inlinePrompt || guidedSecondary || choices || interaction?.held || interaction?.feedback) && (
        <div className={`space-studio__interaction${playMode ? " room-canvas__play-interaction" : ""}`}>
          {(inlinePrompt || guidedSecondary) && (
            <div className="space-studio__interaction-actions">
              {playMode && prompt === "reticle" ? <div data-anchored>{inlinePrompt}</div> : inlinePrompt}
              {guidedSecondary}
            </div>
          )}
          {choices && (
            <div className={menu ? "space-studio__interaction-menu" : "space-studio__interaction-poses"} role="group"
              aria-label={menu?.target.label || contextTarget?.name || "앉은 자세"} ref={menu ? interactionMenu : undefined}>
              <div className="space-studio__interaction-choices">
                {choices.map((choice, index) => (
                  <button type="button" key={choice.id} data-ph-capture-attribute-action={choice.action}
                    aria-keyshortcuts={index < 9 ? String(index + 1) : undefined} onKeyDown={interactionKey} onClick={() => chooseInteraction(choice.id)}>
                    {index < 9 && <kbd aria-hidden="true">{index + 1}</kbd>}
                    {choice.color && <span className="space-studio__flower-swatch" style={{ background: choice.color }} aria-hidden="true" />}
                    <span>{choice.label}</span>
                  </button>
                ))}
                {menu && <button type="button" data-ph-capture-attribute-action="space_walk_interact_cancel"
                  aria-keyshortcuts="E Escape" onKeyDown={interactionKey} onClick={() => interactionCommand("interact")}><kbd aria-hidden="true">E</kbd>닫기</button>}
              </div>
            </div>
          )}
          {interaction.held && (
            <button type="button" className="space-studio__interaction-prompt" aria-keyshortcuts="R"
              data-ph-capture-attribute-action="space_item_put_away" onKeyDown={interactionKey} onClick={() => interactionCommand("putAway")}>
              <kbd aria-hidden="true">R</kbd>내려놓기
            </button>
          )}
          {interaction.feedback && <ClubhouseNotice as="span" className="space-studio__interaction-feedback">{interaction.feedback}</ClubhouseNotice>}
        </div>
      )}
      {walkingReady && !menu && primaryAction && (
        <button type="button" className={`space-studio__interaction-prompt room-canvas__primary-action${primaryAction.command === "play" ? " room-canvas__primary-action--desktop" : ""}`}
          aria-label={primaryAction.label} title={primaryAction.label}
          disabled={interaction.pending || (primaryAction.command === "play" && interaction.playRecovering)}
          data-ph-capture-attribute-action={primaryAction.capture}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            interactionCommand(primaryAction.command);
          }}
          onClick={(event) => { if (event.detail === 0) interactionCommand(primaryAction.command); }}>
          <primaryAction.Icon size={20} aria-hidden="true" />
          <span className="room-canvas__desktop-label"><small>좌클릭</small> · {primaryAction.label}</span>
        </button>
      )}
      {!playToolsTarget && (walkingReady || (walking && status === "ready" && walkGuideOpen)) && playMode && !menu && (
        <div className="room-canvas__touch-actions" data-guide-target="touch-actions" role="group" aria-label="터치 행동" inert={walkGuideOpen}>
          <TouchAction action="greet" label="손 흔들기" icon={Hand} capture="space_member_greet" onAction={touchCommand}
            disabled={Boolean(interaction?.pending || (!realtime && interaction?.held) || (realtime && !realtime.connection?.ready?.()))} />
          {(playAction || interaction?.canPracticeSnowball) && <TouchAction action="toggleSnowball" label="눈덩이 모드"
            icon={Snowflake} capture="space_play_select_snowball" pressed={interaction.snowballSelected}
            disabled={interaction.pending} onAction={touchCommand} />}
        </div>
      )}
      {showPlayTools && playToolsTarget && createPortal(
        <ClubhousePlayTools touch={playToolsTarget.touch} inert={walkInputBlocked}
          canGreet={!interaction?.pending && (realtime ? realtime.connection.ready() : !interaction?.held)}
          canPlay={Boolean(playAction || interaction?.canPracticeSnowball)} snow={Boolean(interaction?.snowballSelected)}
          onCommand={interactionCommand} />, playToolsTarget.node)}
      {walkingReady && realtime && (showPresentationButton || interaction?.throwable || !playToolsTarget) && <div className="room-canvas__shared-tools" role="group" aria-label="아지트 행동">
        {showPresentationButton && <button type="button" className="room-canvas__shared-action" aria-label="공유 중인 화면" title="공유 중인 화면"
          data-ph-capture-attribute-action="space_projector_open" onClick={onOpenPresentation}>
          <MonitorPlay size={18} aria-hidden="true" /><span className="room-canvas__desktop-label">공유 중인 화면</span>
        </button>}
        {!playToolsTarget && <button type="button" className="room-canvas__shared-action room-canvas__desktop-greet" aria-label="인사" aria-keyshortcuts="H" title="인사"
          data-ph-capture-attribute-action="space_member_greet" onClick={() => interactionCommand("greet")}>
          <Hand size={18} aria-hidden="true" /><kbd className="room-canvas__desktop-label" aria-hidden="true">H</kbd>
        </button>}
        {!playToolsTarget && playAction && (
          <div className="room-canvas__play-slots" role="group" aria-label="놀이 도구">
            {PLAY_TOOLS.map(({ action, label, Icon, shortcut, capture }) => <button type="button" key={action}
              aria-pressed={playAction === action} aria-keyshortcuts={shortcut} aria-label={label} title={label}
              data-ph-capture-attribute-action={capture} onClick={(event) => {
                interactionCommand({ type: "selectPlayAction", value: action });
                if (event.detail && (event.nativeEvent.pointerType === "mouse" ||
                  (!event.nativeEvent.pointerType && window.matchMedia?.("(pointer: fine)")?.matches))) {
                  scene.current?.command("resumeMouseLook");
                }
              }}>
              <Icon size={18} aria-hidden="true" />
              <span className="room-canvas__desktop-label"><kbd aria-hidden="true">{shortcut}</kbd> {label}</span>
            </button>)}
          </div>
        )}
        {interaction?.throwable && <button type="button" className="room-canvas__shared-action" aria-label="소품 던지기" aria-keyshortcuts="G" title="소품 던지기"
          data-ph-capture-attribute-action="space_item_throw" onClick={() => interactionCommand("throw")}>
          <Send size={18} aria-hidden="true" /><span className="room-canvas__desktop-label">던지기 G</span>
        </button>}
      </div>}
      {status === "loading" && <ClubhouseNotice className="space-studio__scene-state" tone="loading">우리 공간을 펼치는 중…</ClubhouseNotice>}
      {status === "error" && (
        <ClubhouseNotice className="space-studio__scene-state" tone="error">
          <strong>3D 공간을 표시하지 못했어요.</strong>
          <p>브라우저의 그래픽 가속을 확인해 주세요. 편집 내용은 그대로 남아 있어요.</p>
          <button type="button" data-ph-capture-attribute-action="space_scene_retry" onClick={() => { setStatus("loading"); setAttempt((value) => value + 1); }}>다시 불러오기</button>
        </ClubhouseNotice>
      )}
    </>
  );
}
