import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../../features/auth/index.js";
import { useGroup } from "../../features/group/index.js";
import { fetchDefaultSpaceBlueprint, fetchGroupSpace, useFurnitureCatalog, useGroupSpace, useSaveGroupSpace } from "../../features/group-space/index.js";
import { useChristmasEvent } from "../../features/group-space/christmasEvent.js";
import { CHRISTMAS_TEMPLATE, christmasPlacement, isStartrackOrganizer } from "../../features/group-space/christmasPlacement.js";
import { Button, ErrorState, Skeleton } from "../../shared/ui/index.js";
import { ClubhouseSetupDialog } from "./ClubhouseSetupDialog.jsx";
import { SpaceStudioPage } from "./SpaceStudioPage.jsx";
import { ROOM_BLUEPRINT, bindRoomBlueprint, LOUNGE_LOFT_VERSION } from "./roomLayout.js";
import { LOUNGE_LOFT_WRITES_ENABLED, budgetExcludedFixedIds, createInitialRoom, readSavedRoom, validateRoom } from "./roomState.js";

function SpaceError({ error, groupId, onRetry, clubhouse }) {
  const denied = error?.status === 403;
  const missing = error?.status === 404;
  return <div className={clubhouse ? "clubhouse-unavailable" : "page-container"} aria-label="모임 공간 안내">
    <ErrorState title={denied ? "모임원만 들어갈 수 있어요" : missing ? "모임을 찾을 수 없어요" : "공간을 불러오지 못했어요"}
      description={denied ? "모임에 참여한 계정으로 아지트에 들어와 주세요." : missing ? "모임이 삭제되었거나 주소가 바뀌었을 수 있어요." : "연결을 확인하고 다시 시도해 주세요. 저장된 공간을 기본 배치로 바꾸지 않았어요."}
      action={<>
        {!denied && !missing && onRetry && <Button data-ph-capture-attribute-action="group_space_retry" onClick={onRetry}>다시 시도</Button>}
        <Link className="ui-button ui-button--secondary" data-ph-capture-attribute-action="group_space_back" to={missing ? "/groups" : `/groups/${groupId}`}>모임으로 돌아가기</Link>
      </>} />
    {clubhouse?.overlay}
  </div>;
}

function canEditRoom(snapshot, room) {
  return snapshot.canEdit && (LOUNGE_LOFT_WRITES_ENABLED || room.version !== LOUNGE_LOFT_VERSION);
}

function blueprintOf(snapshot) {
  return snapshot.blueprintRef && snapshot.geometry
    ? { blueprintRef: snapshot.blueprintRef, geometry: snapshot.geometry, spawn: snapshot.spawn, defaultRoom: snapshot.defaultRoom, defaultAtmosphere: snapshot.defaultAtmosphere } : undefined;
}

function persistedRoom(snapshot, groupName) {
  const blueprint = blueprintOf(snapshot);
  if (snapshot.room !== null) {
    return readSavedRoom(bindRoomBlueprint(snapshot.room, blueprint), { preserveVersion: true });
  }
  if (!blueprint?.defaultRoom) return null;
  const room = readSavedRoom(bindRoomBlueprint(blueprint.defaultRoom, blueprint), { preserveVersion: true });
  return room && { ...room, name: groupName.slice(0, 30) };
}

async function defaultBlueprint(templateKey) {
  const blueprint = await fetchDefaultSpaceBlueprint(templateKey);
  if (blueprint.blueprintRef.templateKey !== templateKey) throw new Error("요청한 아지트 도면을 불러오지 못했어요.");
  return blueprint;
}

function LoadedGroupSpace({ groupId, memberId, isMember, canChooseCrewBench, group, snapshot, initialRoom, clubhouse, setup, catalogData, onCatalogChange }) {
  const [layout, setLayout] = useState(() => ({
    room: initialRoom,
    sharedRoom: initialRoom,
    revision: snapshot.revision
  }));
  const [firstDraft, setFirstDraft] = useState(null);
  const [draftError, setDraftError] = useState(null);
  const [draftAttempt, setDraftAttempt] = useState(0);
  const reloadPending = useRef(false);
  const [layoutError, setLayoutError] = useState(null);
  const [canEdit, setCanEdit] = useState(canEditRoom(snapshot, initialRoom));
  const [savedAt, setSavedAt] = useState(snapshot.updatedAt);
  const revision = useRef(snapshot.revision);
  const saving = useRef(false);
  const mutation = useSaveGroupSpace(groupId, layout.revision > 0 ? layout.room : undefined);
  const blueprint = layout.sharedRoom[ROOM_BLUEPRINT];
  const christmasConfiguration = useMemo(() => christmasPlacement(blueprint), [blueprint]);
  const previewTemplate = layout.sharedRoom.template;
  const onPreviewTemplateChange = clubhouse?.onPreviewTemplateChange;
  useEffect(() => {
    const geometry = blueprint?.geometry;
    const supportsTour = previewTemplate !== CHRISTMAS_TEMPLATE && geometry?.architectureStyle === "startrack" &&
      Boolean(geometry.grandstandCamera);
    onPreviewTemplateChange?.(previewTemplate, supportsTour);
  }, [blueprint, onPreviewTemplateChange, previewTemplate]);
  const canPlayChristmas = Boolean(isMember && memberId);
  const christmasEvent = useChristmasEvent(groupId, memberId,
    Boolean(canPlayChristmas && christmasConfiguration && clubhouse && clubhouse.presentation !== "web" && clubhouse.mode !== "decorate"));

  const acceptSnapshot = useCallback((response, room, sharedRoom = room) => {
    revision.current = response.revision;
    setLayout({ room, sharedRoom, revision: response.revision });
    setSavedAt(response.updatedAt);
    setCanEdit(canEditRoom(response, room));
  }, []);

  const reloadLayout = useCallback(async () => {
    if (reloadPending.current) return;
    reloadPending.current = true;
    try {
      const response = await fetchGroupSpace(groupId);
      const room = persistedRoom(response, group.name);
      if (!room) throw new Error("새 공간 배치를 읽지 못했어요.");
      setLayoutError(null);
      if (response.revision > revision.current) acceptSnapshot(response, room);
    } catch (error) {
      setLayoutError(error.message || "새 배치를 불러오지 못했어요.");
    } finally {
      reloadPending.current = false;
    }
  }, [acceptSnapshot, groupId, group.name]);

  async function save(room, { initialSetup = false, replaceLayout = false } = {}) {
    if (!canEdit) throw new Error("모임장만 공간을 꾸밀 수 있어요.");
    if (saving.current) throw new Error("공간을 저장하고 있어요. 잠시만 기다려 주세요.");
    const normalized = validateRoom(room, { preserveVersion: true, savedRoom: layout.revision > 0 ? layout.room : undefined });
    if (!normalized) throw new Error("공간 배치를 확인해 주세요. 저장하지 않았어요.");
    saving.current = true;
    try {
      const expectedRevision = initialSetup ? 0 : revision.current;
      const blueprintRef = room[ROOM_BLUEPRINT]?.blueprintRef;
      const fixedItemIds = budgetExcludedFixedIds(normalized);
      const response = await mutation.mutateAsync({ room: normalized, expectedRevision, ...(blueprintRef && { blueprintRef }),
        ...(fixedItemIds?.size && { fixedItemIds }),
        ...(blueprintRef && replaceLayout && expectedRevision > 0 && { replaceLayout: true }) });
      const saved = response.room && persistedRoom(response, group.name);
      if (!saved || response.revision <= revision.current || (blueprintRef &&
          (response.blueprintRef?.version !== blueprintRef.version || response.blueprintRef?.templateKey !== blueprintRef.templateKey))) {
        throw new Error("서버의 저장 결과를 확인하지 못했어요. 편집 내용은 그대로 있어요. 공간을 다시 열어 확인해 주세요.");
      }
      acceptSnapshot(response, saved);
      return saved;
    } catch (error) {
      if (error?.code === "GROUP_SPACE_CONFLICT") {
        if (initialSetup) throw error;
        throw new Error("다른 곳에서 공간이 먼저 저장됐어요. 편집 내용은 그대로 있어요. 새로고침하여 최신 공간을 확인한 뒤 다시 꾸며 주세요.");
      }
      if (error?.status === 403 || error?.code === "GROUP_ENDED") {
        setCanEdit(false);
        throw new Error("공간을 꾸밀 권한이 변경됐어요. 편집 내용은 저장되지 않았어요.");
      }
      if (error?.status === 401) throw new Error("로그인이 만료됐어요. 다시 로그인한 뒤 저장해 주세요.");
      throw error;
    } finally {
      saving.current = false;
    }
  }

  const loadBlueprint = defaultBlueprint;

  async function saveInitialTemplate(template) {
    const blueprint = await loadBlueprint(template);
    const room = { ...createInitialRoom(template, { blueprint }), name: layout.room.name };
    try {
      await save(room, { initialSetup: true });
      return true;
    } catch (error) {
      if (error?.code !== "GROUP_SPACE_CONFLICT") throw error;
      const latest = await fetchGroupSpace(groupId);
      const saved = latest.room && persistedRoom(latest, group.name);
      if (!saved || latest.revision <= 0) throw error;
      if (latest.revision > revision.current) acceptSnapshot(latest, saved);
      return false;
    }
  }

  const unconfigured = snapshot.room === null && layout.revision === 0;
  const needsSetup = Boolean(setup && canEdit && unconfigured);
  const openingEditor = canEdit && !needsSetup && unconfigured &&
    (!clubhouse || (clubhouse.mode === "decorate" && clubhouse.presentation !== "web"));
  useEffect(() => {
    if (!openingEditor || firstDraft) return undefined;
    let active = true;
    async function prepareFirstDraft() {
      try {
        const blueprint = await loadBlueprint(initialRoom.template);
        const draft = { ...createInitialRoom(initialRoom.template, { blueprint }), name: group.name.slice(0, 30) };
        if (active) setFirstDraft(draft);
      } catch (error) {
        if (active) setDraftError(error);
      }
    }
    void prepareFirstDraft();
    return () => { active = false; };
  }, [openingEditor, firstDraft, loadBlueprint, initialRoom.template, group.name, draftAttempt]);
  if (openingEditor && !firstDraft) {
    if (draftError) return <SpaceError groupId={groupId} clubhouse={clubhouse} error={draftError} onRetry={() => {
      setDraftError(null); setDraftAttempt((value) => value + 1);
    }} />;
    return <div className="route-loading"><Skeleton aria-label="새 아지트 도면 불러오는 중" /></div>;
  }
  const scene = clubhouse && needsSetup ? { ...clubhouse, inputBlocked: true } : clubhouse;
  return <>
    <SpaceStudioPage clubhouse={scene} initialRoom={unconfigured && firstDraft ? firstDraft : layout.room} sharedRoom={layout.sharedRoom} layoutRevision={layout.revision} memberId={memberId}
      christmasConfiguration={christmasConfiguration} christmasEvent={canPlayChristmas ? christmasEvent : undefined} sharedGiftIds={snapshot.openedGiftIds}
      onLoadBlueprint={loadBlueprint} onLayoutChange={reloadLayout} catalogData={catalogData} onCatalogChange={onCatalogChange}
      layoutError={layoutError} onSave={save} canEdit={canEdit} savedAt={savedAt}
      canChooseCrewBench={canChooseCrewBench}
      groupContext={{ id: group.id, name: group.name, memberCount: group.memberCount,
        backHref: `/groups/${groupId}`, membersHref: `/groups/${groupId}?tab=members` }} />
    {needsSetup && <ClubhouseSetupDialog {...setup} onSave={saveInitialTemplate} />}
  </>;
}

export function GroupSpaceLoader({ groupId, memberId, isMember, clubhouse, onSavedLayout, setup }) {
  const { member } = useAuth();
  const canChooseCrewBench = isStartrackOrganizer(member?.avatarUrl);
  const [hasLoaded, setHasLoaded] = useState(false);
  const catalog = useFurnitureCatalog();
  const group = useGroup(groupId);
  const space = useGroupSpace(groupId, memberId);
  const snapshot = space.isFetchedAfterMount ? space.data : undefined;
  const groupName = group.data?.name;
  const catalogData = catalog.isFetchedAfterMount ? catalog.data : undefined;
  const catalogItems = catalogData?.items;
  const room = useMemo(() => catalogItems && snapshot && groupName !== undefined ? persistedRoom(snapshot, groupName) : null, [catalogItems, snapshot, groupName]);
  const errors = [space.isError && space.error, group.isError && group.error].filter(Boolean);
  const accessError = errors.find((error) => [401, 403, 404].includes(error.status));
  const failed = Boolean(accessError || (!hasLoaded && (group.isError || space.isError || catalog.isError)));
  const pending = !catalogItems || group.isPending || space.isPending || !space.isFetchedAfterMount || !group.data || !space.data;
  const unavailableStatus = failed ? "error" : pending ? "loading" : !room ? "error" : null;
  const onSceneStatus = clubhouse?.onSceneStatus;
  useEffect(() => {
    if (unavailableStatus) onSceneStatus?.(unavailableStatus);
  }, [onSceneStatus, unavailableStatus]);
  const savedLayoutLoaded = Boolean(!unavailableStatus && snapshot?.room && snapshot.revision > 0);
  const refetchSpace = space.refetch;
  const isVisitingChristmas = clubhouse?.presentation !== "web" && clubhouse?.mode === "use" && Boolean(snapshot?.geometry?.christmasEvent);
  useEffect(() => {
    if (isVisitingChristmas && !isMember) void refetchSpace();
  }, [isVisitingChristmas, isMember, refetchSpace]);
  useEffect(() => {
    if (savedLayoutLoaded) onSavedLayout?.(true);
  }, [onSavedLayout, savedLayoutLoaded]);
  if (failed) {
    return <SpaceError clubhouse={clubhouse} groupId={groupId} error={accessError ?? errors[0]}
      onRetry={() => { void group.refetch(); void space.refetch(); if (catalog.isError) void catalog.refetch(); }} />;
  }
  if (pending) {
    return <div className="route-loading"><Skeleton aria-label="우리 모임 공간 불러오는 중" /></div>;
  }
  if (!room) return <SpaceError clubhouse={clubhouse} groupId={groupId} onRetry={() => void space.refetch()} />;
  if (!hasLoaded) setHasLoaded(true);
  return <LoadedGroupSpace key={`${groupId}:${memberId}`} groupId={groupId} memberId={memberId} isMember={isMember}
    clubhouse={clubhouse} group={group.data} snapshot={space.data} initialRoom={room} setup={setup}
    canChooseCrewBench={canChooseCrewBench}
    catalogData={catalogData} onCatalogChange={catalog.refetch} />;
}

export function GroupSpacePage() {
  const { groupId } = useParams();
  const auth = useAuth();
  const memberId = (auth.member ?? auth.user)?.id;
  if (!/^[1-9]\d*$/.test(groupId ?? "") || !Number.isSafeInteger(Number(groupId))) {
    return <SpaceError groupId={groupId} error={{ status: 404 }} />;
  }
  return <GroupSpaceLoader key={`${groupId}:${memberId}`} groupId={groupId} memberId={memberId} />;
}
