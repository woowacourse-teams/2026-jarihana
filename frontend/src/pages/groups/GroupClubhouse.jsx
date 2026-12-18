import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, DoorOpen, Mountain, Users } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useMyAvatar } from "../../features/avatar/hooks.js";
import { useChatSession } from "../../features/chat/ChatSessionProvider";
import { chatLocation } from "../../features/chat/ChatLink";
import { GroupMusicHeroSlot, useGroupMusic } from "../../features/group-music/index.js";
import { CHRISTMAS_TEMPLATE } from "../../features/group-space/christmasPlacement.js";
import { lazyNamed, loadWithChunkRetry } from "../../shared/lazy.js";
import previewImage from "../../shared/assets/landing/landing-clubhouse-inside.webp";
import { groupImageUrl } from "../../shared/ui/Cards.jsx";
import { GroupImage, Skeleton, StatusBadge } from "../../shared/ui/index.js";
import { entrances, EntranceLinks } from "./entrance/EntranceComparison.jsx";
import { ClubhouseTour, useClubhouseTour } from "./entrance/ClubhouseTour.jsx";
import { ClubhouseLoading } from "./ClubhouseLoading.jsx";
import { ClubhouseContentDialog } from "./ClubhouseContentDialog.jsx";
import { useClubhouseContent } from "./useClubhouseContent.js";
import { useClubhouseLandscape } from "./useClubhouseLandscape.js";
import { useClubhousePresence } from "./useClubhousePresence.js";
import { clubhouseLayout, readClubhouseLayout, saveClubhouseLayout } from "../space/clubhouseLayouts.js";
import { RoomSky } from "../space/RoomSky.jsx";
import { OUTDOOR_PHASES, OUTDOOR_WEATHER } from "../space/roomOutdoors.js";
import { meetingTypeLabel, typeBadgeTone, typeLabel } from "./pageUtils.js";
import "../space/studio-hud-theme.css";
import "./group-clubhouse.css";
import "../space/christmas/christmas-visit-hud.css";
import "../space/clubhouse-theme.css";
import "../space/clubhouseSurfaces.css";
import "../space/clubhouse-layout.css";
import "../space/clubhouse-touch.css";

const loadSpaceModule = () => import("../space/GroupSpacePage.jsx");
const GroupSpaceLoader = lazyNamed(loadSpaceModule, "GroupSpaceLoader");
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
  const params = new URLSearchParams(location.search);
  const requestedEntrance = params.get("entrance");
  const entrance = Object.hasOwn(entrances, requestedEntrance) ? requestedEntrance : null;
  const Entrance = entrance ? entrances[entrance].Component : null;
  const startsInSpace = /\/space\/?$/.test(location.pathname);
  const [expanded, setExpanded] = useState(startsInSpace);
  const [canLoadPreview, setCanLoadPreview] = useState(false);
  useEffect(() => {
    if (entrance || expanded || canLoadPreview) return undefined;
    // Commit and paint the detail controls before downloading or mounting the scene.
    let idle;
    let timer;
    const frame = requestAnimationFrame(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(() => setCanLoadPreview(true), { timeout: 300 });
      else timer = setTimeout(() => setCanLoadPreview(true), 32);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      clearTimeout(timer);
    };
  }, [entrance, expanded, canLoadPreview]);
  const avatarEnabled = expanded && auth.status === "authenticated" && !auth.logoutPending;
  const myAvatar = useMyAvatar({ enabled: avatarEnabled });
  const avatarAppearance = avatarEnabled && !myAvatar.isError && myAvatar.data?.customized ? myAvatar.data.appearance : undefined;
  const [cameraFlight, setCameraFlight] = useState(null);
  const [sceneStatus, setSceneStatus] = useState("loading");
  const [entry, setEntry] = useState("idle");
  const [entranceWarming, setEntranceWarming] = useState(false);
  const entranceStarted = useRef(0);
  const entryRequest = useRef(0);
  useEffect(() => () => { entryRequest.current += 1; }, []);
  const [previewSeats, setPreviewSeats] = useState(0);
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [previewTourSupported, setPreviewTourSupported] = useState(false);
  const onPreviewTemplateChange = useCallback((template, supportsTour) => {
    setPreviewTemplate(template);
    setPreviewTourSupported(supportsTour);
  }, []);
  const previewWideAngle = previewTemplate === CHRISTMAS_TEMPLATE ? -10 : 0;
  const [backdrop, setBackdrop] = useState(null);
  const [mode, setMode] = useState("use");
  const [hudLayout, setHudLayout] = useState(readClubhouseLayout);
  const { initialView, board, prompt, tools } = clubhouseLayout(hudLayout);
  const [playView, setPlayView] = useState(initialView);
  const [contentDialog, setContentDialog] = useState(null);
  const [pinnedIds, setPinnedIds] = useState([]);
  const [displayRecord, setDisplayRecord] = useState(null);
  const frameRef = useRef(null);
  const frontageRef = useRef(null);
  const sceneRef = useRef(null);
  const tourEnabled = params.get("tour") === "1" && !Entrance && previewTourSupported;
  const tourReady = !expanded && !cameraFlight && entry === "idle" && sceneStatus === "ready";
  const tour = useClubhouseTour(tourEnabled, tourReady, sceneRef);
  const webScroll = useRef(0);
  const expandButton = useRef(null);
  const wasExpanded = useRef(expanded);
  const { openMusic, musicOpen, muted, toggleMuted } = useGroupMusic();
  const rotated = portrait && expanded && mode === "use";
  const coverViewport = expanded && (mode === "use" || Boolean(iPhoneTop));
  const safariVisit = preferNativeLandscape && !fullscreenSupported && expanded && mode === "use";
  const chatSession = useChatSession();
  const chatOpen = new URLSearchParams(location.search).has("chat");
  const unreadCount = chatSession?.chat?.rooms.data?.find((room) => String(room.groupId) === String(groupId))?.unreadCount ?? 0;
  const { exhibit, retryExhibit, announcements, retryAnnouncements } = useClubhouseContent(groupId, auth, pinnedIds, expanded);
  const { greetingMembers, speechMessages } =
    useClubhousePresence(group, auth, { listen: expanded, isMember, previewSeats });

  const updateBackdrop = useCallback((color, style, outdoors) => setBackdrop({ color, style, outdoors }), [setBackdrop]);
  const ackDisplay = useCallback((requestId) => {
    setDisplayRecord((current) => current?.requestId === requestId ? null : current);
  }, [setDisplayRecord]);
  const updateActivityLinks = useCallback((links) => {
    const ids = [...new Set(links.map((link) => activityIdFromItem({ link }, groupId)).filter(Boolean))];
    setPinnedIds((before) => before.length === ids.length && before.every((id, index) => id === ids[index]) ? before : ids);
  }, [groupId, setPinnedIds]);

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
    if (!coverViewport || !window.matchMedia?.("(pointer: coarse)")?.matches) return undefined;
    const viewport = document.querySelector('meta[name="viewport"]');
    if (!viewport) return undefined;
    const previous = viewport.content;
    const directives = previous.split(",").filter((directive) => !/^\s*viewport-fit\s*=/.test(directive));
    viewport.content = [...directives, "viewport-fit=cover"].join(", ");
    return () => { viewport.content = previous; };
  }, [coverViewport]);
  useEffect(() => {
    if (expanded) wasExpanded.current = true;
    if (cameraFlight) return;
    if (!expanded && wasExpanded.current) {
      wasExpanded.current = false;
      (expandButton.current ?? frontageRef.current?.querySelector('[data-ph-capture-attribute-action="group_space_expand"]'))?.focus({ preventScroll: true });
    }
  }, [expanded, cameraFlight]);
  useEffect(() => {
    if (!cameraFlight) return undefined;
    const timer = window.setTimeout(cameraFlight.finish, cameraFlight.duration + 500);
    return () => window.clearTimeout(timer);
  }, [cameraFlight]);

  const switchPresentation = useCallback((next) => {
    setContentDialog(null);
    if (next) {
      setMode("use");
      setPlayView(initialView);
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
  }, [initialView, portrait, releaseLandscape]);

  useEffect(() => {
    if (entry !== "loading" || !entranceWarming || sceneStatus === "loading") return undefined;
    const failed = sceneStatus === "error";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const timeout = setTimeout(() => {
      setEntranceWarming(false);
      setEntry(failed ? "error" : "idle");
      if (failed) releaseLandscape();
      else switchPresentation(true);
    }, failed || reduced ? 0 : Math.max(0, 620 - (performance.now() - entranceStarted.current)));
    return () => clearTimeout(timeout);
  }, [entry, entranceWarming, sceneStatus, releaseLandscape, switchPresentation]);

  async function visitClubhouse() {
    if (entry === "loading") return;
    webScroll.current = window.scrollY;
    void lockLandscape();
    if (Entrance || !sceneRef.current?.querySelector('[data-canvas-status="ready"]')) {
      const request = ++entryRequest.current;
      entranceStarted.current = performance.now();
      setEntry("loading");
      try {
        await loadWithChunkRetry(loadSpaceModule);
        if (entryRequest.current !== request) return;
        if (!sceneRef.current?.querySelector('[data-canvas-status="ready"]')) setSceneStatus("loading");
        setEntranceWarming(true);
      } catch {
        if (entryRequest.current !== request) return;
        releaseLandscape();
        setEntry("error");
      }
      return;
    }
    switchPresentation(true);
  }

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

  function changeHudLayout(layout) {
    setHudLayout(layout);
    saveClubhouseLayout(layout);
  }

  const clubhouse = {
    name: group.name, hudLayout, onHudLayoutChange: changeHudLayout, onExit: () => switchPresentation(false),
    mode, playView, onPlayViewChange: setPlayView, canDecorate, onModeChange: changeMode, onOpenFeature: openFeature, activityExhibit: exhibit,
    inputBlocked: Boolean(chatOpen || contentDialog || musicOpen), unreadCount, muted, toggleMuted,
    onRequestFullscreen: fullscreenSupported ? lockLandscape : undefined,
    onActivityLinksChange: updateActivityLinks, canChat: isMember, canShareScreen: isMember,
    presentation: expanded ? "immersive" : "web", previewExterior: true, previewWideAngle, cameraFlight, onBackdropChange: updateBackdrop,
    onSceneStatus: setSceneStatus, previewTourShot: tourEnabled ? tour.cameraCue : null,
    speechMessages, greetingMembers, onPreviewSeats: setPreviewSeats, onPreviewTemplateChange, avatarAppearance, displayRecord, onRecordDisplayed: ackDisplay,
    announcementText: announcements.records[0]?.title ?? "",
    onOpenAnnouncements: () => openWebTab("announcements")
  };

  const renderScene = expanded || Boolean(cameraFlight || setup || onSavedLayout || entranceWarming || (!Entrance && canLoadPreview));
  const preparing = entry === "loading" || (sceneStatus === "loading" && (!Entrance || renderScene));
  return <div ref={frameRef} className={`group-clubhouse${expanded ? " group-clubhouse--expanded" : " group-clubhouse--web"}`}
    data-entrance-comparison={entrance ?? undefined}
    data-entrance-pending={(Entrance && entry === "loading") || undefined}
    data-hud-layout={expanded ? hudLayout : undefined}
    data-hud-prompt={expanded ? prompt : undefined}
    data-hud-tools={expanded ? tools : undefined}
    data-theme={previewTemplate === CHRISTMAS_TEMPLATE ? "christmas" : undefined}
    data-safari-visit={safariVisit || undefined}
    data-iphone-top={expanded ? iPhoneTop : undefined}
    data-mode={mode} data-clubhouse-rotated={rotated || undefined} data-camera-flight={cameraFlight ? expanded ? "opening" : "closing" : undefined}
    data-background-style={backdrop?.style}
    style={{ "--clubhouse-background": backgroundColor, "--clubhouse-flight-duration": `${CAMERA_FLIGHT_MS}ms`,
      ...(cameraFlight && expanded ? { "--clubhouse-hero-top": `${cameraFlight.from.top}px`, "--clubhouse-hero-left": `${cameraFlight.from.left}px`,
        "--clubhouse-hero-width": `${cameraFlight.from.width}px`, "--clubhouse-hero-height": `${cameraFlight.from.height}px`,
        "--clubhouse-fade-height": `${cameraFlight.from.bottom}px` } : {}) }}>
    <RoomSky outdoors={outdoors} />
    {Entrance && !expanded && <EntranceLinks selected={entrance} pending={entry === "loading"} />}
    <div className="group-clubhouse__frontage" ref={frontageRef}>
      <div className="group-clubhouse__scene" id="group-clubhouse-scene" ref={sceneRef} data-preparing={preparing || undefined}>
        {renderScene && <Suspense fallback={<div className="route-loading"><Skeleton aria-label="우리 모임 공간 불러오는 중" /></div>}>
          <GroupSpaceLoader groupId={groupId} memberId={memberId} isMember={isMember} clubhouse={clubhouse} onSavedLayout={onSavedLayout} setup={setup} />
        </Suspense>}
        {preparing && <ClubhouseLoading />}
      </div>
      <section className="group-clubhouse__hero" aria-label="모임 아지트 미리보기" hidden={expanded && !cameraFlight} inert={expanded || Boolean(cameraFlight)}>
        {Entrance && <div className="entrance-comparison__art">
          <Entrance cover={groupImageUrl(group)} preview={previewImage}
            entering={entry === "loading" || (expanded && Boolean(cameraFlight))}
            onEnter={() => void visitClubhouse()} />
        </div>}
        <GroupHeroIdentity group={group} />
        {tourEnabled && tourReady && <ClubhouseTour tour={tour} />}
        <div className="group-clubhouse__hero-actions">
          {hasWeatherCredit && <a className="group-clubhouse__weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer"
            data-ph-capture-attribute-action="space_weather_source_open">서울 · {OUTDOOR_PHASES[outdoors.phase]} · {OUTDOOR_WEATHER[outdoors.weather]}
            {outdoors.status === "stale" ? " (마지막 확인)" : ""}<span>Open-Meteo</span></a>}
          {!expanded && <GroupMusicHeroSlot />}
        </div>
        {!Entrance && <div className="group-clubhouse__visit-block">
          <button ref={expandButton} type="button" aria-controls="group-clubhouse-scene" aria-expanded={expanded}
            aria-label="놀러가기" aria-busy={entry === "loading" || undefined} disabled={entry === "loading"}
            className="group-clubhouse__expand group-clubhouse__visit" data-ph-capture-attribute-action="group_space_expand"
            onClick={() => { tour.stop(); void visitClubhouse(); }}>
            <span className="group-clubhouse__visit-icon"><DoorOpen size={23} aria-hidden="true" /></span>
            <span className="group-clubhouse__visit-label"><small>3D 아지트</small><strong>놀러가기</strong></span>
            <ArrowUpRight className="group-clubhouse__visit-arrow" size={17} aria-hidden="true" />
          </button>
          {entry === "error" && <p className="group-clubhouse__visit-error" role="alert">공간을 불러오지 못했어요. 다시 눌러 주세요.</p>}
        </div>}
        {Entrance && entry === "loading" && <p className="entrance-comparison__status" role="status">아지트 준비 중…</p>}
        {Entrance && entry === "error" && <p className="entrance-comparison__status" role="alert">공간을 불러오지 못했어요. 다시 눌러 주세요.</p>}
      </section>
      {expanded && sceneStatus === "ready" && <RotationHint rotated={rotated} />}
      <button type="button" hidden={!expanded || sceneStatus === "ready" || mode === "decorate"} disabled={Boolean(cameraFlight)} className="group-clubhouse__collapse" aria-label="웹 상세로 돌아가기" title="웹 상세로 돌아가기"
        data-ph-capture-attribute-action="group_space_collapse" onClick={() => switchPresentation(false)}>
        <ArrowLeft size={19} aria-hidden="true" />
      </button>
    </div>
    <div className="group-clubhouse__web" hidden={expanded} inert={Boolean(cameraFlight)}>{children}</div>
    <ClubhouseContentDialog compact={board === "compact"} selection={expanded && mode === "use" ? contentDialog : null} groupId={groupId} auth={auth}
      exhibit={exhibit} announcements={announcements} onRetry={retryExhibit} onRetryAnnouncements={retryAnnouncements}
      onClose={() => setContentDialog(null)} onSelect={openFeature}
      onOpen={(feature, item) => openWebTab(feature, item?.link)} onDisplayRecord={canDecorate ? displayActivity : undefined} />
  </div>;
}
