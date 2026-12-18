import { clubhouseViewport } from "./clubhouseViewport.js";
import { createStartrackFloorSteps } from "./startrackFloor/scene";
import { createWallOcclusion } from "./wallOcclusion";
import { CHRISTMAS_TEMPLATE } from "../../features/group-space/christmasPlacement";
import { createChristmasYard } from "./christmas/christmasYard";
import { createRoomRendering } from "./roomRendering";
import { highlightRadius, indexProximityHighlights, selectProximityHighlight } from "./proximityHighlights.js";
import { createRoomFrameQuality, TOUCH_RENDER_PIXELS } from "./roomFrameQuality";
import { createProjectorSurface, projectorFrame } from "./projectorSurface.js";
import { createYoutubeScreenCutout, createYoutubeScreenProjection } from "./youtubeScreenProjection.js";
import { createAvatarVideos } from "./avatarVideoSurface.js";
import { createDetailAsset } from "./detailAssets.js";
import { applyAssetAppearance } from "./assetAppearance";
import { assetScale, transformAttachedItems } from "./assetCustomization";
import { setSurfaceColor } from "./woodSurfaceMaps";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { capabilitiesFor, furnitureType } from "../../features/group-space/furnitureCatalog.js";
import { assetType, ACCENT_COLORS, CATALOG, placedItemElevation, DEFAULT_ATMOSPHERE, THEMES, canPlace, footprint, isFixedMapItem, snapPosition } from "./roomState";
import { climbingPanelBacking, createFurniture, createMascot, createRoomShell, disposeObject } from "./roomModels";
import { createRoomDetail } from "./roomDetail";
import { batchRoomDetails } from "./roomStaticParts";
import { createVisitBatches } from "./roomVisitBatches";
import { createRoomLighting } from "./roomLighting";
import { createRoomSceneLights } from "./roomSceneLights";
import { createRoomCeilingLighting } from "./roomCeilingLighting";
import { advanceClubhouseSign, updateClubhouseSign } from "./clubhouseExterior";
import { applyBakedFurnitureOcclusion, applyBakedWallOcclusion } from "./roomBakedOcclusion";
import { createRemotePlayers } from "./roomRemotePlayers.js";
import { placeSpeechAboveHead, speechSprite } from "./roomSpeech.js";
import { fitSeatedAvatar, seatedAvatarPlacement } from "./seatedAvatar.js";
import { createWalkthrough } from "./roomWalkthrough";
import { geometryVersion, getRoomLayout, itemElevation, roomArchitectureStyle, roomSpawn, ROOM_BLUEPRINT, hasStartrackStageScreen } from "./roomLayout";
import { getDioramaBounds } from "./islandLayout";
import { createIslandHorizon } from "./islandHorizon";
import { createRoomSkyBackdrop, frameRoomBackdrop } from "./roomSkyBackdrop";
import { createRoomSkyOrb } from "./roomSkyOrb";
import { frameRoomPreviewTour } from "./roomPreviewTour.js";
import { frameChristmasEditorCamera, frameGrandstandCamera, frameRoomCamera, frameRoomCameraFlight, frameRoomFrontCamera, setRoomFrontLens } from "./roomCamera";
import { STARTRACK_CREW_BENCH } from "./startrackCrewExhibit";
import { createRoomCameraControls } from "./roomCameraControls";
import { DEFAULT_ROOM_ZOOM } from "./roomCameraZoom";
import { isWalkablePosition } from "./roomNavigation";
import { createRoomGreeters } from "./roomGreeters";
import { commonFunctionForItem } from "./commonFunctionAssets";
import { ROOM_LIGHT_SWITCH_ID, STARTRACK_STAGE_SCREEN } from "./clubhouseInteractions";
import { GARDEN_CHOICES, itemInteraction, lightInteraction, wallBlocks } from "./walkInteractions";
import { pickRoomItem } from "./roomPicking";
import { exhibitMessage, exhibitRecords, memoryForExhibit } from "./activityExhibit";

const PREVIEW_MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"]);
const PREVIEW_MOVE_SPEED = 8;
const PREVIEW_LIFT_SPEED = 4;
const STILL_FRAME_DELAY_MS = 250;

function surfaceColors(room) {
  const theme = THEMES.find((entry) => entry.id === room.theme) || THEMES[0];
  return {
    floor: room.atmosphere?.floorColor || theme.floor,
    wall: room.atmosphere?.wallColor || theme.wall
  };
}

function labelTexture(text, background = "#f5ddb0", color = "#604431") {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color;
  context.font = '600 80px "Noto Sans KR", sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 512, 64, 940);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function furnitureContactShadow(kind) {
  const type = furnitureType(kind);
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    const offset = (y * size + x) * 4;
    pixels.set([255, 255, 255, Math.round(Math.max(0, 1 - radius) ** 1.4 * 255)], offset);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.needsUpdate = true;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(type.width * 1.3, type.depth * 1.3),
    new THREE.MeshBasicMaterial({ map, color: "#382b28", transparent: true, opacity: 0.38, depthWrite: false }));
  shadow.name = "furniture-contact-shadow";
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.014;
  return shadow;
}

function commonFunctionMarker(asset, height) {
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: labelTexture(`${asset.symbol}  ${asset.shortLabel}`, "#fff9ed", asset.color),
    depthWrite: false
  }));
  marker.name = "common-function-label";
  marker.scale.set(2.8, 0.38, 1);
  marker.position.y = height + 0.35;
  return marker;
}


export function createRoomScene(container, callbacks) {
  const compact = window.matchMedia?.("(pointer: coarse) and (hover: none)")?.matches ?? false;
  // A switchable studio needs its own depth buffer and edge coverage for direct draws.
  const direct = callbacks.postProcessing !== undefined;
  const renderer = new THREE.WebGLRenderer({ antialias: direct && !compact, depth: direct, alpha: true, powerPreference: "default" });
  const gl = renderer.getContext?.();
  const maxBufferSize = Math.min(renderer.capabilities?.maxTextureSize ?? Infinity,
    gl?.getParameter(gl.MAX_RENDERBUFFER_SIZE) ?? Infinity);
  const frameQuality = createRoomFrameQuality();
  let nativePixelRatio;
  let renderDisplayRatio;
  let pixelRatio;
  let frameProbe = 0;
  let refreshProbe = 0;
  let pixelRatioMedia;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.touchAction = "none";
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  let startrackReflections;
  const camera = new THREE.OrthographicCamera(-10, 10, 7, -7, 0.1, 100);
  const christmasEditorCamera = new THREE.PerspectiveCamera(45, 1, 0.1);
  const flightCamera = camera.clone();
  const previewCamera = new THREE.PerspectiveCamera(40, 1, 0.08, 160);
  const previewBlendCamera = previewCamera.clone();
  const grandstandCamera = previewCamera.clone();
  const previewLook = new THREE.Euler(0, 0, 0, "YXZ");
  const previewForward = new THREE.Vector3();
  const previewRight = new THREE.Vector3();
  const horizon = createIslandHorizon();
  const sky = createRoomSkyBackdrop();
  const skyOrb = createRoomSkyOrb();
  const backdrop = new THREE.Scene();
  backdrop.add(sky.mesh, horizon.group, skyOrb.orb);
  const horizonCamera = new THREE.PerspectiveCamera(44, 1, 16, 1200);
  const rendering = createRoomRendering(renderer, scene, camera, backdrop, horizonCamera,
    { compact, postProcessing: callbacks.postProcessing });
  const sceneLights = createRoomSceneLights(scene);
  const updateLighting = createRoomLighting(scene, sceneLights.lightGrid);
  const outdoorLightSource = scene.getObjectByName("room-sun-moonlight");
  const objectLayer = new THREE.Group();
  scene.add(objectLayer);
  const speechLayer = new THREE.Group();
  speechLayer.name = "recent-chat-speakers";
  scene.add(speechLayer);
  let speechMessages = [];
  let greetingMembers = [];
  let greetingLayer;
  let indicator, outline;

  const objects = new Map();
  const crewBenches = [];
  // At most one row refresh per frame across the room. RGBA16F plus depth
  // occupies up to 12 MiB for all benches combined.
  const crewViews = { scene, renderer, remainingPixels: 1024 * 1024, lighting: 0, captured: false, outside: [], partial: [] };
  const crewProjection = new THREE.Matrix4();
  const displays = new Map();
  const youtubeProjection = createYoutubeScreenProjection();
  let youtubeDisplay, youtubeCutout, capturingPhoto;
  const youtubeCenter = new THREE.Vector3();

  function showYoutubeScreen(projection) {
    const display = youtubeDisplay;
    if (!display) return;
    const visibility = projection ? (projection.mostlyVisible ? "mostly" : "partial") : "hidden";
    youtubeCutout.visible = Boolean(projection) && !capturingPhoto;
    if (projection) {
      const transform = `matrix3d(${projection.matrix.elements.join(",")})`;
      if (display.node.style.transform !== transform) display.node.style.transform = transform;
      youtubeCutout.matrix.copy(projection.surface);
      youtubeCutout.matrixWorldNeedsUpdate = true;
    }
    if (display.visibility !== visibility) {
      display.visibility = visibility;
      display.node.toggleAttribute("data-projected", Boolean(projection));
      display.onVisibility(visibility);
    }
  }

  function showYoutubeWidget(nearby) {
    if (!youtubeDisplay || youtubeDisplay.nearby === nearby) return;
    youtubeDisplay.nearby = nearby;
    youtubeDisplay.onNearby(nearby);
  }

  function setYoutubeScreen(assetId, node, onVisibility, onNearby) {
    showYoutubeScreen(null);
    showYoutubeWidget(false);
    youtubeDisplay = node ? { assetId, node, onVisibility, onNearby, visibility: "hidden", nearby: false } : undefined;
    if (!youtubeDisplay) return;
    if (!youtubeCutout) {
      youtubeCutout = createYoutubeScreenCutout();
      scene.add(youtubeCutout);
    }
    render();
  }

  function updateYoutubeScreen(camera, options) {
    if (!youtubeDisplay) return;
    if (!options.walking || options.flying || !canvasOnScreen || document.hidden || !shell) {
      showYoutubeScreen(null);
      showYoutubeWidget(false);
      return;
    }
    const { assetId } = youtubeDisplay;
    const owner = assetId === STARTRACK_STAGE_SCREEN.id && hasStartrackStageScreen(room) ? shell : objects.get(assetId);
    const screen = owner?.getObjectByName("presentation-screen");
    const visitor = walkthrough.screenWidgetPosition();
    let nearby = false;
    if (screen && visitor) {
      const frame = projectorFrame(screen);
      screen.localToWorld(youtubeCenter.set(0, frame.y, frame.z));
      const limit = youtubeDisplay.nearby ? 9 : 8;
      nearby = Math.abs(visitor.y - youtubeCenter.y) < 3.5 &&
        Math.hypot(visitor.x - youtubeCenter.x, visitor.z - youtubeCenter.z) <= limit;
    }
    showYoutubeWidget(nearby);
    showYoutubeScreen(screen && youtubeProjection.project(screen, camera, renderWidth, renderHeight, updateOcclusion(camera)));
  }
  const avatarVideos = createAvatarVideos(render);

  function setNearbyVideos(videos) {
    avatarVideos.set(videos);
    remotePlayers.refresh();
    walkthrough.refreshInteractions();
  }

  function removeLaptop(display) {
    if (!display.laptop) return;
    disposeObject(display.laptop);
    display.laptop = null;
    renderer.shadowMap.needsUpdate = true;
  }

  function positionScreen(display) {
    const { assetId, seatSlot, video } = display.projection;
    const furniture = objects.get(assetId);
    const seatShare = Number.isInteger(seatSlot);
    const floorSeat = seatShare && room?.items.some(item => item.id === assetId && item.kind === "startrackFloorSeat");
    const seat = seatShare && (furniture || floorSeat) && fitSeatedAvatar(room, { assetId, slot: seatSlot });
    if (seat) {
      if (!display.laptop) {
        display.laptop = createDetailAsset("propLaptop", { liveScreen: true });
        scene.add(display.laptop);
        renderer.shadowMap.needsUpdate = true;
      }
      const { position, yaw, scale } = seat;
      const laptop = display.laptop;
      laptop.scale.setScalar(scale);
      laptop.rotation.y = -yaw;
      laptop.position.set(position.x, position.y + 0.51 * scale, position.z);
      laptop.translateZ(-0.40 * scale);
      laptop.visible = furniture?.visible ?? true;
      display.surface.set(laptop, video);
    } else {
      const screen = assetId === STARTRACK_STAGE_SCREEN.id && hasStartrackStageScreen(room) ? shell : furniture;
      display.surface.set(seatShare ? null : screen, video);
      removeLaptop(display);
    }
  }

  function detachFurnitureScreen(assetId) {
    for (const { projection, surface } of displays.values()) {
      if (projection.assetId === assetId && projection.seatSlot == null) surface.detach();
    }
  }

  function setScreenProjection(projections = []) {
    const shares = projections ?? [];
    const activeIds = new Set(shares.map(share => share.shareId));
    for (const [shareId, display] of displays) {
      if (!activeIds.has(shareId)) {
        display.surface.detach();
        removeLaptop(display);
        displays.delete(shareId);
      }
    }
    for (const share of shares) {
      const display = displays.get(share.shareId) ?? { surface: createProjectorSurface(render) };
      display.projection = share;
      displays.set(share.shareId, display);
      positionScreen(display);
    }
    render();
  }
  const itemElevations = new Map();
  let shell;
  let christmasYard, wallOcclusion, visitBatches;
  function clearVisitBatches() {
    visitBatches?.dispose();
    visitBatches = undefined;
  }
  const roomDetail = createRoomDetail();
  scene.userData.roomDetail = roomDetail;

  function updateOcclusion(camera) {
    wallOcclusion ??= createWallOcclusion(shell, objectLayer, christmasWorld?.group, identityLayer, mascotLayer, greetingLayer);
    wallOcclusion.update(camera);
    return wallOcclusion;
  }

  // The renderer has updated both camera and yard transforms before building the draw list.
  scene.onBeforeRender = (_renderer, _scene, camera, target) => {
    const walking = camera === walkthrough.camera && Boolean(shell);
    if (walking) {
      if (!crewViews.occlusion) updateOcclusion(camera);
      // Occluded scenery can still cast visible shadows.
      if (!renderer.shadowMap.needsUpdate) {
        wallOcclusion.hideParts(camera, target);
        remotePlayers.cullProps(wallOcclusion);
        if (callbacks.isPlayMode?.()) {
          visitBatches ??= createVisitBatches(scene, shell, objectLayer, mascotLayer, identityLayer);
        }
      }
    }
    if (!renderer.shadowMap.needsUpdate) roomDetail.apply(camera, renderer.domElement.height, walking ? wallOcclusion : undefined);
    if (walking && !renderer.shadowMap.needsUpdate && callbacks.isPlayMode?.()) visitBatches?.show(camera);
    christmasWorld?.updateSnowmen?.(walking ? camera : undefined, renderer.shadowMap.needsUpdate ? undefined : target);
    christmasYard?.userData.updateForest?.(camera, renderer.domElement.height, walking ? wallOcclusion : undefined);
  };
  scene.onAfterRender = () => {
    visitBatches?.restore();
    roomDetail.restore();
    wallOcclusion?.restore();
  };
  let signs = [];
  let islandGround;
  let christmasWorld;
  let christmasEvent;
  let christmasConfigurationKey;
  let christmasGeneration = 0;
  let christmasTimer;
  let mascotLayer;
  let identityLayer;
  let lastIdentity;
  let activityExhibit;
  let activityExhibitKey;
  let lastTheme;
  let lastAtmosphere;
  let outdoorLight;
  let generalLighting = true;
  let lastSurfaces;
  let lastAvatar;
  let room;
  let selectedId;
  let view = "perspective";
  let focusBuilding = false;
  let floorView = "all";
  let zoom = DEFAULT_ROOM_ZOOM;
  let cameraReset = 0;
  let drag = null;
  let interactionTargets = [];
  let walkMenuOpen = false;
  let nearbyRoomHighlights;
  let portableHighlightsEnabled;
  let realtime = null;
  let unsubscribeRealtime;
  const appliedAssets = new Map();
  const appliedAssetObjects = new Map();
  const remotePlayers = createRemotePlayers(scene, () => renderMoving(), () => room, updateLighting.applyMaterial,
    () => view === "firstPerson" ? walkthrough.camera : null, pose => walkthrough.setSnowPose(pose), avatarVideos.place);
  const gardenChanges = new Set();
  const paintedPetals = new Map();
  let waterDrops;
  let waterTimer;
  let disposed = false;
  let animationFrame = 0;
  let templateFrame = 0;
  let templateSyncFrame = 0;
  let templateSync;
  let queuedTemplateUpdate;
  let templateSwitching = false;
  let signTimer;
  let canvasOnScreen = true;
  const signFrustum = new THREE.Frustum();
  const signProjection = new THREE.Matrix4();
  const signPosition = new THREE.Vector3();
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let settleTimer;
  let motionFramePending = false;
  let sceneChanged = true;
  let lastChange;
  let renderWidth;
  let renderHeight;
  let flight;
  let previewBuilding = Boolean(callbacks.deferInitialPreview);
  let previewFrameDone;
  let previewInputAt = -Infinity;
  let previewRetry;
  const recordPreviewInput = () => { previewInputAt = performance.now(); };
  const previewEvents = ["scroll", "wheel", "touchmove", "pointerdown", "keydown"];
  if (previewBuilding) {
    for (const event of previewEvents) window.addEventListener(event, recordPreviewInput, { passive: true, capture: true });
  }
  function finishInitialPreview() {
    clearTimeout(previewRetry);
    for (const event of previewEvents) window.removeEventListener(event, recordPreviewInput, true);
    previewFrameDone?.();
    previewFrameDone = undefined;
  }
  let preparationGeneration = 0;
  let preparing = false;
  let preparationInvalidated = false;
  let presentedFrontage = false;
  let presentedExterior = false;
  const previewKeys = new Set();
  let lastPreviewMove;
  let previewNavigating = false;
  let previewTourCue;
  let previewDolly;
  let previewWideAngle = 0;
  let studioWideAngle = 0;
  let previewLens;
  const pointer = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const highlightRay = new THREE.Raycaster();
  const center = new THREE.Vector2();
  const highlightAim = { raycaster: highlightRay, isBlocked: (ray, distance) => wallBlocks(room, ray, distance) };
  const hasProximityHighlights = () => christmasWorld || nearbyRoomHighlights || portableHighlightsEnabled;
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const walkthrough = createWalkthrough(scene, container, {
    dragLook: callbacks.dragLook,
    getRoom: () => room,
    getObstacles: () => [shell, objectLayer].filter(Boolean),
    prepareAvatarMaterial: updateLighting.applyMaterial,
    onPosition: callbacks.onWalkPosition,
    onTravel: callbacks.onWalkTravel,
    getInteractionTargets: () => [...interactionTargets, ...remotePlayers.targets()],
    getChristmasLetterAt: (ray) => christmasWorld?.letterAt(ray),
    hasChristmasEvent: () => Boolean(christmasEvent?.configuration),
    onCapture: capturePhoto,
    placeAvatarVideo: (model, head, space) => avatarVideos.place(realtime?.store.getState().selfId, model, head, space),
    onInteractionChange: (interaction) => {
      walkMenuOpen = Boolean(interaction.menu);
      christmasWorld?.setTarget(interaction.target);
      callbacks.onWalkInteraction?.(interaction);
    },
    onPointerLockChange(mode) {
      callbacks.onWalkPointerLock?.(mode);
      if (hasProximityHighlights()) render();
    },
    onInteract: interactWithTarget,
    onInteractionShortcut: callbacks.onWalkShortcut,
    onSeatScreenShare: callbacks.onSelect,
    render: (moving) => moving ? renderMoving() : render()
  });

  const cameraControls = createRoomCameraControls(camera, renderer.domElement, {
    onChange(rotation) {
      if (view === "front" && rotation) {
        previewNavigating = true;
        previewLook.y -= rotation.dx * 0.006;
        previewLook.x = THREE.MathUtils.clamp(previewLook.x - rotation.dy * 0.006, -1.52, 1.52);
        previewCamera.quaternion.setFromEuler(previewLook);
        previewCamera.updateMatrixWorld();
      } else updateCamera(false);
      renderMoving();
    },
    onZoom(nextZoom) { zoom = nextZoom; updateCamera(false); renderMoving(); callbacks.onZoomChange?.(nextZoom); },
    onClick: (id) => { if (view !== "front") callbacks.onSelect(id); }
  });

  function updateSignScroll(camera, time) {
    if (!canvasOnScreen || document.hidden || !signs.some((sign) => sign.userData.signScroll)) return;
    camera.updateMatrixWorld();
    signFrustum.setFromProjectionMatrix(signProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const facingFront = camera.isOrthographicCamera && camera.getWorldDirection(signPosition).z < 0;
    let animated = false;
    for (const sign of signs) {
      if (!sign.userData.signScroll) continue;
      let object = sign;
      while (object?.visible) object = object.parent;
      const front = camera.isOrthographicCamera ? facingFront : camera.position.z > sign.getWorldPosition(signPosition).z;
      if (object || !front || !signFrustum.intersectsObject(sign)) continue;
      advanceClubhouseSign(sign, time);
      animated = true;
    }
    if (animated) signTimer = window.setTimeout(render, 1000 / 24);
  }

  function screenPixelRatio(width, height) {
    const hardwareRatio = Math.min(window.devicePixelRatio || 1, maxBufferSize / Math.max(width, height));
    return compact ? Math.min(hardwareRatio, 2, Math.sqrt(TOUCH_RENDER_PIXELS / (width * height))) : hardwareRatio;
  }

  function resetFrameQuality() {
    if (frameProbe) cancelAnimationFrame(frameProbe);
    frameProbe = 0;
    frameQuality.reset();
  }

  function measureDisplayRefresh() {
    if (compact) return;
    if (refreshProbe) cancelAnimationFrame(refreshProbe);
    let previous;
    let remaining = 9;
    let shortest = Infinity;
    function measure(time) {
      const elapsed = time - previous;
      if (elapsed >= 4 && elapsed <= 45) shortest = Math.min(shortest, elapsed);
      previous = time;
      refreshProbe = --remaining ? requestAnimationFrame(measure) : 0;
      if (!remaining && Number.isFinite(shortest)) frameQuality.setRefreshInterval(shortest);
    }
    refreshProbe = requestAnimationFrame(measure);
  }

  function proximityAim(activeCamera) {
    activeCamera.updateMatrixWorld();
    highlightRay.near = activeCamera.near;
    highlightRay.layers.mask = activeCamera.layers.mask;
    highlightRay.setFromCamera(center, activeCamera);
    return highlightAim;
  }

  function renderFrom(activeCamera, options, time) {
    const adaptive = !compact && options.moving && !options.walking && !options.flying && !options.preview && !document.hidden;
    if (adaptive) {
      // Probe the next display frame so gaps between pointer events do not count as rendering lag.
      if (!frameProbe) frameProbe = requestAnimationFrame((nextTime) => {
        frameProbe = 0;
        if (!document.hidden && nativePixelRatio) {
          frameQuality.sample(nextTime - time, Math.min(1, 0.75 / nativePixelRatio));
        }
      });
    } else resetFrameQuality();
    const nextPixelRatio = nativePixelRatio * frameQuality.scale;
    if (renderWidth && renderHeight && pixelRatio !== nextPixelRatio) {
      pixelRatio = nextPixelRatio;
      renderer.setDrawingBufferSize(renderWidth, renderHeight, pixelRatio);
    }
    christmasWorld?.animate(time, activeCamera, getRoomLayout(room).building);
    crewViews.direct = scene.userData.developerTools?.directAvatars() ?? false;
    crewViews.captured = false;
    crewViews.outside.length = 0;
    crewViews.partial.length = 0;
    // Skip even the offscreen capture of a row fully behind a wall.
    crewViews.occlusion = undefined;
    if (wallOcclusion && crewBenches.length && options.walking && !options.flying && activeCamera === walkthrough.camera &&
      shell && !renderer.shadowMap.needsUpdate) {
      activeCamera.updateMatrixWorld();
      crewViews.occlusion = updateOcclusion(activeCamera);
    }
    for (const bench of crewBenches) {
      bench.userData.updateCrewDetail?.(activeCamera, renderer.domElement.height);
      bench.userData.updateCrewRows?.(activeCamera, options.walking && !options.flying ? crewViews : undefined);
    }
    if (activeCamera === walkthrough.camera) walkthrough.updateFireworkLook(time);
    const position = !options.flying && view === "firstPerson" && !walkMenuOpen &&
      activeCamera === walkthrough.camera && walkthrough.interactionPosition();
    const highlight = position && hasProximityHighlights()
      ? selectProximityHighlight(position, proximityAim(activeCamera), christmasWorld?.nearbyHighlights(position),
        nearbyRoomHighlights?.(position), portableHighlightsEnabled ? remotePlayers.nearbyHighlights(position) : undefined)
      : undefined;
    frameRoomBackdrop(horizonCamera, activeCamera);
    const diagnostics = options.walking && !options.flying && activeCamera === walkthrough.camera
      ? scene.userData.developerTools : undefined;
    const drawCamera = diagnostics?.prepareFrame(activeCamera, horizonCamera, time) ?? activeCamera;
    sky.frame(horizonCamera, presentedFrontage, pixelRatio, reduceMotion?.matches || document.hidden ? undefined : time);
    skyOrb.frame(horizonCamera, sky.mesh.position);
    updateYoutubeScreen(drawCamera, options);
    updateSignScroll(activeCamera, time);
    // Only reuse frames scheduled by ambient animation. All scene changes and
    // controls use render(), including asynchronous asset loads and remote updates.
    const stillRoots = drawCamera === activeCamera && options.walking && christmasWorld && shell && time - lastChange > STILL_FRAME_DELAY_MS &&
      !displays.size && !youtubeCutout?.visible && !christmasWorld.effectsActive() && !document.hidden && canvasOnScreen
      ? [shell, objectLayer] : undefined;
    try {
      avatarVideos.beginFrame();
      // Cull a whole row before Three tests each of its component meshes.
      for (const row of crewViews.outside) row.visible = false;
      // Row captures must see every instance, including offscreen hands.
      if (crewViews.partial.length) {
        crewProjection.multiplyMatrices(activeCamera.projectionMatrix, activeCamera.matrixWorldInverse);
        for (const { mesh, visibility } of crewViews.partial) {
          if (mesh.parent.visible) visibility.apply(crewProjection);
        }
      }
      rendering.render(activeCamera, room?.atmosphere || DEFAULT_ATMOSPHERE,
        { ...options, continuousGlow: Boolean(shell?.userData.startrackLighting), highlight, stillRoots });
    } finally {
      crewViews.occlusion = undefined;
      for (const { visibility } of crewViews.partial) visibility.restore();
      for (const row of crewViews.outside) row.visible = true;
      // A failed WebGL draw can skip the scene's onAfterRender hook.
      scene.onAfterRender();
    }
  }

  function prepareAssets() {
    preparationInvalidated = false;
    if (!rendering.compile) return;
    const generation = ++preparationGeneration;
    clearTemplateSync();
    if (!templateSwitching && callbacks.onTemplateTransition) {
      templateSwitching = true;
      callbacks.onTemplateTransition(true);
    }
    // Preview and walkthrough frames upload assets as they become visible.
    if (compact || view === "front" || walkthrough.active()) {
      preparing = false;
      return;
    }
    preparing = true;
    const activeCamera = activePreviewCamera();
    rendering.compile(activeCamera).then(() => {
      if (disposed || generation !== preparationGeneration) return;
      const { innerWidth, innerHeight } = window;
      const warmupRatio = screenPixelRatio(innerWidth, innerHeight);
      rendering.prepareAssets(activeCamera,
        Math.max(1, Math.floor(innerWidth * warmupRatio)),
        Math.max(1, Math.floor(innerHeight * warmupRatio)));
      preparing = false;
      render();
    }).catch(() => {
      if (!disposed && generation === preparationGeneration) { preparing = false; onContextLost(); }
    });
  }

  function render() {
    sceneChanged = true;
    scheduleFrame();
  }

  function scheduleFrame() {
    if (disposed || animationFrame || templateFrame || preparing || previewBuilding) return;
    if (previewFrameDone && performance.now() - previewInputAt < 120) {
      clearTimeout(previewRetry);
      previewRetry = setTimeout(scheduleFrame, 120);
      return;
    }
    stopAmbientTimers();
    animationFrame = requestAnimationFrame((time) => {
      animationFrame = 0;
      if (disposed || templateFrame || preparing || previewBuilding) return;
      try {
        if (renderWidth && nativePixelRatio !== screenPixelRatio(renderWidth, renderHeight)) resize(false);
        renderFrame(time);
        if (previewFrameDone) finishInitialPreview();
        waitForTemplateFrame();
      } catch (error) {
        if (!templateSwitching) throw error;
        onContextLost();
      }
    });
  }

  function renderFrame(time) {
    if (sceneChanged || flight || previewDolly || motionFramePending || walkthrough.isMoving()) lastChange = time;
    sceneChanged = false;
    const motionRequested = motionFramePending;
    motionFramePending = false;
    if (flight && flight.canvasRect && flight.targetRect) {
      if (flight.startedAt === undefined) {
        flight.startedAt = time;
        updateCamera(false);
      }
      const fraction = Math.min(1, (time - flight.startedAt) / flight.job.duration);
      const progress = fraction * fraction * (3 - 2 * fraction);
      const frontage = fraction < 0.5 ? flight.fromFrontage : view === "front";
      const walking = !frontage && (view === "front" ? flight.fromWalking : walkthrough.active());
      if (frontage !== presentedFrontage) {
        updatePresentation(frontage, walking, false);
        updateRoomLighting();
      }
      if (flight.fromFrontage !== (view === "front") && floorView === "all" && flight.fromFloor === "all") {
        revealIsland(view === "front" ? 1 - progress : progress);
        sceneLights.refresh();
      }
      const destination = walkthrough.active() ? walkthrough.camera : activePreviewCamera();
      const inFlight = flight.fromCamera.isPerspectiveCamera || destination.isPerspectiveCamera ? previewBlendCamera : flightCamera;
      frameRoomCameraFlight(inFlight, flight.fromCamera, destination, flight.job.from, flight.targetRect, flight.canvasRect, progress);
      renderFrom(inFlight, { moving: true, flying: true, walking }, time);
      if (fraction < 1) render();
      else flight.job.finish();
    } else {
      if (previewKeys.size) movePreview(time);
      const dollying = advancePreviewDolly(time);
      const continuousMotion = dollying || walkthrough.isMoving() || cameraControls.isDragging() || previewKeys.size > 0;
      renderFrom(walkthrough.active() ? walkthrough.camera : activePreviewCamera(), {
        walking: walkthrough.active(),
        moving: continuousMotion || motionRequested || settleTimer !== undefined,
        preview: view === "front"
      }, time);
      if (dollying || previewKeys.size || (motionRequested && !continuousMotion && settleTimer === undefined)) render();
    }
    if (!christmasWorld || !canvasOnScreen || document.hidden) return;
    // Keep snow, lights and the sky in sync with the display after the entry flight ends.
    // Only previews and the editor can wait between ambient frames.
    if (christmasWorld.effectsActive()) render();
    else if (walkthrough.active() && !reduceMotion?.matches) scheduleFrame();
    else if (!reduceMotion?.matches) christmasTimer = window.setTimeout(render, 50);
  }

  function setChristmasEvent(next) {
    const previousDiscoveryId = christmasEvent?.localDiscoveryId;
    christmasEvent = next;
    const key = next?.configuration ? JSON.stringify(next.configuration) : null;
    if (key === christmasConfigurationKey) {
      christmasWorld?.setState(next?.state, next?.readOnly, next?.sharedGiftIds);
      if (next?.localDiscoveryId && next.localDiscoveryId !== previousDiscoveryId) {
        const targetId = next.localDiscoveryId;
        christmasWorld?.playGiftGlow(targetId);
        walkthrough.followFirework(() => christmasWorld?.fireworkTarget(targetId));
      }
      if (room) rebuildInteractionTargets();
      walkthrough.refreshInteractions();
      render();
      return;
    }
    christmasConfigurationKey = key;
    const generation = ++christmasGeneration;
    window.clearTimeout(christmasTimer);
    christmasWorld?.dispose();
    christmasWorld = undefined;
    wallOcclusion = undefined;
    if (room) rebuildInteractionTargets();
    if (!key) { walkthrough.refreshInteractions(); render(); return; }
    import("./christmas/christmasWorld").then(({ createChristmasWorld }) => {
      if (disposed || generation !== christmasGeneration) return;
      christmasWorld = createChristmasWorld(scene, christmasEvent.configuration, () => {
        if (disposed || generation !== christmasGeneration) return;
        wallOcclusion = undefined;
        roomDetail.add(christmasWorld.group);
        walkthrough.refreshInteractions();
        renderer.shadowMap.needsUpdate = true;
        render();
      }, { compact });
      wallOcclusion = undefined;
      christmasWorld.setState(christmasEvent.state, christmasEvent.readOnly, christmasEvent.sharedGiftIds);
      rebuildInteractionTargets();
      walkthrough.refreshInteractions();
      renderer.shadowMap.needsUpdate = true;
      render();
    }).catch(() => { if (!disposed && generation === christmasGeneration) callbacks.onError?.(); });
  }

  function renderMoving() {
    motionFramePending ||= !walkthrough.isMoving();
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      settleTimer = undefined;
      // A moving avatar can reuse the environment's shadows until it stops.
      if (walkthrough.active()) renderer.shadowMap.needsUpdate = true;
      if (!cameraControls.isDragging()) render();
    }, 140);
    render();
  }

  function updateCamera(schedule = true) {
    if (disposed) return;
    const canvasRect = flight && container.getBoundingClientRect();
    const target = flight?.job.getTargetRect();
    const targetRect = target?.width && target.height ? target : flight ? canvasRect : clubhouseViewport(container);
    if (flight) Object.assign(flight, { canvasRect, targetRect });
    const { width, height } = targetRect;
    if (!width || !height) return;
    const layout = getRoomLayout(room);
    const aspect = width / height;
    if (activePreviewCamera() === christmasEditorCamera) {
      const center = frameChristmasEditorCamera(christmasEditorCamera, { layout, view, floorView, aspect, zoom, wideAngle: studioWideAngle });
      cameraControls.frame(center, christmasEditorCamera);
    } else {
      const framingZoom = canUseStudioCamera() ? zoom / (1 + studioWideAngle * 0.0035) : zoom;
      const center = frameRoomCamera(camera, { layout, template: roomArchitectureStyle(room), view, floorView, aspect, zoom: framingZoom, focusBuilding });
      cameraControls.frame(center);
    }
    if (view === "grandstand") frameGrandstandCamera(grandstandCamera, layout, aspect, zoom);
    if (view === "front") {
      if (!previewNavigating && !previewDolly) {
        let christmasSubject;
        if (room.template === CHRISTMAS_TEMPLATE) {
          const bench = room.items.find(item => item.kind === STARTRACK_CREW_BENCH);
          const tree = layout.christmasEvent?.tree;
          if (bench) christmasSubject = { ...bench, y: placedItemElevation(bench, room) };
          else if (tree) christmasSubject = { ...tree, y: tree.y ?? 0, treeOnly: true };
        }
        previewLens = (!christmasSubject && previewTourCue && frameRoomPreviewTour(previewCamera, layout, previewTourCue.shot.id, aspect)) || frameRoomFrontCamera(previewCamera, { layout, template: roomArchitectureStyle(room), aspect, christmasSubject });
        previewLook.setFromQuaternion(previewCamera.quaternion);
      }
      setRoomFrontLens(previewCamera, previewLens, aspect, previewWideAngle);
    }
    if (schedule) render();
  }

  function resize(schedule = true) {
    if (disposed) return;
    const { width, height } = clubhouseViewport(container);
    if (!width || !height) return;
    const resized = width !== renderWidth || height !== renderHeight;
    const deviceRatio = screenPixelRatio(width, height);
    const displayRatio = view === "front" && callbacks.deferInitialPreview ? Math.min(1, deviceRatio) : deviceRatio;
    const ratioChanged = nativePixelRatio !== deviceRatio || renderDisplayRatio !== displayRatio;
    renderDisplayRatio = displayRatio;
    if (ratioChanged || flight || view === "front") resetFrameQuality();
    nativePixelRatio = deviceRatio;
    const nextPixelRatio = displayRatio * frameQuality.scale;
    if (resized || pixelRatio !== nextPixelRatio) {
      pixelRatio = nextPixelRatio;
      renderer.setDrawingBufferSize(width, height, pixelRatio);
    }
    if (resized) {
      renderWidth = width;
      renderHeight = height;
      walkthrough.resize(width, height);
    }
    if (resized || ratioChanged) {
      // Keep the native target available while orbit controls adapt the drawing buffer.
      rendering.resize(Math.max(1, Math.floor(width * displayRatio)), Math.max(1, Math.floor(height * displayRatio)));
    }
    updateCamera(schedule);
  }

  function watchDisplayPixelRatio() {
    pixelRatioMedia?.removeEventListener("change", onDisplayPixelRatioChange);
    pixelRatioMedia = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    pixelRatioMedia?.addEventListener("change", onDisplayPixelRatioChange);
  }

  function onDisplayPixelRatioChange() {
    watchDisplayPixelRatio();
    measureDisplayRefresh();
    resize();
  }

  function canUseStudioCamera() {
    return Boolean(room && !flight && !["front", "firstPerson", "thirdPerson"].includes(view) && callbacks.canEdit?.() !== false);
  }

  function showSelection(item, valid = !item?.placementPreview) {
    if (!item) {
      if (indicator) indicator.visible = false;
      return;
    }
    if (!indicator) {
      indicator = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        color: 0x8fe681, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide
      }));
      indicator.rotation.x = -Math.PI / 2;
      outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, -0.5, 0),
          new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, 0.5, 0)
        ]), new THREE.LineBasicMaterial({ color: 0xb5ff95 })
      );
      outline.position.z = 0.01;
      indicator.add(outline);
      scene.add(indicator);
    }
    indicator.visible = true;
    const size = footprint(item);
    indicator.scale.set(size.width + 0.16, size.depth + 0.16, 1);
    indicator.position.set(item.x, placedItemElevation(item, room) + (item.kind === "rug" ? 0.11 : 0.075), item.z);
    indicator.material.color.set(valid ? 0x8fe681 : 0xef6b65);
    outline.material.color.set(valid ? 0xb5ff95 : 0xff9b91);
    // Keep the preview outline readable when another asset occupies its spot.
    outline.material.depthTest = valid || !item.placementPreview;
    outline.renderOrder = outline.material.depthTest ? 0 : 1;
  }


  function capturePhoto() {
    if (disposed || preparing || !room) return;
    const photo = document.createElement("canvas");
    const ratio = Math.min(1, 1600 / Math.max(renderer.domElement.width, renderer.domElement.height));
    photo.width = Math.round(renderer.domElement.width * ratio); photo.height = Math.round(renderer.domElement.height * ratio);
    avatarVideos.withoutVideos(() => {
      capturingPhoto = true;
      try {
        renderFrame(performance.now());
        photo.getContext("2d").drawImage(renderer.domElement, 0, 0, photo.width, photo.height);
      } finally {
        capturingPhoto = false;
        if (youtubeDisplay) render();
      }
    });
    photo.toBlob((blob) => {
      if (blob && !disposed) callbacks.onCapture?.(new File([blob], `jarihana-${Date.now()}.jpg`, { type: "image/jpeg" }));
    }, "image/jpeg", 0.9);
  }

  function applyRealtimeState() {
    if (!realtime || !room) return;
    const state = realtime.store.getState();
    const matches = realtime.connection.layoutMatches();
    remotePlayers.setVisible(matches);
    if (!matches) return;
    walkthrough.applyRealtimeState(state);
    remotePlayers.refresh();
    for (const [id, asset] of Object.entries(state.assets)) {
      const previous = appliedAssets.get(id);
      const object = objects.get(id);
      if (previous === asset && appliedAssetObjects.get(id) === object && (id !== ROOM_LIGHT_SWITCH_ID || generalLighting === asset.on)) continue;
      if (id === ROOM_LIGHT_SWITCH_ID && typeof asset.on === "boolean" && generalLighting !== asset.on) {
        generalLighting = asset.on; updateRoomLighting(); callbacks.onSharedLighting?.(asset.on);
      }
      if (object && previous?.wateredAt !== asset.wateredAt && asset.wateredAt && state.serverTime - asset.wateredAt < 1500) {
        const target = interactionTargets.find((entry) => entry.id === id);
        if (target) interactWithTarget(target, { id: "water" });
      }
      if (object) {
        object.traverse((child) => {
          if (child.userData.sharedDoor) child.rotation.y = asset.open ? -Math.PI / 2.4 : 0;
          if (typeof asset.on === "boolean" && child.isLight) {
            child.userData.sharedLightIntensity ??= child.intensity;
            child.intensity = asset.on ? child.userData.sharedLightIntensity : 0;
          }
          if (typeof asset.on === "boolean" && child.material?.emissive) {
            child.userData.sharedIntensity ??= child.material.emissiveIntensity;
            child.material.emissiveIntensity = asset.on ? child.userData.sharedIntensity : 0;
          }
        });
      }
      appliedAssets.set(id, asset); appliedAssetObjects.set(id, object);
    }
    sceneLights.refresh();
    render();
  }

  function setRealtime(next) {
    unsubscribeRealtime?.(); realtime = next; appliedAssets.clear(); appliedAssetObjects.clear();
    walkthrough.setRealtime(next); remotePlayers.setStore(next?.store);
    if (mascotLayer) mascotLayer.visible = !next;
    rebuildSpeech(); rebuildGreetings();
    if (room) rebuildInteractionTargets();
    const unsubscribeState = next?.store.subscribe(applyRealtimeState);
    const unsubscribeDiscovery = next?.store.subscribeChristmasDiscovery?.(id => {
      if (!next.connection.layoutMatches() || !christmasWorld) return;
      christmasWorld.playFirework(id);
      render();
    });
    unsubscribeRealtime = () => { unsubscribeState?.(); unsubscribeDiscovery?.(); };
    applyRealtimeState(); render();
  }

  function rebuildInteractionTargets() {
    const occupied = new Set(realtime ? [] : mascotLayer?.children.map((avatar) => avatar.userData.seatId));
    interactionTargets = room.items.map((item) =>
      itemInteraction(item, itemElevations.get(item.id) ?? placedItemElevation(item, room), occupied.has(item.id), room, realtime?.canShareScreen)).filter(Boolean);
    interactionTargets.push(...(christmasWorld?.targets() ?? []));
    const screen = realtime?.canShareScreen && hasStartrackStageScreen(room) && shell.getObjectByName("display-frame");
    if (screen) {
      const { min, max } = new THREE.Box3().setFromObject(screen);
      interactionTargets.push({
        id: STARTRACK_STAGE_SCREEN.id, name: "스타트랙 대형 스크린",
        x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, width: max.x - min.x, depth: max.z - min.z,
        floor: getRoomLayout(room).mezzanine?.height ?? 0, minY: min.y, maxY: max.y,
        projector: true, feature: "screenShare", sharedOnly: true
      });
    }
    const wallSwitch = shell.getObjectByName(ROOM_LIGHT_SWITCH_ID);
    if (wallSwitch && capabilitiesFor(ROOM_LIGHT_SWITCH_ID).capabilities.includes("switchable")) {
      const { x, y, z } = wallSwitch.position;
      interactionTargets.push(lightInteraction({ x, y, z: z - 0.09 }));
    }
    for (const bed of islandGround?.getObjectByName("island-garden")?.userData.flowerBeds || []) {
      interactionTargets.push({ ...bed, bed, minY: 0, maxY: bed.y, name: "정원 화단", label: "화단 돌보기", choices: GARDEN_CHOICES });
    }
  }

  function rebuildProximityHighlights(settings) {
    nearbyRoomHighlights = undefined;
    portableHighlightsEnabled = remotePlayers.setProximityHighlights(settings);
    if (!settings) return;
    const keys = Object.keys(settings);
    const candidates = [];
    if (keys.some(key => key.startsWith("furniture:") || key.startsWith("item:"))) {
      for (const item of room.items) {
        const key = `item:${item.id}`;
        const radius = highlightRadius(settings, Object.hasOwn(settings, key) ? key : `furniture:${item.kind}`);
        const object = objects.get(item.id);
        if (!radius || !object) continue;
        candidates.push({ id: item.id, object, radius, x: item.x, z: item.z, y: itemElevation(item, room) });
      }
    }
    if (keys.some(key => key.startsWith("model:"))) {
      const bounds = new THREE.Box3();
      const center = new THREE.Vector3();
      const { mezzanine, groundElevation = 0 } = getRoomLayout(room);
      function addNamedModel(object) {
        const radius = highlightRadius(settings, `model:${object.name}`);
        if (!radius) return;
        bounds.setFromObject(object);
        if (bounds.isEmpty()) object.getWorldPosition(center);
        else bounds.getCenter(center);
        const { x, z } = center;
        const baseY = bounds.isEmpty() ? center.y : bounds.min.y;
        const upperFloor = mezzanine && baseY >= mezzanine.height - 0.2 &&
          x >= mezzanine.minX && x <= mezzanine.maxX && z >= mezzanine.minZ && z <= mezzanine.maxZ;
        candidates.push({ id: object.name, object, radius, x, z, y: upperFloor ? mezzanine.height : groundElevation });
      }
      shell.traverse(addNamedModel);
      islandGround?.traverse(addNamedModel);
    }
    if (candidates.length) nearbyRoomHighlights = indexProximityHighlights(candidates);
  }

  function clearWater() {
    window.clearTimeout(waterTimer);
    if (waterDrops) disposeObject(waterDrops);
    waterDrops = null;
  }

  function resetGarden() {
    for (const bed of gardenChanges) bed.reset();
    gardenChanges.clear();
    for (const [material, color] of paintedPetals) material.color.copy(color);
    paintedPetals.clear();
    clearWater();
  }

  function interactWithTarget(target, choice, action) {
    if (target.christmasKind) {
      callbacks.onChristmasInteraction?.(target.christmasKind, target.christmasId);
      return;
    }
    if (target.feature) {
      callbacks.onSelect(target.id, action);
      return;
    }
    const pot = objects.get(target.id);
    if (choice.color) {
      if (target.bed) {
        target.bed.paint(choice.color);
        gardenChanges.add(target.bed);
      } else {
        const petals = pot?.getObjectByName("plant-petal")?.material;
        if (!petals) return;
        if (!paintedPetals.has(petals)) paintedPetals.set(petals, petals.color.clone());
        petals.color.set(choice.color);
      }
      return `꽃 색을 ${choice.label}으로 바꿨어요.`;
    }
    if (choice.id === "water") {
      if (target.bed) {
        target.bed.water();
        gardenChanges.add(target.bed);
      }
      clearWater();
      waterDrops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.033, 8, 6),
        new THREE.MeshStandardMaterial({ color: "#76d9fb", emissive: "#3879a5", emissiveIntensity: 0.4 }), 5);
      waterDrops.name = "walk-plant-water";
      const transform = new THREE.Object3D();
      for (let i = 0; i < 5; i += 1) {
        transform.position.set((i - 2) * 0.12, 0.2 + (i % 3) * 0.13, i % 2 * 0.1);
        transform.scale.y = 1.45;
        transform.updateMatrix();
        waterDrops.setMatrixAt(i, transform.matrix);
      }
      waterDrops.position.set(target.x, target.maxY, target.z);
      scene.add(waterDrops);
      waterTimer = window.setTimeout(() => { clearWater(); render(); }, 1100);
      return "물을 줬어요.";
    }
  }

  // All room templates and placed models pass through here after the bake.
  // Live actors and dynamic instance batches manage their own geometry.
  function prepareStaticModel(root) {
    batchRoomDetails(root);
    roomDetail.add(root);
  }

  function ensureStartrackReflections() {
    if (startrackReflections || roomArchitectureStyle(room) !== "startrack") return false;
    const studio = new RoomEnvironment();
    const reflections = new THREE.PMREMGenerator(renderer);
    try {
      startrackReflections = reflections.fromScene(studio);
      startrackReflections.texture.userData.startrackReflections = true;
      return true;
    } finally {
      studio.dispose();
      reflections.dispose();
    }
  }

  function* rebuildShell(nextRoom, nextView) {
    gardenChanges.clear();
    detachFurnitureScreen(STARTRACK_STAGE_SCREEN.id);
    if (shell) { scene.remove(shell); disposeObject(shell); }
    const colors = surfaceColors(nextRoom);
    // A passive detail preview does not need to synchronously read back a reflection map.
    if (!previewBuilding || nextView !== "front") ensureStartrackReflections();
    yield;
    const layout = getRoomLayout(nextRoom);
    const floorPlan = hasStartrackStageScreen(nextRoom);
    const winterYard = floorPlan && Boolean(layout.christmasScenery);
    shell = floorPlan ? (yield* createStartrackFloorSteps(false, winterYard, layout.compactStage === true, layout.galaxyMeetingRoom === true)).root : createRoomShell({ floorColor: colors.floor, wallColor: colors.wall,
      [ROOM_BLUEPRINT]: nextRoom[ROOM_BLUEPRINT], template: nextRoom.template, version: nextRoom.version, atmosphere: nextRoom.atmosphere, onSurfaceReady: render, accentColor: nextRoom.accentColor, matColor: nextRoom.matColor });
    yield;
    applyBakedWallOcclusion(shell, nextRoom.template, geometryVersion(nextRoom));
    signs = ["exterior-tenant-lettering", "entry-led-sign"].map((name) => shell.getObjectByName(name)).filter(Boolean);
    islandGround = shell.getObjectByName("floating-island");
    christmasYard = winterYard ? createChristmasYard(layout, render) : null;
    if (christmasYard) shell.add(christmasYard);
    prepareStaticModel(shell);
    if (!floorPlan) shell.add(createRoomCeilingLighting(layout));
    scene.add(shell);
  }

  function revealIsland(amount) {
    const layout = getRoomLayout(room);
    if (!islandGround || !layout.island) return;
    const lawn = layout.island.surface;
    const base = getDioramaBounds(layout.building);
    const scaleX = THREE.MathUtils.lerp((base.maxX - base.minX) / (lawn.maxX - lawn.minX), 1, amount);
    const scaleZ = THREE.MathUtils.lerp((base.maxZ - base.minZ) / (lawn.maxZ - lawn.minZ), 1, amount);
    const centerZ = THREE.MathUtils.lerp((base.minZ + base.maxZ) / 2, (lawn.minZ + lawn.maxZ) / 2, amount);
    islandGround.visible = amount > 0;
    islandGround.scale.set(scaleX, THREE.MathUtils.lerp(0.12, 1, amount), scaleZ);
    islandGround.position.set(0, -0.05 * (1 - amount), centerZ - (lawn.minZ + lawn.maxZ) / 2 * scaleZ);
  }

  function addLabel(parent, text, width, height, x, y, z, background, color) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: labelTexture(text, background, color) }));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function addPhoto(parent, source, width, height, x, y, z) {
    if (!source) return;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    mesh.position.set(x, y, z);
    mesh.visible = false;
    parent.add(mesh);
    const texture = new THREE.TextureLoader().load(source, (loaded) => {
      let root = mesh;
      while (root.parent) root = root.parent;
      if (disposed || root !== scene) { loaded.dispose(); return; }
      // Crop to the frame without stretching the user's photo.
      const imageAspect = loaded.image.width / loaded.image.height;
      const frameAspect = width / height;
      if (imageAspect > frameAspect) {
        loaded.repeat.x = frameAspect / imageAspect;
        loaded.offset.x = (1 - loaded.repeat.x) / 2;
      } else {
        loaded.repeat.y = imageAspect / frameAspect;
        loaded.offset.y = (1 - loaded.repeat.y) / 2;
      }
      mesh.visible = true;
      render();
    }, undefined, () => { disposeObject(mesh); render(); });
    texture.colorSpace = THREE.SRGBColorSpace;
    mesh.material.map = texture;
  }

  function rebuildIdentity(nextRoom) {
    clearVisitBatches();
    wallOcclusion = undefined;
    if (identityLayer) { scene.remove(identityLayer); disposeObject(identityLayer); }
    identityLayer = new THREE.Group();
    scene.add(identityLayer);
    const mat = addLabel(identityLayer, nextRoom.name || "우리 공간", 2.1, 0.4,
      -2, 0.035, 5.85, "#8b7255", "#f6e3bf");
    mat.rotation.x = -Math.PI / 2;
    const records = nextRoom.items.filter((item) => item.kind === "memory").slice(-2);
    for (const item of nextRoom.items.filter((entry) => ["climbingBoard", "gameWallBoard", "clubPinboard"].includes(entry.kind))) {
      const board = new THREE.Group();
      board.position.set(item.x, placedItemElevation(item, nextRoom), item.z);
      board.scale.set(item.scaleX ?? 1, item.scaleY ?? 1, item.scaleZ ?? 1);
      board.rotation.y = item.rotation * Math.PI / 2;
      board.userData.itemId = item.id;
      board.userData.roomLevel = item.level || 0;
      identityLayer.add(board);
      const middle = item.kind === "climbingBoard" ? 2.8 : item.kind === "gameWallBoard" ? 2.6 : 2.3;
      addLabel(board, nextRoom.name || "우리 공간", 3.9, 0.25, 0, middle + 0.58, 0.105, "#f4d69c", "#604431");
      const slots = [{ title: "우리 모임 사진", photo: nextRoom.coverPhoto },
        ...[0, 1].map((index) => ({ ...(records[index] || {}), title: records[index]?.title || "추억을 걸어 주세요" }))];
      slots.forEach((slot, index) => {
        const frame = new THREE.Group();
        if (slot.id) frame.userData.memoryId = slot.id;
        board.add(frame);
        const x = (index - 1) * 1.46;
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.27, 0.85), new THREE.MeshBasicMaterial({ color: 0xfff7e9 }));
        paper.position.set(x, middle, 0.11);
        frame.add(paper);
        addLabel(frame, slot.photo ? "" : "+", 0.92, 0.48, x, middle + 0.05, 0.12, "#e5d9c8", "#9a8977");
        addPhoto(frame, slot.photo, 1.1, 0.58, x, middle + 0.04, 0.13);
        addLabel(frame, slot.title, 1.15, 0.15, x, middle - 0.3, 0.13, "#fff7e9");
      });
      addLabel(board, "활동 기록 · 사진을 눌러 꺼내 보기", 4.3, 0.2, 0, middle - 0.57, 0.13, "#fff0cd");
    }
    for (const item of nextRoom.items.filter((entry) => ["activityBoard", "clubDashboard"].includes(entry.kind))) {
      const board = new THREE.Group();
      board.position.set(item.x, placedItemElevation(item, nextRoom), item.z);
      board.scale.set(item.scaleX ?? 1, item.scaleY ?? 1, item.scaleZ ?? 1);
      board.rotation.y = item.rotation * Math.PI / 2;
      board.userData.itemId = item.id;
      board.userData.roomLevel = item.level || 0;
      identityLayer.add(board);
      for (const side of [0, Math.PI]) {
        const face = new THREE.Group();
        face.rotation.y = side;
        board.add(face);
        if (item.kind === "activityBoard") {
          const slots = activityExhibit === undefined
            ? [{ photo: nextRoom.coverPhoto }, ...nextRoom.items.filter((entry) => entry.kind === "memory").slice(-3)]
            : exhibitRecords(activityExhibit);
          slots.forEach((slot, index) => {
            const frame = new THREE.Group();
            frame.name = "activity-exhibit-slot";
            if (activityExhibit !== undefined) frame.userData.memoryId = { kind: "memory", link: slot.link, title: slot.title };
            else if (slot.id) frame.userData.memoryId = slot.id;
            face.add(frame);
            const x = index % 2 ? 0.52 : -0.52;
            const y = index < 2 ? 1.805 : 1.225;
            addPhoto(frame, slot.photo, 0.71, 0.35, x, y, 0.205);
            if (activityExhibit !== undefined) addLabel(frame, slot.title, 0.75, 0.12, x, y - 0.215, 0.21, "#fff1d9");
          });
          if (activityExhibit !== undefined && !slots.length) {
            addLabel(face, exhibitMessage(activityExhibit), 1.7, 0.18, 0, 1.52, 0.21, "#fff1d9");
          }
        } else {
          addLabel(face, "모임 공지", 1.04, 0.15, 0, 1.66, 0.19, "#fff1d9", "#6e519d");
          const notice = Array.from(nextRoom.notice?.replace(/\s+/g, " ").trim() || "아직 공지가 없어요");
          for (let line = 0; line < 3; line += 1) {
            const text = notice.slice(line * 12, (line + 1) * 12).join("") + (line === 2 && notice.length > 36 ? "…" : "");
            addLabel(face, text, 1.04, 0.1, 0, 1.53 - line * 0.11, 0.19, "#fff1d9");
          }
          addLabel(face, "일정·정보", 0.48, 0.13, -0.39, 1.02, 0.19, "#f1e4cb");
          addLabel(face, "참여·대화", 0.48, 0.13, 0.39, 1.02, 0.19, "#f1e4cb");
        }
      }
    }
    roomDetail.add(identityLayer);
  }

  function rebuildMascots(nextRoom) {
    wallOcclusion = undefined;
    if (mascotLayer) { scene.remove(mascotLayer); disposeObject(mascotLayer); }
    mascotLayer = new THREE.Group();
    // Decorative occupants follow actual stools, never implied online members.
    const colors = ["#83a375", "#b99acb", "#e7c6a2", nextRoom.avatarColor];
    nextRoom.items.filter((item) => ["stool", "gameChair", "roundChair"].includes(item.kind)).sort((a, b) => Number(a.z >= getRoomLayout(nextRoom).building.maxZ) - Number(b.z >= getRoomLayout(nextRoom).building.maxZ)).slice(0, 6).forEach((seat, index) => {
      const fit = seatedAvatarPlacement(seat, 0, nextRoom);
      const character = createMascot({ color: colors[index % colors.length], pose: "seated" });
      character.position.set(fit.position.x, fit.position.y, fit.position.z);
      character.scale.setScalar(fit.scale);
      character.userData.roomLevel = seat.level || 0;
      character.userData.seatId = seat.id;
      character.rotation.y = Math.PI - fit.yaw;
      mascotLayer.add(character);
    });
    prepareStaticModel(mascotLayer);
    mascotLayer.visible = !realtime;
    scene.add(mascotLayer);
  }

  function rebuildSpeech() {
    [...speechLayer.children].forEach((child) => { speechLayer.remove(child); disposeObject(child); });
    const selfId = realtime?.store.getState().selfId;
    walkthrough.setSpeech(selfId && speechMessages.find((message) => String(message.memberId) === selfId), speechSprite);
    if (realtime) remotePlayers.setSpeech(speechMessages, speechSprite);
    if (!room || !speechMessages.length || realtime) return;
    const layout = getRoomLayout(room);
    const positions = [];
    for (let z = layout.building.maxZ - 2; z > layout.building.minZ + 1 && positions.length < 3; z -= 1.6) {
      for (let x = -1.5; x < layout.building.maxX - 1 && positions.length < 3; x += 3.4) {
        const position = { x, y: roomSpawn(room).y ?? 0, z };
        if (isWalkablePosition(position, room, 0.5)) positions.push(position);
      }
    }
    speechMessages.forEach((message, index) => {
      const position = positions[index];
      if (!position) return;
      const seed = Array.from(String(message.memberId)).reduce((value, character) => value + character.charCodeAt(0), 0);
      const character = createMascot({ color: ["#8067b1", "#73a18a", "#c39260"][seed % 3] });
      character.name = `recent-speaker-${message.memberId}`;
      character.position.set(position.x, position.y, position.z);
      const bubble = speechSprite(message, true);
      character.add(bubble);
      speechLayer.add(character);
      placeSpeechAboveHead(bubble);
    });
    speechLayer.visible = walkthrough.active() || floorView === "all" ||
      (floorView === "mezzanine") === (roomSpawn(room).y >= (getRoomLayout(room).mezzanine?.height ?? Infinity));
  }

  function updateGreetingVisibility() {
    if (!greetingLayer) return;
    greetingLayer.visible = floorView === "all" || (floorView === "mezzanine") === (roomSpawn(room).y >= (getRoomLayout(room).mezzanine?.height ?? Infinity));
    greetingLayer.getObjectByName("yard-greeters-overflow").visible = !presentedFrontage;
  }

  function clearGreetings() {
    wallOcclusion = undefined;
    if (!greetingLayer) return;
    greetingLayer.userData.disposeAvatars();
    disposeObject(greetingLayer);
    greetingLayer = null;
  }

  function rebuildGreetings() {
    clearGreetings();
    if (!room || realtime || !greetingMembers.length || getRoomLayout(room).christmasScenery) return;
    greetingLayer = createRoomGreeters(
      room, greetingMembers, presentedFrontage && roomArchitectureStyle(room) === "startrack", updateLighting.applyMaterial
    );
    roomDetail.add(greetingLayer);
    scene.add(greetingLayer);
    updateGreetingVisibility();
  }

  function clearTemplateSync() {
    cancelAnimationFrame(templateSyncFrame);
    templateSyncFrame = 0;
    if (templateSync) renderer.getContext().deleteSync(templateSync);
    templateSync = undefined;
  }

  function finishTemplateTransition() {
    clearTemplateSync();
    if (!templateSwitching) return;
    templateSwitching = false;
    callbacks.onTemplateTransition(false);
  }

  function waitForTemplateFrame() {
    if (!templateSwitching || templateSync) return;
    const gl = renderer.getContext?.();
    templateSync = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!templateSync) {
      finishTemplateTransition();
      return;
    }
    gl.flush();
    // Keep the loader visible while the GPU draws the first frame, without blocking input dispatch.
    function poll() {
      if (gl.clientWaitSync(templateSync, 0, 0) === gl.TIMEOUT_EXPIRED) {
        templateSyncFrame = requestAnimationFrame(poll);
      } else {
        finishTemplateTransition();
      }
    }
    templateSyncFrame = requestAnimationFrame(poll);
  }

  function update(nextRoom, ...args) {
    if (templateFrame) {
      queuedTemplateUpdate = [nextRoom, ...args];
      return;
    }
    if (!room || room.template === nextRoom.template || !callbacks.onTemplateTransition) {
      updateScene(nextRoom, ...args);
      return;
    }

    clearTemplateSync();
    preparationGeneration += 1;
    preparationInvalidated = preparing;
    templateSwitching = true;
    queuedTemplateUpdate = [nextRoom, ...args];
    callbacks.onTemplateTransition(true);
    // Leave one paint for the progress indicator before building the new scene.
    templateFrame = requestAnimationFrame(() => {
      templateFrame = requestAnimationFrame(() => {
        templateFrame = 0;
        const next = queuedTemplateUpdate;
        queuedTemplateUpdate = undefined;
        try {
          updateScene(...next);
        } catch {
          onContextLost();
        }
      });
    });
  }

  function updateScene(...args) {
    const steps = updateSceneSteps(...args);
    while (!steps.next().done) { /* Non-preview changes remain synchronous. */ }
  }

  function* updateSceneSteps(nextRoom, nextSelectedId, nextView, nextZoom = DEFAULT_ROOM_ZOOM, nextFloorView = "all", nextCameraReset = 0, nextFlight) {
    if (disposed) return;
    const flightChanged = flight?.job !== nextFlight;
    if (flightChanged) {
      stopPreviewDolly();
      const fromWalking = walkthrough.active();
      flight = nextFlight ? {
        job: nextFlight,
        fromCamera: (fromWalking ? walkthrough.camera : activePreviewCamera()).clone(),
        fromFrontage: presentedFrontage,
        fromFloor: floorView,
        fromWalking
      } : undefined;
      if (!flight && islandGround) {
        islandGround.position.set(0, 0, 0);
        islandGround.scale.set(1, 1, 1);
      }
    }
    const interactive = callbacks.canInteract?.() ?? true;
    // The detail preview keeps baked lighting; the live room still uses dynamic shadow maps.
    renderer.shadowMap.enabled = nextView !== "front" || !callbacks.deferInitialPreview;
    renderer.domElement.style.touchAction = interactive && nextView !== "front" ? "none" : "auto";
    if (!interactive || (drag && isFixedMapItem(nextRoom, drag.id))) {
      cameraControls.reset();
      if (drag && renderer.domElement.hasPointerCapture(drag.pointerId)) renderer.domElement.releasePointerCapture(drag.pointerId);
      drag = null;
      renderer.domElement.removeAttribute("data-ph-capture-attribute-action");
    }
    const nextFocusBuilding = callbacks.focusBuilding?.() ?? false;
    const resetCamera = view !== nextView || floorView !== nextFloorView || room?.template !== nextRoom.template ||
      cameraReset !== nextCameraReset || focusBuilding !== nextFocusBuilding;
    focusBuilding = nextFocusBuilding;
    if (resetCamera || !interactive) {
      if (nextView !== "front") stopPreviewDolly();
      stopPreviewMovement();
      previewNavigating = false;
    }
    const roomChanged = room !== nextRoom;
    const plan = getRoomLayout(nextRoom);
    const galaxyMeetingRoom = plan.galaxyMeetingRoom === true;
    const planChanged = room?.template !== nextRoom.template || geometryVersion(room) !== geometryVersion(nextRoom) ||
      galaxyMeetingRoom !== (getRoomLayout(room).galaxyMeetingRoom === true);
    const greetingLayoutChanged = planChanged || room?.items !== nextRoom.items;
    const christmasPreviewChanged = nextView === "front" && nextRoom.template === CHRISTMAS_TEMPLATE && greetingLayoutChanged;
    if (greetingLayoutChanged || room?.version !== nextRoom.version) itemElevations.clear();
    room = nextRoom;
    if (roomChanged) sky.setChristmas(Boolean(plan.christmasScenery));
    selectedId = isFixedMapItem(room, nextSelectedId) ? null : nextSelectedId;
    const atmosphere = room.atmosphere || DEFAULT_ATMOSPHERE;
    const themeKey = [room.template, geometryVersion(room), galaxyMeetingRoom, room.accentColor, room.matColor, atmosphere.wallMaterial, atmosphere.floorMaterial, atmosphere.wallPatternScale, atmosphere.floorPatternScale].join(":");
    const shellChanged = lastTheme !== themeKey;
    if (shellChanged) { yield* rebuildShell(room, nextView); lastTheme = themeKey; }
    const reflectionsChanged = !shellChanged && nextView !== "front" && ensureStartrackReflections();
    yield;
    updateSigns();
    const surfaces = surfaceColors(room);
    const surfaceKey = JSON.stringify(surfaces);
    if (shellChanged || surfaceKey !== lastSurfaces) {
      shell.traverse((object) => {
        const surface = object.userData.roomSurface;
        if (surface) setSurfaceColor(object.material, surfaces[surface], object.userData.surfaceShade);
      });
      lastSurfaces = surfaceKey;
    }
    let furnishingsChanged = false;
    const avatarKey = JSON.stringify([room.template, geometryVersion(room), room.avatarColor, room.items.filter((item) => ["stool", "gameChair", "roundChair", "table", "diningTable", "gameTable", "feastTable", "studyDesk", "focusDesk", "photoEditDesk", "photoPrintBench", "mixingDesk", "rehearsalStage", "crashMat", "crashMatWide"].includes(item.kind)).map(({ id, kind, x, z, level, rotation }) => [id, kind, x, z, level, rotation])]);
    const avatarsChanged = lastAvatar !== avatarKey;
    if (avatarsChanged) { rebuildMascots(room); lastAvatar = avatarKey; }
    const displayRoom = activityExhibit === undefined ? room : { ...room, items: room.items.map((item) => memoryForExhibit(item, activityExhibit)) };
    const identityKey = JSON.stringify([activityExhibitKey, room.template, geometryVersion(room), room.name, room.accentColor, room.coverPhoto, room.notice,
      displayRoom.items.filter((item) => ["memory", "clubPinboard", "climbingBoard", "gameWallBoard", "activityBoard", "clubDashboard"].includes(item.kind))]);
    if (lastIdentity !== identityKey) { rebuildIdentity(displayRoom); lastIdentity = identityKey; }
    yield;
    const ids = new Set(room.items.map((item) => item.id));
    objects.forEach((object, id) => {
      if (!ids.has(id)) {
        detachFurnitureScreen(id);
        objectLayer.remove(object); disposeObject(object); objects.delete(id); furnishingsChanged = true;
      }
    });
    crewBenches.length = 0;
    for (const item of displayRoom.items) {
      if (item.kind === "startrackFloorSeat") continue;
      yield;
      let object = objects.get(item.id);
      const soft = ["sofa", "armchair", "beanbag", "gameChair", "roundChair", "clubSofa"].includes(item.kind);
      const seatIndex = [...item.id].reduce((sum, character) => sum + character.charCodeAt(0), 0);
      const palette = roomArchitectureStyle(room) === "boardgame" ? ["#456277", "#b4674d", "#7b8861", "#b99a59", "#bc803f", "#556d85"] : ["#888784", "#b29b80", "#697989"];
      const color = soft ? room.accentColor === ACCENT_COLORS[0].value
        ? item.color || (item.kind === "sofa" || item.kind === "clubSofa" ? palette[0] : palette[seatIndex % palette.length]) : item.color || room.accentColor : item.color;
      let elevation = itemElevations.get(item.id);
      if (elevation === undefined) {
        elevation = placedItemElevation(item, room);
        itemElevations.set(item.id, elevation);
      }
      const suspension = item.kind === "hangingLamp" ? Math.max(0.1, ((item.level || 0) === 0 && plan.mezzanine && item.x >= plan.mezzanine.minX && item.x <= plan.mezzanine.maxX && item.z >= plan.mezzanine.minZ && item.z <= plan.mezzanine.maxZ ? plan.mezzanine.height : plan.building.height) - elevation) / (item.scaleY || 1) : undefined;
      const panelBacking = climbingPanelBacking(item, room, plan);
      const type = assetType(item);
      const plankScaleY = type?.walkableHeight && type.curveRise ? item.scaleY : undefined;
      const modelKey = [plankScaleY, room.template, item.kind, color, room.matColor, room.accentColor, item.variant, item.finish, suspension, panelBacking, ["diningTable", "foodPlates"].includes(item.kind) ? room.food : ""].join(":");
      if (object && object.userData.modelKey !== modelKey) {
        detachFurnitureScreen(item.id);
        disposeObject(object); objects.delete(item.id); object = null;
      }
      if (!object) {
        furnishingsChanged = true;
        object = createFurniture(item.kind, { color, food: room.food, accentColor: room.accentColor, matColor: room.matColor, variant: item.variant, suspension, panelBacking, plankScaleY, render, compact });
        object.userData.originalScale = object.scale.clone();
        applyAssetAppearance(object, { ...item, color: item.kind === "lowEdgeLight" ? undefined : color });
        applyBakedFurnitureOcclusion(object, item.kind);
        prepareStaticModel(object);
        const common = commonFunctionForItem(item);
        if (common) object.add(commonFunctionMarker(common, furnitureType(item.kind).height));
        if (!furnitureType(item.kind)?.mount && !["rug", "loungeRug"].includes(item.kind)) object.add(furnitureContactShadow(item.kind));
        object.userData.modelKey = modelKey;
        object.userData.itemId = item.id;
        object.userData.roomProp = Boolean(type?.prop);
        object.userData.roomFurnishing = Boolean(type && !type.prop && !type.walkableHeight &&
          !type.connectedSurface && item.kind !== STARTRACK_CREW_BENCH);
        objectLayer.add(object);
        objects.set(item.id, object);
      }
      if (item.kind === STARTRACK_CREW_BENCH) crewBenches.push(object);
      const scale = assetScale(item);
      object.scale.copy(object.userData.originalScale).multiply(new THREE.Vector3(scale.x, scale.y, scale.z));
      object.position.set(item.x, elevation, item.z);
      object.userData.roomLevel = item.level || 0;
      const stairs = plan.stairs;
      object.userData.stairAccent = item.kind === "lowEdgeLight" && !item.level && stairs &&
        item.x >= stairs.minX && item.x <= stairs.maxX && item.z >= stairs.minZ && item.z <= stairs.maxZ + 0.04 &&
        Math.abs((item.elevation || 0) - (stairs.maxZ - item.z) * stairs.height / (stairs.maxZ - stairs.minZ)) < 0.1;
      object.rotation.y = item.rotation * Math.PI / 2;
      const contactShadow = object.getObjectByName("furniture-contact-shadow");
      if (contactShadow) contactShadow.visible = atmosphere.shadows;
      if (item.kind === "memory" && object.userData.title !== item.title) {
        const previousLabel = object.getObjectByName("memory-title");
        if (previousLabel) disposeObject(previousLabel);
        const titleLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.18), new THREE.MeshBasicMaterial({ map: labelTexture(item.title || "추억 액자", "#fff2d8") }));
        titleLabel.name = "memory-title";
        titleLabel.position.set(0, 0.36, 0.06);
        object.add(titleLabel);
        object.userData.title = item.title;
      }
      if (item.kind === "memory" && object.userData.photo !== item.photo) {
        const previousPhoto = object.getObjectByName("memory-photo");
        if (previousPhoto) disposeObject(previousPhoto);
        const photoGroup = new THREE.Group();
        photoGroup.name = "memory-photo";
        object.add(photoGroup);
        addPhoto(photoGroup, item.photo, 0.77, 0.65, 0, 0.94, 0.08);
        object.userData.photo = item.photo;
      }
    }
    yield;
    displays.forEach(positionScreen);
    showSelection(selectedId == null ? null : room.items.find((item) => item.id === selectedId));
    if (resetCamera || zoom !== nextZoom || shellChanged || flightChanged || christmasPreviewChanged) {
      if (resetCamera) cameraControls.reset();
      view = nextView; zoom = nextZoom; floorView = nextFloorView; cameraReset = nextCameraReset; resize();
    }
    if (!interactive) renderer.domElement.style.cursor = "default";
    const walking = view === "firstPerson" || view === "thirdPerson";
    if (roomChanged || (!flight && (resetCamera || flightChanged)) || walking !== walkthrough.active()) {
      renderer.shadowMap.needsUpdate = true;
    }
    const frontage = flight ? presentedFrontage : view === "front";
    updatePresentation(frontage, !frontage && (walking || view === "grandstand" || Boolean(flight?.fromWalking)), interactive);
    if (greetingLayoutChanged) rebuildGreetings();
    if (!walking || !interactive || greetingLayoutChanged) resetGarden();
    if (roomChanged || shellChanged || furnishingsChanged) rebuildProximityHighlights(plan.proximityHighlights);
    if (roomChanged || shellChanged || furnishingsChanged || avatarsChanged) {
      clearVisitBatches();
      wallOcclusion = undefined;
      rebuildInteractionTargets();
    }
    if (!walking || !callbacks.isPlayMode?.()) clearVisitBatches();
    yield;
    scene.updateMatrixWorld(true);
    walkthrough.update(view, room.avatarColor, interactive, {
      preservePose: callbacks.preserveWalkPose?.(), playing: callbacks.isPlayMode?.(),
      allowFlightLook: Boolean(flight?.fromFrontage && view === "firstPerson")
    });
    updateRoomLighting(shellChanged || furnishingsChanged || avatarsChanged || reflectionsChanged);
    applyRealtimeState();
    rebuildSpeech();
    if (shellChanged || furnishingsChanged || avatarsChanged || preparationInvalidated || (preparing && (view === "front" || walking))) prepareAssets();
    render();
  }

  function updatePresentation(frontage, walking, interactive) {
    const greeterPoseChanged = roomArchitectureStyle(room) === "startrack" && presentedFrontage !== frontage;
    presentedFrontage = frontage;
    if (greeterPoseChanged) rebuildGreetings();
    const showExterior = frontage ? callbacks.showPreviewExterior?.() !== false : walking || view === "exterior";
    const indoorPreview = frontage && roomArchitectureStyle(room) === "startrack" && showExterior;
    horizon.group.visible = (!frontage || indoorPreview) && Boolean(getRoomLayout(room).island);
    horizon.setEdgeFade(frontage && !indoorPreview);
    if (showExterior !== presentedExterior) {
      presentedExterior = showExterior;
      renderer.shadowMap.needsUpdate = true;
    }
    const levelVisible = (level) => walking || floorView === "all" || (floorView === "mezzanine") === (level === 1);
    shell.traverse((object) => {
      if (object.name === "floating-island") object.visible = !frontage && levelVisible(0);
      else if (object.userData.terraceEdging) object.visible = !frontage;
      else if (object.userData.entrance) object.visible = levelVisible(0);
      else if (object.userData.exteriorOnly) object.visible = showExterior;
      else if (object.userData.exteriorDetail) object.visible = walking || showExterior;
      else if (object.userData.walkthroughOnly) object.visible = walking || indoorPreview || (showExterior && Boolean(object.userData.buildingWall));
      else if (object.userData.overhead) object.visible = walking || floorView === "all";
      else if (object.userData.mezzanine) object.visible = walking || floorView !== "ground";
    });
    const display = frontage && roomArchitectureStyle(room) !== "startrack" ? getDioramaBounds(getRoomLayout(room)) : null;
    room.items.forEach((item) => {
      const object = objects.get(item.id);
      if (!object) return;
      const size = footprint(item);
      object.visible = (object.userData.stairAccent ? walking || floorView !== "ground" : levelVisible(object.userData.roomLevel)) && (!display || (
        item.x - size.width / 2 >= display.minX && item.x + size.width / 2 <= display.maxX &&
        item.z - size.depth / 2 >= display.minZ && item.z + size.depth / 2 <= display.maxZ
      ));
    });
    for (const { laptop, projection } of displays.values()) {
      if (laptop) laptop.visible = objects.get(projection.assetId)?.visible ?? false;
    }
    mascotLayer.children.forEach((object) => { object.visible = levelVisible(object.userData.roomLevel); });
    updateGreetingVisibility();
    identityLayer.children.forEach((object) => { object.visible = levelVisible(object.userData.roomLevel || 0); });
    if (indicator) indicator.visible = interactive && !walking && view !== "exterior" && Boolean(room.items.find((item) => item.id === selectedId &&
      levelVisible(item.level || 0)));
    sceneLights.sync();
  }

  function updateRoomLighting(force = false) {
    const atmosphere = room.atmosphere || DEFAULT_ATMOSPHERE;
    const atmosphereKey = JSON.stringify([atmosphere, presentedFrontage, outdoorLight, generalLighting]);
    if (force || lastAtmosphere !== atmosphereKey) {
      const { building, terrace } = getRoomLayout(room);
      updateLighting(outdoorLight ? { ...atmosphere, outdoorLight } : atmosphere, scene, presentedFrontage, roomArchitectureStyle(room),
        { generalLighting, building, terrace, metalReflections: roomArchitectureStyle(room) === "startrack" ? startrackReflections?.texture : undefined });
      skyOrb.update(outdoorLight, outdoorLightSource.position, presentedFrontage);
      renderer.shadowMap.needsUpdate = true;
      lastAtmosphere = atmosphereKey;
      crewViews.lighting++;
    }
    sceneLights.sync();
  }

  function floorPoint(event, elevation = 0) {
    const { width, height, toLocal } = clubhouseViewport(renderer.domElement);
    const { x, y } = toLocal(event.clientX, event.clientY);
    pointer.set(x / width * 2 - 1, -y / height * 2 + 1);
    raycaster.setFromCamera(pointer, walkthrough.active() ? walkthrough.camera : activePreviewCamera());
    plane.constant = -elevation;
    return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  function restoreFurniture() {
    room.items.forEach(item => objects.get(item.id)?.position.set(item.x, placedItemElevation(item, room), item.z));
    showSelection(room.items.find(item => item.id === selectedId));
  }

  function onDown(event) {
    if (callbacks.canInteract?.() === false || !room || ![0, 1, 2].includes(event.button)) return;
    if (!walkthrough.active() && view !== "front" && (callbacks.canEdit?.() ?? true) && cameraControls.onTouchDown(event)) {
      if (drag?.moved) {
        restoreFurniture();
        sceneLights.refresh();
        renderer.shadowMap.needsUpdate = true;
        render();
      }
      drag = null;
      return;
    }
    if (drag) return;
    if (event.isPrimary === false && !(event.pointerType === "touch" && walkthrough.active())) return;
    if (view === "front") {
      stopPreviewDolly();
      if (event.button === 0 && !event.shiftKey && event.pointerType === "mouse" && cameraControls.onDown(event)) {
        container.focus({ preventScroll: true });
      }
      return;
    }
    if (walkthrough.active() && event.button !== 0) return;
    renderer.domElement.setAttribute("data-ph-capture-attribute-action", walkthrough.active() ? "space_walk_look" : "space_object_select");
    if (walkthrough.onDown(event)) return;
    container.focus({ preventScroll: true });
    if (event.button !== 0 || event.shiftKey) {
      cameraControls.onDown(event);
      return;
    }
    floorPoint(event);
    const editable = callbacks.canEdit?.() ?? true;
    const hitId = pickRoomItem(raycaster.intersectObjects([objectLayer, identityLayer, shell].filter(Boolean), true), editable);
    const id = editable && isFixedMapItem(room, hitId) ? null : hitId;
    const item = room.items.find((entry) => entry.id === id);
    if (!item || !editable) {
      cameraControls.onDown(event, id);
      return;
    }
    if (event.pointerType === "touch" && item.id !== selectedId) {
      cameraControls.onDown(event, item.id);
      return;
    }
    callbacks.onSelect(item.id);
    const point = floorPoint(event, placedItemElevation(item, room));
    if (!point) return;
    drag = { id: item.id, start: item, x: event.clientX, y: event.clientY, offsetX: item.x - point.x, offsetZ: item.z - point.z, candidate: item, moved: false, pointerId: event.pointerId };
    renderer.domElement.setPointerCapture(event.pointerId);
    container.focus({ preventScroll: true });
  }

  function onMove(event) {
    if (callbacks.canInteract?.() === false) return;
    if (walkthrough.onMove(event)) return;
    if (cameraControls.onMove(event, zoom)) return;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5 && !drag.moved) return;
    const point = floorPoint(event, placedItemElevation(drag.start, room));
    if (!point) return;
    drag.moved = true;
    drag.candidate = { ...drag.start, x: snapPosition(point.x + drag.offsetX), z: snapPosition(point.z + drag.offsetZ) };
    const object = objects.get(drag.id);
    object.position.set(drag.candidate.x, placedItemElevation(drag.start, room) + 0.04, drag.candidate.z);
    for (const attached of transformAttachedItems(room.items, drag.id, drag.candidate)) {
      if (attached.id === drag.id) continue;
      objects.get(attached.id)?.position.set(attached.x, placedItemElevation(attached, room), attached.z);
    }
    showSelection(drag.candidate, canPlace(drag.candidate, room.items, room));
    renderer.domElement.style.cursor = "grabbing";
    sceneLights.refresh();
    renderMoving();
  }

  function endDrag(event) {
    if (callbacks.canInteract?.() === false) return;
    if (walkthrough.onUp(event)) return;
    const orbiting = cameraControls.isDragging();
    if (cameraControls.onUp(event)) {
      if ((orbiting || view === "front") && settleTimer === undefined) render();
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) return;
    const previous = drag;
    drag = null;
    if (previous.moved) renderer.shadowMap.needsUpdate = true;
    const cancelled = event.type === "pointercancel" || event.type === "lostpointercapture";
    if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    renderer.domElement.style.cursor = "grab";
    if (previous.moved && !cancelled && canPlace(previous.candidate, room.items, room)) {
      callbacks.onMove(previous.id, previous.candidate.x, previous.candidate.z);
    } else {
      if (previous.moved && !cancelled) callbacks.onInvalid();
      restoreFurniture();
    }
    sceneLights.refresh();
    render();
  }

  function onWheel(event) {
    if (callbacks.canInteract?.() === false || view === "front" || walkthrough.active()) return;
    if (drag) { event.preventDefault(); return; }
    cameraControls.onWheel(event, zoom);
  }

  function activePreviewCamera() {
    if (view === "grandstand") return grandstandCamera;
    if (view === "front") return previewCamera;
    if (focusBuilding && room?.template === CHRISTMAS_TEMPLATE && ["perspective", "top", "site"].includes(view)) return christmasEditorCamera;
    return camera;
  }

  function movePreview(time) {
    const seconds = lastPreviewMove === undefined ? 1 / 60 : Math.min((time - lastPreviewMove) / 1000, 0.05);
    lastPreviewMove = time;
    const sideways = Number(previewKeys.has("KeyD")) - Number(previewKeys.has("KeyA"));
    const forward = Number(previewKeys.has("KeyW")) - Number(previewKeys.has("KeyS"));
    const vertical = Number(previewKeys.has("KeyE")) - Number(previewKeys.has("KeyQ"));
    const directionLength = Math.hypot(sideways, forward, vertical);
    if (!directionLength || !renderWidth || !renderHeight) return;
    previewNavigating = true;
    previewCamera.getWorldDirection(previewForward);
    previewForward.y = 0;
    previewForward.normalize();
    previewRight.set(-previewForward.z, 0, previewForward.x);
    const distance = PREVIEW_MOVE_SPEED * seconds / directionLength;
    previewCamera.position.addScaledVector(previewForward, forward * distance).addScaledVector(previewRight, sideways * distance);
    previewCamera.position.y = Math.max(0.35, previewCamera.position.y + vertical * PREVIEW_LIFT_SPEED * seconds / directionLength);
    previewCamera.updateMatrixWorld();
  }

  function stopPreviewDolly() {
    if (!previewDolly) return;
    previewDolly = undefined;
    previewNavigating = true;
  }

  function advancePreviewDolly(time) {
    if (!previewDolly || view !== "front" || !room) return false;
    if (!canvasOnScreen || document.hidden || reduceMotion?.matches) {
      stopPreviewDolly();
      return false;
    }
    previewDolly.startedAt ??= time;
    const progress = Math.min(1, (time - previewDolly.startedAt) / previewDolly.shot.duration);
    const lens = frameRoomPreviewTour(previewCamera, getRoomLayout(room), previewDolly.shot.id, previewCamera.aspect, progress);
    if (lens) {
      previewLens = lens;
      previewLook.setFromQuaternion(previewCamera.quaternion);
      setRoomFrontLens(previewCamera, lens, previewCamera.aspect, previewWideAngle);
    }
    if (!lens || progress === 1) previewDolly = undefined;
    return Boolean(previewDolly);
  }

  function stopPreviewMovement() {
    previewKeys.clear();
    lastPreviewMove = undefined;
  }

  function onPreviewKeyDown(event) {
    if (view !== "front" || !room || callbacks.canInteract?.() === false ||
      event.target !== container || event.altKey || event.ctrlKey || event.metaKey) return;
    const reset = event.key === "Home";
    if (!reset && !PREVIEW_MOVE_KEYS.has(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    stopPreviewDolly();
    if (reset) {
      previewTourCue = undefined;
      stopPreviewMovement();
      previewNavigating = false;
      cameraControls.reset();
      updateCamera(false);
    } else {
      previewKeys.add(event.code);
    }
    render();
  }

  function onPreviewKeyUp(event) {
    if (previewKeys.delete(event.code) && !previewKeys.size) lastPreviewMove = undefined;
  }

  function onContextMenu(event) { if (view !== "front" && callbacks.canInteract?.() !== false) event.preventDefault(); }

  function onContextLost(event) {
    event?.preventDefault();
    preparationGeneration += 1;
    preparing = false;
    preparationInvalidated = false;
    cancelAnimationFrame(templateFrame);
    templateFrame = 0;
    queuedTemplateUpdate = undefined;
    finishTemplateTransition();
    callbacks.onError();
    finishInitialPreview();
  }
  function updateSigns() {
    const signName = callbacks.getSignName?.()?.trim() || room?.name?.trim() || "우리 공간";
    for (const sign of signs) updateClubhouseSign(sign, signName, !reduceMotion?.matches);
  }
  function onSignMotionChange() { updateSigns(); render(); }
  function stopAmbientTimers() {
    window.clearTimeout(signTimer);
    window.clearTimeout(christmasTimer);
  }
  function onSceneVisibilityChange() {
    if (document.hidden) {
      showYoutubeScreen(null);
      resetFrameQuality();
      stopAmbientTimers();
    } else render();
  }
  const signObserver = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
    canvasOnScreen = entry.isIntersecting;
    if (canvasOnScreen) render();
    else {
      showYoutubeScreen(null);
      stopAmbientTimers();
    }
  });
  signObserver?.observe(container);
  reduceMotion?.addEventListener?.("change", onSignMotionChange);
  // A window resize can still see the pre-rotation layout. Measure the settled canvas instead.
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  container.addEventListener("keydown", onPreviewKeyDown);
  container.addEventListener("keyup", onPreviewKeyUp);
  container.addEventListener("blur", stopPreviewMovement);
  window.addEventListener("blur", stopPreviewMovement);
  document.addEventListener("visibilitychange", stopPreviewMovement);
  document.addEventListener("visibilitychange", onSceneVisibilityChange);
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", walkthrough.onLeave);
  renderer.domElement.addEventListener("pointerup", endDrag);
  renderer.domElement.addEventListener("pointercancel", endDrag);
  renderer.domElement.addEventListener("lostpointercapture", endDrag);
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  renderer.domElement.addEventListener("contextmenu", onContextMenu);
  watchDisplayPixelRatio();
  measureDisplayRefresh();
  resize();

  return {
    setPreviewTourShot(cue) {
      if (previewTourCue === cue) return;
      const previous = previewTourCue;
      previewTourCue = cue;
      if (disposed || view !== "front") return;
      if (!previous && !cue) return;
      if (cue && previous?.shot === cue.shot && !cue.moving) {
        stopPreviewDolly();
        return;
      }
      previewDolly = undefined;
      stopPreviewMovement();
      previewNavigating = false;
      if (cue?.moving && !flight) previewDolly = { shot: cue.shot };
      updateCamera();
    },
    installDeveloperTools(create) {
      if (disposed) return undefined;
      scene.userData.removeDeveloperTools?.();
      const tools = create({ renderer, scene, container, crewBenches, render, isWalking: walkthrough.active });
      const beforeRender = scene.onBeforeRender;
      const draw = rendering.render;
      let inspection;
      tools.prepareFrame = (camera, horizonCamera, time) => {
        const viewCamera = tools.view(camera, horizonCamera) ?? camera;
        inspection = { camera, viewCamera, time };
        return viewCamera;
      };
      rendering.render = (camera, atmosphere, options) => {
        const frame = inspection;
        inspection = undefined;
        if (frame?.camera !== camera) return draw.call(rendering, camera, atmosphere, options);
        const finish = tools.beginFrame(frame.viewCamera, frame.time);
        try {
          return draw.call(rendering, frame.viewCamera, atmosphere, options);
        } finally {
          finish?.();
        }
      };
      scene.onBeforeRender = (activeRenderer, activeScene, drawCamera, target) =>
        beforeRender(activeRenderer, activeScene, tools.baseCamera(drawCamera) ?? drawCamera, target);
      scene.userData.developerTools = tools;
      const remove = () => {
        if (scene.userData.developerTools !== tools) return;
        delete scene.userData.developerTools;
        delete scene.userData.removeDeveloperTools;
        scene.onBeforeRender = beforeRender;
        rendering.render = draw;
        tools.dispose();
        if (!disposed) render();
      };
      scene.userData.removeDeveloperTools = remove;
      render();
      return remove;
    },
    update,
    async prepareInitialPreview(...args) {
      const steps = updateSceneSteps(...args);
      let started = performance.now();
      while (!steps.next().done) {
        if (disposed) return;
        if (performance.now() - started < 7) continue;
        // Use a new task so queued scroll/click events can run between build slices.
        await new Promise(resolve => setTimeout(resolve, 0));
        if (disposed) return;
        started = performance.now();
      }
      if (disposed) return;
      // Driver support lets shader linking finish without blocking the first onscreen draw.
      if (renderer.extensions.has("KHR_parallel_shader_compile")) await rendering.compile(activePreviewCamera());
      if (disposed) return;
      previewBuilding = false;
      await new Promise(resolve => {
        previewFrameDone = resolve;
        render();
      });
    },
    setStudioWideAngle(value) {
      const next = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 100) : 0;
      if (next === studioWideAngle) return;
      studioWideAngle = next;
      if (canUseStudioCamera()) updateCamera();
    },
    turnStudioCamera(direction) {
      if (canUseStudioCamera() && (direction === -1 || direction === 1) && cameraControls.turn(direction * Math.PI / 4)) updateCamera();
    },
    // 랜딩 첫 화면처럼 조작 없이 보여 주는 미리보기가 매 프레임 카메라를 조금씩 돌린다.
    orbitBy(angle) {
      if (!room || flight || !Number.isFinite(angle) || ["front", "firstPerson", "thirdPerson"].includes(view)) return;
      if (!cameraControls.turn(angle)) return;
      updateCamera(false);
      renderMoving();
    },
    setPreviewWideAngle(value) {
      if (previewWideAngle === value) return;
      previewWideAngle = value;
      if (view === "front" && previewLens) {
        setRoomFrontLens(previewCamera, previewLens, previewCamera.aspect, value);
        render();
      }
    },
    setOutdoorLight(light) {
      outdoorLight = light;
      horizon.update(light);
      sky.update(light);
      if (room) {
        updateRoomLighting();
        render();
      }
    },
    setGeneralLighting(enabled) {
      if (generalLighting === enabled) return;
      generalLighting = enabled;
      if (room) {
        updateRoomLighting();
        render();
      }
    },
    setActivityExhibit(exhibit) {
      const next = exhibit === undefined ? undefined : { status: exhibit.status, records: exhibit.status === "ready" ? exhibit.records : [] };
      const key = JSON.stringify(next);
      if (key === activityExhibitKey) return;
      activityExhibit = next;
      activityExhibitKey = key;
      if (room && !templateFrame) updateScene(room, selectedId, view, zoom, floorView, cameraReset, flight?.job);
    },
    setSpeech(messages) { speechMessages = messages; rebuildSpeech(); render(); },
    setGreetingMembers(members = []) {
      greetingMembers = members;
      rebuildGreetings();
      if (room) updateRoomLighting(true);
      render();
    },
    setPlayerAppearance(appearance) {
      renderer.shadowMap.needsUpdate = true;
      walkthrough.setPlayerAppearance(appearance);
    },
    refreshCatalog() {
      if (!room) return;
      displays.forEach(positionScreen);
      rebuildInteractionTargets();
      remotePlayers.refresh();
      walkthrough.refreshInteractions();
    },
    setRealtime, capturePhoto, setScreenProjection, setYoutubeScreen, setNearbyVideos, setChristmasEvent,
    requestVisitPointerLock: walkthrough.requestVisitPointerLock,
    setWalkInputBlocked: walkthrough.setInputBlocked,
    setPostProcessing(enabled) {
      if (direct && rendering.setPostProcessing(enabled ?? true)) render();
    },
    setEffectsMuted: walkthrough.setEffectsMuted,
    setWalkStick: walkthrough.setStick,
    chooseWalkInteraction: walkthrough.chooseInteraction,
    command: (action) => { if (callbacks.canInteract?.() !== false) walkthrough.command(action); },
    dispose() {
      disposed = true;
      finishInitialPreview();
      christmasGeneration += 1;
      stopAmbientTimers();
      christmasWorld?.dispose();
      setScreenProjection([]);
      setYoutubeScreen(null);
      avatarVideos.dispose();
      preparationGeneration += 1;
      cancelAnimationFrame(animationFrame);
      cancelAnimationFrame(templateFrame);
      cancelAnimationFrame(refreshProbe);
      resetFrameQuality();
      pixelRatioMedia?.removeEventListener("change", onDisplayPixelRatioChange);
      clearTemplateSync();
      window.clearTimeout(settleTimer);
      signObserver?.disconnect();
      reduceMotion?.removeEventListener?.("change", onSignMotionChange);
      unsubscribeRealtime?.(); remotePlayers.dispose();
      scene.userData.removeDeveloperTools?.();
      walkthrough.dispose();
      clearWater();
      cameraControls.reset();
      observer.disconnect();
      container.removeEventListener("keydown", onPreviewKeyDown);
      container.removeEventListener("keyup", onPreviewKeyUp);
      container.removeEventListener("blur", stopPreviewMovement);
      window.removeEventListener("blur", stopPreviewMovement);
      document.removeEventListener("visibilitychange", stopPreviewMovement);
      document.removeEventListener("visibilitychange", onSceneVisibilityChange);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", walkthrough.onLeave);
      renderer.domElement.removeEventListener("pointerup", endDrag);
      renderer.domElement.removeEventListener("pointercancel", endDrag);
      renderer.domElement.removeEventListener("lostpointercapture", endDrag);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("contextmenu", onContextMenu);
      roomDetail.dispose();
      rendering.dispose();
      horizon.dispose();
      skyOrb.dispose();
      sky.dispose();
      sceneLights.dispose();
      startrackReflections?.dispose();
      clearGreetings();
      clearVisitBatches();
      disposeObject(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  };
}

const furnitureThumbnailCache = new Map();

export async function createFurnitureThumbnails(signal, { kind: onlyKind, onPreview } = {}) {
  const missingKinds = CATALOG.filter(({ kind, placeable }) =>
    placeable && (!onlyKind || onlyKind === kind) && !furnitureThumbnailCache.has(kind));
  if (signal?.aborted || missingKinds.length === 0) return Object.fromEntries(furnitureThumbnailCache);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(180, 140);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9e9cbb, 2.6));
  const light = new THREE.DirectionalLight(0xfff0df, 3);
  light.position.set(-4, 8, 5);
  scene.add(light);
  const camera = new THREE.OrthographicCamera(-1.8, 1.8, 1.4, -1.4, 0.1, 30);
  try {
    for (const [index, { kind }] of missingKinds.entries()) {
      await new Promise((resolve) => window.setTimeout(resolve, 16));
      if (signal?.aborted) break;
      if (furnitureThumbnailCache.has(kind)) continue;
      const object = createFurniture(kind);
      scene.add(object);
      const bounds = new THREE.Box3().setFromObject(object);
      const center = bounds.getCenter(new THREE.Vector3());
      camera.position.copy(center).add(new THREE.Vector3(4, 3.2, 5));
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const projected = new THREE.Box2();
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        projected.expandByPoint(new THREE.Vector2(point.x, point.y));
      }
      const size = projected.getSize(new THREE.Vector2());
      const halfHeight = Math.max(size.y, size.x / (180 / 140)) * 0.57;
      camera.left = -halfHeight * 180 / 140; camera.right = -camera.left;
      camera.top = halfHeight; camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      furnitureThumbnailCache.set(kind, renderer.domElement.toDataURL("image/png"));
      scene.remove(object);
      disposeObject(object);
      if (index === 3 && missingKinds.length > 4) onPreview?.(Object.fromEntries(furnitureThumbnailCache));
    }
  } finally { renderer.dispose(); renderer.forceContextLoss(); }
  return Object.fromEntries(furnitureThumbnailCache);
}
