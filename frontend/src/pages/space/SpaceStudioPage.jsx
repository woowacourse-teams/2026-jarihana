import { createUuid } from "../../shared/uuid.js";
import { STARTRACK_CREW_BENCH } from "./startrackCrewExhibit";
import { canAddFurniture, capabilitiesFor, furnitureType } from "../../features/group-space/furnitureCatalog.js";
import { useQuery } from "@tanstack/react-query";
import { fetchDefaultSpaceBlueprint } from "../../features/group-space/api.js";
import { ThemeCatalogStatus, ThemePreview } from "./ClubhouseThemePicker.jsx";
import { useFurnitureCatalog, useSpaceTemplates } from "../../features/group-space/hooks.js";
import { Button, ErrorState, IconButton as SharedIconButton, Modal, Skeleton } from "../../shared/ui/index.js";
import { clubhouseLayout } from "./clubhouseLayouts.js";
import { useClubhouseTouch } from "./clubhouseViewport.js";
import { ClubhouseSettings } from "./ClubhouseSettings.jsx";
import { ClubhouseHint } from "./ClubhouseHint.jsx";
import { EditorCatalog, EditorPaint, FurnitureFilters } from "./ClubhouseEditorTools.jsx";
import { ClubhouseConfirm, ClubhouseMenuButton, ExitMenuRow, MenuBack, MenuRow, MenuSwitch } from "./ClubhouseMenu.jsx";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";
import { useRoomRealtime } from "../../features/group-space/realtime/useRoomRealtime.js";
import { projectorReservation, screenSharesOf } from "../../features/group-space/realtime/protocol.js";
import { RoomPhotoDialog } from "./RoomPhotoDialog.jsx";
import { YoutubeWatchDialog } from "./YoutubeWatchDialog.jsx";
import { ProjectorDialog, ScreenShareList } from "./ProjectorDialog.jsx";
import { useRoomMedia } from "./useRoomMedia.js";
import { ScreenShareSettingsDialog } from "./ScreenShareSettingsDialog.jsx";
import { RoomConnectionToast } from "./RoomConnectionToast.jsx";
import { listenToRoomPlaySounds } from "./roomPlayAudio.js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link } from "react-router";
import {
  EyeOff, Camera, Armchair, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpFromLine, BookOpen, Box,
  Check, CircleAlert, CircleHelp, Crosshair, Dices, Ellipsis, ExternalLink, Flower2, Grid2X2, House, Image, LampDesk, LampFloor, Lightbulb, LightbulbOff, List, Maximize, Paintbrush, Palette,
  LayoutDashboard, LoaderCircle, Minus, MousePointer2, Music, Plus, Redo2, RotateCcw, RotateCw, Save, Settings2, Users,
  Sofa, Sparkles, Sun, Trash2, Undo2, UserRound, Utensils, X
} from "lucide-react";

import ClubhousePlayHud from "./ClubhousePlayHud.jsx";
import { useVisitDiscovery } from "./ClubhouseVisitDiscovery.jsx";
import StudioVisitHud from "./StudioVisitHud.jsx";
import { SpaceStudioMenuToggle } from "./SpaceStudioMenuToggle.jsx";
import { hasSeenControlGuide } from "./clubhouseGuideSeen.js";
import { WalkJoystick } from "./WalkJoystick.jsx";
import { AssetInspector } from "./AssetInspector.jsx";
import { surfaceFootprint, transformAttachedItems } from "./assetCustomization";
import { FLOOR_MATERIALS, WALL_MATERIALS } from "./surfaceCatalog";
import { grandstandSeatCount } from "./seatedAvatar";
import { RoomCanvas } from "./RoomCanvas";
import { RoomSky, roomSkyColor } from "./RoomSky.jsx";
import { DEFAULT_OUTDOORS, OUTDOOR_MODES, OUTDOOR_PHASES, OUTDOOR_WEATHER, fixedOutdoors } from "./roomOutdoors.js";
import { useLiveOutdoors } from "./useLiveOutdoors.js";
import { DEFAULT_ROOM_ZOOM, scaleRoomZoom } from "./roomCameraZoom";
import { useGroupMusic } from "../../features/group-music/index.js";
import {
  ACCENT_COLORS, ATMOSPHERE_PRESETS, AVATAR_COLORS, CATALOG, DEFAULT_ATMOSPHERE, FOOD_OPTIONS,
  MAX_ITEMS, TEMPLATE_ATMOSPHERES, THEMES,
  applyRoomTemplate, canPlace, createInitialRoom, editableItemCount, findOpenPosition, historyReducer,
  isFixedMapItem, isSafeRecordLink, loadRoom, readSavedRoom, restoreCommonFunctionAssets, sameRoom, saveRoom, snapPosition, validateRoom
} from "./roomState";
import { christmasFrontYard, geometryVersion, getRoomLayout, roomArchitectureStyle, ROOM_BLUEPRINT, hasStartrackStageScreen } from "./roomLayout";
import { featureForRoomItem, ROOM_LIGHT_SWITCH_ID, ROOM_LIGHT_TOGGLE_ACTION, SPEECH_DURATION_MS, STARTRACK_STAGE_SCREEN } from "./clubhouseInteractions";
import { COMMON_FUNCTION_ASSETS, commonAssetStatus, commonFunctionForItem } from "./commonFunctionAssets";
import { prepareRoomPhoto } from "./roomPhoto";
import { CHRISTMAS_TEMPLATE } from "../../features/group-space/christmasPlacement";
import { ChristmasActivities, useChristmasActivities } from "./christmas/ChristmasActivities.jsx";
import "./studio-hud-theme.css";
import "./space-studio.css";
import "./clubhouse-editor.css";

const POST_PROCESSING_KEY = "jarihana.space.postProcessing";

const CATEGORIES = [
  { id: "clubhouse", label: "아지트", icon: House },
  { id: "essentials", label: "공통 기능", shortLabel: "공통", icon: LayoutDashboard },
  { id: "furniture", label: "가구", icon: Armchair },
  { id: "surfaces", label: "벽과 바닥", shortLabel: "벽·바닥", icon: Grid2X2 },
  { id: "atmosphere", label: "분위기", icon: Sun },
  { id: "memories", label: "추억 소품", shortLabel: "추억", icon: Image },
  { id: "personal", label: "내 자리", icon: UserRound }
];
const addFurniture = { id: "furniture", label: "가구 추가", icon: Plus };
const roomTools = [
  { id: "surfaces", label: "벽과 바닥", icon: Palette },
  { id: "atmosphere", label: "분위기", icon: LampDesk }
];
const moreEditorCategories = [
  { id: "essentials", label: "공통 기능" },
  { id: "memories", label: "추억", accessibleLabel: "추억 소품" },
  { id: "personal", label: "모임 설정", accessibleLabel: "내 자리" },
  { id: "clubhouse", label: "아지트 변경", accessibleLabel: "건물 변경" }
];
const ITEM_ICONS = { activityBoard: Image, clubDashboard: LayoutDashboard, sofa: Sofa, armchair: Armchair, table: Box, bookshelf: BookOpen,
  plant: Flower2, rug: Grid2X2, stool: Box, memory: Image, bench: Sofa, startrackBench: Sofa, beanbag: Armchair, diningTable: Utensils, gameTable: Dices, gameShelf: BookOpen, gameChair: Armchair, floorLamp: LampFloor, roundChair: Armchair, clubSofa: Sofa, gameCredenza: BookOpen, loungeRug: Grid2X2, musicConsole: Music };
const COMMON_COLLECTIONS = new Map([
  ["essentials", "공통 기능"], ["common", "가구·조명"], ["props", "상판·선반 소품"], ["architecture", "벽·천장 장식"]
]);
const FUNCTION_ICONS = { dashboard: LayoutDashboard, activities: Image, music: Music };
const COLOR_NAMES = ["파란 후드", "라일락 후드", "초록 후드", "살구 후드"];
const ATMOSPHERE_RANGES = [
  { field: "ambient", label: "공간 밝기", max: 150, step: 5, unit: "%", action: "space_ambient_change" },
  { field: "sunlight", label: "햇빛 밝기", max: 150, step: 5, unit: "%", action: "space_sunlight_change" },
  { field: "warmth", label: "빛의 따뜻함", max: 100, step: 5, unit: "%", action: "space_light_warmth_change" },
  { field: "sunAngle", label: "햇빛 방향", max: 360, step: 15, unit: "°", action: "space_sun_angle_change" },
  { field: "lamps", label: "전구 밝기", max: 150, step: 5, unit: "%", action: "space_lamp_brightness_change" },
  { field: "shadowSoftness", label: "그림자 부드러움", max: 100, step: 5, unit: "%", action: "space_shadow_softness_change" }
];

function readInitialRoom(blueprint) {
  try { return loadRoom(window.localStorage, blueprint); }
  catch { return { room: createInitialRoom("lounge", { blueprint }), warning: "브라우저 저장소를 사용할 수 없어요." }; }
}

function IconButton({ label, action, children, className = "", ...props }) {
  return (
    <button aria-label={label} className={`space-icon-button ${className}`} title={label}
      data-ph-capture-attribute-action={action} type="button" {...props}>
      {children}
    </button>
  );
}

function EditorCategoryButton({ entry, onSelect, disabled }) {
  const { id, label, icon: Icon } = entry;
  const isFurniture = id === "furniture";
  return <Button variant={isFurniture ? "primary" : "tertiary"} disabled={disabled}
    data-ph-capture-attribute-action="space_category_select" onClick={() => onSelect(id)}>
    <Icon size={19} aria-hidden="true" />{label}
  </Button>;
}

const editorDialogTitles = { menu: "아지트 메뉴", settings: "화면과 소리", help: "조작 도움말", more: "꾸미기 더 보기" };

function EditorDialog({ dialog, open, onSelect, onExit, onMusic, onHide, settings, touch }) {
  const menuAction = useRef(null);
  useLayoutEffect(() => {
    menuAction.current?.focus({ preventScroll: true });
  }, [dialog]);
  const close = () => open(null);
  return <Modal open={Boolean(editorDialogTitles[dialog])} title={editorDialogTitles[dialog]} onClose={close}
    panelClassName={dialog === "more" ? "clubhouse-dialog clubhouse-editor-more" : "clubhouse-dialog clubhouse-hud-menu"}>
    {(dialog === "settings" || dialog === "help") &&
      <MenuBack ref={menuAction} onClick={() => open("menu")} />}
    {dialog === "menu" && <nav aria-label="아지트 메뉴">
      <MenuRow ref={menuAction} icon={Settings2} title="화면과 소리"
        detail={[settings.onLayoutChange && "화면 디자인", "시점", settings.lighting.change && "조명", settings.music.change && "음악", "효과음"].filter(Boolean).join(" · ")}
        action="space_play_settings_toggle" onClick={() => open("settings")} />
      <MenuRow icon={Paintbrush} title="공간 이름 편집" action="space_category_select" onClick={() => onSelect("personal")} />
      <MenuRow icon={CircleHelp} title="조작 도움말" action="space_play_help_open" onClick={() => open("help")} />
      <MenuRow icon={Music} title="모임 음악" action="space_music_open" onClick={onMusic} />
      <MenuRow icon={EyeOff} title="UI 접기" action="space_hud_toggle" onClick={onHide} />
      {onExit && <ExitMenuRow onClick={onExit} />}
    </nav>}
    {dialog === "settings" && <ClubhouseSettings {...settings} />}
    {dialog === "help" && <dl className="clubhouse-play-help">
      <dt>가구 이동</dt><dd>{touch ? "가구를 눌러 선택한 뒤 한 손가락으로 밀어 옮겨요." : "가구를 끌거나 선택한 뒤 방향키를 눌러요."}</dd>
      <dt>회전과 색상</dt><dd>가구를 선택하면 편집 도구가 나타나요.</dd>
      <dt>화면 조절</dt><dd>{touch ? "두 손가락을 함께 밀어 화면을 옮기고, 벌리거나 모아 확대하고 축소해요." : "빈 곳을 끌어 돌리고, 휠이나 ＋ · －로 확대하고 축소해요."}</dd>
    </dl>}
    {dialog === "more" && <div className="clubhouse-editor-dialog-options">
      {moreEditorCategories.map(({ id, label, accessibleLabel }) =>
        <Button key={id} variant="secondary" aria-label={accessibleLabel} data-ph-capture-attribute-action="space_category_select"
          onClick={() => onSelect(id)}>{label}</Button>)}
    </div>}
  </Modal>;
}

function PhotoField({ id, label, photo, busy, onChange, onRemove, uploadAction, removeAction, shared = false }) {
  return <div className="space-studio__photo-field">
    <label htmlFor={id}>{label}</label>
    {photo ? <img className="space-studio__photo-preview" src={photo} alt={label} /> :
      <div className="space-studio__photo-empty"><Image aria-hidden="true" size={26} /><span>함께한 순간을 골라 걸어 주세요.</span></div>}
    <input id={id} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
      data-ph-capture-attribute-action={uploadAction} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) onChange(file);
      }} />
    <div className="space-studio__photo-meta"><small>JPG·PNG·WebP, 5MB 이하 · {shared ? "모임원에게 공유" : "이 브라우저에만 저장"}</small>
      {photo && <button className="space-button" type="button" data-ph-capture-attribute-action={removeAction}
        onClick={onRemove}>사진 지우기</button>}
    </div>
  </div>;
}

function ColorChoices({ label, value, onChange, action }) {
  return <fieldset className="space-studio__accent-colors"><legend>{label}</legend>
    {ACCENT_COLORS.map((color) => <button key={color.value} type="button" aria-label={`${label} ${color.name}`}
      aria-pressed={value === color.value} style={{ "--choice-color": color.value }}
      data-ph-capture-attribute-action={action} onClick={() => onChange(color.value)}>
      <span />{value === color.value && <Check aria-hidden="true" size={18} />}
    </button>)}
  </fieldset>;
}

function EditorSections({ title, options, value, onChange }) {
  return <div className="clubhouse-editor-sections" role="group" aria-label={title}>
    {Object.entries(options).map(([id, label]) =>
      <button key={id} type="button" aria-pressed={value === id}
        data-ph-capture-attribute-action="space_editor_section_select" onClick={() => onChange(id)}>{label}</button>)}
  </div>;
}

function SurfaceControls({ section, atmosphere, surfaceTheme, onChange, onStart, onPreview, onCommit }) {
  return <>
    {section !== "colors" && <fieldset className="space-studio__atmosphere-section space-studio__materials"><legend>벽과 바닥 재질</legend>
      {[
        { surface: "wall", label: "벽", materials: WALL_MATERIALS },
        { surface: "floor", label: "바닥", materials: FLOOR_MATERIALS }
      ].map(({ surface, label, materials }) => <div key={surface} className="space-studio__material-field">
        <label htmlFor={`space-${surface}-material`}>{label} 재질</label>
        <select id={`space-${surface}-material`} value={atmosphere[`${surface}Material`] || "auto"}
          data-ph-capture-attribute-action={`space_${surface}_material_change`}
          onChange={(event) => onChange({ [`${surface}Material`]: event.target.value })}>
          {materials.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <AtmosphereRange field={`${surface}PatternScale`} label={`${label} 패턴 크기`} min={0.5} max={2} step={0.25} unit="배"
          action={`space_${surface}_pattern_scale_change`} value={atmosphere[`${surface}PatternScale`] || 1}
          onStart={onStart} onPreview={onPreview} onCommit={onCommit} />
      </div>)}
      {!section && <small>테마 기본 재질을 쓰거나 벽과 바닥을 따로 골라 보세요. 색상은 아래에서 바꿀 수 있어요.</small>}
    </fieldset>}
    {section !== "materials" && <fieldset className="space-studio__atmosphere-section space-studio__surface-colors"><legend>벽과 바닥 색상</legend>
      <AtmosphereColor field="wallColor" label="벽 색상" value={atmosphere.wallColor || surfaceTheme.wall}
        action="space_wall_color_change" codeAction="space_wall_color_code_change"
        onStart={onStart} onPreview={onPreview} onCommit={onCommit} />
      <button className="space-studio__surface-reset" type="button" title="벽 색상을 테마에 맞추기" aria-label="벽 색상을 테마에 맞추기"
        disabled={!atmosphere.wallColor}
        data-ph-capture-attribute-action="space_wall_color_reset" onClick={() => onChange({ wallColor: "" })}>{section ? <RotateCcw size={15} aria-hidden="true" /> : "벽 색상을 테마에 맞추기"}</button>
      <AtmosphereColor field="floorColor" label="바닥 색상" value={atmosphere.floorColor || surfaceTheme.floor}
        action="space_floor_color_change" codeAction="space_floor_color_code_change"
        onStart={onStart} onPreview={onPreview} onCommit={onCommit} />
      <button className="space-studio__surface-reset" type="button" title="바닥 색상을 테마에 맞추기" aria-label="바닥 색상을 테마에 맞추기"
        disabled={!atmosphere.floorColor}
        data-ph-capture-attribute-action="space_floor_color_reset" onClick={() => onChange({ floorColor: "" })}>{section ? <RotateCcw size={15} aria-hidden="true" /> : "바닥 색상을 테마에 맞추기"}</button>
    </fieldset>}
  </>;
}

function AtmosphereRange({ field, label, min = 0, max, step, unit, action, value, onStart, onPreview, onCommit }) {
  const id = `space-atmosphere-${field}`;
  return <div className="space-studio__range-field">
    <div className="space-studio__range-heading"><label htmlFor={id}>{label}</label><span aria-hidden="true">{value}{unit}</span></div>
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${value}${unit}`}
      data-ph-capture-attribute-action={action} onFocus={onStart} onPointerDown={onStart}
      onChange={(event) => onPreview(field, Number(event.target.value))}
      onPointerUp={onCommit} onPointerCancel={onCommit} onBlur={onCommit}
      onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) onCommit(); }} />
  </div>;
}

function AtmosphereColor({ field, label, value, action, codeAction, onStart, onPreview, onCommit }) {
  const [edit, setEdit] = useState({ source: value, draft: value });
  if (edit.source !== value) setEdit({ source: value, draft: value });
  const draft = edit.source === value ? edit.draft : value;
  const valid = /^#[0-9a-f]{6}$/i.test(draft);
  const id = `space-${field}-color`;
  return <div className="space-studio__color-control">
    <div className="space-studio__color-field"><label htmlFor={id}>{label}</label>
      <input className="space-studio__color-code" type="text" aria-label={`${label} 코드`} value={draft}
        maxLength={7} spellCheck={false} autoComplete="off" aria-invalid={!valid}
        aria-describedby={!valid ? `${id}-error` : undefined} data-ph-capture-attribute-action={codeAction}
        onFocus={onStart} onChange={(event) => {
          const next = event.target.value;
          setEdit({ source: value, draft: next });
          if (/^#[0-9a-f]{6}$/i.test(next)) onPreview(field, next.toLowerCase());
        }} onBlur={() => { if (!valid) setEdit({ source: value, draft: value }); onCommit(); }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <input id={id} type="color" value={value} data-ph-capture-attribute-action={action} onFocus={onStart}
        onChange={(event) => onPreview(field, event.target.value)} onBlur={onCommit} />
    </div>
    {!valid && <p id={`${id}-error`} className="space-studio__field-error">#과 여섯 자리 색상 코드를 입력해 주세요. 예: #EAD8C9</p>}
  </div>;
}

export function StandaloneSpaceStudioPage() {
  const catalog = useFurnitureCatalog();
  const blueprint = useQuery({ queryKey: ["space-blueprint-default", "lounge"], queryFn: () => fetchDefaultSpaceBlueprint("lounge"), retry: false });
  if (blueprint.isError) return <ErrorState title="기본 아지트 도면을 불러오지 못했어요"
    action={<Button data-ph-capture-attribute-action="group_space_retry" onClick={() => blueprint.refetch()}>다시 시도</Button>} />;
  if (catalog.isError && !catalog.data) return <ErrorState title="가구 목록을 불러오지 못했어요"
    action={<Button data-ph-capture-attribute-action="space_catalog_retry" onClick={() => catalog.refetch()}>다시 시도</Button>} />;
  if (!catalog.isFetchedAfterMount || !blueprint.data) return <div className="route-loading"><Skeleton aria-label="가구 목록 불러오는 중" /></div>;
  return <SpaceStudioPage initialBlueprint={blueprint.data} onLoadBlueprint={fetchDefaultSpaceBlueprint} catalogData={catalog.data} />;
}

export function SpaceStudioPage({ canChooseCrewBench = false, initialRoom, initialBlueprint, sharedRoom, layoutRevision = 0, memberId, onLayoutChange, catalogData, onCatalogChange, layoutError, onSave, onLoadBlueprint, canEdit: editPermission = true, groupContext, savedAt, clubhouse, christmasConfiguration, christmasEvent, sharedGiftIds }) {
  const [developer, setDeveloper] = useState({ enabled: false, scope: true, lod: true, performance: true });
  const [studioMode, setStudioMode] = useState("decorate");
  const isStandalone = !clubhouse && !groupContext;
  const webPreview = clubhouse?.presentation === "web";
  const immersive = clubhouse?.presentation === "immersive";
  const mode = clubhouse?.mode ?? studioMode;
  const canEdit = !webPreview && editPermission && mode === "decorate";
  const playMode = !webPreview && !canEdit && Boolean(clubhouse || (isStandalone && mode === "use"));
  const visitDragLook = immersive || (isStandalone && playMode);
  const immersiveEditor = immersive && canEdit;
  const hud = clubhouseLayout(clubhouse?.hudLayout);
  const touch = useClubhouseTouch();
  const compactEditor = immersiveEditor && (touch || hud.editor === "compact");
  const Root = clubhouse ? "section" : "main";
  const groupVisit = Boolean(groupContext && !webPreview && !canEdit);
  const sharedRequested = groupVisit && Boolean(memberId);
  const { runtime: roomRealtime, status: realtimeStatus, messages: roomMessages } = useRoomRealtime({ groupId: groupContext?.id, memberId, enabled: sharedRequested,
    layoutRevision, onLayoutChange, onCatalogChange });
  const shared = sharedRequested && realtimeStatus.error?.code !== "REALTIME_DISABLED";
  const mediaRuntime = shared && playMode ? roomRealtime : null;
  const canPresent = Boolean(mediaRuntime && clubhouse?.canShareScreen);
  const { controller, media, shares, nearby } = useRoomMedia(mediaRuntime, sharedRoom ?? initialRoom);
  const onLocalMove = nearby.controller.onLocalMove;
  const sceneRealtime = useMemo(() => shared ? { ...roomRealtime, canShareScreen: canPresent, onLocalMove } : null,
    [shared, roomRealtime, canPresent, onLocalMove]);
  const projections = useMemo(() => shares.map(({ assetId, seatSlot, shareId }) => ({
    assetId, seatSlot, shareId, video: media.sessions[shareId]?.projection?.video ?? null
  })), [shares, media.sessions]);
  const [projector, setProjector] = useState(null);
  const roomChatEnabled = Boolean(playMode && shared && realtimeStatus.roomChat);
  const groupSpeech = clubhouse?.speechMessages;
  const speechMessages = useMemo(() => {
    if (!roomChatEnabled || !roomMessages.length) return groupSpeech;
    const latest = roomMessages.at(-1).receivedAt;
    const start = roomMessages.findLastIndex((message) => latest - message.receivedAt >= SPEECH_DURATION_MS) + 1;
    const roomSpeech = roomMessages.slice(start).map((message) => ({
      memberId: message.senderId, memberName: message.displayName, content: message.text,
      expiresAt: message.receivedAt + SPEECH_DURATION_MS
    }));
    return [...(groupSpeech ?? []), ...roomSpeech].sort((a, b) => a.expiresAt - b.expiresAt);
  }, [groupSpeech, roomChatEnabled, roomMessages]);
  const canToggleLighting = !shared || capabilitiesFor(ROOM_LIGHT_SWITCH_ID).capabilities.includes("switchable");
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const { openMusic, musicWidget } = useGroupMusic();
  const [initial] = useState(() => initialRoom ? { room: initialRoom, warning: "" } : readInitialRoom(initialBlueprint));
  const [history, dispatch] = useReducer(historyReducer, { past: [], present: initial.room, future: [] });
  const [savedRoom, setSavedRoom] = useState(initial.room);
  const [pendingLayout, setPendingLayout] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [benchPreview, setBenchPreview] = useState(null);
  const [category, setCategory] = useState(null);
  const [editorSection, setEditorSection] = useState(null);
  const section = immersiveEditor ? editorSection ?? (category === "surfaces" ? "materials" : "weather") : null;
  const [hudHidden, setHudHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editorDialog, setEditorDialog] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraSection, setCameraSection] = useState("view");
  const mobileCamera = immersiveEditor && touch;
  const [playOverlay, setPlayOverlay] = useState(null);
  const [playToolsTarget, setPlayToolsTarget] = useState(null);
  const [youtubeWidgetAvailable, setYoutubeWidgetAvailable] = useState(false);
  const [youtubeWidgetTarget, setYoutubeWidgetTarget] = useState(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [effectsMuted, setEffectsMuted] = useState(false);
  const [postProcessing, setPostProcessing] = useState(() => {
    try { return window.localStorage.getItem(POST_PROCESSING_KEY) !== "false"; }
    catch { return true; }
  });
  function togglePostProcessing() {
    setPostProcessing(!postProcessing);
    try { window.localStorage.setItem(POST_PROCESSING_KEY, String(!postProcessing)); }
    catch { /* Keep the preference for this visit when storage is blocked. */ }
  }
  const playSoundsEnabled = sceneReady && mediaRuntime && realtimeStatus.roomPlay &&
    realtimeStatus.status === "connected" && !effectsMuted;
  useEffect(() => {
    if (playSoundsEnabled) return listenToRoomPlaySounds(mediaRuntime, christmasConfiguration);
  }, [playSoundsEnabled, mediaRuntime, christmasConfiguration]);
  const onSceneStatus = clubhouse?.onSceneStatus;
  const updateSceneStatus = useCallback((status) => {
    setSceneReady(status === "ready");
    onSceneStatus?.(status);
  }, [onSceneStatus]);
  const [generalLighting, setGeneralLighting] = useState(true);
  const hudToggle = useRef(null);
  const hudFocusPending = useRef(false);
  const [assetCollection, setAssetCollection] = useState("all");
  const [assetSearch, setAssetSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [placementArea, setPlacementArea] = useState("building");
  const [floorView, setFloorView] = useState("all");
  const [studioView, setView] = useState("perspective");
  const viewBeforeExterior = useRef("perspective");
  const [studioPlayView, setStudioPlayView] = useState("firstPerson");
  const playView = clubhouse?.playView ?? studioPlayView;
  const architectureStyle = roomArchitectureStyle(history.present);
  const hasGrandstand = architectureStyle === "startrack";
  const availableStudioView = studioView === "grandstand" && !hasGrandstand ? "perspective" : studioView;
  const view = playMode ? playView : availableStudioView;
  const [zoom, setZoom] = useState(DEFAULT_ROOM_ZOOM);
  const [cameraReset, setCameraReset] = useState(0);
  const [studioWideAngle, setStudioWideAngle] = useState(0);
  const [studioCameraTurn, setStudioCameraTurn] = useState(null);
  const [previousCanEdit, setPreviousCanEdit] = useState(canEdit);
  if (previousCanEdit !== canEdit) {
    setPreviousCanEdit(canEdit);
    setBenchPreview(null);
    if (canEdit && clubhouse) {
      setPlacementArea("building");
      setFloorView("all");
      setView("perspective");
      setZoom(DEFAULT_ROOM_ZOOM);
      setStudioWideAngle(0);
    }
  }
  const [walkCommand, setWalkCommand] = useState(null);
  const [walkZone, setWalkZone] = useState("현관 앞 마당");
  const walkCommandId = useRef(0);
  const walkMovementRef = useRef(null);
  const walking = view === "firstPerson" || view === "thirdPerson";
  const exterior = view === "exterior";
  const interior = !walking && !exterior && view !== "grandstand";
  const [thumbnails, setThumbnails] = useState({});
  const [{ message: notice, error: noticeError, failedSave }, setNotice] = useState({
    message: initial.warning, error: Boolean(initial.warning)
  });
  const showBenchPreview = Boolean(canEdit && benchPreview && !hudHidden);
  const saveToastTimer = useRef(null);
  const [templateSwitching, setTemplateSwitching] = useState(false);
  const [loadingBlueprint, setLoadingBlueprint] = useState(false);
  const [pendingTemplate, setPendingTemplate] = useState(initial.room.template || "lounge");
  const [photoBusy, setPhotoBusy] = useState(false);
  const editorBusy = saving || photoBusy || loadingBlueprint || templateSwitching;
  const photoRequest = useRef(0);
  const currentRoom = useRef(initial.room);
  const atmosphereGesture = useRef(null);
  const displayedRequest = useRef(null);
  const handledNoticeRequest = useRef(null);
  const noticeFocusPending = useRef(false);
  const [gestureDirty, setGestureDirty] = useState(false);
  const room = history.present;
  const showUnconfiguredRoom = sharedRoom && layoutRevision === 0 && (webPreview || playMode) && room === savedRoom;
  const showSavedRoom = shared || (groupVisit && !memberId) || showUnconfiguredRoom;
  const visibleRoom = showSavedRoom ? sharedRoom ?? pendingLayout ?? savedRoom : room;
  const onPreviewSeats = clubhouse?.onPreviewSeats;
  const previewGrandstand = roomArchitectureStyle(visibleRoom) === "startrack";
  useEffect(() => {
    onPreviewSeats?.(webPreview && previewGrandstand ? grandstandSeatCount(visibleRoom.items) : 0);
  }, [onPreviewSeats, webPreview, previewGrandstand, visibleRoom.items, catalogData]);
  const announcementText = clubhouse?.announcementText;
  const defaultOutdoorMode = groupContext ? "live" : "custom";
  const outdoors = visibleRoom.atmosphere.outdoors ?? { ...DEFAULT_OUTDOORS, mode: defaultOutdoorMode };
  const { mode: outdoorMode, phase: fixedPhase, weather: fixedWeather } = outdoors;
  const live = useLiveOutdoors(outdoorMode === "live");
  const outdoorLight = useMemo(() => outdoorMode === "fixed"
    ? fixedOutdoors({ phase: fixedPhase, weather: fixedWeather }) : live, [outdoorMode, fixedPhase, fixedWeather, live]);
  const canvasRoom = useMemo(() => {
    const displayRoom = announcementText === undefined ? visibleRoom : { ...visibleRoom, notice: announcementText };
    if (!canEdit || !benchPreview) return displayRoom;
    return { ...displayRoom, items: [...displayRoom.items, { ...benchPreview, placementPreview: true }] };
  }, [visibleRoom, announcementText, canEdit, benchPreview]);
  const share = projector?.shareId ? shares.find(entry => entry.shareId === projector.shareId)
    : projectorReservation({ screenShares: shares, selfId: String(memberId) });
  const stageScreen = hasStartrackStageScreen(canvasRoom) ? STARTRACK_STAGE_SCREEN : null;
  const menuScreen = useMemo(() => {
    if (!immersive || !canPresent || realtimeStatus.status !== "connected") return null;
    return stageScreen ?? canvasRoom.items.find(item => capabilitiesFor(item.kind).capabilities.includes("screenShare"));
  }, [immersive, canPresent, realtimeStatus.status, stageScreen, canvasRoom.items]);
  const youtubeShare = shares.find(entry => entry.youtube);
  const ownShare = shares.find(entry => entry.presenterMemberId === String(memberId));
  const screenShare = ownShare && canPresent ? { active: true, confirm: () => stopOwnShare(ownShare) }
    : menuScreen && !share && !media.local
      ? { active: false, confirm: () => openItemFeature(menuScreen) } : null;
  const projectorAsset = projector && (projector.assetId === stageScreen?.id
    ? stageScreen : canvasRoom.items.find(item => item.id === projector.assetId));
  const openProjector = mediaRuntime && projector?.controller === controller && projectorAsset && (projector.shareId
    ? share?.assetId === projectorAsset.id
    : capabilitiesFor(projectorAsset.kind).capabilities.includes("screenShare")) ? projectorAsset : null;
  const shareListOpen = mediaRuntime && projector?.controller === controller && projector.list && shares.length > 0;
  const dialogMedia = (share && media.sessions[share.shareId]) ??
    (media.local?.assetId === openProjector?.id ? media.local : null) ?? { phase: "idle", error: media.error };
  const christmasVisit = Boolean(playMode && christmasConfiguration);
  const christmasActive = Boolean(christmasVisit && memberId && christmasEvent);
  const visitDiscovery = useVisitDiscovery();
  const playSceneBlocked = playMode && Boolean(clubhouse?.inputBlocked || (playOverlay && playOverlay !== "roomChat") || visitDiscovery.lesson || capturedPhoto ||
    openProjector || shareListOpen || media.local?.phase === "selecting");
  const playInputBlocked = playSceneBlocked || (playMode && playOverlay === "roomChat");
  const christmasReady = christmasVisit && sceneReady && !clubhouse?.cameraFlight && !playInputBlocked;
  const christmas = useChristmasActivities(christmasEvent, {
    confirmGift: immersive,
    active: christmasActive, guest: christmasVisit && !christmasActive, giftCount: christmasConfiguration?.gifts.length, guideReady: christmasReady && hasSeenControlGuide()
  });
  const christmasState = christmasEvent?.state;
  const { localDiscoveryId } = christmas;
  const christmasScene = useMemo(() => {
    if (!christmasConfiguration || (!webPreview && !christmasVisit)) return null;
    if (!christmasActive) return { configuration: christmasConfiguration, readOnly: true, sharedGiftIds };
    return { configuration: christmasConfiguration, state: christmasState, localDiscoveryId, sharedGiftIds };
  }, [webPreview, christmasVisit, christmasActive, christmasConfiguration, christmasState, localDiscoveryId, sharedGiftIds]);
  const walkInputBlocked = playInputBlocked || Boolean(christmas.dialog);
  const guideAvailable = immersive && playMode && sceneReady && !clubhouse?.cameraFlight && !walkInputBlocked;
  const visitHint = guideAvailable ? visitDiscovery.choose({ media: nearby.media.enabled, music: musicWidget }) : null;
  const walkGuideOpen = playOverlay === "guide";
  const onActivityLinksChange = clubhouse?.onActivityLinksChange;
  useEffect(() => {
    onActivityLinksChange?.(visibleRoom.items.filter((item) => item.kind === "memory" && item.link).map((item) => item.link));
  }, [visibleRoom.items, onActivityLinksChange]);
  const onBackdropChange = clubhouse?.onBackdropChange;
  const backgroundColor = outdoorLight ? roomSkyColor(outdoorLight) : visibleRoom.atmosphere.backgroundColor;
  const backgroundStyle = outdoorLight ? "sky" : visibleRoom.atmosphere.backgroundStyle;
  useEffect(() => { onBackdropChange?.(backgroundColor, backgroundStyle, outdoorLight); },
    [onBackdropChange, backgroundColor, backgroundStyle, outdoorLight]);
  const climbing = architectureStyle === "climbing";
  const layout = getRoomLayout(room);
  const hasMezzanine = Boolean(layout.mezzanine);
  const upperFloorName = layout.upperName || "중층 라운지";
  const activeFloorView = hasMezzanine ? floorView : "all";
  const restrictedGround = Boolean(layout.groundWalkAreas && hasMezzanine);
  const activePlacementArea = !hasMezzanine && placementArea === "mezzanine" ? "building" :
    restrictedGround && placementArea === "building" ? (activeFloorView === "ground" ? "ground" : "mezzanine") : placementArea;
  const themeCatalog = useSpaceTemplates(canEdit);
  const templates = themeCatalog.isError ? [] : themeCatalog.data ?? [];
  const selectedTemplateAvailable = templates.some(({ id }) => id === pendingTemplate);
  const activeTemplate = templates.find(({ id }) => id === room.template);
  const templateName = activeTemplate?.name || layout.displayName || room.template;
  const canChooseCatalogItem = kind => canAddFurniture(kind, room.version) &&
    (kind !== STARTRACK_CREW_BENCH || (canChooseCrewBench && ["startrack", CHRISTMAS_TEMPLATE].includes(room.template)));
  const collections = new Map(COMMON_COLLECTIONS);
  if (canEdit && category === "furniture") {
    const available = new Set(CATALOG.filter(item => item.category === "furniture" && canChooseCatalogItem(item.kind))
      .map(item => item.collection || "common"));
    for (const { id, name } of templates) if (available.has(id)) collections.set(id, name);
    for (const id of available) if (!collections.has(id)) collections.set(id, id);
  }
  const surfaceTheme = THEMES.find((entry) => entry.id === room.theme) || THEMES[0];
  // Walk interactions use the live scene. Read-only studio views still open placed items.
  const editableItems = playMode || webPreview ? [] : room.items.filter((item) => !isFixedMapItem(room, item.id));
  const selected = editableItems.find((item) => item.id === selectedId);
  const selectedType = furnitureType(selected?.kind);
  const editingMemory = !walking && canEdit && selected?.kind === "memory" &&
    (immersiveEditor ? category === "memories" : !["clubhouse", "personal", "atmosphere"].includes(category));
  const editingFurniture = interior && canEdit && selected && !["atmosphere", "surfaces"].includes(category);
  const compactCatalog = immersiveEditor && category === "furniture";
  const showItems = !compactCatalog || assetCollection !== null || Boolean(assetSearch.trim());
  const needsThumbnails = (category === "furniture" && showItems) || category === "memories" || editorDialog === "paint";
  const catalogItems = (category === "furniture" && showItems) || category === "memories"
    ? CATALOG.filter(item => item.category === category && canChooseCatalogItem(item.kind) &&
      (category !== "furniture" || ((!assetCollection || assetCollection === "all" || (item.collection || "common") === assetCollection) &&
        item.name.includes(assetSearch.trim())))) : [];
  const selectedPanel = commonFunctionForItem(selected) && COMMON_FUNCTION_ASSETS.find(({ feature }) => feature === selectedType?.interaction?.panel);
  const canDuplicate = Boolean(selected && canAddFurniture(selected.kind, room.version) &&
    room.items.every(item => item.parentId !== selected.id || canAddFurniture(item.kind, room.version)));
  const dirty = !sameRoom(room, savedRoom);
  const [receivedRoom, setReceivedRoom] = useState(initialRoom);
  if (initialRoom && initialRoom !== receivedRoom) {
    setReceivedRoom(initialRoom);
    if (dirty) setPendingLayout(initialRoom);
    else {
      setBenchPreview(null);
      setSavedRoom(initialRoom);
      dispatch({ type: "reset", room: initialRoom }); setPendingLayout(null);
    }
  }
  const onDirtyChange = clubhouse?.onDirtyChange;
  useEffect(() => { onDirtyChange?.(dirty, saving); }, [dirty, saving, onDirtyChange]);
  const onHudHiddenChange = clubhouse?.onHudHiddenChange;
  useEffect(() => { onHudHiddenChange?.(hudHidden); }, [hudHidden, onHudHiddenChange]);
  useEffect(() => {
    if (!hudFocusPending.current) return;
    hudFocusPending.current = false;
    hudToggle.current?.focus();
  }, [hudHidden]);
  const commonAssets = canEdit && category === "essentials"
    ? commonAssetStatus(room.items).filter(asset => asset.items.length || canAddFurniture(asset.kind, room.version)) : [];
  const missingCommonAssets = commonAssets.filter((entry) => !entry.items.length);

  const editNoticeRequest = clubhouse?.editNoticeRequest;
  useEffect(() => {
    if (!editNoticeRequest || !canEdit || handledNoticeRequest.current === editNoticeRequest) return;
    handledNoticeRequest.current = editNoticeRequest;
    noticeFocusPending.current = true;
    setHudHidden(false);
    setMenuOpen(true);
    setCameraOpen(false);
    setCategory("personal"); setView("perspective"); setSelectedId(null);
  }, [editNoticeRequest, canEdit]);
  useEffect(() => {
    if (category === "personal" && noticeFocusPending.current) {
      document.getElementById("space-room-notice")?.focus();
      noticeFocusPending.current = false;
    }
  }, [category, editNoticeRequest]);

  useEffect(() => { currentRoom.current = room; }, [room]);
  useEffect(() => () => { photoRequest.current += 1; }, []);

  const approvedLink = useRef(null);
  const unsaved = dirty || gestureDirty;
  useEffect(() => {
    if (!unsaved && !saving) {
      const link = approvedLink.current;
      approvedLink.current = null;
      link?.click();
      return;
    }
    function beforeUnload(event) { event.preventDefault(); event.returnValue = ""; }
    function guardNavigation(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname === window.location.pathname) return;
      event.preventDefault();
      if (!editorBusy && !savingRef.current) setEditorDialog({ destinationLink: link });
    }
    window.addEventListener("beforeunload", beforeUnload);
    if (immersiveEditor) document.addEventListener("click", guardNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", guardNavigation, true);
    };
  }, [unsaved, saving, editorBusy, immersiveEditor]);

  useEffect(() => () => window.clearTimeout(saveToastTimer.current), []);

  const announce = useCallback((message, error = false, dismissAfter = error ? 0 : 3500, failedSave) => {
    window.clearTimeout(saveToastTimer.current);
    setNotice({ message, error, failedSave });
    if (dismissAfter) saveToastTimer.current = window.setTimeout(() => setNotice({}), dismissAfter);
  }, []);

  const commitAtmosphereGesture = useCallback(() => {
    const before = atmosphereGesture.current;
    atmosphereGesture.current = null;
    if (before) dispatch({ type: "commit", before });
    setGestureDirty(false);
  }, []);

  const changeRoom = useCallback((next) => {
    if (!canEdit || savingRef.current) return;
    setBenchPreview(null);
    commitAtmosphereGesture();
    currentRoom.current = next;
    dispatch({ type: "change", room: next });
    setNotice({});
  }, [canEdit, commitAtmosphereGesture]);

  const displayRequest = clubhouse?.displayRecord;
  const onRecordDisplayed = clubhouse?.onRecordDisplayed;
  useEffect(() => {
    if (!displayRequest || !canEdit || saving || displayedRequest.current === displayRequest.requestId) return;
    displayedRequest.current = displayRequest.requestId;
    const latest = currentRoom.current;
    if (!canAddFurniture("memory", latest.version)) {
      announce("지금은 새 추억 액자를 놓을 수 없어요.", true);
      onRecordDisplayed?.(displayRequest.requestId);
      return;
    }
    const position = editableItemCount(latest) < MAX_ITEMS && findOpenPosition("memory", latest.items, latest, "building");
    if (!position) {
      announce("액자를 놓을 빈자리가 부족해요. 활동 기록은 그대로 있어요.", true);
      onRecordDisplayed?.(displayRequest.requestId);
      return;
    }
    const item = { id: createUuid(), kind: "memory", ...position, rotation: 0,
      title: "활동 기록", note: "", photo: "", link: displayRequest.link };
    changeRoom({ ...latest, items: [...latest.items, item] });
    setHudHidden(false);
    setSelectedId(item.id);
    setMenuOpen(true);
    setCameraOpen(false);
    setCategory("memories");
    setView("perspective");
    setFloorView("all");
    announce("활동 액자를 놓았어요. 공간을 저장하면 모임원에게도 보여요.");
    onRecordDisplayed?.(displayRequest.requestId);
  }, [displayRequest, canEdit, saving, onRecordDisplayed, changeRoom, announce]);

  function changeView(nextView) {
    commitAtmosphereGesture();
    if (playMode) (clubhouse?.onPlayViewChange ?? setStudioPlayView)(nextView);
    else setView(nextView);
    setWalkCommand(null);
  }

  function toggleTopView() {
    if (view !== "top" && room.template === CHRISTMAS_TEMPLATE) setZoom(DEFAULT_ROOM_ZOOM);
    setView(view === "top" ? "perspective" : "top");
  }

  function toggleExterior() {
    if (exterior) {
      changeView(viewBeforeExterior.current);
      return;
    }
    viewBeforeExterior.current = view;
    changeView("exterior");
  }

  function resetStudioCamera() {
    setCameraReset((value) => value + 1);
    setStudioWideAngle(0);
    setView("perspective");
    setZoom(DEFAULT_ROOM_ZOOM);
  }

  function turnStudioCamera(direction) {
    setStudioCameraTurn((previous) => ({ id: (previous?.id ?? 0) + 1, direction }));
  }

  function changeFloorView(nextFloor) {
    commitAtmosphereGesture();
    setFloorView(nextFloor);
    if (nextFloor !== "all") setPlacementArea(nextFloor === "mezzanine" ? "mezzanine" : "building");
    if (selected && nextFloor !== "all" && (selected.level === 1) !== (nextFloor === "mezzanine")) {
      cancelPhotoRequest();
      setSelectedId(null);
    }
  }

  function changePlacementArea(nextArea) {
    setBenchPreview(null);
    setPlacementArea(nextArea);
    setView(nextArea === "yard" ? "site" : "perspective");
    if (hasMezzanine && nextArea === "mezzanine") changeFloorView("mezzanine");
    else if (activeFloorView === "mezzanine" || restrictedGround) changeFloorView(nextArea === "yard" ? "all" : "ground");
  }

  function commandWalk(action) {
    if (walkInputBlocked) return;
    setWalkCommand({ id: ++walkCommandId.current, action });
  }

  const updateWalkPosition = useCallback(({ zone }) => { setWalkZone(zone); }, []);

  function startAtmosphereGesture() {
    if (!atmosphereGesture.current) atmosphereGesture.current = currentRoom.current;
  }

  function previewAtmosphere(field, value) {
    if (!canEdit || savingRef.current) return;
    startAtmosphereGesture();
    const latest = currentRoom.current;
    const next = { ...latest, atmosphere: { ...latest.atmosphere, [field]: value } };
    currentRoom.current = next;
    setGestureDirty(JSON.stringify(next.atmosphere) !== JSON.stringify(atmosphereGesture.current.atmosphere));
    dispatch({ type: "preview", room: next });
    setNotice({});
  }

  function changeAtmosphere(patch) {
    const latest = currentRoom.current;
    const atmosphere = { ...latest.atmosphere, ...patch };
    if (atmosphere.outdoors === undefined) delete atmosphere.outdoors;
    changeRoom({ ...latest, atmosphere });
  }

  function selectOutdoorMode(mode) {
    if (outdoorMode === mode) return;
    changeAtmosphere({ outdoors: { mode,
      phase: mode === "fixed" && live ? live.phase : fixedPhase,
      weather: mode === "fixed" && live ? live.weather : fixedWeather
    } });
  }

  function cancelPhotoRequest() {
    photoRequest.current += 1;
    setPhotoBusy(false);
  }

  function selectItem(id) {
    if (walking || (clubhouse && !canEdit)) {
      const item = typeof id === "object" ? id : canvasRoom.items.find((entry) => entry.id === id);
      if (item) openItemFeature(item);
      return;
    }
    const item = editableItems.find((entry) => entry.id === id);
    if (id && !item) return;
    if (item) setBenchPreview(null);
    commitAtmosphereGesture();
    if (id !== selectedId) cancelPhotoRequest();
    setSelectedId(id);
    if (item && (item.z >= layout.building.maxZ || item.z < layout.building.minZ ||
      item.x < layout.building.minX || item.x > layout.building.maxX)) {
      setView("site"); setFloorView("all"); setPlacementArea("yard");
    } else if (hasMezzanine && item && activeFloorView !== "all") {
      setFloorView(item.level === 1 ? "mezzanine" : "ground");
      setPlacementArea(item.level === 1 ? "mezzanine" : "building");
    }
    if (item?.kind === "memory") { setMenuOpen(true); setCameraOpen(false); setCategory("memories"); }
    if (item?.kind === "musicConsole" && groupContext && !canEdit) openMusic();
  }

  function openItemFeature(item) {
    const feature = featureForRoomItem(item);
    const active = mediaRuntime && projectorReservation(mediaRuntime.store.getState());
    if ((canPresent || active?.assetId === item.id) && capabilitiesFor(item.kind).capabilities.includes("screenShare")) {
      if (active?.assetId === item.id && !active.youtube && active.presenterMemberId === String(memberId)) {
        stopOwnShare(active);
      } else {
        setProjector({ assetId: item.id, controller });
      }
    } else if (feature === "music") {
      if (groupContext) openMusic();
      else announce("모임에 연결된 아지트에서 음악과 재생목록을 설정할 수 있어요.");
    } else if (feature && clubhouse) clubhouse.onOpenFeature(feature, item);
    else announce("실제 모임 아지트에서 공지와 활동 기록을 열 수 있어요.");
  }

  function restoreCommonAssets() {
    try {
      const next = restoreCommonFunctionAssets(room);
      changeRoom(next);
      setView("perspective"); setFloorView("all"); setSelectedId(null);
      announce("빠진 공통 에셋을 추가했어요. 저장하면 모임원도 사용할 수 있어요.");
    } catch (error) { announce(error.message, true); }
  }

  function selectCategory(id) {
    commitAtmosphereGesture();
    cancelPhotoRequest();
    setEditorSection(null);
    setCategory((current) => current === id ? null : id);
    if (id === "clubhouse") setPendingTemplate(room.template);
  }

  function selectEditorSection(id) {
    commitAtmosphereGesture();
    setEditorSection(id);
  }

  function selectEditorCategory(id) {
    if (!interior) changeView("perspective");
    if (immersiveEditor) {
      setMenuOpen(true);
      if (id === "furniture") {
        setAssetCollection(null);
        setAssetSearch("");
      }
    }
    setCameraOpen(false);
    selectCategory(id);
  }

  function toggleEditorMenu() {
    commitAtmosphereGesture();
    if (!menuOpen) setCameraOpen(false);
    setMenuOpen((open) => !open);
  }

  async function importPhoto(file, itemId = null) {
    const request = ++photoRequest.current;
    setPhotoBusy(true);
    try {
      const photo = await prepareRoomPhoto(file);
      if (photoRequest.current !== request) return;
      const latest = currentRoom.current;
      if (itemId && (isFixedMapItem(latest, itemId) || !latest.items.some((item) => item.id === itemId))) return;
      changeRoom(itemId ? { ...latest, items: latest.items.map((item) => item.id === itemId ? { ...item, photo } : item) } :
        { ...latest, coverPhoto: photo });
      announce("사진을 걸었어요. 상단의 저장을 누르면 다음에도 남아요.");
    } catch (error) {
      if (photoRequest.current === request) announce(error.message || "사진을 준비하지 못했어요.", true);
    } finally {
      if (photoRequest.current === request) setPhotoBusy(false);
    }
  }

  async function applyTemplate() {
    cancelPhotoRequest();
    if (loadingBlueprint || !selectedTemplateAvailable) return;
    try {
      let blueprint;
      if (onLoadBlueprint) {
        setLoadingBlueprint(true);
        blueprint = await onLoadBlueprint(pendingTemplate);
        if (currentRoom.current !== room) return;
      }
      changeRoom(applyRoomTemplate(room, pendingTemplate, blueprint));
      setSelectedId(null);
      setCategory(null);
      setFloorView("all");
      setPlacementArea("building");
      announce("아지트를 바꿨어요. 이름과 사진, 추억은 그대로 남아 있어요.");
    } catch (error) { announce(error.message, true); }
    finally { if (onLoadBlueprint) setLoadingBlueprint(false); }
  }

  const invalidPlacement = useCallback(() => {
    announce("여기에는 놓을 수 없어요. 가구와 벽에서 조금 옮기고 출입구·통로를 비워 주세요.", true);
  }, [announce]);

  function changeItem(id, patch) {
    const item = editableItems.find((entry) => entry.id === id);
    if (!item) return;
    if (!canPlace({ ...item, ...patch }, room.items, room)) { invalidPlacement(); return; }
    changeRoom({ ...room, items: transformAttachedItems(room.items, id, patch) });
    return true;
  }

  function moveItem(id, x, z) {
    if (benchPreview?.id === id) {
      if (!canEdit || savingRef.current || !canChooseCatalogItem(benchPreview.kind) || editableItemCount(room) >= MAX_ITEMS) return;
      const candidate = { ...benchPreview, x: snapPosition(x), z: snapPosition(z) };
      if (!canPlace(candidate, room.items, room)) { invalidPlacement(); return; }
      changeRoom({ ...room, items: [...room.items, candidate] });
      setSelectedId(candidate.id);
      return;
    }
    const item = room.items.find((entry) => entry.id === id);
    if (!item) return;
    const nextX = snapPosition(x);
    const nextZ = snapPosition(z);
    if (nextX !== item.x || nextZ !== item.z) changeItem(id, { x: nextX, z: nextZ });
  }

  function rotateSelected() {
    if (selected) changeItem(selected.id, { rotation: (selected.rotation + 1) % 4 });
  }

  function addItem(kind) {
    if (!canChooseCatalogItem(kind)) return;
    if (editableItemCount(room) >= MAX_ITEMS) { announce(`가구는 ${MAX_ITEMS}개까지 놓을 수 있어요.`, true); return; }
    const area = kind === "memory" ? (activeFloorView === "mezzanine" || restrictedGround && activeFloorView !== "ground" ? "mezzanine" : restrictedGround ? "ground" : "building") : activePlacementArea;
    const selectedSurface = furnitureType(kind)?.prop && selected && furnitureType(selected.kind)?.surfaces.length ? selected : null;
    const attached = selectedSurface ? findSurfacePosition(kind, selectedSurface) : null;
    const frontYard = room.template === CHRISTMAS_TEMPLATE && kind === STARTRACK_CREW_BENCH && area === "yard"
      ? christmasFrontYard(layout) : null;
    let position = attached;
    if (frontYard) {
      const centerX = (frontYard.minX + frontYard.maxX) / 2;
      const centralYard = { ...frontYard, minX: Math.max(frontYard.minX, centerX - 10), maxX: Math.min(frontYard.maxX, centerX + 10) };
      position = findOpenPosition(kind, room.items, room, centralYard) ?? findOpenPosition(kind, room.items, room, frontYard);
      setCategory(null);
      setView("site");
      setFloorView("all");
      setZoom(DEFAULT_ROOM_ZOOM);
      setCameraReset(value => value + 1);
      if (!position) {
        setSelectedId(null);
        setBenchPreview({ id: createUuid(), kind, rotation: 0, level: restrictedGround ? 1 : 0,
          x: snapPosition(centerX),
          z: snapPosition((frontYard.minZ + frontYard.maxZ) / 2) });
        setNotice({});
        return;
      }
    } else {
      position ??= findOpenPosition(kind, room.items, room, area);
    }
    if (!position) { announce("빈자리가 부족해요. 가구를 옮기거나 정리해 주세요.", true); return; }
    const item = { kind, ...position, id: createUuid(), rotation: position.rotation || 0 };
    if (kind === "memory") { item.title = "새로운 추억"; item.note = ""; item.photo = ""; item.link = ""; }
    cancelPhotoRequest();
    changeRoom({ ...room, items: [...room.items, item] });
    setSelectedId(item.id);
    if (immersiveEditor && category === "furniture") setCategory(null);
    if (hasMezzanine && activeFloorView !== "all") setFloorView(item.level === 1 ? "mezzanine" : "ground");
  }

  function findSurfacePosition(kind, parent, existingId, customization) {
    if (!parent || !furnitureType(parent.kind)?.surfaces.length) return null;
    const type = furnitureType(parent.kind);
    const original = customization || room.items.find(item => item.id === existingId);
    for (let surfaceIndex = 0; surfaceIndex < type.surfaces.length; surfaceIndex++) {
      const area = surfaceFootprint(parent, surfaceIndex, type);
      for (let z = area.z - area.depth / 2 + 0.12; z < area.z + area.depth / 2; z += 0.15)
        for (let x = area.x - area.width / 2 + 0.12; x < area.x + area.width / 2; x += 0.15) {
          const candidate = { ...original, id: existingId || "placing-prop", kind, x, z, rotation: parent.rotation, level: parent.level || 0, parentId: parent.id, surfaceIndex };
          if (canPlace(candidate, room.items, room)) return candidate;
        }
    }
    return null;
  }

  function attachSelected(parentId) {
    if (!selected) return;
    if (!parentId) {
      const position = findOpenPosition(selected.kind, room.items.filter(item => item.id !== selected.id), room, "building", selected.rotation,
        { scaleX: selected.scaleX, scaleY: selected.scaleY, scaleZ: selected.scaleZ });
      if (!position) { invalidPlacement(); return; }
      changeItem(selected.id, { ...position, parentId: undefined, surfaceIndex: undefined });
      return;
    }
    const parent = room.items.find(item => item.id === parentId);
    const position = parent && findSurfacePosition(selected.kind, parent, selected.id);
    if (!position) { invalidPlacement(); return; }
    changeItem(selected.id, position);
  }

  function duplicateSelected() {
    if (!canDuplicate) return;
    const contents = room.items.filter(item => item.parentId === selected.id);
    if (editableItemCount(room) + contents.length + 1 > MAX_ITEMS) { announce(`가구는 ${MAX_ITEMS}개까지 놓을 수 있어요.`, true); return; }
    const position = selected.parentId ? findSurfacePosition(selected.kind, room.items.find(item => item.id === selected.parentId), undefined, selected) :
      findOpenPosition(selected.kind, room.items, room, selected.level ? "mezzanine" : "building", selected.rotation,
        { scaleX:selected.scaleX,scaleY:selected.scaleY,scaleZ:selected.scaleZ,elevation:selected.elevation });
    if (!position) { invalidPlacement(); return; }
    const id = createUuid();
    const copy = { ...selected, ...position, id };
    const children = transformAttachedItems(room.items, selected.id, position).filter(item => item.parentId === selected.id)
      .map(item => ({...item,id:createUuid(),parentId:id}));
    const items = [...room.items,copy,...children];
    if (!canPlace(copy, items, room)) { invalidPlacement(); return; }
    changeRoom({ ...room, items });
    setSelectedId(id);
  }

  function deleteSelected() {
    if (!selected) return;
    cancelPhotoRequest();
    changeRoom({ ...room, items: room.items.filter((item) => item.id !== selected.id && item.parentId !== selected.id) });
    setSelectedId(null);
  }

  async function handleSave(exitTarget) {
    if (!canEdit || photoBusy || savingRef.current || loadingBlueprint || templateSwitching) return;
    if (pendingLayout) {
      announce(immersiveEditor ? "다른 곳에서 배치를 먼저 저장했어요. 꾸미기를 나갈 때 ‘저장 안 함’을 선택하면 최신 배치를 불러와요." :
        "다른 곳에서 배치를 먼저 저장했어요. 편집을 취소해 최신 배치를 불러온 뒤 다시 꾸며 주세요.", true);
      return;
    }
    commitAtmosphereGesture();
    if (!room.name.trim()) { announce("공간 이름을 입력해 주세요.", true); setMenuOpen(true); setCameraOpen(false); setCategory("personal"); return; }
    const invalidLink = room.items.find((item) => item.link && !isSafeRecordLink(item.link));
    if (invalidLink) {
      selectItem(invalidLink.id);
      announce("활동 기록 링크는 http:// 또는 https://로 시작하는 주소를 넣어 주세요.", true);
      return;
    }
    try {
      const draft = validateRoom({ ...room, name: room.name.trim() }, { preserveVersion: Boolean(onSave || room[ROOM_BLUEPRINT]), savedRoom });
      if (!draft) throw new Error("공간 배치를 확인해 주세요. 편집 내용은 그대로 있어요.");
      let normalized;
      if (onSave) {
        savingRef.current = true;
        setNotice({});
        setSaving(true);
        const replaceLayout = draft.template !== savedRoom.template || geometryVersion(draft) !== geometryVersion(savedRoom);
        normalized = replaceLayout ? await onSave(draft, { replaceLayout: true }) : await onSave(draft);
        normalized = readSavedRoom(normalized, { preserveVersion: true });
        if (!normalized) throw new Error(immersiveEditor ? "저장 응답을 확인하지 못했어요." :
          "저장 응답을 확인하지 못했어요. 편집 내용은 그대로 있어요.");
      } else normalized = saveRoom(window.localStorage, draft, savedRoom);
      setBenchPreview(null);
      setSavedRoom(normalized); setPendingLayout(null);
      currentRoom.current = normalized;
      dispatch({ type: "reset", room: normalized });
      announce(onSave ? "우리 모임 공간을 저장했어요." : "이 브라우저에 공간을 저장했어요.", false, 3500);
    } catch (error) {
      if (immersiveEditor && savingRef.current) {
        const message = error.code === "INTERNAL_ERROR" || !error.message
          ? "저장하지 못했어요. 배치는 그대로예요." : error.message;
        announce(message, true, 0, { exitTarget });
      } else {
        announce(onSave ? error.message || "저장하지 못했어요. 편집 내용은 그대로 있어요." :
          "저장하지 못했어요. 브라우저 저장 공간과 설정을 확인해 주세요. 편집 내용은 그대로 있어요.", true);
      }
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (exitTarget) exitEditor(exitTarget);
  }

  function handleCancel({ announceRestore = true } = {}) {
    if (savingRef.current) return;
    atmosphereGesture.current = null;
    setGestureDirty(false);
    cancelPhotoRequest();
    setBenchPreview(null);
    const restored = pendingLayout ?? savedRoom;
    setPendingLayout(null); setSavedRoom(restored);
    currentRoom.current = restored;
    dispatch({ type: "reset", room: restored });
    setSelectedId(restored.items.find((item) => item.kind === "sofa" && !isFixedMapItem(restored, item.id))?.id ?? null);
    setFloorView("all");
    setPlacementArea("building");
    if (announceRestore) announce("마지막으로 저장한 모습으로 돌아왔어요.");
    else setNotice({});
  }

  function handleHistory(type) {
    if (!canEdit || savingRef.current) return;
    cancelPhotoRequest();
    commitAtmosphereGesture();
    setBenchPreview(null);
    dispatch({ type });
    setFloorView("all");
    setPlacementArea("building");
    setNotice({});
  }

  function confirmLeave(event) {
    if (savingRef.current) {
      event.preventDefault();
      return;
    }
    if (dirty && !window.confirm("저장하지 않은 공간 변경이 있어요. 저장하지 않고 나갈까요?")) event.preventDefault();
  }

  function toggleHud() {
    commitAtmosphereGesture();
    hudFocusPending.current = true;
    setHudHidden((hidden) => !hidden);
  }

  function revealHudOnEscape(event) {
    if (templateSwitching && event.key !== "Tab") {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!hudHidden || event.key !== "Escape" || event.target.closest(".space-studio__interaction-menu")) return;
    event.preventDefault();
    event.stopPropagation();
    hudFocusPending.current = true;
    setHudHidden(false);
  }

  function openShareDetails(entry) {
    setProjector({ assetId: entry.assetId, shareId: entry.shareId, controller });
  }

  function stopOwnShare(entry) {
    if (!entry.youtube && controller.getState().local) controller.stop();
    else controller.release(entry.shareId);
  }

  function selectSceneItem(id, action) {
    if (action?.type === "startSeatScreenShare" || action?.type === "stopSeatScreenShare") {
      if (!canPresent || !mediaRuntime.connection.ready() || !Number.isInteger(action.seatSlot)) return;
      const state = mediaRuntime.store.getState();
      const active = screenSharesOf(state).find(entry => entry.presenterMemberId === state.selfId);
      if (action.type === "startSeatScreenShare") {
        if (!active && navigator.mediaDevices?.getDisplayMedia) void controller.start(id, { seatSlot: action.seatSlot });
      } else if (active?.assetId === id && active.seatSlot === action.seatSlot) {
        stopOwnShare(active);
      }
      return;
    }
    if (action === "screenShareSettings") {
      if (process.env.APP_SCREEN_SHARE_SETTINGS_ENABLED === "true" && canPresent &&
          !projectorReservation(mediaRuntime.store?.getState()) && !controller.getState().local) {
        setProjector({ assetId: id, controller, settings: true });
      }
      return;
    }
    if (id === ROOM_LIGHT_SWITCH_ID) {
      if (walking && !webPreview) toggleGeneralLighting();
      return;
    }
    if (id && id === stageScreen?.id) {
      openItemFeature(stageScreen);
      return;
    }
    if (hudHidden && !id) return;
    if (hudHidden) setHudHidden(false);
    selectItem(id);
  }

  function toggleGeneralLighting() {
    if (!canToggleLighting) return;
    if (shared) {
      roomRealtime.connection.command({ action: "TOGGLE", assetId: ROOM_LIGHT_SWITCH_ID }).catch((error) => announce(error.message, true));
      return;
    }
    setGeneralLighting((enabled) => !enabled);
  }

  function guardClubhouseNavigation(event) {
    if (templateSwitching) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!clubhouse || immersiveEditor || clubhouse.onDirtyChange || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("a[href]");
    if (!link || !event.currentTarget.contains(link) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) return;
    confirmLeave(event);
  }

  function toggleSpaceMode() {
    if (canEdit) {
      commitAtmosphereGesture();
      if (clubhouse) {
        setSelectedId(null);
        setCategory(null);
        if (immersiveEditor) {
          setMenuOpen(false);
          setCameraOpen(false);
        }
      }
    }
    setPlayOverlay(null);
    setWalkCommand(null);
    const nextMode = canEdit ? "use" : "decorate";
    if (clubhouse) clubhouse.onModeChange(nextMode);
    else setStudioMode(nextMode);
  }

  function exitEditor(next) {
    if (next.destinationLink) {
      // Replay the original link after the clean draft has removed the unload guard.
      approvedLink.current = next.destinationLink;
      return;
    }
    toggleSpaceMode();
    if (next === "web") clubhouse.onExit();
  }

  function requestEditorExit(next) {
    if (editorBusy || savingRef.current) return;
    if (unsaved) setEditorDialog(next);
    else {
      setEditorDialog(null);
      exitEditor(next);
    }
  }

  function discardAndExitEditor() {
    handleCancel({ announceRestore: false });
    setEditorDialog(null);
    exitEditor(editorDialog);
  }

  function toggleCameraTools(open) {
    commitAtmosphereGesture();
    if (open) { setMenuOpen(false); setCameraSection("view"); }
    if (immersiveEditor || category === "clubhouse") setCategory(null);
    setCameraOpen(open);
  }

  const placementControls = category === "furniture" && <div className="space-studio__placement" role="group" aria-label="새 가구를 놓을 곳">
    {[
      ["building", restrictedGround ? layout.groundName || "아래층" : hasMezzanine ? "1층" : "실내", "space_place_building"],
      ...(hasMezzanine ? [["mezzanine", restrictedGround ? layout.upperName || "위층" : layout.upperName ? "2층" : "중층", "space_place_mezzanine"]] : []),
      ["yard", "마당", "space_place_yard"]
    ].map(([area, label, action]) => <button key={area} type="button"
      aria-pressed={area === (activePlacementArea === "ground" ? "building" : activePlacementArea)}
      aria-label={`${label}에 놓기`} data-ph-capture-attribute-action={action}
      onClick={() => changePlacementArea(area)}>{compactCatalog ? label : `${label}에 놓기`}</button>)}
  </div>;
  const catalogFilters = category === "furniture" && <FurnitureFilters compact={compactCatalog} collections={collections}
    collection={assetCollection} onSelect={setAssetCollection} search={assetSearch} onSearch={setAssetSearch}
    placement={placementControls} />;
  const furnitureError = editorDialog === "paint" && notice && noticeError &&
    <ClubhouseNotice tone="error">{notice}</ClubhouseNotice>;
  const rotateButton = <IconButton label="가구 90도 회전" action="space_item_rotate" onClick={rotateSelected}><RotateCw size={20} /></IconButton>;
  const deleteButton = <IconButton label="가구 삭제" action="space_item_delete" className="space-icon-button--danger" onClick={deleteSelected}><Trash2 size={18} /></IconButton>;
  const clearButton = <IconButton label="가구 선택 해제" action="space_selection_clear" onClick={() => selectItem(null)}><X size={16} /></IconButton>;
  const quickEdit = compactEditor && editingFurniture && !category;
  const selectionControls = editingFurniture && <>
    <div className="space-studio__selection-actions">
      <div className="space-studio__placement-controls" role="group" aria-label="가구 이동 및 회전">
        <IconButton label="가구 왼쪽으로 이동" action="space_item_move_left" onClick={() => moveItem(selected.id, selected.x - 0.25, selected.z)}><ArrowLeft size={19} /></IconButton>
        <IconButton label="가구 뒤로 이동" action="space_item_move_back" onClick={() => moveItem(selected.id, selected.x, selected.z - 0.25)}><ArrowUp size={19} /></IconButton>
        <IconButton label="가구 앞으로 이동" action="space_item_move_forward" onClick={() => moveItem(selected.id, selected.x, selected.z + 0.25)}><ArrowDown size={19} /></IconButton>
        <IconButton label="가구 오른쪽으로 이동" action="space_item_move_right" onClick={() => moveItem(selected.id, selected.x + 0.25, selected.z)}><ArrowRight size={19} /></IconButton>
        {rotateButton}
      </div>
      {selectedPanel && (clubhouse || groupContext) && <IconButton label={`${selectedPanel.shortLabel} 열기`}
        action={selectedPanel.action} onClick={() => { setEditorDialog(null); openItemFeature(selected); }}><ExternalLink size={19} /></IconButton>}
      {!quickEdit && <><span className="space-studio__control-divider" />{deleteButton}</>}
    </div>
    <AssetInspector item={selected} items={room.items} onChange={(patch) => changeItem(selected.id, patch)}
      onAttach={attachSelected} onDuplicate={canDuplicate ? duplicateSelected : undefined} />
  </>;

  const generalLightButton = <button type="button" className="space-studio__edge-button" aria-pressed={generalLighting}
    aria-label="전체 조명" title={generalLighting ? "전체 조명 끄기" : "전체 조명 켜기"}
    data-ph-capture-attribute-action={ROOM_LIGHT_TOGGLE_ACTION} onClick={toggleGeneralLighting}>
    {generalLighting ? <Lightbulb size={18} aria-hidden="true" /> : <LightbulbOff size={18} aria-hidden="true" />}
    <span>조명</span>
  </button>;
  const viewOptions = <>
    <button ref={!immersiveEditor && !hudHidden ? hudToggle : undefined} type="button" className="space-studio__edge-button" aria-label="UI 접기" title="UI 숨기기"
      data-ph-capture-attribute-action="space_hud_toggle" onClick={toggleHud}><EyeOff size={20} aria-hidden="true" /><span>UI 접기</span></button>
    {generalLightButton}
    <button type="button" className="space-studio__edge-button" aria-label="건물 외관" aria-pressed={exterior}
      title={exterior ? "건물 외관 숨기기" : "건물 외관 보기"}
      data-ph-capture-attribute-action="space_view_exterior" onClick={toggleExterior}>
      <House size={20} aria-hidden="true" /><span>외관</span>
    </button>
  </>;
  const SaveIcon = immersiveEditor ? (saving ? LoaderCircle : Check) : Save;
  const saveActions = canEdit && <>
    {!clubhouse && <button className="space-button space-button--quiet" disabled={saving || (!dirty && !photoBusy)}
      data-ph-capture-attribute-action="space_cancel" onClick={() => handleCancel()} type="button"><X aria-hidden="true" size={18} />취소</button>}
    <button className={immersiveEditor ? "clubhouse-editor-submit" : "space-button space-button--primary"} onClick={() => handleSave()}
      disabled={editorBusy || (immersiveEditor && !dirty && !gestureDirty)}
      aria-label={saving && !immersiveEditor ? "저장 중…" : undefined} aria-busy={saving || undefined}
      data-unsaved={dirty ? "true" : undefined}
      title={dirty ? "저장하지 않은 변경" : savedAt || undefined}
      data-ph-capture-attribute-action="space_save" type="button">
      <SaveIcon aria-hidden="true" size={18} />
      <span>{saving && immersiveEditor ? "저장 중" : "저장"}</span>
    </button>
  </>;
  const PlayHud = immersive ? ClubhousePlayHud : StudioVisitHud;
  function toggleDeveloperOption(key) {
    setDeveloper(current => ({ ...current, [key]: !current[key] }));
  }
  const showEditorTools = !webPreview && !playMode;
  const menu = <nav className="space-studio__rail" id="space-hud-menu" aria-label="꾸미기 도구"
    aria-hidden={!menuOpen || undefined} inert={!menuOpen}>
    {CATEGORIES.filter(({ id }) => id !== "clubhouse" && (canEdit || id === "memories")).map(({ id, label, shortLabel, icon: Icon }) => (
      <button key={id} type="button" aria-pressed={category === id} aria-label={label} title={label} disabled={saving}
        data-ph-capture-attribute-action="space_category_select" onClick={() => selectEditorCategory(id)}>
        <Icon aria-hidden="true" size={23} strokeWidth={1.8} /><span>{shortLabel ?? label}</span>
      </button>
    ))}
  </nav>;

  const modeControls = <nav className="space-studio__mode-bar" aria-label="공간 보기 방식">
    <button type="button" aria-pressed={view === "perspective"}
      data-ph-capture-attribute-action="space_view_toggle" onClick={() => changeView("perspective")}>입체로 보기</button>
    {!walking && <button type="button" aria-pressed={view === "top"} data-ph-capture-attribute-action="space_view_toggle"
      onClick={toggleTopView}>위에서 보기</button>}
    {!clubhouse && hasGrandstand && <button type="button" aria-pressed={view === "grandstand"}
      data-ph-capture-attribute-action="space_view_grandstand" onClick={() => changeView("grandstand")}>관람석 정면</button>}
    {!canEdit && <><button type="button" aria-pressed={view === "thirdPerson"} data-ph-capture-attribute-action="space_mode_third_person"
      onClick={() => changeView("thirdPerson")}>3인칭</button>
    <button type="button" aria-pressed={view === "firstPerson"} data-ph-capture-attribute-action="space_mode_first_person"
      onClick={() => changeView("firstPerson")}>1인칭</button></>}
  </nav>;
  const floorControls = interior && hasMezzanine && <section className="space-studio__floors" aria-label={`${templateName} 공간 정보와 층 선택`}>
          <div className="space-studio__floor-info">
            <strong>{layout.displayName}</strong>
            <span>층고 {layout.building.height}m · {(layout.building.maxX - layout.building.minX) * (layout.building.maxZ - layout.building.minZ)}m²</span>
            <small>{layout.groundName || "1층 메인홀"} + {upperFloorName}</small>
          </div>
          <nav aria-label="꾸밀 층 보기">
            <button type="button" aria-pressed={activeFloorView === "all"} data-ph-capture-attribute-action="space_floor_all"
              onClick={() => changeFloorView("all")}>전체 보기</button>
            <button type="button" aria-pressed={activeFloorView === "ground"} data-ph-capture-attribute-action="space_floor_ground"
              onClick={() => changeFloorView("ground")}>1층 메인 공간</button>
            <button type="button" aria-pressed={activeFloorView === "mezzanine"} data-ph-capture-attribute-action="space_floor_mezzanine"
              onClick={() => changeFloorView("mezzanine")}>{upperFloorName}</button>
          </nav>
        </section>;
  const postProcessingControl = immersive
    ? <MenuSwitch icon={Sparkles} label="화면 후처리" value={postProcessing}
        action="space_post_processing_toggle" onClick={togglePostProcessing} />
    : <button type="button" className="space-studio__view-toggle space-studio__post-processing"
    aria-label="화면 후처리" aria-pressed={postProcessing} data-ph-capture-attribute-action="space_post_processing_toggle"
    title={postProcessing ? "후처리 끄기 · 성능 우선" : "후처리 켜기 · 조명 번짐과 색상 보정"}
    onClick={togglePostProcessing}>
    <Sparkles size={19} aria-hidden="true" /><span>후처리 {postProcessing ? "켬" : "끔"}</span>
  </button>;
  const zoomButtons = <>
    <IconButton label="확대" action="space_zoom_in" onClick={() => setZoom((value) => scaleRoomZoom(value, 1.1))}><Plus size={24} /></IconButton>
    <IconButton label="축소" action="space_zoom_out" onClick={() => setZoom((value) => scaleRoomZoom(value, 1 / 1.1))}><Minus size={24} /></IconButton>
  </>;
  const cameraControls = <div className="space-studio__camera" id="space-hud-camera" role="toolbar" aria-label="시점 조절">
          {canEdit && <div className="space-studio__camera-turn">
            <IconButton label="카메라 왼쪽 회전" action="space_camera_turn_left" onClick={() => turnStudioCamera(-1)}><RotateCcw size={20} /></IconButton>
            <IconButton label="카메라 오른쪽 회전" action="space_camera_turn_right" onClick={() => turnStudioCamera(1)}><RotateCw size={20} /></IconButton>
          </div>}
          <IconButton label="시점 초기화" action="space_camera_reset" onClick={() => { if (walking) commandWalk("reset"); else resetStudioCamera(); }}><Crosshair size={22} /></IconButton>
          {!walking && <div className="space-studio__zoom">{zoomButtons}</div>}
          {!walking && <IconButton label="공간 전체 보기" action="space_fit_view" onClick={() => { setFloorView("all"); setView(room.template === CHRISTMAS_TEMPLATE ? "top" : "site"); setZoom(DEFAULT_ROOM_ZOOM); setCameraReset((value) => value + 1); }}><Maximize size={21} /></IconButton>}
          {canEdit && <label className="space-studio__studio-lens">
            <span>광각 시야 <output>{studioWideAngle ? `+${studioWideAngle}%` : "기본"}</output></span>
            <input type="range" min={0} max={100} step={1} value={studioWideAngle} aria-label="광각 시야"
              aria-valuetext={studioWideAngle ? `기본보다 ${studioWideAngle}% 넓음` : "기본"}
              data-ph-capture-attribute-action="space_camera_wide_angle" onChange={(event) => setStudioWideAngle(event.currentTarget.valueAsNumber)} />
          </label>}
        </div>;
  const historyControls = <div className="space-studio__history" role="toolbar" aria-label="편집 이력">
    <IconButton label="실행 취소" action="space_undo" disabled={saving || (!history.past.length && !gestureDirty)} onClick={() => handleHistory("undo")}><Undo2 size={20} /></IconButton>
    <IconButton label="다시 실행" action="space_redo" disabled={saving || !history.future.length || gestureDirty} onClick={() => handleHistory("redo")}><Redo2 size={20} /></IconButton>
  </div>;

  return (
    <Root className={`space-studio space-studio--edge${webPreview ? " space-studio--web-preview" : " space-studio--overlay"} space-studio--clubhouse${playMode ? " space-studio--clubhouse-play" : ""}${hudHidden ? " space-studio--hud-hidden" : ""}${category && (!clubhouse || canEdit) ? " space-studio--panel-open" : ""}${walking ? " space-studio--walking" : ""}${climbing ? " space-studio--climbing" : ""}${immersiveEditor ? " space-studio--immersive-editor" : ""}`} aria-label={clubhouse ? "모임 아지트" : groupContext ? "모임 공간 꾸미기" : "아지트 꾸미기 체험"}
      onDragStartCapture={canEdit ? event => {
        if (!event.target.closest("input, textarea, [contenteditable=true]")) event.preventDefault();
      } : undefined}
      data-mode={canEdit ? "decorate" : "use"} data-standalone={!clubhouse || undefined} onClickCapture={guardClubhouseNavigation} onKeyDownCapture={revealHudOnEscape} style={{ "--studio-background": backgroundColor }}>
      {!clubhouse && <Link className="space-studio__edge-button space-studio__exit" hidden={hudHidden}
        aria-label={groupContext ? "모임으로" : "자리하나"} to={groupContext?.backHref ?? "/"} onClick={confirmLeave}
        data-ph-capture-attribute-action={groupContext ? "space_group_return" : "space_home"}>
        <ArrowLeft size={20} aria-hidden="true" /><span>{groupContext ? "모임" : "홈"}</span>
      </Link>}
      <button hidden={!showEditorTools || !hudHidden} ref={hudHidden ? hudToggle : undefined} className="space-studio__hud-toggle" type="button"
        aria-expanded="false" aria-controls="space-hud-header space-hud-menu space-hud-scene" aria-label="UI 펼치기"
        title="UI 펼치기" data-ph-capture-attribute-action="space_hud_toggle" onClick={toggleHud}>
        <span>UI 펼치기</span>
      </button>
      {immersiveEditor && !hudHidden && <>
        <ClubhouseHint editing ready={sceneReady} hidden={Boolean(editorDialog || category || notice || showBenchPreview)} />
        <header className="clubhouse-editor-mode" id="space-hud-header">
          <ClubhouseMenuButton ref={hudToggle} name="아지트 꾸미기" editing disabled={editorBusy}
            open={editorDialog === "menu"} onClick={() => setEditorDialog("menu")} />
        </header>
        <div className="clubhouse-editor-save clubhouse-editor-history">{historyControls}</div>
        <div className="clubhouse-editor-save">
          {saveActions}
          <Button variant="tertiary" disabled={editorBusy}
            data-ph-capture-attribute-action="space_mode_use" onClick={() => requestEditorExit("use")}>완료</Button>
        </div>
        {compactEditor && !walking && !cameraOpen && !category && !quickEdit && <div className="clubhouse-editor-zoom" role="toolbar" aria-label="화면 크기">{zoomButtons}</div>}
        {!category && <nav className="clubhouse-editor-dock" id="space-hud-menu" aria-label="꾸미기 도구">
          <EditorCategoryButton entry={addFurniture} onSelect={selectEditorCategory} disabled={editorBusy} />
          {quickEdit ? <>
            <strong title={selectedType?.name}>{selectedType?.name}</strong>
            <IconButton label="색상 변경" action="space_asset_inspect" aria-haspopup="dialog" onClick={() => setEditorDialog("paint")}><Paintbrush /></IconButton>
            {deleteButton}{clearButton}
          </> : <>
            {roomTools.map(entry => <EditorCategoryButton key={entry.id} entry={entry}
              onSelect={selectEditorCategory} disabled={editorBusy} />)}
            <SharedIconButton variant="tertiary" label="더 보기" aria-haspopup="dialog" aria-expanded={editorDialog === "more"}
              disabled={editorBusy} data-ph-capture-attribute-action="space_menu_toggle" onClick={() => setEditorDialog("more")}><Ellipsis size={20} /></SharedIconButton>
          </>}
        </nav>}
      </>}
      {editorDialog === "paint" && selected && <EditorPaint item={selected} thumbnail={thumbnails[selected.kind]}
        onColor={color => {
          if (!changeItem(selected.id, { color })) return;
          setEditorDialog(null);
          announce("색상을 바꿨어요");
        }} onClose={() => setEditorDialog(null)}>
        {furnitureError}
      </EditorPaint>}
      {immersiveEditor && <ClubhouseConfirm open={editorDialog === "use" || editorDialog === "web" || Boolean(editorDialog?.destinationLink)}
        icon={Palette} title="변경한 배치를 저장할까요?"
        description="저장하지 않고 나가면 마지막으로 저장한 배치로 돌아가요."
        onClose={() => setEditorDialog(null)} closeLabel="계속 꾸미기" closeAction="space_edit_exit_cancel"
        onCancel={discardAndExitEditor} cancelLabel="저장 안 함" cancelAction="space_cancel"
        onConfirm={() => { setEditorDialog(null); handleSave(editorDialog); }} confirmLabel="저장 후 나가기" confirmAction="space_save" />}
      {immersiveEditor && <EditorDialog touch={touch} dialog={editorDialog} open={setEditorDialog}
        onSelect={id => { setEditorDialog(null); selectEditorCategory(id); }}
        onMusic={() => { setEditorDialog(null); openMusic(); }}
        onHide={() => { setEditorDialog(null); toggleHud(); }}
        onExit={clubhouse.onExit && (() => requestEditorExit("web"))}
        settings={{
          postProcessingControl,
          onResetView: () => { setEditorDialog(null); resetStudioCamera(); },
          lighting: { value: generalLighting, change: canToggleLighting ? toggleGeneralLighting : undefined },
          music: { value: clubhouse.muted, change: clubhouse.toggleMuted },
          effects: { value: effectsMuted, change: () => setEffectsMuted(muted => !muted) },
          layout: clubhouse.hudLayout, onLayoutChange: clubhouse.onHudLayoutChange
        }} />}
      {canEdit && !immersiveEditor && <header className="space-studio__header space-studio__clubhouse-toolbar" id="space-hud-header" hidden={hudHidden}>
        <div className="space-studio__clubhouse-toolbar-row">
          <div className="space-studio__save-actions">
            {saveActions}
            {(clubhouse || isStandalone) && <button type="button" className="space-button space-studio__clubhouse-switch"
              data-ph-capture-attribute-action="space_mode_use" disabled={saving || photoBusy || templateSwitching} onClick={toggleSpaceMode}>
              <Check size={16} aria-hidden="true" />완료
            </button>}
          </div>
          {(dirty || history.past.length > 0 || history.future.length > 0 || gestureDirty) && historyControls}
        </div>
      </header>}
      {isStandalone && !hudHidden && <p className="space-studio__save-scope">체험 · 이 브라우저에 저장</p>}

      {showEditorTools && !immersiveEditor && <div className={`space-studio__editor-menu${menuOpen ? " space-studio__editor-menu--open" : ""}`}
        hidden={hudHidden}>
        <SpaceStudioMenuToggle menuId="space-hud-menu" open={menuOpen} action="space_menu_toggle"
          iconSize={20} onToggle={toggleEditorMenu} />
        {canEdit && <button className="space-studio__edge-button space-studio__building-toggle" type="button"
          aria-expanded={category === "clubhouse"} aria-label="건물 변경" aria-controls={category === "clubhouse" ? "space-template-panel" : undefined} title="아지트 건물 변경"
          data-ph-capture-attribute-action="space_category_select" onClick={() => selectEditorCategory("clubhouse")}>
          <House size={20} aria-hidden="true" /><span>건물 변경</span>
        </button>}
        {menu}
        {!clubhouse && groupContext && <div className="space-studio__editor-links">
          <IconButton label="모임 음악 열기" action="space_music_open" onClick={openMusic}><Music size={19} /></IconButton>
          <Link className="space-studio__edge-button" aria-label={`모임원${Number.isInteger(groupContext.memberCount) ? ` ${groupContext.memberCount}명` : ""}`}
            to={groupContext.membersHref} onClick={confirmLeave} data-ph-capture-attribute-action="space_members_open"><Users size={18} aria-hidden="true" /><span>모임원</span></Link>
        </div>}
      </div>}

      <section className={`space-studio__stage${!walking && canEdit && category === "atmosphere" ? " space-studio__stage--atmosphere" : ""}`}
        aria-label="공간 배치" aria-busy={templateSwitching || undefined} data-background-style={backgroundStyle}>
        {shared && <RoomConnectionToast status={realtimeStatus} layoutError={layoutError}
          layoutPending={realtimeStatus.status === "connected" && realtimeStatus.layoutRevision !== layoutRevision} />}
        {pendingLayout && !notice && !showBenchPreview && <ClubhouseNotice className="room-canvas__connection-notice" tone="error" role="status">
          {immersiveEditor ? "다른 곳에서 배치가 저장됐어요. 꾸미기를 나갈 때 ‘저장 안 함’을 선택하면 새 배치를 불러와요." :
            "다른 곳에서 배치가 저장됐어요. 편집 내용은 유지했어요. 취소하면 새 배치를 불러와요."}
        </ClubhouseNotice>}
        {capturedPhoto && <RoomPhotoDialog file={capturedPhoto} group={groupContext} onClose={() => setCapturedPhoto(null)} />}
        {shareListOpen && <ScreenShareList shares={shares} participants={mediaRuntime.store.getState().participants}
          onSelect={openShareDetails} onClose={() => setProjector(null)} />}
        {openProjector && projector.settings && !share && canPresent &&
          <ScreenShareSettingsDialog onClose={() => setProjector(null)} onShare={(settings) => {
            void controller.start(openProjector.id, settings);
            setProjector(null);
          }} />}
        {openProjector && !projector.youtube && !(share?.youtube && share.assetId === openProjector.id) &&
          (!projector.settings || share || !canPresent) &&
          <ProjectorDialog assetId={openProjector.id} memberId={String(memberId)} connected={realtimeStatus.status === "connected"} canPresent={canPresent}
            share={share} media={dialogMedia} controller={controller} onClose={() => setProjector(null)}
            onShareSettings={() => setProjector({ assetId: openProjector.id, controller, settings: true })}
            onYoutube={() => setProjector({ assetId: openProjector.id, controller, youtube: true })}
            onInfo={openProjector === stageScreen || !clubhouse ? undefined : () => clubhouse.onOpenFeature("info", openProjector)} />}
        {openProjector && projector.youtube && !(share?.youtube && share.assetId === openProjector.id) &&
          <YoutubeWatchDialog assetId={openProjector.id} runtime={mediaRuntime} canControl={canPresent}
            onClose={() => setProjector(null)} />}
        {!openProjector && media.error && <ClubhouseNotice className="room-canvas__connection-notice" tone="error">
          <CircleAlert size={18} aria-hidden="true" />
          <span>{media.error}</span>
          <IconButton label="화면 공유 알림 닫기" action="space_notice_dismiss" onClick={controller.clearError}><X size={17} /></IconButton>
        </ClubhouseNotice>}
        {media.audioBlocked && !media.error && <ClubhouseNotice className="room-canvas__connection-notice">
          <button type="button" data-ph-capture-attribute-action="space_screen_share_audio_play" onClick={controller.playAudio}>발표 소리 재생</button>
        </ClubhouseNotice>}
        {!clubhouse && <RoomSky outdoors={outdoorLight} />}
        {christmasVisit && <ChristmasActivities event={christmasActive ? christmasEvent : undefined}
          activities={christmas} memberId={memberId} configuration={christmasConfiguration}
          showProgress={christmasReady && !christmas.dialog} />}
        <RoomCanvas developer={immersive && playMode && !clubhouse?.cameraFlight && developer.enabled ? developer : undefined} dragLook={visitDragLook} playToolsTarget={playToolsTarget} hudLayout={clubhouse?.hudLayout} editable={canEdit && !saving && !hudHidden && !exterior && !editorDialog && !clubhouse?.inputBlocked} focusBuilding={canEdit} room={canvasRoom} catalogData={catalogData} signName={groupContext?.name} outdoorLight={outdoorLight} selectedId={canEdit && !hudHidden && !exterior ? benchPreview?.id ?? selected?.id ?? null : null} onSelect={selectSceneItem} onMove={moveItem}
          onInvalid={invalidPlacement} interactive={view !== "grandstand" && !clubhouse?.cameraFlight && !templateSwitching} view={webPreview ? "front" : view} previewExterior={clubhouse?.previewExterior} previewWideAngle={clubhouse?.previewWideAngle} zoom={webPreview ? 1 : zoom} cameraReset={cameraReset} onZoomChange={setZoom} floorView={webPreview || exterior || (playMode && isStandalone) ? "all" : activeFloorView} onThumbnails={canEdit && !templateSwitching && needsThumbnails ? setThumbnails : undefined}
          thumbnailKind={editorDialog === "paint" ? selected?.kind : undefined}
          visitPointerLockRef={clubhouse?.visitPointerLockRef} walkMovementRef={walkMovementRef} walkCommand={walkCommand}
          onExitWalk={playMode ? undefined : () => changeView("perspective")} onWalkPosition={!clubhouse || !playMode ? updateWalkPosition : undefined}
          onWalkTravel={guideAvailable ? visitDiscovery.onTravel : undefined}
          onVisitTarget={immersive && playMode && visitDiscovery.active ? visitDiscovery.setScene : undefined}
          visitHint={visitHint} onOpenVisitHint={guideAvailable ? visitDiscovery.open : undefined}
          playMode={playMode} postProcessing={!webPreview && postProcessing} walkInputBlocked={walkInputBlocked} youtubeProjectionBlocked={playSceneBlocked || Boolean(christmas.dialog)} walkGuideOpen={walkGuideOpen} effectsMuted={effectsMuted} preserveWalkPose={Boolean(clubhouse && !webPreview)}
          christmasEvent={christmasScene} onChristmasInteraction={christmasVisit ? christmas.interact : undefined}
          studioWideAngle={canEdit ? studioWideAngle : 0} studioCameraTurn={studioCameraTurn}
          onStatusChange={updateSceneStatus} realtime={sceneRealtime} realtimeStatus={realtimeStatus}
          onCapture={setCapturedPhoto} onSharedLighting={setGeneralLighting} projection={projections}
          youtubeWidgetTarget={youtubeWidgetTarget} onYoutubeWidgetAvailable={setYoutubeWidgetAvailable}
          youtube={mediaRuntime && youtubeShare ? { share: youtubeShare, runtime: mediaRuntime,
            canControl: canPresent,
            canStop: canPresent && youtubeShare.presenterMemberId === String(memberId),
            singleShare: shares.length === 1,
            onOpenControls: () => openShareDetails(youtubeShare),
            controlsOpen: Boolean(openProjector?.id === youtubeShare.assetId && share?.shareId === youtubeShare.shareId),
            onClose: () => setProjector(null) } : undefined}
          presentingScreen={media.local?.phase === "presenting"} nearbyVideos={nearby.media.videos}
          onOpenPresentation={shares.length && mediaRuntime ? () => {
            if (shares.length === 1) openShareDetails(shares[0]);
            else setProjector({ list: true, controller });
          } : undefined}
          avatarAppearance={clubhouse?.avatarAppearance} activityExhibit={clubhouse?.activityExhibit} speechMessages={speechMessages} roomChatEnabled={roomChatEnabled} greetingMembers={clubhouse?.greetingMembers} cameraFlight={clubhouse?.cameraFlight}
          generalLighting={generalLighting} onTemplateTransition={setTemplateSwitching} />

        {playMode && !clubhouse?.cameraFlight && <PlayHud key={`${groupContext?.id}:${memberId}`} developer={developer} onDeveloperChange={toggleDeveloperOption}
          touch={touch} playToolsRef={setPlayToolsTarget} view={playView} onViewChange={changeView} onExit={clubhouse?.onExit} name={room.name || clubhouse?.name} roomStore={roomRealtime.store} dragLook={visitDragLook}
          onResetView={walkInputBlocked ? null : () => commandWalk("reset")}
          hudLayout={clubhouse?.hudLayout} onHudLayoutChange={clubhouse?.onHudLayoutChange}
          onOpenFeature={clubhouse?.onOpenFeature} nearby={nearby} screenShare={screenShare}
          visitDiscovery={immersive ? visitDiscovery : undefined} visitHint={visitHint}
          canChat={clubhouse?.canChat} unreadCount={clubhouse?.unreadCount} onRequestFullscreen={clubhouse?.onRequestFullscreen}
          roomMessages={roomChatEnabled ? roomMessages : undefined} sendRoomChat={roomRealtime.connection.sendChat}
          roomConnected={realtimeStatus.status === "connected"} roomPlay={shared && realtimeStatus.roomPlay}
          practicePlay={christmasVisit && !sceneRealtime}
          onDecorate={editPermission && clubhouse?.canDecorate !== false ? toggleSpaceMode : undefined}
          musicWidget={musicWidget} youtubeWidgetAvailable={youtubeWidgetAvailable}
          youtubeWidgetRef={setYoutubeWidgetTarget} musicMuted={clubhouse?.muted} onToggleMusicMuted={clubhouse?.toggleMuted}
          effectsMuted={effectsMuted} onToggleEffectsMuted={() => setEffectsMuted(muted => !muted)} postProcessingControl={postProcessingControl}
          generalLighting={generalLighting} onToggleLighting={canToggleLighting ? toggleGeneralLighting : undefined}
          inputBlocked={Boolean(clubhouse?.inputBlocked || capturedPhoto || openProjector || shareListOpen || media.local?.phase === "selecting" || christmas.dialog)} onOverlayChange={setPlayOverlay} ready={sceneReady} />}

        {showEditorTools && <div className="space-studio__scene-ui" id="space-hud-scene" hidden={hudHidden}>
        <section className="space-studio__view-tools" aria-label="View 도구">
          <button className="space-studio__view-toggle space-studio__edge-button" type="button" aria-expanded={cameraOpen} aria-controls="space-view-tools"
            aria-label={cameraOpen ? "시점 도구 접기" : "시점 도구 펼치기"}
            data-ph-capture-attribute-action="space_camera_tools_toggle" onClick={() => toggleCameraTools(!cameraOpen)}>
            <Camera size={20} aria-hidden="true" /><span>보기</span>
          </button>
          <div className="space-studio__view-content space-studio__view-content--editor" id="space-view-tools"
            role="group" aria-label="층과 카메라 설정" hidden={!cameraOpen} data-camera-section={mobileCamera ? cameraSection : undefined}>
            {mobileCamera ? <>
              <nav className="clubhouse-editor-camera-tabs" aria-label="보기 설정 종류">
                {[["view", "구도"], ["adjust", "조절"], ["display", "표시"]].map(([id, label]) =>
                  <button key={id} type="button" aria-pressed={cameraSection === id}
                    data-ph-capture-attribute-action="space_camera_section_select" onClick={() => setCameraSection(id)}>{label}</button>)}
                <button className="clubhouse-editor-camera-close" type="button" aria-label="보기 설정 닫기"
                  data-ph-capture-attribute-action="space_camera_tools_toggle" onClick={() => toggleCameraTools(false)}><X size={18} aria-hidden="true" /></button>
              </nav>
              <div className="clubhouse-editor-camera-body">
                {cameraSection === "view" && <>{floorControls}{modeControls}</>}
                {cameraSection === "adjust" && cameraControls}
                {cameraSection === "display" && <div className="clubhouse-editor-camera-display">{viewOptions}</div>}
              </div>
            </> : <>{floorControls}{modeControls}{cameraControls}{!immersive && postProcessingControl}</>}
          </div>
          {!mobileCamera && (immersiveEditor ?
            <div className="clubhouse-editor-view-options" hidden={!cameraOpen}>{viewOptions}</div> : viewOptions)}
        </section>

        {!walking && (!clubhouse || canEdit) && <details className="space-studio__inventory">
          <summary data-ph-capture-attribute-action="space_inventory_toggle"><List aria-hidden="true" size={17} />배치한 가구 <span>{editableItems.length}</span></summary>
          <div className="space-studio__inventory-list" aria-label="배치한 가구 목록">
            {editableItems.map((item, index) => (
              <button aria-pressed={item.id === selectedId} key={item.id} type="button"
                data-ph-capture-attribute-action="space_item_select" onClick={event => {
                  if (immersiveEditor) {
                    event.currentTarget.closest("details").open = false;
                    setCategory(null);
                    setCameraOpen(false);
                  }
                  selectItem(item.id);
                }}>
                <span>{item.kind === "memory" ? item.title : `${furnitureType(item.kind)?.name} ${index + 1}`}</span>
                {item.id === selectedId && <Check aria-hidden="true" size={16} />}
              </button>
            ))}
            {!editableItems.length && <p>아래 목록에서 가구를 골라 주세요.</p>}
          </div>
        </details>}

        {editingFurniture && (!immersiveEditor || (!category && !cameraOpen)) && (
          <div className="space-studio__selection" role="toolbar" aria-label="선택한 가구 조작">
            <div className="space-studio__selection-title"><span className="space-studio__selection-dot" /><strong>{selectedType?.name}</strong>
              {!quickEdit && clearButton}
            </div>
            {selectionControls}
          </div>
        )}

        <div hidden={!menuOpen && category !== "clubhouse"}>
        {!walking && canEdit && category === "essentials" && <aside className="space-studio__panel space-studio__essentials" aria-label="공통 기능 에셋">
          <div className="space-studio__panel-heading"><LayoutDashboard aria-hidden="true" size={20} /><h2>어느 아지트에서나</h2>
            <IconButton label="공통 기능 닫기" action="space_common_assets_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton>
          </div>
          <p className="space-studio__panel-intro">취미가 달라도 같은 표식을 찾아보세요.<br />위치와 배치는 자유롭게 바꿀 수 있어요.</p>
          <div className="space-studio__essential-list">
            {commonAssets.map((asset) => {
              const Icon = FUNCTION_ICONS[asset.feature];
              return <section className="space-studio__essential-card" key={asset.kind} style={{ "--function-color": asset.color }}>
                <div className="space-studio__essential-title"><Icon size={23} aria-hidden="true" /><h3>{furnitureType(asset.kind)?.name}</h3>
                  <span>{asset.items.length ? `${asset.items.length}개 배치` : "미배치"}</span></div>
                <p>{asset.description}</p>
                <div className="space-studio__essential-actions">
                  {asset.items.length > 0 && <button type="button" className="space-button" data-ph-capture-attribute-action="space_common_asset_select"
                    onClick={() => selectItem(asset.items[0].id)}>선택</button>}
                  {canAddFurniture(asset.kind, room.version) && <button type="button" className="space-button" data-ph-capture-attribute-action="space_item_add" onClick={() => addItem(asset.kind)}><Plus size={16} aria-hidden="true" />추가</button>}
                  {!clubhouse && groupContext && asset.feature === "music" && <button type="button" className="space-button" data-ph-capture-attribute-action={asset.action}
                    onClick={() => openItemFeature({ kind: asset.kind })}>열기<ExternalLink size={15} aria-hidden="true" /></button>}
                </div>
              </section>;
            })}
          </div>
          <button type="button" className="space-button space-button--primary space-studio__apply" disabled={!missingCommonAssets.length || saving}
            data-ph-capture-attribute-action="space_common_assets_restore" onClick={restoreCommonAssets}>
            {missingCommonAssets.length ? `빠진 공통 에셋 ${missingCommonAssets.length}개 추가` : "공통 에셋이 모두 있어요"}</button>
          <p className="space-studio__panel-note">에셋을 지워도 기록·공지·음악 설정은 남아요. 가장자리 메뉴에서도 같은 기능을 열 수 있어요.</p>
        </aside>}

        {!walking && canEdit && category === "clubhouse" && <aside className="space-studio__panel" id="space-template-panel" aria-label="아지트 템플릿">
          <div className="space-studio__panel-heading"><House aria-hidden="true" size={20} /><h2>어떤 아지트로 모일까요?</h2>
            <IconButton label="아지트 선택 닫기" action="space_template_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton>
          </div>
          <p className="space-studio__panel-intro">취미에 맞는 시설과 구조에<br />우리 모임의 자리를 더해 보세요.</p>
          <div className="space-studio__templates" aria-label="취미별 기본 공간">
            <ThemeCatalogStatus catalog={themeCatalog} />
            {templates.map((entry) => (
              <button key={entry.id} type="button" className="space-studio__template"
                aria-label={entry.name} disabled={loadingBlueprint} aria-pressed={pendingTemplate === entry.id}
                data-ph-capture-attribute-action="space_template_select" onClick={() => setPendingTemplate(entry.id)}>
                <span className="space-studio__template-icon"><ThemePreview imageUrl={entry.imageUrl} /></span>
                <span className="space-studio__template-copy"><strong>{entry.name}</strong>{entry.description && <span>{entry.description}</span>}{entry.facility && <small>{entry.facility}</small>}</span>
                {pendingTemplate === entry.id && <Check aria-hidden="true" size={18} />}
              </button>
            ))}
          </div>
          <p className="space-studio__template-notice">선택한 도면의 기본 배치를 적용합니다. 이름·사진·추억은 유지하며, 실행 취소로 되돌릴 수 있어요.</p>
          <button className="space-button space-button--primary space-studio__apply" type="button"
            data-ph-capture-attribute-action="space_template_apply" disabled={loadingBlueprint || !selectedTemplateAvailable} onClick={applyTemplate}>이 아지트로 꾸미기</button>
          <small className="space-studio__panel-note">동아리와 스터디에 어울리는 테마를 골라 보세요.</small>
        </aside>}

        {!walking && canEdit && category === "personal" && <aside className="space-studio__panel" aria-label="우리 모임 설정">
          <div className="space-studio__panel-heading"><House aria-hidden="true" size={20} /><h2>우리 모임의 흔적</h2>
            <IconButton label="모임 설정 닫기" action="space_identity_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton>
          </div>
          <label htmlFor="space-room-name">공간 이름</label>
          <input id="space-room-name" value={room.name} maxLength={30} data-ph-capture-attribute-action="space_name_change"
            onChange={(event) => changeRoom({ ...room, name: event.target.value })} />
          <PhotoField shared={Boolean(groupContext)} id="space-cover-photo" label="대표 사진" photo={room.coverPhoto} busy={photoBusy}
            uploadAction="space_cover_photo_choose" removeAction="space_cover_photo_remove" onChange={(file) => importPhoto(file)}
            onRemove={() => { cancelPhotoRequest(); changeRoom({ ...room, coverPhoto: "" }); }} />
          {clubhouse?.onOpenAnnouncements
            ? <button className="space-button" type="button" onClick={clubhouse.onOpenAnnouncements}
                data-ph-capture-attribute-action="group_announcement_tab_open">모임 공지 관리</button>
            : <>
              <label htmlFor="space-room-notice">모임 공지</label>
              <textarea id="space-room-notice" value={room.notice || ""} rows={3} maxLength={100}
                placeholder="모임원에게 알릴 내용을 남겨 주세요."
                data-ph-capture-attribute-action="space_notice_change" onChange={(event) => changeRoom({ ...room, notice: event.target.value })} />
              <small className="space-studio__panel-note">100자 이내 · 공간을 저장하면 모임 대시보드에 반영돼요.</small>
            </>}
          <ColorChoices label={architectureStyle === "climbing" ? "홀드 색상" : "모임 색상"} value={room.accentColor}
            action="space_accent_color_change" onChange={(accentColor) => changeRoom({ ...room, accentColor })} />
          {architectureStyle === "climbing" && <ColorChoices label="매트 색상" value={room.matColor}
            action="space_mat_color_change" onChange={(matColor) => changeRoom({ ...room, matColor })} />}
          {architectureStyle === "dining" && <fieldset className="space-studio__food-options"><legend>식탁 위 음식 소품</legend>
            {FOOD_OPTIONS.map((food) => <button type="button" key={food.id} aria-pressed={room.food === food.id}
              data-ph-capture-attribute-action="space_food_change" onClick={() => changeRoom({ ...room, food: food.id })}>{food.name}</button>)}
          </fieldset>}
          <fieldset className="space-studio__avatar-colors"><legend>장식 캐릭터 옷</legend>
            {AVATAR_COLORS.map((color, index) => <button type="button" key={color} aria-label={COLOR_NAMES[index]}
              aria-pressed={room.avatarColor === color} style={{ "--avatar-color": color }}
              data-ph-capture-attribute-action="space_avatar_color_change" onClick={() => changeRoom({ ...room, avatarColor: color })}>
              {room.avatarColor === color ? <Check aria-hidden="true" size={20} /> : <UserRound aria-hidden="true" size={20} />}
            </button>)}
          </fieldset>
          {photoBusy && <ClubhouseNotice as="p" className="space-studio__photo-status" tone="loading">사진을 준비하고 있어요…</ClubhouseNotice>}
        </aside>}

        {!walking && canEdit && category === "surfaces" && <aside className="space-studio__panel space-studio__atmosphere space-studio__surfaces" aria-label="벽과 바닥 꾸미기">
          <div className="space-studio__panel-heading"><Grid2X2 aria-hidden="true" size={20} /><h2>{immersiveEditor ? "벽과 바닥" : "벽과 바닥 꾸미기"}</h2>
            {immersiveEditor && <EditorSections title="벽과 바닥 설정" options={{ materials: "재질", colors: "색상" }}
              value={section} onChange={selectEditorSection} />}
            <IconButton label="벽과 바닥 설정 닫기" action="space_surfaces_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton>
          </div>
          <SurfaceControls section={section} atmosphere={room.atmosphere} surfaceTheme={surfaceTheme} onChange={changeAtmosphere}
            onStart={startAtmosphereGesture} onPreview={previewAtmosphere} onCommit={commitAtmosphereGesture} />
        </aside>}

        {!walking && canEdit && category === "atmosphere" && <aside className="space-studio__panel space-studio__atmosphere" aria-label="배경과 조명 설정">
          <div className="space-studio__panel-heading"><Sun aria-hidden="true" size={20} /><h2>{immersiveEditor ? "분위기" : "빛과 색으로 채우는 방"}</h2>
            {immersiveEditor && <EditorSections title="분위기 설정" options={{ weather: "날씨·배경", lights: "조명" }}
              value={section} onChange={selectEditorSection} />}
            <IconButton label="분위기 설정 닫기" action="space_atmosphere_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton>
          </div>
          {!immersiveEditor && <p className="space-studio__panel-intro">바깥 하늘과 실내 조명을 미리 보고 저장해요.</p>}
          {section !== "lights" && <>
            <fieldset className="space-studio__atmosphere-section space-studio__outdoors"><legend>바깥 날씨와 시간</legend>
              <div className="space-studio__background-options space-studio__outdoor-modes">
                {Object.entries(OUTDOOR_MODES).map(([mode, label]) => <button key={mode} type="button" aria-pressed={outdoorMode === mode}
                  data-ph-capture-attribute-action="space_outdoor_mode_change" onClick={() => selectOutdoorMode(mode)}>{label}</button>)}
              </div>
              {outdoorMode === "live" && <p className="space-studio__outdoor-status">
                {OUTDOOR_PHASES[live.phase]} · {live.status === "unavailable" ? "서울 시간 기준 · 날씨 정보 없음" :
                  <>{OUTDOOR_WEATHER[live.weather]} · 서울{live.status === "stale" ? " (마지막 확인)" : ""} · <a href="https://open-meteo.com/" target="_blank"
                    rel="noreferrer" data-ph-capture-attribute-action="space_weather_source_open">Open-Meteo</a></>}
              </p>}
              {outdoorMode === "fixed" && <div className="space-studio__outdoor-selects">
                <label>고정할 시간<select value={fixedPhase} data-ph-capture-attribute-action="space_outdoor_time_change"
                  onChange={(event) => changeAtmosphere({ outdoors: { ...outdoors, phase: event.target.value } })}>
                  {Object.entries(OUTDOOR_PHASES).map(([phase, label]) => <option key={phase} value={phase}>{label}</option>)}
                </select></label>
                <label>고정할 날씨<select value={fixedWeather} data-ph-capture-attribute-action="space_outdoor_weather_change"
                  onChange={(event) => changeAtmosphere({ outdoors: { ...outdoors, weather: event.target.value } })}>
                  {Object.entries(OUTDOOR_WEATHER).map(([weather, label]) => <option key={weather} value={weather}>{label}</option>)}
                </select></label>
              </div>}
            </fieldset>
            {outdoorMode === "custom" && <><div className="space-studio__atmosphere-presets" aria-label="분위기 프리셋">
              {ATMOSPHERE_PRESETS.map((preset) => <button key={preset.id} type="button"
                aria-pressed={Object.entries(preset.values).every(([key, value]) => room.atmosphere[key] === value)}
                data-ph-capture-attribute-action="space_atmosphere_preset" onClick={() => changeAtmosphere(preset.values)}>
                <span style={{ "--preset-color": preset.values.backgroundColor }} aria-hidden="true" />{preset.name}
              </button>)}
            </div>
            <fieldset className="space-studio__atmosphere-section"><legend>방 바깥 배경</legend>
              <AtmosphereColor field="backgroundColor" label="배경 색상" value={room.atmosphere.backgroundColor}
                action="space_background_color_change" codeAction="space_background_color_code_change"
                onStart={startAtmosphereGesture} onPreview={previewAtmosphere} onCommit={commitAtmosphereGesture} />
              <div className="space-studio__background-options" aria-label="배경 표현">
                <button type="button" aria-pressed={room.atmosphere.backgroundStyle === "gradient"}
                  data-ph-capture-attribute-action="space_background_gradient" onClick={() => changeAtmosphere({ backgroundStyle: "gradient" })}>그라데이션</button>
                <button type="button" aria-pressed={room.atmosphere.backgroundStyle === "solid"}
                  data-ph-capture-attribute-action="space_background_solid" onClick={() => changeAtmosphere({ backgroundStyle: "solid" })}>단색</button>
              </div>
            </fieldset></>}
          </>}
          {section !== "weather" && <>
            <fieldset className="space-studio__atmosphere-section"><legend>빛과 그림자</legend>
              {ATMOSPHERE_RANGES.filter(({ field }) => outdoorMode === "custom" || field !== "sunAngle").map((range) => <AtmosphereRange key={range.field} {...range} value={room.atmosphere[range.field]}
                onStart={startAtmosphereGesture} onPreview={previewAtmosphere} onCommit={commitAtmosphereGesture} />)}
              <label className="space-studio__checkbox-field" htmlFor="space-atmosphere-shadows"><span>그림자 켜기</span>
                <input id="space-atmosphere-shadows" type="checkbox" checked={room.atmosphere.shadows}
                  data-ph-capture-attribute-action="space_shadows_toggle" onChange={(event) => changeAtmosphere({ shadows: event.target.checked })} />
              </label>
            </fieldset>
            {!immersiveEditor && <SurfaceControls atmosphere={room.atmosphere} surfaceTheme={surfaceTheme} onChange={changeAtmosphere}
              onStart={startAtmosphereGesture} onPreview={previewAtmosphere} onCommit={commitAtmosphereGesture} />}
            <button className="space-button space-studio__apply" type="button" data-ph-capture-attribute-action="space_atmosphere_reset"
              onClick={() => changeAtmosphere({ ...DEFAULT_ATMOSPHERE, outdoors: undefined,
                ...(room[ROOM_BLUEPRINT]?.defaultAtmosphere ?? room[ROOM_BLUEPRINT]?.defaultRoom?.atmosphere ?? TEMPLATE_ATMOSPHERES[architectureStyle]) })}>분위기 기본값으로</button>
            {!immersiveEditor && <small className="space-studio__panel-note">배경과 조명도 상단의 저장을 누르면 함께 남아요.</small>}
          </>}
        </aside>}

        {editingMemory && (
          <aside className="space-studio__memory" aria-label="추억 액자 편집">
            <div className="space-studio__memory-heading"><Image aria-hidden="true" size={20} /><h2>우리의 기억 한 조각</h2>
              <IconButton label="추억 편집 닫기" action="space_memory_close" onClick={() => selectItem(null)}><X size={18} /></IconButton>
            </div>
            {immersiveEditor && editingFurniture && <div role="toolbar" aria-label="선택한 가구 조작">{selectionControls}</div>}
            <label htmlFor="space-memory-title">추억 이름</label>
            <input id="space-memory-title" maxLength={40} value={selected.title || ""}
              data-ph-capture-attribute-action="space_memory_title_change" onChange={(event) => changeItem(selected.id, { title: event.target.value })} />
            <PhotoField shared={Boolean(groupContext)} id="space-memory-photo" label="추억 사진" photo={selected.photo} busy={photoBusy}
              uploadAction="space_memory_photo_choose" removeAction="space_memory_photo_remove"
              onChange={(file) => importPhoto(file, selected.id)}
              onRemove={() => { cancelPhotoRequest(); changeItem(selected.id, { photo: "" }); }} />
            <label htmlFor="space-memory-note">기억하고 싶은 이야기</label>
            <textarea id="space-memory-note" rows={4} maxLength={500} value={selected.note || ""}
              placeholder="함께 웃었던 날, 다시 만나고 싶은 순간…" data-ph-capture-attribute-action="space_memory_note_change"
              onChange={(event) => changeItem(selected.id, { note: event.target.value })} />
            <label htmlFor="space-memory-link">활동 기록 링크</label>
            <input id="space-memory-link" type="url" maxLength={500} value={selected.link || ""} placeholder="https://…"
              aria-invalid={Boolean(selected.link && !isSafeRecordLink(selected.link))}
              aria-describedby={selected.link && !isSafeRecordLink(selected.link) ? "space-link-error" : undefined}
              data-ph-capture-attribute-action="space_memory_link_change" onChange={(event) => changeItem(selected.id, { link: event.target.value })} />
            {selected.link && !isSafeRecordLink(selected.link) && <p id="space-link-error" className="space-studio__field-error">http:// 또는 https://로 시작하는 주소를 넣어 주세요.</p>}
            {selected.link && isSafeRecordLink(selected.link) && <a className="space-studio__record-link" href={selected.link}
              target="_blank" rel="noopener noreferrer" data-ph-capture-attribute-action="space_memory_record_open">
              활동 기록 열기<ExternalLink aria-hidden="true" size={16} /><span className="space-studio__sr-only">(새 창)</span></a>}
            {photoBusy && <ClubhouseNotice as="p" className="space-studio__photo-status" tone="loading">사진을 준비하고 있어요…</ClubhouseNotice>}
            <small>상단의 저장을 누르면 공간과 함께 남아요.</small>
          </aside>
        )}

        {!walking && !clubhouse && !canEdit && category === "memories" && <aside className="space-studio__panel" aria-label="우리 모임 추억">
          <div className="space-studio__panel-heading"><Image size={20} aria-hidden="true" /><h2>함께 남긴 추억</h2>
            <IconButton label="추억 보기 닫기" action="space_memory_close" onClick={() => selectCategory(null)}><X size={18} /></IconButton></div>
          {room.items.filter((item) => item.kind === "memory").length === 0 && <p>아직 전시한 추억이 없어요.</p>}
          {room.items.filter((item) => item.kind === "memory").map((item) => <article className="space-studio__memory-card" key={item.id}>
            <h3>{item.title || "추억 액자"}</h3>{item.photo && <img src={item.photo} alt={item.title || "함께한 순간"} />}
            <p>{item.note}</p>{item.link && isSafeRecordLink(item.link) && <a href={item.link} target="_blank" rel="noopener noreferrer"
              data-ph-capture-attribute-action="space_memory_record_open">활동 기록 열기</a>}
          </article>)}
        </aside>}

        </div>
        </div>}
        {clubhouse?.overlay}

        {(notice || showBenchPreview) && !furnitureError && !templateSwitching && <ClubhouseNotice
          className={`space-studio__notice${noticeError || showBenchPreview ? " space-studio__notice--error" : ""}`}
          tone={noticeError || showBenchPreview ? "error" : "success"} role={notice && noticeError ? "alert" : "status"}>
          {!noticeError && !showBenchPreview && <Check aria-hidden="true" size={17} />}
          {noticeError && (!immersive || hud.editor !== "studio") && <CircleAlert aria-hidden="true" size={21} />}
          <span>{notice || "앞마당이 막혀 있어요. 빨간 테두리의 벤치를 빈 곳으로 끌어다 놓아 주세요."}</span>
          {failedSave && <button type="button" data-ph-capture-attribute-action="space_save_retry" disabled={editorBusy}
            onClick={() => handleSave(failedSave.exitTarget)}>다시 시도</button>}
          {showBenchPreview
            ? <IconButton label="벤치 배치 취소" action="space_preview_cancel" onClick={() => { setBenchPreview(null); setNotice({}); }}><X size={16} /></IconButton>
            : noticeError && <IconButton label="알림 닫기" action="space_notice_dismiss" onClick={() => setNotice({})}><X size={16} /></IconButton>}
        </ClubhouseNotice>}
      </section>

      {walking && !clubhouse && !hudHidden && <div className="space-studio__walk-zone" aria-live="polite"><House size={16} aria-hidden="true" />{walkZone}</div>}
      {walking ? <footer className="space-studio__walk-dock" hidden={hudHidden || webPreview || (walkInputBlocked && !walkGuideOpen) || Boolean(clubhouse?.cameraFlight)} inert={walkGuideOpen}>
        {!playMode && <div className="space-studio__walk-help"><strong>우리 공간을 걸어 보세요</strong>
          <p>{playMode ? "WASD / 방향키 이동 · Shift 달리기 · Space 점프 · 빈 화면 드래그로 시선 이동" : "WASD 이동 · Shift 달리기 · Space 점프 · Q로 커서 표시 · 빈 곳 클릭으로 다시 둘러보기"}</p>
          <small>가구를 바라보고 E · 숫자키로 자세나 행동 선택 · R로 소품 내려놓기</small>
        </div>}
        {playMode ? <div className="clubhouse-walk-controls" role="toolbar" aria-label="걷기 조작">
          {!hudHidden && !walkInputBlocked && !clubhouse?.cameraFlight && !webPreview &&
            <WalkJoystick movementRef={walkMovementRef} onStep={commandWalk} />}
          <IconButton className="clubhouse-walk-jump" data-guide-target="jump" label="점프" action="space_walk_jump"
            onClick={() => commandWalk("jump")}>
            {immersive && hud.jump === "icon" ? <ArrowUpFromLine size={23} aria-hidden="true" /> :
              <ArrowUp size={23} strokeWidth={2.6} aria-hidden="true" />}
            <span aria-hidden="true">점프</span>
          </IconButton>
        </div> : <div className="space-studio__walk-pad" role="toolbar" aria-label="걷기 조작">
          <IconButton className="space-studio__walk-forward" label="앞으로 걷기" action="space_walk_forward" onClick={() => commandWalk("forward")}><ArrowUp size={22} /></IconButton>
          <IconButton label="왼쪽으로 걷기" action="space_walk_left" onClick={() => commandWalk("left")}><ArrowLeft size={22} /></IconButton>
          <IconButton label="뒤로 걷기" action="space_walk_backward" onClick={() => commandWalk("backward")}><ArrowDown size={22} /></IconButton>
          <IconButton label="오른쪽으로 걷기" action="space_walk_right" onClick={() => commandWalk("right")}><ArrowRight size={22} /></IconButton>
          <IconButton className="space-studio__walk-jump" label="점프" action="space_walk_jump" onClick={() => commandWalk("jump")}><ArrowUpFromLine size={22} /></IconButton>
        </div>}
        {!playMode && <div className="space-studio__look-pad" role="toolbar" aria-label="둘러보기 조작">
          <IconButton label="왼쪽 바라보기" action="space_walk_turn_left" onClick={() => commandWalk("turnLeft")}><RotateCcw size={22} /></IconButton>
          <IconButton label="오른쪽 바라보기" action="space_walk_turn_right" onClick={() => commandWalk("turnRight")}><RotateCw size={22} /></IconButton>
          <IconButton label="위 바라보기" action="space_walk_look_up" onClick={() => commandWalk("lookUp")}><ArrowUp size={22} /></IconButton>
          <IconButton label="아래 바라보기" action="space_walk_look_down" onClick={() => commandWalk("lookDown")}><ArrowDown size={22} /></IconButton>
        </div>}
      </footer> : canEdit && !(immersiveEditor && editingMemory) && ["furniture", "surfaces", "memories"].includes(category) ? <EditorCatalog
        filters={catalogFilters}
        title={CATEGORIES.find((entry) => entry.id === category)?.label}
        hidden={hudHidden || webPreview || !menuOpen} onClose={() => selectCategory(null)}>
        {showItems && <div className="space-studio__catalog" aria-label="꾸미기 항목">
          {!compactCatalog && placementControls}
          {category === "furniture" && !catalogItems.length && <div className="clubhouse-editor-empty" role="status">
            <span>조건에 맞는 가구가 없어요.</span>
            <button type="button" data-ph-capture-attribute-action="space_asset_filters_reset"
              onClick={() => { setAssetSearch(""); setAssetCollection(compactCatalog ? null : "all"); }}>필터 초기화</button>
          </div>}
          {catalogItems.map(item => {
            const Icon = ITEM_ICONS[item.kind] || Box;
            return <button className="space-studio__item" key={item.kind} type="button" aria-label={`${item.name} 추가`}
              data-ph-capture-attribute-action="space_item_add" onClick={() => addItem(item.kind)}>
              {thumbnails[item.kind] ? <img src={thumbnails[item.kind]} alt="" draggable="false" /> : <Icon aria-hidden="true" size={38} strokeWidth={1.4} />}
              <span>{item.name}</span><Plus aria-hidden="true" className="space-studio__add-icon" size={14} />
            </button>;
          })}
          {category === "memories" && <p className="space-studio__catalog-note">사진과 후기를 골라 걸고,<br />액자를 눌러 다시 꺼내 보세요.</p>}
          {category === "surfaces" && THEMES.map((theme) => (
            <button className="space-studio__theme" type="button" key={theme.id} aria-pressed={room.theme === theme.id}
              data-ph-capture-attribute-action="space_theme_change" onClick={() => changeRoom({ ...room, theme: theme.id })}>
              <span className="space-studio__swatch" style={{ "--swatch-wall": theme.wall, "--swatch-floor": theme.floor }} />
              <span>{theme.name}</span>{room.theme === theme.id && <Check aria-hidden="true" size={15} />}
            </button>
          ))}
          {(category === "personal" || category === "clubhouse") && <div className="space-studio__room-summary">
            <span className="space-studio__summary-icon"><ThemePreview imageUrl={activeTemplate?.imageUrl} /></span><div><strong>{templateName}</strong><p>{category === "clubhouse" ? "취미에 맞춘 구조와 기본 가구" : "이름과 사진으로 우리답게 꾸며요"}</p></div>
          </div>}
          {category === "atmosphere" && <div className="space-studio__room-summary">
            <span className="space-studio__summary-icon"><Sun aria-hidden="true" size={28} /></span>
            <div><strong>우리 방의 분위기</strong><p>배경·조명·벽과 바닥을 자유롭게</p></div>
          </div>}
        </div>}
        <p className="space-studio__hint"><MousePointer2 aria-hidden="true" size={19} /><span>골라서 놓고,<br />테마를 섞어 꾸며요</span></p>
      </EditorCatalog> : null}
      {templateSwitching && <div className="space-studio__template-progress">
        <div role="status"><span className="ui-spinner" aria-hidden="true" />아지트를 준비하고 있어요…</div>
      </div>}
    </Root>
  );
}
