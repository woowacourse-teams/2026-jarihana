import { clubhouseDrag, clubhouseViewport } from "./clubhouseViewport.js";
import { createLocomotionBlend, sampleLocomotion } from "./locomotionBlend.js";
import * as THREE from "three";
import { readAvatarAppearance } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { createWalkingCharacters } from "../../../public/sparring-arena/src/walking-characters.js";
import { geometryVersion, getRoomLayout, PLAYER, roomSpawn, roomZoneAt } from "./roomLayout";
import { isWalkablePosition, moveWalker, walkFloorHeight, WALK_STEP_HEIGHT } from "./roomNavigation";
import { animateMascot, createMascot, createWalkGrip, createWalkProp, disposeObject, poseMascotGrip, updateWalkPropAppearance } from "./roomModels";
import { drawClubhouseAvatar, placeAvatarProp } from "./clubhouseAvatar.js";
import { placeSpeechAboveHead } from "./roomSpeech.js";
import { createCupLift, cupLiftAmount, isCup } from "./cupLift.js";
import { fitSeatedAvatar } from "./seatedAvatar.js";
import { consumptionFrame, detectHeldConsumption } from "./heldConsumption.js";
import { createWalkSeatMarker, pointedSeat } from "./walkSeatMarker";
import { aimedInteraction, nearbyInteraction, nearbySeats, nearestSeat, SEATED_CHOICES, wallBlocks } from "./walkInteractions";
import { portableDefinition } from "../../features/group-space/furnitureCatalog.js";
import { hasSeatScreenShare, screenSharesOf } from "../../features/group-space/realtime/protocol.js";
import { availableSeat, sharedInteractionTarget } from "./roomCapabilities.js";
import { PLAY_ACTION_DURATION_MS } from "./roomPlayTiming.js";
import { createRoomPlayEffects } from "./roomPlayEffects.js";
import { attackGesture, samplePlayPose } from "./snowAvatarPose.js";
import { createRoomFootstepAudio, isSnowFootstepAt } from "./roomFootstepAudio.js";

// Match the winter village demo's walk, drag and vertical camera angles.
const WINTER_VISIT = Object.freeze({
  walkSpeed: 3.25, sprintSpeed: 5.4, yawPerPixel: 0.006, pitchPerPixel: 0.005,
  pitchMin: -0.49, pitchMax: 0.299, shoulderDistance: 7.3, shoulderHeight: 3.3
});
const WALK_VIEWS = new Set(["firstPerson", "thirdPerson"]);
const SPRINT_KEYS = new Set(["ShiftLeft", "ShiftRight"]);
// Chromium rejects pointer lock for 1250 ms after its native Escape unlock.
const POINTER_RELOCK_DELAY_MS = 1300;
const FIREWORK_LOOK_RETURN_MS = 950;
const JUMP_SPEED = 6.4;
const GRAVITY = 18;
const WALK_FOOTSTEP_DISTANCE = 1.85;
const SPRINT_FOOTSTEP_DISTANCE = 2.5;
const WAVE_DURATION = 1100;
const TAP_SLOP = 3;
const BUTTON_DRAG_SLOP = 8;
const TAP_DURATION_MS = 280;
const LOCAL_PLAYER = "visitor";
const WALK_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);
const MOVEMENT_KEYS = new Set([...WALK_KEYS, "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

export function createWalkthrough(scene, container, { dragLook = () => false, getRoom, getObstacles, render, onPosition, onTravel, getInteractionTargets, getChristmasLetterAt, hasChristmasEvent, onInteractionChange, onInteract, onInteractionShortcut, onSeatScreenShare, onPointerLockChange, onCapture, prepareAvatarMaterial = () => {}, placeAvatarVideo = () => {} }) {
  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 120);
  const keys = new Set();
  const sprintKeys = new Set();
  const cameraRay = new THREE.Raycaster();
  const sceneryRay = new THREE.Raycaster();
  const sight = new THREE.Ray();
  const pointerNdc = new THREE.Vector2();
  const hoverNdc = new THREE.Vector2();
  const promptAnchor = new THREE.Vector3();
  let hoverViewport = null;
  let position = { ...roomSpawn(getRoom()) };
  let yaw = 0;
  let travelFacing;
  let visibleFacing;
  let facingSampleAt;
  let turningToTravel = false;
  let visualTraveling = false;
  let pitch = 0;
  let fireworkLook;
  let maxLookUpPitch = 1.1;
  let view = "perspective";
  let avatar;
  const speechAnchor = new THREE.Group();
  const headTop = new THREE.Vector3();
  const headCenter = new THREE.Vector3();
  let selfSpeech;
  let avatarColor;
  let mascotKey;
  let customAvatar;
  let playerAppearance;
  let sharedAppearance;
  const avatarOrigin = new THREE.Vector3();
  let avatarFrame;
  let snowPose;
  let walkPhase = 0;
  let stride = 0;
  let distanceSinceFootstep = 0;
  const footsteps = createRoomFootstepAudio();
  let prop;
  let firstPersonGrip;
  let held = null;
  let renderedHeld = null;
  let consumption = null;
  let previousState;
  let consuming = false;
  let seatMarker;
  let approaching = null;
  let seated = null;
  let nearby = null;
  let menu = null;
  let furniture;
  let feedback = "";
  let feedbackKind;
  let handledSnowballReturn;
  let feedbackTimer;
  let pointer;
  const waitingTouches = new Map();
  const hud = container.closest(".group-clubhouse") ?? container.closest(".space-studio");
  const buttonTouches = new Map();
  let handledButton;
  let pointerLocked = false;
  let hoverLook = false;
  let selectingWithMouse = false;
  let wantsPointerLock = false;
  let pointerUnlockTimer;
  let pointerRelockAfter = 0;
  let pointerRelockTimer;
  let retryPointerLock = false;
  let resumeLookOnFocus = false;
  let lockingForVisit = false;
  let lookDuringFlight = false;
  let controlsEnabled = true;
  let inputBlocked = false;
  let playMode = false;
  let hasWalkPose = false;
  let visiting = false;
  let jumpHeight = 0;
  let jumpVelocity = 0;
  let frame = 0;
  let lastTime = null;
  let stepUntil = 0;
  let walkStep;
  let stick = null;
  let lastZone;
  let lastTemplate;
  let disposed = false;
  let realtime = null;
  const movementPath = [];
  let applyingServer = false;
  let actionPending = false;
  let waitingForSeat = false;
  let waitForStickRelease = false;
  let playAction = "PUNCH";
  let playReadyAt = 0;
  let playRecoveryTimer;
  let unsubscribePlay;
  let heldItemId = null;
  let serverEmote = null;
  let localWaveUntil = 0;
  let waveHand;
  let practiceEffects;
  let practiceEffectActive = false;
  let practiceGesture;
  let appliedRevision = null;
  let appliedEpoch = null;
  let lastLocomotion = "idle";
  let sharedPose = "relaxed";
  const cupLift = createCupLift();
  const locomotionBlend = createLocomotionBlend();
  let cupLiftMoving = false;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const coarsePointer = window.matchMedia?.("(pointer: coarse)");

  const active = () => WALK_VIEWS.has(view);
  const winterVisit = () => playMode && dragLook();
  const minimumPitch = () => winterVisit() ? WINTER_VISIT.pitchMin : -0.7;
  function updateWalkProjection() {
    camera.fov = winterVisit() && view === "thirdPerson" ? (camera.aspect < 0.85 ? 60 : 50) : 62;
    camera.updateProjectionMatrix();
  }
  const acceptsInput = () => active() && controlsEnabled && !inputBlocked;
  const running = () => sprintKeys.size > 0 || stick?.running;
  const hasMotion = () => jumpVelocity !== 0 || jumpHeight > 0 || keys.size > 0 || stepUntil > 0 || Boolean(stick || walkStep || approaching) ||
    cupLiftMoving || consuming || practiceEffectActive || localWaveUntil > 0 || Boolean(waveHand) ||
    Boolean(serverEmote && realtime && serverEmote.expiresAt > realtime.store.serverNow());
  const needsAnimation = () => hasMotion() || locomotionBlend.active || turningToTravel ||
    Boolean(realtime && !seated && !waitingForSeat && lastLocomotion !== "idle" && realtime.connection.ready());
  function releaseDrag() {
    const capture = container.querySelector("canvas");
    const ids = [...waitingTouches.keys()];
    if (pointer) ids.push(pointer.id);
    pointer = null;
    waitingTouches.clear();
    buttonTouches.clear();
    for (const id of ids) {
      if (capture?.hasPointerCapture(id)) capture.releasePointerCapture(id);
    }
  }
  function stop() {
    const airborne = jumpHeight > 0;
    const wasMoving = keys.size > 0 || stepUntil > 0 || Boolean(stick || walkStep);
    stick = null;
    keys.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
    stepUntil = 0;
    walkStep = undefined;
    releaseDrag();
    hoverViewport = null;
    jumpHeight = 0;
    jumpVelocity = 0;
    sprintKeys.clear();
    const wasApproaching = Boolean(approaching);
    approaching = null;
    const wasStriding = Boolean(stride);
    stride = 0;
    visualTraveling = false;
    distanceSinceFootstep = 0;
    footsteps.stop();
    sampleLocomotion(locomotionBlend, "idle", performance.now(), true);
    if (airborne || wasApproaching || wasStriding || wasMoving || realtime) syncCamera();
    if (needsAnimation() && acceptsInput() && !disposed && !frame) frame = requestAnimationFrame(tick);
  }

  function releasePointerLock() {
    window.clearTimeout(pointerUnlockTimer);
    window.clearTimeout(pointerRelockTimer);
    pointerRelockTimer = undefined;
    retryPointerLock = false;
    wantsPointerLock = false;
    lockingForVisit = false;
    if (hoverLook) {
      hoverLook = false;
      onPointerLockChange?.("free");
    }
    if (document.pointerLockElement === container) document.exitPointerLock();
  }

  function pauseWalk() {
    fireworkLook = undefined;
    resumeLookOnFocus = false;
    releasePointerLock();
    stop();
  }

  function suspendWalk() {
    fireworkLook = undefined;
    resumeLookOnFocus ||= wantsPointerLock || hoverLook;
    releasePointerLock();
    stop();
  }

  function resumeWalkLook() {
    if (!resumeLookOnFocus || !acceptsInput() || document.hidden || !document.hasFocus() ||
      document.pointerLockElement === container || menu) return;
    lockPointer({ allowRetry: false, explicit: true });
  }

  function onCanvasBlur(event) {
    if (!event.relatedTarget && (document.hidden || !document.hasFocus())) suspendWalk();
    else pauseWalk();
  }

  function handlePointerLockChange() {
    const locked = document.pointerLockElement === container;
    if (locked && !wantsPointerLock) {
      document.exitPointerLock();
      return;
    }
    if (locked === pointerLocked) return;
    pointerLocked = locked;
    if (locked) { hoverLook = false; selectingWithMouse = false; releaseDrag(); }
    if (!locked && wantsPointerLock) {
      if (document.hidden || !document.hasFocus()) suspendWalk();
      else {
        wantsPointerLock = false;
        pointerRelockAfter = performance.now() + POINTER_RELOCK_DELAY_MS;
        resumeLookOnFocus = true;
        stop();
        // Chrome can report a tab switch's unlock before blur or visibilitychange.
        pointerUnlockTimer = window.setTimeout(() => {
          if (playMode) selectingWithMouse = true;
          pauseWalk();
        }, 120);
      }
    }
    onPointerLockChange?.(locked ? "locked" : "free");
  }

  function handlePointerLockError() {
    if (!wantsPointerLock || document.pointerLockElement === container) return;
    wantsPointerLock = false;
    const remaining = pointerRelockAfter - performance.now();
    if (retryPointerLock && remaining > 0) {
      retryPointerLock = false;
      pointerRelockTimer = window.setTimeout(() => {
        pointerRelockTimer = undefined;
        if (acceptsInput() && !menu && !approaching && !document.hidden && document.hasFocus()) requestPointerLock();
      }, remaining);
    } else if (!pointerRelockAfter) {
      enableHoverLook();
    }
  }

  function enableHoverLook() {
    // Some browsers and embedded views deny pointer capture; still accept mouse motion over the canvas.
    releaseDrag();
    selectingWithMouse = false;
    hoverLook = true;
    onPointerLockChange?.("hover");
  }

  function lockPointer({ forVisit = false, allowRetry = true, explicit = false } = {}) {
    if ((dragLook() && !explicit) || inputBlocked || wantsPointerLock || pointerRelockTimer !== undefined || menu || approaching) return;
    window.clearTimeout(pointerUnlockTimer);
    resumeLookOnFocus = false;
    container.focus({ preventScroll: true });
    lockingForVisit = forVisit;
    if (!container.requestPointerLock) {
      enableHoverLook();
      return;
    }
    retryPointerLock = allowRetry && !forVisit;
    requestPointerLock();
  }

  function requestPointerLock() {
    wantsPointerLock = true;
    try {
      container.requestPointerLock()?.then(() => {
        if (disposed || !wantsPointerLock) releasePointerLock();
      }).catch(handlePointerLockError);
    } catch {
      handlePointerLockError();
    }
  }

  function spawn() {
    const room = getRoom();
    const layout = getRoomLayout(room);
    const front = layout.building.maxZ;
    const start = roomSpawn(room);
    const legal = (candidate) => isWalkablePosition(candidate, room);
    const arrival = visiting && !layout.christmasScenery && [12, 14, 10, 8, 6]
      .map((offset) => ({ x: start.x, y: start.y ?? 0, z: front + offset })).find(legal);
    const alternative = () => [2, 4, 6, 8, 10, 12].flatMap((offset) =>
      [0, -2, 2, -4, 4].map((x) => ({ x: start.x + x, y: start.y ?? 0, z: front + offset }))).find(legal);
    position = arrival || (!legal(start) && alternative()) || { ...start };
    distanceSinceFootstep = 0;
    yaw = 0;
    resetTravelPose();
    pitch = arrival ? 0.21 : 0;
  }

  function sharedPoseChoices() {
    if (!realtime) return SEATED_CHOICES.filter(({ id }) => id === "empty" || portableDefinition(id));
    const definition = portableDefinition(held);
    return [{ id: "relaxed", label: "편히 앉기", action: "space_seat_relax" },
      ...(definition && held === "book" ? [{ id: "reading", label: "책 읽기", action: "space_seat_read" }] : []),
      ...(definition && (held === "cup" || definition.consumable && definition.emptyKind)
        ? [{ id: "drinking", label: "컵 들기", action: "space_seat_hold_cup" }] : [])];
  }

  function seatScreenAction() {
    if (!seated || !realtime?.canShareScreen || !realtime.connection.ready() || actionPending) return null;
    const state = realtime.store.getState();
    const ownShare = screenSharesOf(state).find(share => share.presenterMemberId === state.selfId);
    if (ownShare && (ownShare.assetId !== seated.assetId || ownShare.seatSlot !== seated.slot)) return null;
    if (!ownShare && !navigator.mediaDevices?.getDisplayMedia) return null;
    return { assetId: seated.assetId, seatSlot: seated.slot, type: ownShare ? "stopSeatScreenShare" : "startSeatScreenShare" };
  }

  function activateSeatScreen(request) {
    const current = seatScreenAction();
    if (!current || request && (request.type !== current.type || request.assetId !== current.assetId ||
      request.seatSlot !== current.seatSlot)) return false;
    pauseWalk();
    onSeatScreenShare?.(current.assetId, { type: current.type, seatSlot: current.seatSlot });
    return true;
  }

  function publishInteraction() {
    const definition = realtime ? portableDefinition(held) : undefined;
    onInteractionChange?.({ target: nearby, menu, poseChoices: seated ? sharedPoseChoices() : null, held: realtime && !definition ? null : held,
      seatScreen: seatScreenAction(), throwable: Boolean(definition?.throwable), consumable: Boolean(definition?.consumable),
      camera: Boolean(definition?.camera), shared: Boolean(realtime), pending: actionPending || waitingForSeat || consuming, feedback, feedbackKind,
      playAction: canPlay() ? playAction : null, canPracticeSnowball: canPracticePlay(),
      snowballSelected: playAction === "THROW_SNOWBALL",
      playRecovering: performance.now() < playReadyAt });
  }

  function canPlay() {
    return playMode && !seated && !heldItemId && !consuming && !menu && !approaching &&
      realtime?.store.getStatus?.().roomPlay && realtime.connection.ready();
  }

  function canPracticePlay() {
    return Boolean(playMode && !realtime && !seated && !held && !menu && !approaching && hasChristmasEvent?.());
  }

  function clearPracticeActions() {
    localWaveUntil = 0;
    if (waveHand) disposeObject(waveHand);
    waveHand = null;
    practiceEffects?.clear();
    practiceEffectActive = false;
    practiceGesture = null;
  }

  function greet() {
    if (menu || approaching) return;
    if (realtime) {
      sharedCommand({ action: "EMOTE", kind: "wave" });
    } else if (playMode && !held) {
      localWaveUntil = performance.now() + WAVE_DURATION;
      showFeedback("손을 흔들었어요.");
      syncCamera();
      scheduleMovementFrame();
    }
  }

  function selectPlayAction(action) {
    if (!canPlay() && !canPracticePlay()) return;
    playAction = action;
    publishInteraction();
  }

  function clearPlayRecovery() {
    window.clearTimeout(playRecoveryTimer);
    playReadyAt = 0;
  }

  function startPlayRecovery(duration) {
    window.clearTimeout(playRecoveryTimer);
    playReadyAt = performance.now() + duration;
    playRecoveryTimer = window.setTimeout(() => {
      playReadyAt = 0;
      publishInteraction();
    }, duration);
  }

  function practicePlay(action) {
    const at = performance.now();
    const event = { id: at, kind: "PUNCH", actorId: LOCAL_PLAYER, at };
    if (action === "THROW_SNOWBALL") {
      const elevation = THREE.MathUtils.clamp(Math.PI * 22 / 180 + 0.65 * pitch, -Math.PI / 15, Math.PI * 42 / 180);
      const horizontal = 14.5 * Math.cos(elevation);
      event.kind = "SNOWBALL_THROW";
      event.position = { ...position, y: (position.y ?? 0) + jumpHeight + 1.05 };
      event.velocity = { x: Math.sin(yaw) * horizontal, y: 14.5 * Math.sin(elevation), z: -Math.cos(yaw) * horizontal };
    }
    practiceEffects ??= createRoomPlayEffects(scene, () => view === "firstPerson" ? camera : null);
    practiceEffects.add(event, { selfId: LOCAL_PLAYER,
      participants: [{ memberId: LOCAL_PLAYER, avatarColor, avatarAppearance: playerAppearance }] }, at);
    practiceGesture = attackGesture(event, at);
    startPlayRecovery(PLAY_ACTION_DURATION_MS[action]);
    publishInteraction();
    syncCamera();
    scheduleMovementFrame();
  }

  function play(action = playAction) {
    if (actionPending || performance.now() < playReadyAt) return;
    if (canPracticePlay()) { practicePlay(action); return; }
    if (!canPlay() || !sendMovement(currentLocomotion(), true)) return;
    startPlayRecovery(PLAY_ACTION_DURATION_MS[action]);
    sharedCommand(action === "THROW_SNOWBALL" ? { action, aimPitch: pitch } : { action });
  }

  function sharedCommand(command) {
    if (!realtime || actionPending || waitingForSeat) return;
    actionPending = true;
    if (command.action === "SIT") {
      // The command result can arrive before the room state that applies the seat.
      waitingForSeat = true;
      waitForStickRelease = Boolean(stick);
      stop();
    }
    publishInteraction();
    const authority = realtime;
    authority.connection.command(command).catch((error) => {
      if (disposed || realtime?.store !== authority.store) return;
      if (command.action === "SIT") {
        waitingForSeat = false;
        scheduleMovementFrame();
      }
      if (PLAY_ACTION_DURATION_MS[command.action]) {
        clearPlayRecovery();
        if (error.code === "COOLDOWN") return;
      }
      showFeedback(error.message || "동작을 완료하지 못했어요.");
    }).finally(() => { actionPending = false; if (!disposed) publishInteraction(); });
  }

  function heldAction(action) {
    if (!realtime || !heldItemId) return;
    const definition = portableDefinition(held);
    if (!definition || (action === "THROW" && !definition.throwable) ||
      (action === "CONSUME" && (!definition.consumable || consuming))) return;
    if (action === "CAPTURE") {
      if (definition.camera) onCapture?.();
      return;
    }
    const forward = { x: Math.sin(yaw), z: -Math.cos(yaw) };
    const payload = { action, itemId: heldItemId };
    if (action === "DROP") payload.position = { x: position.x + forward.x * 0.7, y: position.y || 0, z: position.z + forward.z * 0.7 };
    if (action === "THROW") payload.velocity = { x: forward.x * 5, y: 3, z: forward.z * 5 };
    sharedCommand(payload);
  }

  function showFeedback(message, kind) {
    window.clearTimeout(feedbackTimer);
    feedback = message;
    feedbackKind = kind;
    publishInteraction();
    feedbackTimer = window.setTimeout(() => {
      feedback = "";
      feedbackKind = undefined;
      publishInteraction();
    }, 2400);
  }

  function setHeld(kind) {
    held = kind;
    if (!consuming) setProp(kind);
  }

  function setProp(kind) {
    if (renderedHeld === kind) return;
    if (prop) disposeObject(prop);
    renderedHeld = kind;
    prop = kind ? createWalkProp(kind, avatarColor) : null;
    firstPersonGrip = prop?.getObjectByName("first-person-grip");
    if (prop) {
      prop.traverse((object) => prepareAvatarMaterial(object.material));
      scene.add(prop);
    }
  }

  function putAway() {
    if (!held) return;
    if (realtime) { heldAction("DROP"); return; }
    setHeld(null);
    syncCamera();
    showFeedback("손에 든 소품을 내려놓았어요.");
  }

  function stand() {
    if (!seated) return;
    seated = null;
    sharedPose = "relaxed";
  }

  function interactionCandidates() {
    if (!acceptsInput() || !getInteractionTargets || jumpHeight || approaching || seated) return { interactive: [], seats: [] };
    const targets = getInteractionTargets();
    const state = realtime?.store.getState();
    const interactive = state ? targets.map(target => sharedInteractionTarget(target, state)).filter(Boolean)
      : targets.filter(target => !target.sharedOnly);
    const seats = menu ? [] : nearbySeats(interactive, position, getRoom(), Boolean(state));
    return { interactive, seats };
  }

  function interactionForRay(ray, interactive) {
    const room = getRoom();
    const letter = getChristmasLetterAt?.(ray);
    if (letter && !wallBlocks(room, ray, letter.distance ** 2)) return letter.target;
    return aimedInteraction(interactive, position, ray, room);
  }

  function interactionInView({ interactive, seats } = interactionCandidates()) {
    if (!acceptsInput() || jumpHeight || approaching) return null;
    if (seated) return seatedTarget;
    if (!getInteractionTargets) return null;
    if (hoverViewport && !pointerLocked && !hoverLook) {
      cameraRay.setFromCamera(hoverNdc, camera);
      const hovered = pointedSeat(seats, camera, cameraRay.ray, hoverNdc, hoverViewport);
      if (hovered) return hovered;
    }
    sight.origin.copy(camera.position);
    camera.getWorldDirection(sight.direction);
    const target = interactionForRay(sight, interactive) ??
      (playMode && (dragLook() || coarsePointer?.matches) ? nearbyInteraction(interactive, position, sight.direction, getRoom()) : null) ??
      seats.find(choice => choice.seatAnchors) ?? null;
    if (!target?.seatCount) return target;
    return seats.find(choice => choice.id === target.id && (!target.aimedSeat || choice.aimedSeat === target.aimedSeat)) ?? null;
  }

  function readPointer(event, ndc, surface = event.currentTarget) {
    const viewport = clubhouseViewport(surface);
    const { width, height, toLocal } = viewport;
    if (!width || !height) return null;
    const { x, y } = toLocal(event.clientX, event.clientY);
    ndc.set(x / width * 2 - 1, 1 - y / height * 2);
    return viewport;
  }

  function interactionAtPointer(event, seatOnly = false) {
    if (!acceptsInput() || !getInteractionTargets || jumpHeight || approaching || seated) return null;
    const viewport = readPointer(event, pointerNdc, seatOnly ? container : event.currentTarget);
    if (!viewport) return null;
    cameraRay.setFromCamera(pointerNdc, camera);
    const { interactive, seats } = interactionCandidates();
    const choice = pointedSeat(seats, camera, cameraRay.ray, pointerNdc, viewport);
    if (choice || seatOnly) return choice;
    const target = interactionForRay(cameraRay.ray, interactive);
    // A ray hitting the furniture can suggest a different free seat for E. A tap must be exact.
    return playMode && !target?.seatCount ? target : null;
  }

  function interact(target = interactionInView()) {
    if (menu) {
      closeInteraction();
      return;
    }
    if (seated) {
      if (realtime) { sharedCommand({ action: "STAND" }); return; }
      stand();
      syncCamera();
      return;
    }
    if (!target) return;
    if (realtime && target.sharedItem) { sharedCommand({ action: "PICKUP", itemId: target.itemId }); return; }
    if (target.seatCount) {
      if (realtime) {
        const slot = availableSeat(target, position, realtime.store.getState(), getRoom());
        if (slot === undefined) { showFeedback("이쪽에서 닿을 수 있는 빈자리가 없어요."); return; }
        sharedCommand({ action: "SIT", assetId: target.id, slot });
        return;
      }
      const seat = nearestSeat(target, position, getRoom());
      if (!seat) {
        showFeedback("이쪽에서 닿을 수 있는 빈자리가 없어요.");
        return;
      }
      stop();
      approaching = seat;
      syncCamera();
      frame = requestAnimationFrame(tick);
    } else if (target.primaryChoice) {
      performChoice(target, target.primaryChoice);
    } else if (target.choices?.length) {
      stop();
      menu = { target, choices: target.choices };
      syncCamera();
      publishInteraction();
    } else if (target.feature) {
      if (target.feature !== "light" && target.christmasKind !== "gift" && target.christmasKind !== "snowman") pauseWalk();
      onInteract?.(target);
    } else if (realtime && target.hint) showFeedback(target.hint);
  }

  function openScreenShareSettings() {
    if (menu || seated) return false;
    const target = interactionInView();
    if (!target?.screenShareSettings) return false;
    pauseWalk();
    onInteract?.(target, undefined, "screenShareSettings");
    return true;
  }

  function closeInteraction() {
    menu = null;
    syncCamera();
    publishInteraction();
  }

  function performChoice(target, choice) {
    if (choice.command?.action === "CAPTURE") onCapture?.();
    else if (realtime) {
      if (choice.command) sharedCommand(choice.command);
    } else {
      const message = onInteract?.(target, choice);
      if (message) showFeedback(message);
    }
  }

  function chooseInteraction(selection, assetId) {
    if (!acceptsInput()) return;
    const target = menu?.target ?? (!seated && nearby?.primaryChoice ? interactionInView() : null);
    if (assetId && target?.id !== assetId) return;
    const choices = seated ? sharedPoseChoices() : menu?.choices ?? (target?.primaryChoice ? target.choices : null);
    const choice = typeof selection === "number" ? choices?.[selection] : choices?.find(({ id }) => id === selection);
    if (!choice) return;
    const { id } = choice;
    menu = null;
    if (realtime) {
      if (seated) sharedCommand({ action: "POSE", pose: id });
      else performChoice(target, choice);
      syncCamera(); publishInteraction();
      return;
    }
    if (seated) {
      if (id === "empty") setHeld(null);
      else if (id !== "cup" || !held || held === "book" || held === "cookie") setHeld(id);
      sharedPose = id === "cup" ? "drinking" : "relaxed";
    } else if (target.carry) {
      setHeld(id);
      showFeedback(choice.label + " 준비했어요.");
    } else performChoice(target, choice);
    syncCamera();
    publishInteraction();
    if (needsAnimation() && !frame) frame = requestAnimationFrame(tick);
  }

  function jump() {
    if (waitingForSeat || jumpHeight || jumpVelocity) return;
    if (realtime && seated) { sharedCommand({ action: "STAND" }); return; }
    stand();
    jumpVelocity = JUMP_SPEED;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function updateSeatMarkers(seats = [], target) {
    if (seats.length && !seatMarker) seatMarker = createWalkSeatMarker(scene, container, hud);
    seatMarker?.update(seats, menu ? null : target?.aimedSeat, camera, position, view, Boolean(target?.seatAnchors));
  }

  function disposeAvatar() {
    placeAvatarVideo(null);
    avatarFrame = null;
    customAvatar?.dispose();
    customAvatar = undefined;
    if (avatar) disposeObject(avatar);
    avatar = undefined;
  }

  function drawLocalAvatar() {
    if (!avatar || !avatarFrame) return;
    const { appearance, locomotion, time, motion, held: visualHeld, lift, consume } = avatarFrame;
    const pose = avatarFrame.practicePose ?? snowPose;
    if (!appearance) animateMascot(avatar, locomotion, time, motion, pose);
    if (!avatar.visible) { placeAvatarVideo(null); return; }
    let hands;
    if (appearance) {
      customAvatar ??= createWalkingCharacters(avatar, 1, { prepareMaterial: prepareAvatarMaterial });
      hands = drawClubhouseAvatar(customAvatar, 0, appearance, avatarOrigin, 1, 0,
        { ...avatarFrame, snowPose: pose }, selfSpeech ? headTop : null);
    }
    if (selfSpeech) placeSpeechAboveHead(speechAnchor, appearance ? headTop : null);
    placeAvatarVideo(avatar, appearance ? customAvatar.headPosition(headCenter) : null, avatar);
    if (!prop || !visualHeld) return;
    if (hands) {
      placeAvatarProp(prop, hands, visualHeld, avatar.scale.x);
      prop.quaternion.copy(avatar.quaternion);
    } else {
      const grip = poseMascotGrip(avatar, visualHeld, Boolean(seated), lift, consume);
      grip.getWorldPosition(prop.position);
      grip.getWorldQuaternion(prop.quaternion);
    }
  }

  function currentLocomotion() {
    const translating = [...keys].some((key) => WALK_KEYS.has(key) || key === "ArrowUp" || key === "ArrowDown" ||
      (winterVisit() && (key === "ArrowLeft" || key === "ArrowRight"))) || Boolean(stick || approaching || walkStep) || stepUntil > 0;
    return jumpHeight ? "jumping" : translating ? running() ? "running" : "walking" : "idle";
  }

  function sendMovement(locomotion, force = false) {
    if (waitingForSeat) return false;
    const ground = { x: position.x, y: position.y || 0, z: position.z };
    realtime.onLocalMove?.(ground);
    // A batch can include the landing frame as well as the airborne crossing.
    const climbed = movementPath.some((p, i) => i > 0 && p.y - movementPath[i - 1].y > WALK_STEP_HEIGHT);
    const motion = climbed ? "jumping" : locomotion;
    const payload = { ...ground, y: ground.y + jumpHeight, yaw, locomotion: motion };
    if (!realtime.store.getStatus?.()?.speedOnlyMovement) payload.path = movementPath.length ? movementPath : [ground];
    const sent = realtime.connection.move(payload, force || climbed || (lastLocomotion !== motion && motion === "idle"));
    if (sent) {
      movementPath.length = 0;
      lastLocomotion = motion;
    }
    return sent;
  }

  function aimFirstPerson() {
    const { x, y, z } = camera.position;
    const horizontal = Math.cos(pitch);
    camera.lookAt(x + Math.sin(yaw) * horizontal, y + Math.sin(pitch), z - Math.cos(yaw) * horizontal);
  }

  function cameraObstacles() {
    const meshes = [];
    for (const root of getObstacles()) root.traverseVisible((object) => {
      if (object.isMesh && !object.userData.walkCameraPassThrough) meshes.push(object);
    });
    return meshes;
  }

  function cameraCutaway() {
    if (!active() || view !== "thirdPerson" || !winterVisit() || seated) return [];
    const anchor = new THREE.Vector3(position.x, (position.y || 0) + PLAYER.eyeHeight, position.z);
    const direction = camera.position.clone().sub(anchor);
    sceneryRay.far = direction.length();
    sceneryRay.layers.mask = camera.layers.mask;
    sceneryRay.set(anchor, direction.normalize());
    return [...new Set(sceneryRay.intersectObjects(cameraObstacles(), false).map(({ object }) => object))];
  }

  function resetTravelPose() {
    travelFacing = undefined;
    visibleFacing = undefined;
    facingSampleAt = undefined;
    turningToTravel = false;
    visualTraveling = false;
  }

  function avatarFacing(fit, now) {
    const turnTowardTravel = winterVisit() && view === "thirdPerson" && !fit && !approaching && !practiceGesture && !snowPose;
    const facing = turnTowardTravel && travelFacing !== undefined ? travelFacing : Math.PI - (fit?.yaw ?? yaw);
    const elapsed = facingSampleAt === undefined ? 0 : Math.max(0, Math.min(50, now - facingSampleAt)) / 1000;
    facingSampleAt = now;
    if (!turnTowardTravel || travelFacing === undefined || reduceMotion?.matches || visibleFacing === undefined) {
      turningToTravel = false;
      return (visibleFacing = facing);
    }
    const offset = facing - visibleFacing;
    // Rotate only the rendered avatar along the shortest arc; camera and movement stay immediate.
    const remaining = Math.atan2(Math.sin(offset), Math.cos(offset));
    turningToTravel = Math.abs(remaining) > 0.01;
    visibleFacing = turningToTravel ? visibleFacing + remaining * -Math.expm1(-17 * elapsed) : facing;
    return visibleFacing;
  }

  function syncCamera(moving = false, frameDistance) {
    if (!active() || disposed) return;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
    const floorHeight = position.y || 0;
    const locomotion = currentLocomotion();
    const fit = seated ? fitSeatedAvatar(getRoom(), seated) : null;
    const location = fit?.position ?? position;
    const now = performance.now();
    const time = realtime?.store.serverNow() ?? now;
    const distanceGait = winterVisit();
    if (frameDistance !== undefined) visualTraveling = frameDistance > 0.0001;
    const visualMode = seated || (distanceGait && locomotion !== "jumping" && !visualTraveling) ? "idle" : locomotion;
    const motion = sampleLocomotion(locomotionBlend, visualMode, now, Boolean(seated) || reduceMotion?.matches,
      distanceGait ? frameDistance ?? 0 : undefined);
    if (distanceGait) motion.stride *= 0.84 + motion.running * 0.16;
    const eating = consumptionFrame(consumption, time, reduceMotion?.matches);
    const wasConsuming = consuming;
    consuming = eating.active;
    if (!consuming) consumption = null;
    const propKind = consuming ? consumption.item.kind : held;
    const sharingFromSeat = hasSeatScreenShare(previousState, previousState?.selfId);
    const visualHeld = sharingFromSeat ? null : propKind;
    setProp(propKind);
    if (wasConsuming !== consuming) publishInteraction();
    const localGreeting = localWaveUntil > now;
    if (!localGreeting) localWaveUntil = 0;
    const greeting = localGreeting || serverEmote?.expiresAt > time;
    const appearance = sharedAppearance === undefined ? playerAppearance : sharedAppearance;
    updateWalkPropAppearance(prop, appearance, avatarColor);
    const nextMascotKey = appearance ? null : [avatarColor, Boolean(seated), visualHeld, greeting].join(":");
    if (!avatar || mascotKey !== nextMascotKey) {
      speechAnchor.removeFromParent();
      disposeAvatar();
      avatar = appearance ? new THREE.Group() : createMascot({ color: avatarColor, pose: seated ? "seated" : greeting ? "greeting" : "standing", held: visualHeld });
      if (appearance) avatar.name = "player-avatar";
      else avatar.traverse((object) => prepareAvatarMaterial(object.material));
      mascotKey = nextMascotKey;
      avatar.add(speechAnchor);
      scene.add(avatar);
    }
    avatar.position.set(location.x, (location.y || 0) + jumpHeight, location.z);
    avatar.scale.setScalar(fit?.scale ?? 1);
    avatar.rotation.y = avatarFacing(fit, now);
    avatar.visible = view === "thirdPerson";
    const eye = new THREE.Vector3(location.x, (location.y || 0) + jumpHeight + (fit ? 1.16 * fit.scale : PLAYER.eyeHeight), location.z);
    if (view === "firstPerson") {
      camera.position.copy(eye);
      aimFirstPerson();
    } else if (winterVisit() && !seated) {
      // The demo follows the grounded player, not the jumping avatar.
      camera.position.set(location.x, floorHeight + WINTER_VISIT.shoulderHeight - pitch * 6, location.z)
        .addScaledVector(forward, -WINTER_VISIT.shoulderDistance);
      camera.lookAt(new THREE.Vector3(location.x, floorHeight + 1.62, location.z).add(forward));
    } else {
      const desired = eye.clone().addScaledVector(forward, (seated ? 3.1 : -4.3) * Math.cos(pitch));
      if (seated) desired.addScaledVector(new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), 1.75);
      desired.y += (seated ? 0.8 : 1.5) - Math.sin(pitch) * 3;
      desired.y = Math.max(floorHeight + 0.65, desired.y);
      const direction = desired.clone().sub(eye).normalize();
      let distance = eye.distanceTo(desired);
      const meshes = cameraObstacles();
      // A small camera volume keeps the near plane away from door jambs and corners.
      for (const [x, y, z] of [[0, 0, 0], [0.22, 0, 0], [-0.22, 0, 0], [0, 0.18, 0], [0, 0, 0.22], [0, 0, -0.22]]) {
        cameraRay.set(eye.clone().add(new THREE.Vector3(x, y, z)), direction);
        cameraRay.far = distance;
        const hit = cameraRay.intersectObjects(meshes, false).find((entry) => {
          if (!entry.object.isMesh) return false;
          for (let object = entry.object; object; object = object.parent) if (!object.visible) return false;
          return true;
        });
        if (hit) distance = Math.min(distance, Math.max(0.12, hit.distance - 0.24));
      }
      camera.position.copy(eye).addScaledVector(direction, distance);
      if (seated) camera.lookAt(eye.x, eye.y - 0.35, eye.z);
      else camera.lookAt(eye.clone().addScaledVector(forward, 0.5));
      avatar.visible = distance > 0.8;
    }
    camera.updateMatrixWorld();
    if (greeting && view === "firstPerson" && !inputBlocked) {
      if (!waveHand) {
        waveHand = createWalkGrip(avatarColor);
        const palm = waveHand.getObjectByName("first-person-hand");
        const sleeve = waveHand.getObjectByName("first-person-sleeve");
        palm.position.set(0, 0.055, 0);
        palm.scale.set(0.058, 0.098, 0.031);
        sleeve.position.set(0.016, -0.076, 0.028);
        sleeve.scale.set(0.049, 0.092, 0.049);
        sleeve.rotation.set(0, 0, 0.10);
        scene.add(waveHand);
      }
      updateWalkPropAppearance(waveHand, appearance, avatarColor);
      const depth = 0.74;
      const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
      waveHand.position.set(halfHeight * Math.min(camera.aspect, 1.6) * 0.64, -halfHeight * 0.36, -depth)
        .applyQuaternion(camera.quaternion).add(camera.position);
      waveHand.quaternion.copy(camera.quaternion);
      waveHand.rotateZ(-0.20 + Math.sin((localGreeting ? now : time) / 140) * (reduceMotion?.matches ? 0 : 0.34));
    } else if (waveHand) {
      disposeObject(waveHand);
      waveHand = null;
    }
    practiceEffectActive = practiceEffects?.update(now, reduceMotion?.matches) ?? false;
    const practicePose = samplePlayPose(practiceGesture, now, reduceMotion?.matches);
    if (!practicePose) practiceGesture = null;
    const lift = Math.max(eating.lift, cupLiftAmount(cupLift, Boolean(seated && sharedPose === "drinking" && isCup(held)), now, reduceMotion?.matches));
    cupLiftMoving = now < cupLift.until;
    avatarFrame = { appearance, seated: Boolean(seated), locomotion: seated ? "idle" : locomotion, stride,
      held: visualHeld, sharingFromSeat, lift: sharingFromSeat ? 0 : lift, consume: eating.lift, greeting, time, motion, practicePose };
    drawLocalAvatar();
    if (prop) {
      firstPersonGrip.visible = view === "firstPerson";
      prop.visible = !sharingFromSeat && (view === "firstPerson" || avatar.visible) && (!consuming || eating.visible);
      if (view === "firstPerson") {
        const book = propKind === "book";
        prop.position.set(book ? 0 : 0.27 - 0.13 * lift, -0.23 + 0.16 * lift, -0.68 + 0.17 * lift)
          .applyQuaternion(camera.quaternion).add(camera.position);
        prop.quaternion.copy(camera.quaternion);
        if (book) prop.rotateX(0.42);
        if (lift) prop.rotateZ(0.18 * lift);
      }
      const remaining = consuming ? eating.remaining : prop.userData.remaining ?? 1;
      const liquid = prop.getObjectByName("cup-liquid");
      if (liquid) liquid.position.y = 0.04 + remaining * 0.112;
      const size = (propKind === "cookie" ? Math.max(0.2, Math.sqrt(remaining)) : 1);
      prop.scale.setScalar(size * (view === "firstPerson" ? 1 : avatar.scale.x));
      firstPersonGrip.scale.setScalar(1 / size);
    }
    updateInteractionTarget();
    const zone = roomZoneAt(position.x, position.z, getRoom(), floorHeight);
    if (zone !== lastZone) { lastZone = zone; onPosition?.({ ...position, zone }); }
    if (realtime && !applyingServer && !seated) sendMovement(locomotion);
    render(moving);
  }

  function positionPrompt(target, point = target) {
    const height = target.modelSeats ? target.maxY : point.maxY ?? point.y;
    if (seated && view === "thirdPerson") {
      promptAnchor.copy(avatar.position);
      promptAnchor.y += 2.08 * avatar.scale.y;
      promptAnchor.project(camera);
    } else if (Number.isFinite(height)) {
      promptAnchor.set(point.x, height + 0.16, point.z).project(camera);
    } else {
      // The center ray selects a letter without a separate world-space anchor.
      promptAnchor.set(0, 0, 0);
    }
    if (Math.abs(promptAnchor.z) > 1) promptAnchor.set(0, 0, 0);
    const x = THREE.MathUtils.clamp(50 + promptAnchor.x * 50, 14, 86);
    const y = THREE.MathUtils.clamp(50 - promptAnchor.y * 50, 28, 74);
    const stage = container.parentElement;
    stage.style.setProperty("--interaction-x", x.toFixed(2) + "%");
    stage.style.setProperty("--interaction-y", y.toFixed(2) + "%");
  }

  function updateInteractionTarget() {
    const candidates = interactionCandidates();
    const next = interactionInView(candidates);
    const seat = next?.aimedSeat;
    if (next && playMode && hud?.dataset.hudPrompt && hud.dataset.hudPrompt !== "dock") positionPrompt(next, seat);
    updateSeatMarkers(candidates.seats, next);
    if (next === nearby || (next?.aimedSeat && next.aimedSeat === nearby?.aimedSeat)) return false;
    nearby = next;
    publishInteraction();
    return true;
  }

  const seatedTarget = { id: "current-seat", label: "일어서기", action: "space_seat_stand" };

  function move(forward, sideways, distance) {
    if (realtime && seated) { sharedCommand({ action: "STAND" }); return; }
    if (realtime && !realtime.connection.ready()) return;
    const trace = realtime && !realtime.store.getStatus?.()?.speedOnlyMovement ? movementPath : undefined;
    if (trace && trace.length > 56) {
      movementPath.length = 0;
      realtime.connection.resync();
      return;
    }
    stand();
    const length = Math.hypot(forward, sideways) || 1;
    const floor = position.y ?? 0;
    const feet = floor + jumpHeight;
    const from = position;
    position = moveWalker(position, {
      x: (Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * distance / length,
      z: (-Math.cos(yaw) * forward + Math.sin(yaw) * sideways) * distance / length
    }, getRoom(), trace, jumpHeight > 0 ? feet : undefined);
    if (winterVisit() && Math.hypot(position.x - from.x, position.z - from.z) > 0.001) {
      travelFacing = Math.atan2(position.x - from.x, position.z - from.z);
    }
    if (jumpHeight > 0 || Math.abs(position.y - floor) > WALK_STEP_HEIGHT) jumpHeight = Math.max(0, feet - position.y);
  }

  function updateFootsteps(distance, wasAirborne) {
    if (!distance || seated || wasAirborne || jumpHeight > 0 || jumpVelocity !== 0) {
      distanceSinceFootstep = 0;
      return;
    }
    if (!isSnowFootstepAt(position, getRoom())) {
      distanceSinceFootstep = 0;
      footsteps.stop();
      return;
    }
    const stepLength = running() ? SPRINT_FOOTSTEP_DISTANCE : WALK_FOOTSTEP_DISTANCE;
    distanceSinceFootstep += distance;
    if (distanceSinceFootstep < stepLength) return;
    distanceSinceFootstep %= stepLength;
    footsteps.play();
  }

  function tick(time) {
    frame = 0;
    if (!acceptsInput() || !needsAnimation() || disposed) return;
    if (time >= stepUntil) stepUntil = 0;
    const elapsed = lastTime === null ? 1 / 60 : Math.max(0, Math.min((time - lastTime) / 1000, 0.05));
    lastTime = time;
    const { x: beforeX, z: beforeZ } = position;
    const wasAirborne = jumpHeight > 0 || jumpVelocity !== 0;
    const has = (code) => Number(keys.has(code));
    if (approaching) {
      const { approach } = approaching;
      const dx = approach.x - position.x, dz = approach.z - position.z;
      const remaining = Math.hypot(dx, dz);
      if (remaining < 0.025) {
        const { assetId, slot, viewYaw, pitch: seatPitch } = approaching;
        seated = { assetId, slot };
        approaching = null;
        position = approach;
        yaw = viewYaw;
        pitch = seatPitch ?? -0.1;
      } else {
        yaw = Math.atan2(dx, -dz);
        const step = Math.min(1, PLAYER.speed * elapsed / remaining);
        const next = moveWalker(position, { x: dx * step, z: dz * step }, getRoom());
        if (Math.hypot(next.x - position.x, next.z - position.z) < 0.001) approaching = null;
        position = next;
      }
    }
    const demo = winterVisit();
    if (!demo) yaw += (has("ArrowRight") - has("ArrowLeft")) * elapsed * 1.7;
    const forward = (has("KeyW") || has("ArrowUp")) - (has("KeyS") || has("ArrowDown")) + (stick?.forward ?? 0);
    const sideways = (has("KeyD") || (demo && has("ArrowRight"))) - (has("KeyA") || (demo && has("ArrowLeft"))) + (stick?.sideways ?? 0);
    if (forward || sideways) {
      walkStep = undefined;
      const pace = demo ? (running() ? WINTER_VISIT.sprintSpeed : WINTER_VISIT.walkSpeed) : PLAYER.speed * (running() ? 1.7 : 1);
      const speed = pace * Math.min(1, Math.hypot(forward, sideways));
      move(forward, sideways, speed * elapsed);
    } else if (walkStep) {
      const distance = Math.min(walkStep.remaining, PLAYER.speed * elapsed);
      move(...walkStep.direction, distance);
      walkStep.remaining -= distance;
      if (walkStep.remaining <= 0 || (position.x === beforeX && position.z === beforeZ)) walkStep = undefined;
    }
    if (jumpVelocity || jumpHeight) {
      jumpHeight = Math.max(0, jumpHeight + jumpVelocity * elapsed - GRAVITY * elapsed ** 2 / 2);
      jumpVelocity = jumpHeight ? jumpVelocity - GRAVITY * elapsed : 0;
    }
    const distance = Math.hypot(position.x - beforeX, position.z - beforeZ);
    if (distance && (forward || sideways)) onTravel?.(distance);
    walkPhase += distance * 5 / PLAYER.speed;
    stride = distance > 0.001 ? Math.sin(walkPhase) : 0;
    updateFootsteps(distance, wasAirborne);
    syncCamera(keys.size > 0 || Boolean(stick || approaching || walkStep) || jumpHeight > 0, distance);
    if (needsAnimation()) frame = requestAnimationFrame(tick);
    else lastTime = null;
  }

  function onKeyDown(event, fromHud = false) {
    if (!acceptsInput() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!fromHud && event.target !== container && event.target !== container.querySelector("canvas")) return;
    if (event.key === "Escape") {
      selectingWithMouse = playMode;
      if (menu) closeInteraction();
      pauseWalk();
      return;
    }
    if (event.code === "KeyQ" && (playMode || pointerLocked || hoverLook)) {
      event.preventDefault();
      if (!event.repeat) {
        selectingWithMouse = true;
        pointerRelockAfter = 0;
        pauseWalk();
      }
      return;
    }
    if (event.key === "Enter" && !dragLook()) {
      event.preventDefault();
      if (!event.repeat) lockPointer();
      return;
    }
    if (event.code === "KeyE") {
      event.preventDefault();
      if (!event.repeat) {
        const target = menu ? null : interactionInView();
        if (!target || !onInteractionShortcut?.("interact", target)) interact(target);
      }
      return;
    }
    if (event.code === "KeyF" && !event.repeat) {
      const request = seatScreenAction();
      const handled = seated
        ? request && (onInteractionShortcut?.(request) || activateSeatScreen(request))
        : openScreenShareSettings();
      if (handled) {
        event.preventDefault();
        return;
      }
    }
    if (event.code === "KeyR" && held) {
      event.preventDefault();
      if (!event.repeat) putAway();
      return;
    }
    if (realtime && event.code === "KeyG" && held) {
      event.preventDefault(); if (!event.repeat) heldAction("THROW"); return;
    }
    if ((realtime || (dragLook() && playMode)) && event.code === "KeyH") {
      event.preventDefault(); if (!event.repeat) greet(); return;
    }
    if (/^[1-9]$/.test(event.key)) {
      const index = Number(event.key) - 1;
      if (menu || seated || (nearby?.primaryChoice && nearby.choices?.[index])) {
        event.preventDefault();
        if (!event.repeat) chooseInteraction(index);
        return;
      }
    }
    if (menu || approaching) return;
    if (handlePlayKey(event)) return;
    if (SPRINT_KEYS.has(event.code)) { sprintKeys.add(event.code); return; }
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) jump();
    } else if (MOVEMENT_KEYS.has(event.code)) {
      startMoving(event);
    }
  }

  function startMoving(event) {
    event.preventDefault();
    if (waitingForSeat && (winterVisit() || (event.code !== "ArrowLeft" && event.code !== "ArrowRight"))) return;
    fireworkLook = undefined;
    if (event.repeat && !keys.has(event.code)) return;
    keys.add(event.code);
    if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function handlePlayKey(event) {
    if ((event.key !== "1" && event.key !== "2") || (!canPlay() && !(dragLook() && canPracticePlay()))) return false;
    event.preventDefault();
    if (!event.repeat) selectPlayAction(event.key === "1" ? "PUNCH" : "THROW_SNOWBALL");
    return true;
  }

  function isPlayHudTarget(target) {
    if (target === document.body) return true;
    return Boolean(target.closest?.("button") && !target.closest("[contenteditable], [role='textbox']") &&
      container.closest(".space-studio")?.contains(target));
  }

  function queueTouch(event, capture) {
    // Two fingers on the scene must never trigger an interaction or a swing.
    pointer.touchAt = undefined;
    pointer.targetId = undefined;
    waitingTouches.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY, touch: true });
    capture.setPointerCapture(event.pointerId);
  }

  function preventPlaySelection(event) {
    if (!playMode || !acceptsInput() || menu) return;
    const target = event.target;
    if (target.closest?.("input, textarea, [contenteditable], [role=dialog], [role=menu]")) return;
    // The pad and canvas use pointer events only. Other buttons still need a native tap to click.
    if (container.contains(target) || target.closest?.(".clubhouse-walk-joystick") ||
      (event.type === "selectstart" && target.closest?.("button"))) event.preventDefault();
  }

  function onHudDown(event) {
    handledButton = undefined;
    if (event.pointerType !== "touch" || !playMode || !acceptsInput() || menu || approaching) return;
    const button = event.target.closest("button");
    if (!button || button.closest("[role=dialog], [role=menu]")) return;
    // The floating joystick covers the left part of the scene. A tap can still choose a seat.
    const joystick = button.matches(".clubhouse-walk-joystick");
    const seat = joystick && interactionAtPointer(event, true);
    if (joystick && !seat) return;
    buttonTouches.set(event.pointerId, { button, seat, x: event.clientX, y: event.clientY });
  }

  function onHudMove(event) {
    const start = buttonTouches.get(event.pointerId);
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) < (start.seat ? TAP_SLOP : BUTTON_DRAG_SLOP)) return;
    buttonTouches.delete(event.pointerId);
    if (start.seat) return;
    const canvas = container.querySelector("canvas");
    if (!canvas || !acceptsInput() || !playMode || pointerLocked || menu || approaching) return;

    // Keep taps on the button. Transfer a swipe, including its first movement, to the scene.
    handledButton = start.button;
    if (pointer) {
      if (pointer.touch) queueTouch(event, canvas);
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, touch: true };
    const { x, y } = clubhouseDrag(container, dx, dy);
    look(x, y);
  }

  function onHudEnd(event) {
    const start = buttonTouches.get(event.pointerId);
    if (!start) return;
    buttonTouches.delete(event.pointerId);
    if (event.type !== "pointerup" || !acceptsInput() || !playMode || menu || approaching) return;
    if (start.seat) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) >= TAP_SLOP) return;
      const choice = interactionAtPointer(event, true);
      if (choice?.id === start.seat.id && choice.aimedSeat.slot === start.seat.aimedSeat.slot) interact(choice);
      return;
    }
    // A second finger can finish a tap without the browser generating a click.
    if (event.isPrimary === false && start.button.matches(".room-canvas__touch-action, .clubhouse-play-tools button, .clubhouse-walk-jump, .space-studio__interaction-prompt")) {
      handledButton = start.button;
      start.button.click();
    }
  }

  function onHudClick(event) {
    if (!event.detail || !handledButton?.contains(event.target)) return;
    handledButton = undefined;
    event.preventDefault();
    event.stopPropagation();
  }

  function onPlayHudKeyDown(event) {
    if (!playMode || !acceptsInput() || menu || approaching || event.defaultPrevented ||
      event.altKey || event.ctrlKey || event.metaKey || !isPlayHudTarget(event.target)) return;
    // Keep native button shortcuts and focus traversal available after a panel returns focus to the HUD.
    if (event.code === "KeyH" || (dragLook() && (["KeyE", "KeyF", "KeyG", "KeyR"].includes(event.code) || /^[1-9]$/.test(event.key)))) {
      onKeyDown(event, true);
      return;
    }
    if (handlePlayKey(event)) return;
    if (SPRINT_KEYS.has(event.code)) sprintKeys.add(event.code);
    if ((winterVisit() ? MOVEMENT_KEYS : WALK_KEYS).has(event.code)) startMoving(event);
  }

  function onFocusIn(event) {
    if (playMode && (keys.size || sprintKeys.size) && !container.contains(event.target) && !isPlayHudTarget(event.target)) stop();
  }
  function onKeyUp(event) {
    const wasPressed = sprintKeys.has(event.code) || keys.has(event.code);
    sprintKeys.delete(event.code);
    keys.delete(event.code);
    if (wasPressed) syncCamera();
    scheduleMovementFrame();
  }
  function scheduleMovementFrame() {
    if (needsAnimation() && !frame) frame = requestAnimationFrame(tick);
    if (!needsAnimation()) { cancelAnimationFrame(frame); frame = 0; lastTime = null; stride = 0; }
  }
  function look(dx, dy) {
    if (!dx && !dy) return;
    if (approaching) return;
    fireworkLook = undefined;
    yaw += dx * (winterVisit() ? WINTER_VISIT.yawPerPixel : 0.005);
    pitch = THREE.MathUtils.clamp(pitch - dy * (winterVisit() ? WINTER_VISIT.pitchPerPixel : 0.004), minimumPitch(), maxLookUpPitch);
    syncCamera(true);
  }
  function onMouseLook(event) {
    if (!acceptsInput() && !(lookDuringFlight && lockingForVisit && !inputBlocked)) return;
    const locked = wantsPointerLock && document.pointerLockElement === container;
    const hovering = hoverLook && !pointer && event.target instanceof Node && container.contains(event.target);
    if (locked || hovering) look(event.movementX || 0, event.movementY || 0);
  }
  function activatePrimary(event) {
    if (!acceptsInput() || event.button !== 0 || menu || approaching ||
      event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents) return false;
    if (hoverLook || document.pointerLockElement === container) {
      const target = interactionInView();
      if (target?.christmasKind === "letter") {
        interact(target);
        return true;
      }
    }
    if (!realtime) return false;
    if (!heldItemId && (hoverLook || document.pointerLockElement === container) && canPlay()) {
      play();
      return true;
    }
    if (!held) return false;
    const definition = portableDefinition(held);
    if (definition?.consumable) { heldAction("CONSUME"); return true; }
    if (definition?.camera) { heldAction("CAPTURE"); return true; }
    return false;
  }
  function onLockedMouseDown(event) {
    // Pointer lock retargets mouse input to the container, bypassing the canvas listener.
    if (!selectingWithMouse && document.pointerLockElement === container && event.target === container) activatePrimary(event);
  }
  function visibility() {
    if (document.hidden) suspendWalk();
    else resumeWalkLook();
  }
  function unlockFootsteps() {
    if (acceptsInput() && getRoomLayout(getRoom()).christmasScenery) footsteps.unlock();
  }
  hud?.addEventListener("touchstart", preventPlaySelection, { capture: true, passive: false });
  hud?.addEventListener("selectstart", preventPlaySelection, true);
  hud?.addEventListener("pointerdown", onHudDown, true);
  hud?.addEventListener("pointermove", onHudMove, true);
  hud?.addEventListener("pointerup", onHudEnd, true);
  hud?.addEventListener("pointercancel", onHudEnd, true);
  hud?.addEventListener("click", onHudClick, true);
  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("keyup", onKeyUp);
  container.addEventListener("blur", onCanvasBlur);
  container.addEventListener("mousedown", onLockedMouseDown);
  window.addEventListener("blur", suspendWalk);
  window.addEventListener("focus", resumeWalkLook);
  document.addEventListener("keydown", onPlayHudKeyDown);
  document.addEventListener("keyup", onKeyUp);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("pointerlockchange", handlePointerLockChange);
  document.addEventListener("pointerlockerror", handlePointerLockError);
  document.addEventListener("mousemove", onMouseLook);
  document.addEventListener("visibilitychange", visibility);
  for (const type of ["keydown", "pointerdown", "click"]) document.addEventListener(type, unlockFootsteps, true);
  onPointerLockChange?.(container.requestPointerLock ? "free" : "drag");

  return {
    camera, active, cameraCutaway,
    setEffectsMuted: footsteps.setMuted,
    interactionPosition: () => playMode && acceptsInput() && !seated ? position : undefined,
    screenWidgetPosition: () => playMode && active() ? position : undefined,
    followFirework(getTarget) {
      if (view === "firstPerson" && acceptsInput() && !reduceMotion?.matches) {
        fireworkLook = { getTarget, originalYaw: yaw, originalPitch: pitch, expiresAt: performance.now() + 5500 };
      }
    },
    updateFireworkLook(time) {
      if (!fireworkLook) return;
      if (view !== "firstPerson" || !acceptsInput() || reduceMotion?.matches) {
        fireworkLook = undefined;
        return;
      }
      const target = fireworkLook.getTarget();
      if (target) {
        const elapsed = time - (fireworkLook.lastFrame ?? time - 16);
        fireworkLook.lastFrame = time;
        const blend = 1 - Math.exp(-.024 * Math.max(0, Math.min(80, elapsed)));
        const dx = target.x - camera.position.x;
        const dz = target.z - camera.position.z;
        const deltaYaw = Math.atan2(dx, -dz) - yaw;
        const targetPitch = Math.atan2(target.y - camera.position.y, Math.hypot(dx, dz));
        yaw += Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw)) * blend;
        pitch += (THREE.MathUtils.clamp(targetPitch, minimumPitch(), maxLookUpPitch) - pitch) * blend;
      } else if (fireworkLook.lastFrame === undefined) {
        if (time >= fireworkLook.expiresAt) fireworkLook = undefined;
        return;
      } else {
        const start = fireworkLook.returnFrom ??= { time, yaw, pitch };
        const progress = THREE.MathUtils.smoothstep(time - start.time, 0, FIREWORK_LOOK_RETURN_MS);
        yaw = THREE.MathUtils.lerp(start.yaw, fireworkLook.originalYaw, progress);
        pitch = THREE.MathUtils.lerp(start.pitch, fireworkLook.originalPitch, progress);
        if (progress === 1) fireworkLook = undefined;
      }
      aimFirstPerson();
      camera.updateMatrixWorld();
    },
    setSnowPose(value) {
      if (value === snowPose || disposed) return;
      snowPose = value;
      if (active() && avatar?.visible) drawLocalAvatar();
    },
    isMoving: hasMotion,
    setSpeech(message, makeSprite) {
      if (message?.content === selfSpeech?.content && message?.memberName === selfSpeech?.memberName) return;
      for (const child of [...speechAnchor.children]) disposeObject(child);
      selfSpeech = message;
      if (message) {
        speechAnchor.add(makeSprite(message));
        syncCamera();
      }
    },
    setRealtime(value) {
      if (realtime?.store !== value?.store) {
        waitingForSeat = false;
        waitForStickRelease = false;
        clearPracticeActions();
        playAction = "PUNCH";
        clearPlayRecovery();
        unsubscribePlay?.();
        unsubscribePlay = value?.store.subscribePlay?.(event => {
          if (event.actorId !== value.store.getState().selfId) return;
          // Start recovery with the visible swing, even when its broadcast arrives late.
          const duration = PLAY_ACTION_DURATION_MS[event.kind === "SNOWBALL_THROW" ? "THROW_SNOWBALL" : event.kind];
          if (duration) {
            startPlayRecovery(duration);
            publishInteraction();
          }
        });
      }
      if (realtime !== value) movementPath.length = 0;
      if (realtime !== value) { consumption = null; consuming = false; previousState = undefined; }
      if (realtime && !value) { stand(); setHeld(null); heldItemId = null; serverEmote = null; sharedPose = "relaxed"; appliedEpoch = null; }
      if (realtime !== value) sharedAppearance = undefined;
      realtime = value;
    },
    applyRealtimeState(state) {
      const actor = state.participants.find((entry) => entry.memberId === state.selfId);
      if (!actor || !realtime) return;
      applyingServer = true;
      const nextConsumption = detectHeldConsumption(previousState, state, actor.memberId);
      if (state.type === "ROOM_SNAPSHOT" || previousState?.layoutRevision !== state.layoutRevision ||
        previousState?.roomEpoch !== state.roomEpoch) consumption = null;
      if (nextConsumption) consumption = nextConsumption;
      if (consumption && actor.heldItemId !== consumption.item.id && !(consumption.lastBite && !actor.heldItemId)) consumption = null;
      consuming = consumptionFrame(consumption, realtime.store.serverNow(), reduceMotion?.matches).active;
      if (actor.seat || (state.type === "ROOM_SNAPSHOT" && state !== previousState &&
        (!actionPending || state.connectionGeneration !== previousState?.connectionGeneration))) waitingForSeat = false;
      previousState = state;
      const seatChanged = actor.seat?.assetId !== seated?.assetId || actor.seat?.slot !== seated?.slot;
      const reset = state.type === "ROOM_SNAPSHOT" || appliedEpoch !== state.roomEpoch || appliedRevision !== state.layoutRevision || seatChanged;
      const returnedFromSnowball = state.type === "ROOM_SNAPSHOT" && state.snowballReturn &&
        state !== handledSnowballReturn && active() && playMode;
      if (returnedFromSnowball) {
        handledSnowballReturn = state;
        stop();
        menu = null;
        pitch = 0;
      }
      // Movement frames can trail our unacknowledged input. Corrections arrive as snapshots.
      if (reset) {
        movementPath.length = 0;
        distanceSinceFootstep = 0;
        approaching = null;
        walkStep = undefined;
        const room = getRoom();
        seated = actor.seat;
        position = { ...actor.position };
        resetTravelPose();
        const fit = seated ? fitSeatedAvatar(room, seated) : null;
        yaw = fit?.viewYaw ?? actor.yaw;
        if (seatChanged && fit?.pitch !== undefined) pitch = fit.pitch;
        const floor = walkFloorHeight(position, room);
        jumpHeight = actor.locomotion === "jumping" && !seated ? Math.max(0, position.y - floor) : 0;
        position.y = floor;
        jumpVelocity = 0;
      }
      appliedRevision = state.layoutRevision; appliedEpoch = state.roomEpoch;
      heldItemId = actor.heldItemId;
      const sharedItem = state.items.find((item) => item.id === heldItemId);
      setHeld(sharedItem?.kind ?? null);
      if (prop && sharedItem) {
        prop.userData.remaining = sharedItem.remaining;
        const liquid = prop.getObjectByName("cup-liquid");
        if (liquid) liquid.position.y = 0.04 + sharedItem.remaining * 0.112;
      }
      sharedPose = actor.pose;
      if (reset) cupLiftAmount(cupLift, Boolean(seated && sharedPose === "drinking" && isCup(held)), performance.now(), true);
      serverEmote = actor.emote;
      avatarColor = actor.avatarColor;
      sharedAppearance = actor.avatarAppearance;
      if (menu) menu = { target: menu.target, choices: sharedInteractionTarget(menu.target, state)?.choices ?? [] };
      syncCamera();
      if (returnedFromSnowball) showFeedback("눈덩이에 맞아 아지트 입구로 돌아왔어요", "snowball-return");
      else publishInteraction();
      applyingServer = false;
      if (needsAnimation() && !frame) frame = requestAnimationFrame(tick);
    },
    requestVisitPointerLock() {
      if (view === "front" && controlsEnabled) {
        lockPointer({ forVisit: true });
      }
    },
    refreshInteractions() {
      if (menu) {
        const target = getInteractionTargets?.().find((entry) => entry.id === menu.target.id);
        const updated = realtime && target ? sharedInteractionTarget(target, realtime.store.getState()) : target;
        menu = updated?.choices?.length ? { target: updated, choices: updated.choices } : null;
      }
      syncCamera();
      publishInteraction();
    },
    setPlayerAppearance(value) {
      playerAppearance = readAvatarAppearance(value);
      if (active()) syncCamera();
    },
    setInputBlocked(blocked) {
      if (inputBlocked === blocked) return;
      inputBlocked = blocked;
      if (blocked) {
        pauseWalk();
        if (menu) { closeInteraction(); return; }
      }
      if (active()) syncCamera();
    },
    update(nextView, color, interactive = true, { preservePose = false, playing = false, allowFlightLook = false } = {}) {
      const wasActive = active();
      const enteringFromWeb = view === "front" && WALK_VIEWS.has(nextView);
      const keepPose = preservePose && nextView !== "front" && hasWalkPose;
      if (nextView !== view || !interactive) {
        // The visit click authorizes the lock before the camera flight disables controls.
        if (lockingForVisit && (nextView === "front" || nextView === "firstPerson")) stop();
        else pauseWalk();
      }
      if (!WALK_VIEWS.has(nextView) || !playing) clearPracticeActions();
      if (nextView === "firstPerson" && interactive) lockingForVisit = false;
      if (enteringFromWeb) visiting = true;
      else if (!WALK_VIEWS.has(nextView) && !keepPose) visiting = false;
      controlsEnabled = interactive;
      lookDuringFlight = allowFlightLook;
      if (!playing) playAction = "PUNCH";
      if (playing && WALK_VIEWS.has(nextView) && (!wasActive || !playMode) && !wantsPointerLock && !hoverLook) {
        selectingWithMouse = true;
      }
      const resetPitch = winterVisit() && playing && wasActive && WALK_VIEWS.has(nextView) && nextView !== view;
      playMode = playing;
      view = nextView;
      if (resetPitch) pitch = 0;
      const room = getRoom();
      const template = `${room.template}:${geometryVersion(room)}`;
      const hasChristmasScenery = Boolean(getRoomLayout(room).christmasScenery);
      maxLookUpPitch = winterVisit() ? WINTER_VISIT.pitchMax : hasChristmasScenery && view === "firstPerson" ? 1.48 : 1.1;
      pitch = THREE.MathUtils.clamp(pitch, minimumPitch(), maxLookUpPitch);
      camera.far = hasChristmasScenery ? 480 : 120;
      updateWalkProjection();
      if (!active() || !interactive || room.items !== furniture || enteringFromWeb) {
        const hadInteraction = menu || nearby || feedback || held;
        if (enteringFromWeb || (!keepPose && (!active() || room.items !== furniture))) { stand(); setHeld(null); }
        else if (seated && !room.items.some((item) => item.id === seated.assetId)) stand();
        if (hadInteraction) {
          menu = null;
          nearby = null;
          feedback = "";
          window.clearTimeout(feedbackTimer);
          publishInteraction();
        }
        if (room.items !== furniture && approaching) stop();
      }
      furniture = room.items;
      if (enteringFromWeb || (lastTemplate !== template && !keepPose)) {
        spawn();
        lastZone = undefined;
      }
      lastTemplate = template;
      avatarColor = color;
      if (!active()) {
        selectingWithMouse = false;
        hasWalkPose = keepPose;
        if (avatar) avatar.visible = false;
        placeAvatarVideo(null);
        if (prop) prop.visible = false;
        updateSeatMarkers();
        return;
      }
      if (!isWalkablePosition(position, room)) { stand(); spawn(); }
      hasWalkPose = true;
      if (!wasActive) lastZone = undefined;
      syncCamera();
      if (!wasActive || enteringFromWeb) publishInteraction();
    },
    resize(width, height) { camera.aspect = width / height; updateWalkProjection(); if (active()) syncCamera(); },
    setStick(forward, sideways, running = false) {
      if (forward || sideways) {
        if (waitingForSeat || waitForStickRelease) { waitForStickRelease = true; return; }
        if (!acceptsInput() || menu || approaching) return;
        fireworkLook = undefined;
        stick = { forward, sideways, running };
      } else {
        waitForStickRelease = false;
        if (!stick) return;
        stick = null;
        syncCamera();
      }
      scheduleMovementFrame();
    },
    chooseInteraction,
    command(action) {
      if (!acceptsInput()) return;
      if (action?.type === "selectPlayAction") {
        if (action.value === "PUNCH" || action.value === "THROW_SNOWBALL") selectPlayAction(action.value);
        return;
      }
      if (action === "play") { play(); return; }
      if (action === "toggleSnowball") {
        selectPlayAction(playAction === "THROW_SNOWBALL" ? "PUNCH" : "THROW_SNOWBALL");
        return;
      }
      if (action === "resumeMouseLook") {
        if (!(playMode && selectingWithMouse) && !hoverLook && document.pointerLockElement !== container && !menu && !approaching &&
          !window.matchMedia?.("(pointer: coarse)")?.matches) {
          resumeLookOnFocus = true;
          resumeWalkLook();
        }
        return;
      }
      if (action === "interact") { interact(); return; }
      if (action?.type === "startSeatScreenShare" || action?.type === "stopSeatScreenShare") { activateSeatScreen(action); return; }
      if (action === "screenShareSettings") { openScreenShareSettings(); return; }
      if (action === "putAway") { putAway(); return; }
      if (action === "throw") { heldAction("THROW"); return; }
      if (action === "consume") { heldAction("CONSUME"); return; }
      if (action === "capture") { heldAction("CAPTURE"); return; }
      if (action === "greet") { greet(); return; }
      if (action === "cancelInteraction") { closeInteraction(); return; }
      if (menu || approaching) return;
      if (action === "lockPointer") { lockPointer({ explicit: true }); return; }
      if (action === "jump") { jump(); return; }
      fireworkLook = undefined;
      const steps = { forward: [1, 0], backward: [-1, 0], left: [0, -1], right: [0, 1] };
      if (steps[action]) {
        if (waitingForSeat) return;
        if (realtime && !seated) {
          walkStep = { direction: steps[action], remaining: 0.8 };
          if (!frame) frame = requestAnimationFrame(tick);
          return;
        }
        const previous = position;
        const wasAirborne = jumpHeight > 0 || jumpVelocity !== 0;
        move(...steps[action], 0.8);
        const distance = Math.hypot(position.x - previous.x, position.z - previous.z);
        if (distance > 0) {
          updateFootsteps(distance, wasAirborne);
          stepUntil = performance.now() + 280;
          if (!frame) frame = requestAnimationFrame(tick);
        }
      }
      if (action === "turnLeft") yaw -= Math.PI / 9;
      if (action === "turnRight") yaw += Math.PI / 9;
      if (action === "lookUp") pitch = Math.min(maxLookUpPitch, pitch + 0.18);
      if (action === "lookDown") pitch = Math.max(minimumPitch(), pitch - 0.18);
      if (action === "reset") { stop(); stand(); spawn(); }
      syncCamera(action !== "reset");
    },
    onDown(event) {
      if (!active()) return false;
      const touch = event.pointerType === "touch";
      if (pointer) {
        if (touch && pointer.touch && event.pointerId !== pointer.id && acceptsInput()) {
          queueTouch(event, event.currentTarget);
        }
        return true;
      }
      if (!touch && dragLook() && event.button !== 0) return true;
      const target = event.button === 0 && !pointerLocked && !menu ? interactionAtPointer(event) : null;
      if (!target?.aimedSeat && !dragLook() && target?.christmasKind !== "letter" && !selectingWithMouse && activatePrimary(event)) return true;
      if (target?.aimedSeat) event.currentTarget.setAttribute?.("data-ph-capture-attribute-action", "space_seat_sit");
      if (!acceptsInput() || menu || approaching || pointerLocked) return true;
      container.focus({ preventScroll: true });
      const mouse = event.pointerType === "mouse";
      const dragClick = dragLook() && mouse && event.button === 0;
      const resumeLook = playMode && mouse && !target && !hoverLook &&
        (!dragLook() || (view === "thirdPerson" && dragClick));
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, targetId: target?.id, slot: target?.aimedSeat?.slot, resumeLook, touch, dragClick,
        touchAt: touch && event.button === 0 ? performance.now() : undefined };
      event.currentTarget.setPointerCapture(event.pointerId);
      if (mouse && !target && !dragLook()) {
        // The click that restores mouse look must not become a second mousedown on the lock owner.
        event.preventDefault?.();
        if (!resumeLook) lockPointer();
      }
      return true;
    },
    onMove(event) {
      if (!active()) return false;
      const waiting = waitingTouches.get(event.pointerId);
      if (waiting) {
        // Use the last position, so lifting the other finger cannot jump the camera.
        waiting.x = event.clientX;
        waiting.y = event.clientY;
        return true;
      }
      if (acceptsInput() && !pointerLocked && pointer?.id === event.pointerId) {
        const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
        const slop = pointer.touchAt !== undefined ? TAP_SLOP : (pointer.targetId || pointer.resumeLook || pointer.dragClick) ? 5 : 0;
        if (slop && Math.hypot(dx, dy) < slop) return true;
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, touch: pointer.touch };
        hoverViewport = null;
        const { x, y } = clubhouseDrag(container, dx, dy);
        if (dragLook() || !playMode || event.pointerType !== "mouse" || hoverLook) look(x, y);
        else if (updateInteractionTarget()) render();
      } else if (acceptsInput() && !pointer && !pointerLocked && !hoverLook && event.pointerType === "mouse") {
        hoverViewport = readPointer(event, hoverNdc);
        if (updateInteractionTarget()) render();
      }
      return true;
    },
    onLeave(event) {
      // Moving onto the action for a hovered seat must not retarget the nearest seat.
      if (!hoverViewport || event?.relatedTarget?.closest?.(".space-studio__interaction-prompt")) return;
      hoverViewport = null;
      if (active() && updateInteractionTarget()) render();
    },
    onUp(event) {
      if (!active()) return false;
      const pressed = pointer?.id === event.pointerId ? pointer : null;
      if (pressed) {
        pointer = waitingTouches.values().next().value;
        if (pointer) waitingTouches.delete(pointer.id);
      } else {
        waitingTouches.delete(event.pointerId);
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      if (!pressed || event.type !== "pointerup" || !acceptsInput()) return true;
      if (pressed.touchAt !== undefined && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= TAP_SLOP) return true;
      if (pressed.touchAt !== undefined) {
        // A captured canvas touch can end on the HUD after the viewport moves.
        const hit = document.elementFromPoint?.(event.clientX, event.clientY);
        if (hit && hit !== event.currentTarget) return true;
      }
      if (pressed.resumeLook) {
        if (pressed.dragClick && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= 5) return true;
        lockPointer({ explicit: true });
      } else if (pressed.targetId) {
        const target = interactionAtPointer(event);
        if (target?.id === pressed.targetId && target.aimedSeat?.slot === pressed.slot) interact(target);
      } else if (pressed.dragClick && playMode) {
        if (!activatePrimary(event)) play();
      } else if (pressed.touchAt !== undefined && playMode && !hoverLook && performance.now() - pressed.touchAt <= TAP_DURATION_MS) {
        play();
      }
      return true;
    },
    dispose() {
      disposed = true;
      unsubscribePlay?.();
      clearPlayRecovery();
      consumption = null;
      consuming = false;
      window.clearTimeout(feedbackTimer);
      pauseWalk();
      setHeld(null);
      hud?.removeEventListener("touchstart", preventPlaySelection, true);
      hud?.removeEventListener("selectstart", preventPlaySelection, true);
      hud?.removeEventListener("pointerdown", onHudDown, true);
      hud?.removeEventListener("pointermove", onHudMove, true);
      hud?.removeEventListener("pointerup", onHudEnd, true);
      hud?.removeEventListener("pointercancel", onHudEnd, true);
      hud?.removeEventListener("click", onHudClick, true);
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("keyup", onKeyUp);
      container.removeEventListener("blur", onCanvasBlur);
      container.removeEventListener("mousedown", onLockedMouseDown);
      window.removeEventListener("blur", suspendWalk);
      window.removeEventListener("focus", resumeWalkLook);
      document.removeEventListener("keydown", onPlayHudKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      document.removeEventListener("pointerlockerror", handlePointerLockError);
      document.removeEventListener("mousemove", onMouseLook);
      document.removeEventListener("visibilitychange", visibility);
      for (const type of ["keydown", "pointerdown", "click"]) document.removeEventListener(type, unlockFootsteps, true);
      footsteps.dispose();
      disposeObject(speechAnchor);
      disposeAvatar();
      seatMarker?.dispose();
    }
  };
}
