import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Aperture, ArrowLeft, DoorOpen, House, Mountain, Users } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useMyAvatar } from "../../features/avatar/hooks.js";
import { useChatSession } from "../../features/chat/ChatSessionProvider";
import { chatLocation } from "../../features/chat/ChatLink";
import { useGroupMusic } from "../../features/group-music/index.js";
import { CHRISTMAS_TEMPLATE } from "../../features/group-space/christmasPlacement.js";
import { lazyNamed } from "../../shared/lazy.js";
import { GroupImage, Skeleton, StatusBadge } from "../../shared/ui/index.js";
import { ClubhouseLoading } from "./ClubhouseLoading.jsx";
import { ClubhouseContentDialog } from "./ClubhouseContentDialog.jsx";
import { useClubhouseContent } from "./useClubhouseContent.js";
import { useClubhouseLandscape } from "./useClubhouseLandscape.js";
import { useClubhousePresence } from "./useClubhousePresence.js";
import { hasSeenControlGuide } from "../space/clubhouseGuideSeen.js";
import { RoomSky } from "../space/RoomSky.jsx";
import { OUTDOOR_PHASES, OUTDOOR_WEATHER } from "../space/roomOutdoors.js";
import { meetingTypeLabel, typeBadgeTone, typeLabel } from "./pageUtils.js";
import "../space/studio-hud-theme.css";
import "./group-clubhouse.css";
import "../space/christmas/christmas-visit-hud.css";

const GroupSpaceLoader = lazyNamed(() => import("../space/GroupSpacePage.jsx"), "GroupSpaceLoader");
const CAMERA_FLIGHT_MS = 720;

function activityIdFromItem(item, groupId) {
  if (!item?.link) return null;
  try {
    const url = new URL(item.link, window.location.origin);
    if (url.origin !== window.location.origin || ![`/groups/${groupId}`, `/groups/${groupId}/space`].includes(url.pathname)) return null;
    const id = url.searchParams.get("post") ?? url.searchParams.get("activity");
    return /^[1-9]\d*$/.test(id ?? "") && Number.isSafeInteger(Number(id)) ? Number(id) : null;
  } catch {
    return null;
  }
}

function GroupHeroIdentity({ group, showEmblem = true }) {
  return <div className="group-clubhouse__identity">
    {showEmblem && <span className="group-clubhouse__emblem" aria-hidden="true">
      {group.representativeImageUrl ? <GroupImage group={group} alt="" /> : <Mountain size={38} />}
    </span>}
    <div><h1 id="group-title" tabIndex={-1}>{group.name}</h1><div className="group-clubhouse__badges">
      <StatusBadge tone={typeBadgeTone(group.type)}>{typeLabel(group.type)}</StatusBadge>
      <span>{meetingTypeLabel(group.meetingType)}</span><span><Users size={15} aria-hidden="true" />{group.memberCount}명</span>
    </div></div>
  </div>;
}

export function GroupPhotoDetail({ group, children }) {
  return <div className="group-clubhouse group-clubhouse--web group-clubhouse--photo">
    <section className="group-clubhouse__frontage" aria-labelledby="group-title">
      <GroupImage group={group} className="group-clubhouse__cover" />
      <GroupHeroIdentity group={group} showEmblem={false} />
    </section>
    <div className="group-clubhouse__web">{children}</div>
  </div>;
}

function RotationHint({ rotated }) {
  const [visible, setVisible] = useState(rotated);
  if (visible && !rotated) setVisible(false);

  useEffect(() => {
    if (!visible) return undefined;
    // Start counting after the first game frame, which can take a while on slow GPUs.
    let timer;
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        timer = window.setTimeout(() => setVisible(false), 4000);
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [visible]);

  return visible && <div className="group-clubhouse__rotation-hint" role="status">
    회전 잠금을 풀고 휴대폰을 가로로 돌려 보세요
  </div>;
}

export default function GroupClubhouse({ auth, group, groupId, isMember, onSavedLayout, setup, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const memberId = auth.member?.id ?? auth.user?.id;
  const canDecorate = Boolean(isMember && memberId === group.leader?.memberId && group.status !== "ENDED");
  const { portrait, iPhoneTop, preferNativeLandscape, fullscreenSupported, lockLandscape, releaseLandscape } = useClubhouseLandscape();
  const startsInSpace = /\/space\/?$/.test(location.pathname);
  const [expanded, setExpanded] = useState(startsInSpace);
  const avatarEnabled = expanded && auth.status === "authenticated" && !auth.logoutPending;
  const myAvatar = useMyAvatar({ enabled: avatarEnabled });
  const avatarAppearance = avatarEnabled && !myAvatar.isError && myAvatar.data?.customized ? myAvatar.data.appearance : undefined;
  const [cameraFlight, setCameraFlight] = useState(null);
  const [sceneStatus, setSceneStatus] = useState("loading");
  const [previewSeats, setPreviewSeats] = useState(0);
  const [previewExterior, setPreviewExterior] = useState(true);
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [customPreviewWideAngle, setCustomPreviewWideAngle] = useState(null);
  const previewWideAngle = customPreviewWideAngle ?? (previewTemplate === CHRISTMAS_TEMPLATE ? -10 : 0);
  const [lensOpen, setLensOpen] = useState(false);
  const [backdrop, setBackdrop] = useState(null);
  const [mode, setMode] = useState("use");
  const [playView, setPlayView] = useState("firstPerson");
  const [contentDialog, setContentDialog] = useState(null);
  const [pinnedIds, setPinnedIds] = useState([]);
  const [displayRecord, setDisplayRecord] = useState(null);
  const frameRef = useRef(null);
  const frontageRef = useRef(null);
  const sceneRef = useRef(null);
  const visitPointerLockRef = useRef(null);
  const webScroll = useRef(0);
  const expandButton = useRef(null);
  const wasExpanded = useRef(expanded);
  const unsavedSpace = useRef({ dirty: false, saving: false });
  const { openMusic, musicOpen, muted, toggleMuted } = useGroupMusic();
  const rotated = portrait && expanded && mode === "use";
  const safariVisit = preferNativeLandscape && !fullscreenSupported && expanded && mode === "use";
  const chatSession = useChatSession();
  const chatOpen = new URLSearchParams(location.search).has("chat");
  const unreadCount = chatSession?.chat?.rooms.data?.find((room) => String(room.groupId) === String(groupId))?.unreadCount ?? 0;
  const { exhibit, retryExhibit, announcements, retryAnnouncements } = useClubhouseContent(groupId, auth, pinnedIds, expanded);
  const { greetingMembers, speechMessages } =
    useClubhousePresence(group, auth, { listen: expanded, isMember, previewSeats });

  const updateBackdrop = useCallback((color, style, outdoors) => setBackdrop({ color, style, outdoors }), []);
  const updateUnsavedSpace = useCallback((dirty, saving) => { unsavedSpace.current = { dirty, saving }; }, []);
  const ackDisplay = useCallback((requestId) => {
    setDisplayRecord((current) => current?.requestId === requestId ? null : current);
  }, []);
  const updateActivityLinks = useCallback((links) => {
    const ids = [...new Set(links.map((link) => activityIdFromItem({ link }, groupId)).filter(Boolean))];
    setPinnedIds((before) => before.length === ids.length && before.every((id, index) => id === ids[index]) ? before : ids);
  }, [groupId]);

  const backgroundColor = backdrop?.color;
  const outdoors = backdrop?.outdoors;
  const hasWeatherCredit = outdoors?.status === "current" || outdoors?.status === "stale";
  useLayoutEffect(() => {
    const shell = frontageRef.current?.closest(".app-shell");
    if (!shell || !backgroundColor) return undefined;
    shell.style.setProperty("--clubhouse-background", backgroundColor);
    return () => shell.style.removeProperty("--clubhouse-background");
  }, [backgroundColor]);

  useLayoutEffect(() => {
    if (safariVisit && portrait) {
      // Safari can collapse its toolbar on rotation when the document is already below the top.
      const browserHeight = window.screen.height - window.innerHeight;
      if (window.scrollY < browserHeight) window.scrollTo(0, browserHeight);
    }
  }, [safariVisit, portrait]);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const viewport = window.visualViewport;
    if (!safariVisit || portrait || !frame || !viewport) return undefined;

    function syncViewport() {
      const parent = frame.offsetParent;
      const bounds = parent?.getBoundingClientRect();
      // Safari can move a fixed layer without moving its touch targets during toolbar changes.
      // Anchor the landscape game in document space at the visible viewport instead.
      const top = bounds ? viewport.offsetTop - bounds.top - parent.clientTop + parent.scrollTop : viewport.pageTop;
      const left = bounds ? viewport.offsetLeft - bounds.left - parent.clientLeft + parent.scrollLeft : viewport.pageLeft;
      frame.style.setProperty("--clubhouse-viewport-top", `${top}px`);
      frame.style.setProperty("--clubhouse-viewport-left", `${left}px`);
      frame.style.setProperty("--clubhouse-viewport-width", `${viewport.width}px`);
      frame.style.setProperty("--clubhouse-viewport-height", `${viewport.height}px`);
    }

    frame.dataset.visualViewport = "true";
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    window.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
      window.removeEventListener("scroll", syncViewport);
      delete frame.dataset.visualViewport;
      for (const edge of ["top", "left", "width", "height"]) frame.style.removeProperty(`--clubhouse-viewport-${edge}`);
    };
  }, [safariVisit, portrait]);
  useLayoutEffect(() => {
    if (!expanded && wasExpanded.current && window.scrollY !== webScroll.current) window.scrollTo(0, webScroll.current);
  }, [expanded]);
  useLayoutEffect(() => {
    if (!expanded || mode !== "use" || !window.matchMedia?.("(pointer: coarse)")?.matches) return undefined;
    const viewport = document.querySelector('meta[name="viewport"]');
    if (!viewport) return undefined;
    const previous = viewport.content;
    const directives = previous.split(",").filter((directive) => !/^\s*viewport-fit\s*=/.test(directive));
    viewport.content = [...directives, "viewport-fit=cover"].join(", ");
    return () => { viewport.content = previous; };
  }, [expanded, mode]);
  useEffect(() => {
    if (expanded) wasExpanded.current = true;
    if (cameraFlight) return;
    if (!expanded && wasExpanded.current) {
      wasExpanded.current = false;
      expandButton.current?.focus({ preventScroll: true });
    }
  }, [expanded, cameraFlight]);
  useEffect(() => {
    if (!cameraFlight) return undefined;
    const timer = window.setTimeout(cameraFlight.finish, cameraFlight.duration + 500);
    return () => window.clearTimeout(timer);
  }, [cameraFlight]);

  const switchPresentation = useCallback((next) => {
    setLensOpen(false);
    setContentDialog(null);
    if (next) {
      setMode("use");
      setPlayView("firstPerson");
    } else {
      releaseLandscape();
    }
    const host = sceneRef.current?.querySelector('[data-canvas-status="ready"]');
    const from = portrait ? null : host?.getBoundingClientRect();
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (from?.width && from.height && !reducedMotion) {
      const flight = {
        from,
        duration: CAMERA_FLIGHT_MS,
        getTargetRect: () => frontageRef.current?.getBoundingClientRect(),
        finish: () => setCameraFlight((current) => current === flight ? null : current)
      };
      setCameraFlight(flight);
    }
    setExpanded(next);
  }, [portrait, releaseLandscape]);

  useEffect(() => {
    function guardNavigation(event) {
      const { dirty, saving } = unsavedSpace.current;
      if ((!dirty && !saving) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname === window.location.pathname) return;
      if (saving || !window.confirm("저장하지 않은 공간 변경이 있어요. 저장하지 않고 나갈까요?")) event.preventDefault();
    }
    document.addEventListener("click", guardNavigation, true);
    return () => document.removeEventListener("click", guardNavigation, true);
  }, []);

  function openWebTab(tab, link) {
    if (link) {
      const destination = new URL(link, window.location.origin);
      if (destination.pathname !== location.pathname && destination.pathname !== `/groups/${groupId}`) {
        navigate(link);
        return;
      }
      navigate({ pathname: location.pathname, search: destination.search }, { preventScrollReset: true });
    } else {
      const params = new URLSearchParams(location.search);
      params.set("tab", tab);
      params.delete("post");
      navigate({ pathname: location.pathname, search: `?${params}` }, { preventScrollReset: true });
    }
    switchPresentation(false);
  }

  function openFeature(feature, item) {
    if (feature === "music") {
      openMusic();
    } else if (feature === "chat" && isMember) {
      navigate(chatLocation(location, groupId), {
        state: { ...location.state, clubhouseChat: true }, preventScrollReset: true
      });
    } else if (["dashboard", "activities"].includes(feature)) {
      setContentDialog({ feature, recordId: activityIdFromItem(item, groupId) });
    } else if (feature === "info") {
      openWebTab("intro");
    }
  }

  function changeMode(next) {
    if (next === "decorate" && !canDecorate) return;
    setContentDialog(null);
    setMode(next);
  }

  function displayActivity(record) {
    if (!canDecorate) return;
    const url = new URL(`/groups/${groupId}`, window.location.origin);
    url.searchParams.set("tab", "activities");
    url.searchParams.set("post", String(record.id));
    setDisplayRecord({ requestId: crypto.randomUUID(), link: url.href });
    changeMode("decorate");
  }

  const clubhouse = {
    mode, playView, onPlayViewChange: setPlayView, canDecorate, onModeChange: changeMode, onOpenFeature: openFeature, activityExhibit: exhibit,
    inputBlocked: Boolean(chatOpen || contentDialog || musicOpen), unreadCount, muted, toggleMuted,
    onRequestFullscreen: fullscreenSupported ? lockLandscape : undefined,
    onActivityLinksChange: updateActivityLinks, canChat: isMember, canShareScreen: isMember,
    presentation: expanded ? "immersive" : "web", previewExterior, previewWideAngle, cameraFlight, visitPointerLockRef, onBackdropChange: updateBackdrop,
    onDirtyChange: updateUnsavedSpace, onSceneStatus: setSceneStatus,
    speechMessages, greetingMembers, onPreviewSeats: setPreviewSeats, onPreviewTemplateChange: setPreviewTemplate, avatarAppearance, displayRecord, onRecordDisplayed: ackDisplay,
    announcementText: announcements.records[0]?.title ?? "",
    onOpenAnnouncements: () => openWebTab("announcements")
  };

  return <div ref={frameRef} className={`group-clubhouse${expanded ? " group-clubhouse--expanded" : " group-clubhouse--web"}`}
    data-theme={previewTemplate === CHRISTMAS_TEMPLATE ? "christmas" : undefined}
    data-safari-visit={safariVisit || undefined}
    data-iphone-top={expanded && mode === "use" ? iPhoneTop : undefined}
    data-mode={mode} data-clubhouse-rotated={rotated || undefined} data-camera-flight={cameraFlight ? expanded ? "opening" : "closing" : undefined}
    data-background-style={backdrop?.style}
    style={{ "--clubhouse-background": backgroundColor, "--clubhouse-flight-duration": `${CAMERA_FLIGHT_MS}ms`,
      ...(cameraFlight && expanded ? { "--clubhouse-hero-top": `${cameraFlight.from.top}px`, "--clubhouse-hero-left": `${cameraFlight.from.left}px`,
        "--clubhouse-hero-width": `${cameraFlight.from.width}px`, "--clubhouse-hero-height": `${cameraFlight.from.height}px`,
        "--clubhouse-fade-height": `${cameraFlight.from.bottom}px` } : {}) }}>
    <RoomSky outdoors={outdoors} />
    <div className="group-clubhouse__frontage" ref={frontageRef}>
      <div className="group-clubhouse__scene" id="group-clubhouse-scene" ref={sceneRef}>
        <Suspense fallback={<div className="route-loading"><Skeleton aria-label="우리 모임 공간 불러오는 중" /></div>}>
          <GroupSpaceLoader groupId={groupId} memberId={memberId} isMember={isMember} clubhouse={clubhouse} onSavedLayout={onSavedLayout} setup={setup} />
        </Suspense>
        <ClubhouseLoading />
      </div>
      <section className="group-clubhouse__hero" aria-label="모임 아지트 미리보기" hidden={expanded && !cameraFlight} inert={expanded || Boolean(cameraFlight)}>
        <GroupHeroIdentity group={group} />
        <div className="group-clubhouse__hero-actions">
          {hasWeatherCredit && <a className="group-clubhouse__weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer"
            data-ph-capture-attribute-action="space_weather_source_open">서울 · {OUTDOOR_PHASES[outdoors.phase]} · {OUTDOOR_WEATHER[outdoors.weather]}
            {outdoors.status === "stale" ? " (마지막 확인)" : ""}<span>Open-Meteo</span></a>}
          <div className="group-clubhouse__hero-controls">
            <button type="button" className="group-clubhouse__expand" aria-label="광각 조절" title="광각 조절"
              aria-expanded={lensOpen} aria-controls="group-clubhouse-lens" data-ph-capture-attribute-action="group_space_lens_toggle" onClick={() => setLensOpen((open) => !open)}>
              <Aperture size={20} aria-hidden="true" /><span>광각</span>
            </button>
            <button type="button" className="group-clubhouse__expand" aria-label="건물 외관" aria-pressed={previewExterior} aria-controls="group-clubhouse-scene"
              title={previewExterior ? "건물 외관 숨기기" : "건물 외관 보기"} data-ph-capture-attribute-action="group_space_exterior_toggle"
              onClick={() => setPreviewExterior((visible) => !visible)}>
              <House size={20} aria-hidden="true" /><span>외관 {previewExterior ? "켜짐" : "꺼짐"}</span>
            </button>
          </div>
          <div className="group-clubhouse__lens" id="group-clubhouse-lens" hidden={!lensOpen}>
            <label htmlFor="group-clubhouse-wide-angle">광각 시야</label>
            <span aria-hidden="true">{previewWideAngle ? `${previewWideAngle > 0 ? "+" : ""}${previewWideAngle}%` : "기본"}</span>
            <input id="group-clubhouse-wide-angle" type="range" min={-25} max={25} step={1} value={previewWideAngle}
              aria-valuetext={previewWideAngle ? `기본보다 ${Math.abs(previewWideAngle)}% ${previewWideAngle > 0 ? "넓음" : "좁음"}` : "기본"}
              data-ph-capture-attribute-action="group_space_lens_change" onChange={(event) => setCustomPreviewWideAngle(event.currentTarget.valueAsNumber)} />
          </div>
        </div>
        <button ref={expandButton} type="button" aria-controls="group-clubhouse-scene" aria-expanded={expanded}
          aria-busy={sceneStatus === "loading"} disabled={sceneStatus !== "ready"} className="group-clubhouse__expand group-clubhouse__visit"
          data-ph-capture-attribute-action="group_space_expand" onClick={(event) => {
            webScroll.current = window.scrollY;
            void lockLandscape();
            if (!portrait && event.nativeEvent.pointerType !== "touch" && hasSeenControlGuide()) {
              visitPointerLockRef.current?.();
            }
            switchPresentation(true);
          }}>
          <DoorOpen size={20} aria-hidden="true" />
          <span>{sceneStatus === "loading" ? "공간 불러오는 중…" : sceneStatus === "error" ? "공간 이용 불가" : "놀러가기"}</span>
        </button>
      </section>
      {expanded && sceneStatus === "ready" && <RotationHint rotated={rotated} />}
      <button type="button" hidden={!expanded} disabled={Boolean(cameraFlight)} className="group-clubhouse__collapse" aria-label="웹 상세로 돌아가기" title="웹 상세로 돌아가기"
        data-ph-capture-attribute-action="group_space_collapse" onClick={() => switchPresentation(false)}>
        <ArrowLeft size={19} aria-hidden="true" />
      </button>
    </div>
    <div className="group-clubhouse__web" hidden={expanded} inert={Boolean(cameraFlight)}>{children}</div>
    <ClubhouseContentDialog selection={expanded && mode === "use" ? contentDialog : null} groupId={groupId} auth={auth}
      exhibit={exhibit} announcements={announcements} onRetry={retryExhibit} onRetryAnnouncements={retryAnnouncements}
      onClose={() => setContentDialog(null)} onSelect={openFeature}
      onOpen={(feature, item) => openWebTab(feature, item?.link)} onDisplayRecord={canDecorate ? displayActivity : undefined} />
  </div>;
}
