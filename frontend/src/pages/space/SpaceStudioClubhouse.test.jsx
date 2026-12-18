import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createRoomStore } from "../../features/group-space/realtime/roomStore.js";
import { SpaceStudioPage } from "./SpaceStudioPage";
import { ROOM_LIGHT_SWITCH_ID, STARTRACK_STAGE_SCREEN } from "./clubhouseInteractions";
import { listenToRoomPlaySounds } from "./roomPlayAudio.js";
import { DEFAULT_ROOM_ZOOM } from "./roomCameraZoom";
import { bindRoomBlueprint } from "./roomLayout";
import { createInitialRoom, findOpenPosition, validateRoom } from "./roomState";

let sceneProps;
const mockOpenMusic = jest.fn();
let mockRealtimeStatus = { status: "connected" };
const mockSharedCommand = jest.fn().mockResolvedValue({ success: true });
jest.mock("../../features/group-space/hooks.js", () => ({
  ...jest.requireActual("../../features/group-space/hooks.js"),
  useSpaceTemplates: () => ({ data: require("../../../tests/fixtures/clubhouse-seeds.cjs").themeCards })
}));
const mockRuntime = { connection: { command: mockSharedCommand, ready: () => true } };
jest.mock("../../features/group-space/realtime/useRoomRealtime.js", () => ({ useRoomRealtime: () => ({ runtime: mockRuntime, status: mockRealtimeStatus, messages: [] }) }));
jest.mock("react-router", () => ({ Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a> }), { virtual: true });
jest.mock("../../features/group-music/index.js", () => ({ useGroupMusic: () => ({ openMusic: mockOpenMusic }) }));
jest.mock("./RoomCanvas", () => ({ RoomCanvas: (props) => { sceneProps = props; return <div data-testid="room-scene" />; } }));
jest.mock("./roomPlayAudio.js", () => ({ listenToRoomPlaySounds: jest.fn() }));

const groupContext = { id: 42, name: "우리 모임", memberCount: 8, backHref: "/groups/42", membersHref: "/groups/42?tab=members" };
function options() {
  const room = createInitialRoom();
  room.items.push({ id: "activity-frame", kind: "memory", title: "첫 모임", note: "기록", photo: "", link: "https://example.com/groups/42?tab=activities&activity=12", ...findOpenPosition("memory", room.items, room, "building"), rotation: 0 });
  expect(validateRoom(room)).toEqual(room);
  return { initialRoom: room, groupContext, memberId: "1", onSave: jest.fn(), canEdit: true,
    clubhouse: { mode: "use", onModeChange: jest.fn(), onOpenFeature: jest.fn(),
      overlay: <aside aria-label="모임 패널">패널 내용</aside> } };
}

beforeEach(() => {
  sessionStorage.setItem("clubhouse-control-guide-seen", "true");
  sessionStorage.removeItem("clubhouse-visit-discovery");
  mockOpenMusic.mockReset();
  mockSharedCommand.mockClear();
  mockRealtimeStatus = { status: "connected" };
  mockRuntime.store = createRoomStore();
});

test("postprocessing is on by default and follows the browser across visits and editing", () => {
  const props = options();
  const key = "jarihana.space.postProcessing";
  localStorage.removeItem(key);
  try {
    const { rerender, unmount } = render(<SpaceStudioPage {...props} />);
    expect(sceneProps.postProcessing).toBe(true);
    expect(document.getElementById("space-hud-scene")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "시점 설정" }));
    fireEvent.click(screen.getByRole("button", { name: "화면 후처리", pressed: true }));
    expect(sceneProps.postProcessing).toBe(false);
    expect(localStorage.getItem(key)).toBe("false");
    rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, presentation: "web" }} />);
    expect(sceneProps.postProcessing).toBe(false);
    rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "decorate" }} />);
    expect(document.getElementById("space-hud-scene")).toBeInTheDocument();
    expect(sceneProps.postProcessing).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "시점 도구 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "화면 후처리", pressed: false }));
    expect(sceneProps.postProcessing).toBe(true);
    expect(props.onSave).not.toHaveBeenCalled();
    expect(mockSharedCommand).not.toHaveBeenCalled();
    unmount();
    localStorage.setItem(key, "false");
    render(<SpaceStudioPage {...props} />);
    expect(sceneProps.postProcessing).toBe(false);
  } finally { localStorage.removeItem(key); }
});

test("Christmas visits and decorating share the device postprocessing preference", () => {
  const props = options();
  const clubhouse = { ...props.clubhouse, hudLayout: "e", presentation: "immersive" };
  const openSettings = name => {
    fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByRole("button", { name: "화면과 소리" }));
    return screen.getByRole("switch", { name: "화면 후처리" });
  };
  localStorage.removeItem("jarihana.space.postProcessing");
  try {
    const { rerender } = render(<SpaceStudioPage {...props} clubhouse={clubhouse} />);
    act(() => sceneProps.onStatusChange("ready"));
    expect(openSettings(/메뉴 펼치기/)).toBeChecked();
    expect(sceneProps.postProcessing).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    rerender(<SpaceStudioPage {...props} clubhouse={{ ...clubhouse, mode: "decorate" }} />);
    const toggle = openSettings("아지트 꾸미기 메뉴");
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(sceneProps.postProcessing).toBe(false);
    expect(props.onSave).not.toHaveBeenCalled();
    expect(mockSharedCommand).not.toHaveBeenCalled();
  } finally { localStorage.removeItem("jarihana.space.postProcessing"); }
});

test("the first visit pauses play for the keyboard guide, remembers completion and supports replay", () => {
  sessionStorage.removeItem("clubhouse-control-guide-seen");
  const props = options();
  props.clubhouse = { ...props.clubhouse, presentation: "immersive" };
  const { unmount } = render(<SpaceStudioPage {...props} />);
  expect(screen.queryByRole("dialog", { name: "키보드로 이동" })).not.toBeInTheDocument();
  act(() => sceneProps.onStatusChange("ready"));

  const firstStep = screen.getByRole("dialog", { name: "키보드로 이동" });
  expect(firstStep).toHaveTextContent("Space로 점프");
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.click(within(firstStep).getByRole("button", { name: "다음" }));
  const look = screen.getByRole("dialog", { name: "마우스로 둘러보고 행동하기" });
  expect(look).toHaveTextContent("빈 화면을 드래그해서 시선을 돌려요");
  fireEvent.click(within(look).getByRole("button", { name: "시작" }));

  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(sessionStorage.getItem("clubhouse-control-guide-seen")).toBe("true");
  unmount();
  render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  expect(screen.queryByRole("dialog", { name: "키보드로 이동" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  fireEvent.click(screen.getByRole("button", { name: "조작 도움말" }));
  fireEvent.click(screen.getByRole("button", { name: "튜토리얼 다시 보기" }));
  fireEvent.keyDown(within(screen.getByRole("dialog", { name: "키보드로 이동" })).getByRole("button", { name: "다음" }), { key: "Escape" });
  expect(sceneProps.walkInputBlocked).toBe(false);
});

test("contextual guidance gives the player room to walk, explains one feature and remembers a skip", () => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, presentation: "immersive" };
  const { unmount } = render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  fireEvent.click(screen.getByRole("button", { name: "조작 도움말" }));
  fireEvent.click(screen.getByRole("button", { name: "튜토리얼 다시 보기" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(screen.getByRole("button", { name: "시작" }));

  act(() => sceneProps.onVisitTarget("projector"));
  act(() => sceneProps.onWalkTravel(2));
  expect(sceneProps.visitHint).toBeNull();
  expect(sceneProps.walkInputBlocked).toBe(false);
  act(() => sceneProps.onWalkTravel(1));
  expect(sceneProps.visitHint).toBe("projector");
  expect(sceneProps.walkInputBlocked).toBe(false);
  act(() => sceneProps.onOpenVisitHint("projector"));
  const projector = screen.getByRole("dialog", { name: "빔프로젝터로 같이 보기" });
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.click(within(projector).getByRole("button", { name: "계속 둘러보기" }));
  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(sceneProps.visitHint).toBeNull();

  act(() => sceneProps.onVisitTarget("seat"));
  expect(sceneProps.visitHint).toBe("seat");
  expect(sceneProps.onOpenVisitHint("projector")).toBe(false);
  expect(screen.queryByRole("dialog", { name: "빔프로젝터로 같이 보기" })).not.toBeInTheDocument();
  act(() => sceneProps.onVisitTarget("seatScreen"));
  expect(sceneProps.visitHint).toBe("seatScreen");
  act(() => sceneProps.onVisitTarget("music"));
  expect(sceneProps.visitHint).toBe("music");
  act(() => sceneProps.onOpenVisitHint("music"));
  const music = screen.getByRole("dialog", { name: "아지트에서 음악 듣기" });
  fireEvent.click(within(music).getByRole("button", { name: "안내 건너뛰기" }));
  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(sceneProps.visitHint).toBeNull();

  unmount();
  render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  expect(screen.queryByRole("button", { name: "안내 건너뛰기" })).not.toBeInTheDocument();
  expect(sceneProps.onOpenVisitHint("music")).toBe(false);
});

test("the building sign follows the actual group name independently of the saved room name", () => {
  const props = options();
  const { rerender } = render(<SpaceStudioPage {...props} />);
  expect(sceneProps.signName).toBe("우리 모임");
  expect(sceneProps.room.name).not.toBe(sceneProps.signName);
  const originalRoom = sceneProps.room;
  rerender(<SpaceStudioPage {...props} groupContext={{ ...groupContext, name: "함께 오르는 우리" }} />);
  expect(sceneProps.signName).toBe("함께 오르는 우리");
  expect(sceneProps.room).toBe(originalRoom);
  expect(props.onSave).not.toHaveBeenCalled();
});

test("muting music keeps play sounds active and only the effects button stops or restarts them", () => {
  const props = options();
  const clubhouse = { ...props.clubhouse, muted: false, toggleMuted: jest.fn() };
  const stopSounds = jest.fn();
  listenToRoomPlaySounds.mockReturnValue(stopSounds);
  mockRealtimeStatus = { status: "connected", roomPlay: true };
  const { rerender } = render(<SpaceStudioPage {...props} clubhouse={clubhouse} />);
  act(() => sceneProps.onStatusChange("ready"));
  expect(listenToRoomPlaySounds).toHaveBeenCalledTimes(1);

  rerender(<SpaceStudioPage {...props} clubhouse={{ ...clubhouse, muted: true }} />);
  expect(stopSounds).not.toHaveBeenCalled();
  const effects = screen.getByRole("button", { name: "효과음 음소거" });
  fireEvent.click(effects);
  expect(stopSounds).toHaveBeenCalledTimes(1);
  fireEvent.click(effects);
  expect(listenToRoomPlaySounds).toHaveBeenCalledTimes(2);
  expect(clubhouse.toggleMuted).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "모임 음악 음소거" })).toHaveAttribute("aria-pressed", "true");
});

test("a visitor can toggle the same light from settings and the first-person wall switch", () => {
  const props = options();
  render(<SpaceStudioPage {...props} canEdit={false} />);
  fireEvent.click(screen.getByRole("button", { name: "시점 설정" }));
  const button = screen.getByRole("button", { name: /전체 조명/ });
  const originalRoom = sceneProps.room;
  expect(button).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button);
  expect(mockSharedCommand).toHaveBeenLastCalledWith({ action: "TOGGLE", assetId: ROOM_LIGHT_SWITCH_ID });
  expect(sceneProps.generalLighting).toBe(true);
  act(() => sceneProps.onSharedLighting(false));
  expect(sceneProps.generalLighting).toBe(false);
  expect(button).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "시점 설정" }));
  expect(sceneProps.view).toBe("firstPerson");
  act(() => sceneProps.onSelect(ROOM_LIGHT_SWITCH_ID));
  expect(mockSharedCommand).toHaveBeenCalledTimes(2);
  act(() => sceneProps.onSharedLighting(true));
  expect(sceneProps.generalLighting).toBe(true);
  expect(button).toHaveAttribute("aria-pressed", "true");
  expect(sceneProps.room).toBe(originalRoom);
  expect(props.onSave).not.toHaveBeenCalled();
  expect(props.clubhouse.onOpenFeature).not.toHaveBeenCalled();
});

test("common objects open their matching feature without entering decoration", () => {
  const props = options();
  render(<SpaceStudioPage {...props} />);
  for (const [kind, feature] of [["clubDashboard", "dashboard"], ["activityBoard", "activities"]]) {
    const item = sceneProps.room.items.find((entry) => entry.kind === kind);
    act(() => sceneProps.onSelect(item.id));
    expect(props.clubhouse.onOpenFeature).toHaveBeenLastCalledWith(feature, item);
  }
  act(() => sceneProps.onSelect(sceneProps.room.items.find((item) => item.kind === "musicConsole").id));
  expect(mockOpenMusic).toHaveBeenCalledTimes(1);
  expect(sceneProps.editable).toBe(false);
});

test("the web preview shows the Christmas scene without an interactive event", () => {
  const props = options();
  const configuration = { tree: { x: 14, z: 21 }, gifts: [] };
  const state = { myGiftIds: ["gift-1"] };
  render(<SpaceStudioPage {...props} memberId="1" christmasConfiguration={configuration}
    christmasEvent={{ state }} clubhouse={{ ...props.clubhouse, presentation: "web" }} />);

  expect(sceneProps.view).toBe("front");
  expect(sceneProps.christmasEvent).toEqual({ configuration, readOnly: true });
  expect(sceneProps.onChristmasInteraction).toBeUndefined();
});

test("visitors can open the same Christmas controls and only see the membership notice after using one", () => {
  const props = options();
  const christmasConfiguration = {
    tree: { x: 14, z: 21 }, gifts: [{ id: "gift-1" }], wantedSnowmen: [
      { id: "snowman-wanted", wantedPoster: { portrait: "wanted-snowman-round.png" } }
    ]
  };
  const submit = jest.fn();
  render(<SpaceStudioPage {...props} canEdit={false} memberId={undefined}
    christmasConfiguration={christmasConfiguration} christmasEvent={{ submit }} />);
  act(() => sceneProps.onStatusChange("ready"));
  const eventControls = screen.getByRole("group", { name: "크리스마스 이벤트 현황" });
  expect(within(eventControls).getAllByRole("button")).toHaveLength(3);
  expect(screen.queryByText(/모임원만 참여할 수 있어요/)).not.toBeInTheDocument();
  fireEvent.click(within(eventControls).getByRole("button", { name: /선물 상자 현황/ }));
  const dialog = screen.getByRole("dialog", { name: "크리스마스 이벤트" });
  expect(dialog).toHaveTextContent("크리스마스 이벤트는 모임원만 참여할 수 있어요.");
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(sceneProps.walkInputBlocked).toBe(false);
  act(() => sceneProps.onChristmasInteraction("gift", "gift-1"));
  expect(screen.getByRole("dialog", { name: "크리스마스 이벤트" })).toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
});

test("event targets record gifts and snowman guesses and close back into the same room", async () => {
  const props = options();
  const configuration = {
    tree: { x: -12, z: 13 },
    gifts: Array.from({ length: 40 }, (_, index) => ({ id: `gift-${index + 1}`,
      hint: index === 0 ? "마당 입구" : "장작 옆을 살펴보세요." })),
    snowmen: [], wantedSnowmen: [{ id: "snowman-wanted", wantedPoster: {
      title: "금빛 별 눈사람", clues: ["손에 든 금빛 별"], portrait: "wanted-snowman-round.png",
      sighting: "연못 건너 숲에서 봤대요."
    } }, ...Array.from({ length: 4 }, (_, index) => ({
      id: `snowman-wanted-test-${index + 2}`,
      wantedPoster: { title: `수배 눈사람 ${index + 2}번`, clues: ["목도리"], portrait: "wanted-snowman-round.png" }
    }))]
  };
  const player = { memberId: 1, nickname: "눈송이" };
  const state = { myGiftIds: [], giftRanking: [], snowmanWinner: null, ornaments: [] };
  const updated = { ...state, myGiftIds: ["gift-1"], giftRanking: [
    { memberId: 2, nickname: "산타", rank: 1, count: 2, giftIds: ["gift-1", "gift-3"] },
    { ...player, rank: 2, count: 1, giftIds: ["gift-1"] }
  ] };
  const submit = jest.fn()
    .mockResolvedValueOnce({ outcome: "GIFT_ALREADY_FOUND", state })
    .mockResolvedValueOnce({ outcome: "GIFT_FOUND", state: updated })
    .mockResolvedValueOnce({ outcome: "SNOWMAN_WON", state: { ...updated, snowmanWinner: player } })
    .mockResolvedValueOnce({ outcome: "SNOWMAN_ALREADY_FOUND", state: { ...updated, snowmanWinner: player } });
  const { rerender } = render(<SpaceStudioPage {...props} memberId="1" />);
  expect(sceneProps.christmasEvent).toBeNull();
  expect(sceneProps.onChristmasInteraction).toBeUndefined();
  expect(screen.getByRole("button", { name: "꾸미기", exact: true })).toBeInTheDocument();
  const eventProps = { ...props, memberId: "1", christmasConfiguration: configuration };
  rerender(<SpaceStudioPage {...eventProps} christmasEvent={{ submit }} />);
  fireEvent.click(screen.getByRole("button", { name: "꾸미기", exact: true }));
  expect(props.clubhouse.onModeChange).toHaveBeenCalledWith("decorate");
  act(() => sceneProps.onChristmasInteraction("tree"));
  expect(within(screen.getByRole("dialog", { name: "트리 꾸미기" })).getByRole("status"))
    .toHaveTextContent("트리의 장식과 편지를 불러오는 중이에요.");
  fireEvent.keyDown(document, { key: "Escape" });
  rerender(<SpaceStudioPage {...eventProps} christmasEvent={{ state, submit }} />);
  act(() => sceneProps.onStatusChange("ready"));
  const guide = await screen.findByRole("dialog", { name: "스타트랙 크리스마스" });
  fireEvent.click(within(guide).getByRole("button", { name: "눈덩이 놀이" }));
  expect(within(guide).getByRole("heading", { name: "맞으면 입구로 돌아가요" })).toBeVisible();
  expect(within(guide).getByRole("list").querySelectorAll("img")).toHaveLength(3);
  fireEvent.click(within(guide).getByRole("button", { name: "이전" }));
  expect(within(guide).getByRole("heading", { name: "크리스마스 트리 꾸미기" })).toBeVisible();
  fireEvent.click(within(guide).getByRole("button", { name: "선물 찾기" }));
  expect(within(guide).getByRole("heading", { name: "선물 상자 찾기" })).toBeVisible();
  fireEvent.click(within(guide).getByRole("button", { name: "현황판 보기" }));
  expect(guide).not.toBeInTheDocument();
  const initialBoard = screen.getByRole("dialog", { name: "크리스마스 현황판" });
  expect(within(initialBoard).getByRole("tab", { name: "선물 상자", selected: true })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(initialBoard).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "이벤트 가이드" }));
  const reopenedGuide = screen.getByRole("dialog", { name: "스타트랙 크리스마스" });
  fireEvent.click(within(reopenedGuide).getByRole("button", { name: "탐험 시작" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const savedEvent = { state, submit };
  rerender(<SpaceStudioPage {...eventProps} christmasEvent={savedEvent}
    clubhouse={{ ...props.clubhouse, presentation: "web" }} />);
  expect(guide).not.toBeInTheDocument();
  rerender(<SpaceStudioPage {...eventProps} christmasEvent={savedEvent} />);
  const reentryGuide = await screen.findByRole("dialog", { name: "스타트랙 크리스마스" });
  expect(within(reentryGuide).getByRole("heading", { name: "선물 상자 찾기" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "크리스마스 현황판" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(sceneProps.christmasEvent).toEqual({ configuration, state, localDiscoveryId: null });
  expect(screen.getByRole("button", { name: "선물 상자 현황 · 모임 전체 0/40 발견" })).toBeVisible();
  const room = sceneProps.room;
  await act(async () => sceneProps.onChristmasInteraction("gift", "gift-2"));
  expect(submit).toHaveBeenLastCalledWith({ type: "FIND_GIFT", targetId: "gift-2" });
  expect(screen.getByText("이미 열린 선물 상자예요.")).toHaveAttribute("role", "status");
  expect(sceneProps.christmasEvent.localDiscoveryId).toBeNull();
  expect(sceneProps.walkInputBlocked).toBe(false);
  await act(async () => sceneProps.onChristmasInteraction("gift", "gift-1"));
  expect(submit).toHaveBeenLastCalledWith({ type: "FIND_GIFT", targetId: "gift-1" });
  expect(screen.getByText("선물을 찾았어요! 1/40")).toHaveAttribute("role", "status");
  expect(sceneProps.christmasEvent.localDiscoveryId).toBe("gift-1");

  rerender(<SpaceStudioPage {...eventProps} christmasEvent={{ state: updated, submit }} />);
  await act(async () => sceneProps.onChristmasInteraction("gift", "gift-1"));
  expect(submit).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "선물 상자 현황 · 모임 전체 2/40 발견" }));
  const board = within(screen.getByRole("dialog", { name: "크리스마스 현황판" }));
  expect(board.getByLabelText("내가 찾은 선물 1개 / 40개")).toBeVisible();
  const boxes = within(board.getByRole("list", { name: "선물 상자별 발견 현황" })).getAllByRole("listitem");
  expect(boxes).toHaveLength(40);
  expect(boxes.at(-1)).toHaveTextContent("40번 아직 미발견");
  const [first, second, third] = boxes;
  expect(first).toHaveTextContent("1번 내가 찾음");
  expect(within(first).getByText("발견!")).toBeVisible();
  expect(within(first).getByText("눈송이 (나)")).toBeVisible();
  expect(within(first).getByText("산타")).toBeVisible();
  expect(second).toHaveTextContent("2번 아직 미발견");
  expect(within(second).queryByText("발견!")).not.toBeInTheDocument();
  expect(third).toHaveTextContent("3번 다른 크루가 찾음");
  expect(within(third).getByText("발견!")).toBeVisible();
  expect(within(third).getByText("산타")).toBeVisible();
  expect(board.getByText("가장 많이 찾은 크루에게 상품을 드려요.")).toBeVisible();
  fireEvent.click(board.getByRole("button", { name: "선물 힌트 보기" }));
  expect(board.getByText("장작 옆을 살펴보세요.")).toBeVisible();
  fireEvent.click(board.getByRole("tab", { name: "눈사람 수배" }));
  expect(board.getByText("손에 든 금빛 별")).toBeVisible();
  expect(board.getAllByRole("article")).toHaveLength(5);
  expect(board.getByRole("article", { name: "수배 눈사람 5번" })).toBeVisible();
  const legacyPoster = within(board.getByRole("article", { name: "금빛 별 눈사람" }));
  fireEvent.click(legacyPoster.getByRole("button", { name: "목격담 보기" }));
  expect(board.getByText("연못 건너 숲에서 봤대요.")).toBeVisible();
  fireEvent.click(board.getByRole("tab", { name: "크루 집계" }));
  expect(board.getByText("눈송이")).toBeVisible();
  expect(board.getByText("발견한 상자 · 1번")).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "눈사람 수배 현황 · 0/5 발견" }));
  expect(screen.getByRole("tab", { name: "눈사람 수배" })).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(document, { key: "Escape" });
  act(() => sceneProps.onChristmasInteraction("snowman", "snowman-wanted"));
  expect(submit).toHaveBeenLastCalledWith({ type: "CHECK_SNOWMAN", targetId: "snowman-wanted" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(await screen.findByText("수배 눈사람을 가장 먼저 찾았어요!")).toBeVisible();
  expect(sceneProps.christmasEvent.localDiscoveryId).toBe("snowman-wanted");
  expect(sceneProps.room).toBe(room);

  await act(async () => sceneProps.onChristmasInteraction("snowman", "snowman-wanted"));
  const alreadyFound = "눈송이 님이 이미 이 눈사람을 찾았어요.";
  expect(screen.getByText(alreadyFound)).toHaveAttribute("role", "status");
  expect(submit).toHaveBeenCalledTimes(4);

  jest.useFakeTimers();
  try {
    rerender(<SpaceStudioPage {...eventProps} christmasEvent={{ state: { ...updated, snowmanWinner: player }, submit }} />);
    expect(screen.getByRole("button", { name: "눈사람 수배 현황 · 1/5 발견" })).toBeVisible();
    act(() => sceneProps.onChristmasInteraction("snowman", "snowman-wanted"));
    expect(screen.getByText(alreadyFound)).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(submit).toHaveBeenCalledTimes(4);
    act(() => jest.advanceTimersByTime(3000));
    expect(screen.queryByText(alreadyFound)).not.toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test("members can open the projector, keep its information panel, and leave other displays unchanged", () => {
  const props = options();
  const room = createInitialRoom("study");
  const projector = room.items.find(item => item.kind === "projectScreen");
  const display = room.items.find(item => item.kind === "whiteboard");
  const clubhouse = { ...props.clubhouse, canShareScreen: true };
  mockRealtimeStatus = { status: "connected", roomChat: true };
  render(<SpaceStudioPage {...props} initialRoom={room} memberId="1" clubhouse={clubhouse} />);
  expect(screen.getByRole("button", { name: /아지트 대화/ })).toBeVisible();
  act(() => sceneProps.onSelect(projector.id));
  expect(screen.getByRole("dialog", { name: "발표 스크린" })).toBeInTheDocument();
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.keyDown(document.body, { key: "Enter" });
  expect(screen.queryByRole("textbox", { name: "아지트 대화 입력" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "모임 정보 보기" }));
  expect(clubhouse.onOpenFeature).toHaveBeenLastCalledWith("info", projector);
  expect(screen.queryByRole("dialog", { name: "발표 스크린" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /아지트 대화/ })).toBeVisible();
  act(() => sceneProps.onSelect(display.id));
  expect(clubhouse.onOpenFeature).toHaveBeenLastCalledWith("info", display);
});

test.each(["ROOM_SNAPSHOT", "ROOM_STATE"])("a guest automatically watches a presentation from %s without presenter controls", async (type) => {
  const props = options();
  const room = createInitialRoom("study");
  const projector = room.items.find(item => item.kind === "projectScreen");
  const store = createRoomStore();
  mockRuntime.store = store;
  const snapshot = { type: "ROOM_SNAPSHOT", roomEpoch: "epoch", connectionGeneration: "connection",
    layoutRevision: 1, controlSeq: 1, serverTime: 1000, selfId: "2", participants: [], items: [], assets: {} };
  const share = { assetId: projector.id, shareId: "share", presenterMemberId: "1", status: "LIVE" };
  if (type === "ROOM_STATE") store.apply(snapshot);
  render(<SpaceStudioPage {...props} initialRoom={room} memberId="2" canEdit={false} />);
  expect(sceneProps.realtime.canShareScreen).toBe(false);
  act(() => sceneProps.onSelect(projector.id));
  expect(props.clubhouse.onOpenFeature).toHaveBeenCalledWith("info", projector);
  expect(mockSharedCommand).not.toHaveBeenCalled();
  await act(async () => store.apply({ ...snapshot, type, screenShare: share }));
  expect(mockSharedCommand.mock.calls).toEqual([[{ action: "WATCH_SCREEN_SHARE", shareId: "share" }]]);
});

test.each(["startrack", "startrack-christmas"])("a member can start and stop sharing on the built-in %s screen", async (template) => {
  const props = options();
  const blueprint = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack");
  const room = bindRoomBlueprint({ ...blueprint.defaultRoom, template, items: [] }, blueprint);
  const store = createRoomStore();
  mockRuntime.store = store;
  const assetId = STARTRACK_STAGE_SCREEN.id;
  const snapshot = { type: "ROOM_SNAPSHOT", selfId: "1", serverTime: 1000, participants: [] };
  const stop = jest.fn();
  const track = { addEventListener: jest.fn(), stop };
  const capture = { getVideoTracks: () => [track], getTracks: () => [track] };
  const devices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const getDisplayMedia = jest.fn().mockResolvedValue(capture);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia } });
  try {
    await act(async () => render(<SpaceStudioPage {...props} initialRoom={room} memberId="1"
      clubhouse={{ ...props.clubhouse, canShareScreen: true }} />));
    act(() => sceneProps.onSelect(assetId));
    fireEvent.click(screen.getByRole("button", { name: "화면 공유 시작" }));
    expect(getDisplayMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "1080p" }));
    fireEvent.click(screen.getByRole("radio", { name: "60 fps" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "화면 소리 공유" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "공유할 화면 선택" })));
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: { height: { ideal: 1080, max: 1080 },
      frameRate: { ideal: 60, max: 60 } }, audio: false });
    expect(mockSharedCommand).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId });

    act(() => store.apply({ ...snapshot, screenShares: [{ assetId, shareId: "stage-share", presenterMemberId: "1", status: "LIVE" }] }));
    act(() => sceneProps.onSelect(assetId));
    expect(mockSharedCommand).toHaveBeenCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "stage-share" });
  } finally {
    if (devices) Object.defineProperty(navigator, "mediaDevices", devices);
    else delete navigator.mediaDevices;
  }
});

test("a member can submit a video link from the projector without opening screen capture", async () => {
  const props = options();
  const room = createInitialRoom("study");
  const projector = room.items.find(item => item.kind === "projectScreen");
  render(<SpaceStudioPage {...props} initialRoom={room} clubhouse={{ ...props.clubhouse, canShareScreen: true }} />);
  act(() => sceneProps.onSelect(projector.id));
  fireEvent.click(screen.getByRole("button", { name: "유튜브 같이보기" }));
  const link = screen.getByRole("textbox", { name: "유튜브 영상 링크" });
  const start = screen.getByRole("button", { name: "같이보기 시작" });
  fireEvent.change(link, { target: { value: "https://example.org/dQw4w9WgXcQ" } });
  fireEvent.click(start);
  expect(screen.getByRole("alert")).toHaveTextContent("유튜브 영상 링크");
  expect(mockSharedCommand).not.toHaveBeenCalled();
  fireEvent.change(link, { target: { value: "https://youtu.be/dQw4w9WgXcQ" } });
  await act(async () => fireEvent.click(start));
  expect(mockSharedCommand.mock.calls).toEqual([[{ action: "START_YOUTUBE_WATCH", assetId: projector.id, videoId: "dQw4w9WgXcQ" }]]);
});

test("a guest gets the built-in YouTube screen from the room snapshot, without a dialog or LiveKit subscription", async () => {
  const props = options();
  const blueprint = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack");
  const room = bindRoomBlueprint({ ...blueprint.defaultRoom, items: [] }, blueprint);
  const store = createRoomStore();
  mockRuntime.store = store;
  mockRealtimeStatus = { status: "connected" };
  const snapshot = { type: "ROOM_SNAPSHOT", selfId: "2", serverTime: 1000, participants: [] };
  const youtube = { assetId: STARTRACK_STAGE_SCREEN.id, shareId: "stage-youtube",
    presenterMemberId: "1", status: "LIVE", youtube: { videoId: "M7lc1UVf-VE", playing: true, positionSeconds: 6, anchorTime: 1000 } };
  render(<SpaceStudioPage {...props} initialRoom={room} memberId="2" canEdit={false} />);
  await act(async () => store.apply({ ...snapshot, screenShares: [youtube] }));
  expect(sceneProps.youtube).toMatchObject({ share: youtube, controlsOpen: false, canControl: false });
  expect(screen.queryByRole("dialog", { name: "유튜브 같이보기" })).not.toBeInTheDocument();
  expect(mockSharedCommand).not.toHaveBeenCalled();
  act(() => store.apply({ ...snapshot, screenShares: [] }));
  expect(sceneProps.youtube).toBeUndefined();
});

test("a guest can reopen a live built-in stage share from the toolbar", async () => {
  const props = options();
  const blueprint = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack");
  const room = bindRoomBlueprint({ ...blueprint.defaultRoom, items: [] }, blueprint);
  const assetId = STARTRACK_STAGE_SCREEN.id;
  const store = createRoomStore();
  mockRuntime.store = store;
  store.apply({ type: "ROOM_SNAPSHOT", selfId: "2", serverTime: 1000, participants: [],
    screenShares: [{ assetId, shareId: "stage-share", presenterMemberId: "1", status: "LIVE" }] });
  await act(async () => render(<SpaceStudioPage {...props} initialRoom={room} memberId="2" canEdit={false} />));
  expect(mockSharedCommand.mock.calls).toEqual([[{ action: "WATCH_SCREEN_SHARE", shareId: "stage-share" }]]);
  expect(sceneProps.projection).toEqual([{ assetId, shareId: "stage-share", seatSlot: undefined, video: null }]);
  act(() => sceneProps.onOpenPresentation());
  const dialog = screen.getByRole("dialog", { name: "발표 스크린" });
  expect(within(dialog).getByRole("button", { name: "다시 시청" })).toBeVisible();
  expect(within(dialog).queryByRole("button", { name: "발표 종료" })).toBeNull();
});

test("a guest entering during a seat share gets the correct laptop and can reopen its viewing controls", async () => {
  const props = options();
  const room = props.initialRoom;
  const seat = room.items.find(item => item.kind === "sofa");
  const store = createRoomStore();
  mockRuntime.store = store;
  const snapshot = { type: "ROOM_SNAPSHOT", roomEpoch: "epoch", connectionGeneration: "conn", layoutRevision: 1,
    controlSeq: 1, serverTime: 1000, selfId: "2", participants: [], items: [], assets: {} };
  const share = { assetId: seat.id, seatSlot: 0, shareId: "laptop", presenterMemberId: "1", status: "LIVE" };
  store.apply({ ...snapshot, screenShare: share });
  await act(async () => render(<SpaceStudioPage {...props} memberId="2" canEdit={false} />));
  expect(sceneProps.projection).toEqual([{ assetId: seat.id, seatSlot: 0, shareId: "laptop", video: null }]);
  expect(mockSharedCommand.mock.calls).toEqual([[{ action: "WATCH_SCREEN_SHARE", shareId: "laptop" }]]);
  act(() => sceneProps.onOpenPresentation());
  expect(screen.getByRole("dialog", { name: "좌석 화면 공유" })).toBeInTheDocument();
  act(() => store.apply(snapshot));
  expect(sceneProps.projection).toEqual([]);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("two people on one sofa can select their own laptop details independently", async () => {
  const props = options();
  const seat = props.initialRoom.items.find(item => item.kind === "sofa");
  const store = createRoomStore();
  mockRuntime.store = store;
  const shares = ["다온", "지우"].map((name, slot) => ({ assetId: seat.id, seatSlot: slot, shareId: `share-${slot}`,
    presenterMemberId: String(slot + 1), status: "LIVE" }));
  const snapshot = { type: "ROOM_SNAPSHOT", selfId: "2", serverTime: 1000, screenShares: shares,
    participants: [{ memberId: "1", displayName: "다온" }, { memberId: "2", displayName: "지우" }] };
  store.apply(snapshot);
  await act(async () => render(<SpaceStudioPage {...props} memberId="2" clubhouse={{ ...props.clubhouse, canShareScreen: true }} />));
  expect(sceneProps.projection.map(({ shareId, seatSlot }) => [shareId, seatSlot])).toEqual([["share-0", 0], ["share-1", 1]]);
  act(() => sceneProps.onOpenPresentation());
  fireEvent.click(screen.getByRole("button", { name: "지우 · 맥북 (좌석 2)" }));
  fireEvent.click(screen.getByRole("button", { name: "발표 종료" }));
  expect(mockSharedCommand).toHaveBeenCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "share-1" });
  act(() => store.apply({ ...snapshot, screenShares: [shares[0]] }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sceneProps.projection.map(entry => entry.shareId)).toEqual(["share-0"]);
});

test("the seated share action opens the browser picker next to another share and respects a changed seat", async () => {
  const props = options();
  const seat = props.initialRoom.items.find(item => item.kind === "sofa");
  const store = createRoomStore();
  mockRuntime.store = store;
  store.apply({ type: "ROOM_SNAPSHOT", selfId: "1", serverTime: 1000, participants: [{ memberId: "1", seat: { assetId: seat.id, slot: 0 } }],
    screenShares: [{ assetId: seat.id, seatSlot: 1, shareId: "neighbor", presenterMemberId: "2", status: "LIVE" }] });
  const devices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const getDisplayMedia = jest.fn(() => new Promise(() => {}));
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia } });
  try {
    await act(async () => render(<SpaceStudioPage {...props} memberId="1" clubhouse={{ ...props.clubhouse, canShareScreen: true }} />));
    act(() => sceneProps.onSelect(seat.id, { type: "startSeatScreenShare", seatSlot: 1 }));
    expect(getDisplayMedia).not.toHaveBeenCalled();
    act(() => sceneProps.onSelect(seat.id, { type: "startSeatScreenShare", seatSlot: 0 }));
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: true });
  } finally {
    if (devices) Object.defineProperty(navigator, "mediaDevices", devices);
    else delete navigator.mediaDevices;
  }
});

test("the common collection repairs a saved room in one undoable edit", () => {
  const props = options();
  props.initialRoom.items = props.initialRoom.items.filter((item) => !["activityBoard", "clubDashboard"].includes(item.kind));
  props.initialRoom.notice = "다음 모임은 토요일";
  render(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "decorate" }} />);
  const original = sceneProps.room;
  fireEvent.click(screen.getByRole("button", { name: "메뉴 펼치기" }));
  fireEvent.click(screen.getByRole("button", { name: "공통 기능", exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "빠진 공통 에셋 2개 추가" }));
  expect(sceneProps.room.items.slice(0, original.items.length)).toEqual(original.items);
  expect(sceneProps.room.items).toHaveLength(original.items.length + 2);
  expect(sceneProps.room.notice).toBe(original.notice);
  expect(screen.getByRole("button", { name: "공통 에셋이 모두 있어요" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "실행 취소" }));
  expect(sceneProps.room).toEqual(original);
});

test("notice editing requests focus the existing saved-room field only once", () => {
  const props = options();
  const clubhouse = { ...props.clubhouse, mode: "decorate", editNoticeRequest: "notice-1" };
  const { rerender } = render(<SpaceStudioPage {...props} clubhouse={clubhouse} />);
  expect(screen.getByLabelText("모임 공지")).toHaveFocus();
  fireEvent.change(screen.getByLabelText("모임 공지"), { target: { value: "새 모임 공지" } });
  fireEvent.click(screen.getByRole("button", { name: "공통 기능", exact: true }));
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...clubhouse, mode: "use" }} />);
  rerender(<SpaceStudioPage {...props} clubhouse={clubhouse} />);
  expect(screen.getByRole("complementary", { name: "공통 기능 에셋" })).toBeInTheDocument();
  expect(sceneProps.room.notice).toBe("새 모임 공지");
});

test("use mode opens the shared feature while blocking all furniture edits", () => {
  const props = options();
  render(<SpaceStudioPage {...props} />);
  const frame = props.initialRoom.items.find((item) => item.id === "activity-frame");
  expect(sceneProps.editable).toBe(false);
  expect(screen.queryByRole("button", { name: "활동 기록" })).not.toBeInTheDocument();
  expect(screen.getByRole("complementary", { name: "모임 패널" })).toHaveTextContent("패널 내용");
  act(() => sceneProps.onSelect(frame.id));
  expect(props.clubhouse.onOpenFeature).toHaveBeenCalledWith("activities", frame);
  expect(screen.queryByRole("toolbar", { name: "선택한 가구 조작" })).not.toBeInTheDocument();
  const original = sceneProps.room;
  act(() => sceneProps.onMove("sofa", 0, 0));
  expect(sceneProps.room).toEqual(original);

});

test("shared visits show the saved layout while editing retains the draft", () => {
  const props = options();
  props.clubhouse.onPlayViewChange = jest.fn();
  const { rerender } = render(<SpaceStudioPage {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "메뉴 펼치기" }));
  expect(within(screen.getByRole("navigation", { name: "아지트 메뉴" })).getByRole("button", { name: "활동 기록" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "인사", exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "시점 설정" }));
  expect(screen.queryByRole("navigation", { name: "아지트 메뉴" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "3인칭" }));
  expect(props.clubhouse.onPlayViewChange).toHaveBeenCalledWith("thirdPerson");
  props.clubhouse = { ...props.clubhouse, playView: "thirdPerson" };
  rerender(<SpaceStudioPage {...props} />);
  expect(screen.queryByRole("navigation", { name: "꾸미기 도구" })).not.toBeInTheDocument();
  expect(sceneProps.focusBuilding).toBe(false);
  act(() => sceneProps.onZoomChange(DEFAULT_ROOM_ZOOM / 2));
  fireEvent.click(screen.getByRole("button", { name: "꾸미기", exact: true }));
  expect(props.clubhouse.onModeChange).toHaveBeenCalledWith("decorate");
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "decorate" }} />);
  expect(sceneProps.editable).toBe(true);
  expect(sceneProps).toMatchObject({
    focusBuilding: true, view: "perspective", floorView: "all", zoom: DEFAULT_ROOM_ZOOM
  });
  fireEvent.click(screen.getByRole("button", { name: "메뉴 펼치기" }));
  expect(within(screen.getByRole("navigation", { name: "꾸미기 도구" })).getByRole("button", { name: "가구" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "시점 설정" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "완료" })).toBeVisible();
  act(() => sceneProps.onSelect("activity-frame"));
  expect(props.clubhouse.onOpenFeature).not.toHaveBeenCalled();
  expect(screen.getByLabelText("추억 이름")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("추억 이름"), { target: { value: "바꾼 액자 제목" } });
  const draft = sceneProps.room;
  fireEvent.click(screen.getByRole("button", { name: "완료" }));
  expect(props.clubhouse.onModeChange).toHaveBeenLastCalledWith("use");
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "use" }} />);
  expect(sceneProps.editable).toBe(false);
  expect(sceneProps.focusBuilding).toBe(false);
  expect(sceneProps.selectedId).toBeNull();
  expect(sceneProps.room).toEqual(props.initialRoom);
  fireEvent.click(screen.getByRole("button", { name: "시점 설정" }));
  expect(screen.getByRole("button", { name: "3인칭" })).toHaveAttribute("aria-pressed", "true");
  expect(sceneProps).toMatchObject({ view: "thirdPerson", preserveWalkPose: true });
  expect(screen.queryByRole("button", { name: "저장", exact: true })).not.toBeInTheDocument();
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "decorate" }} />);
  act(() => sceneProps.onSelect("activity-frame"));
  expect(screen.getByLabelText("추억 이름")).toHaveValue("바꾼 액자 제목");
  expect(sceneProps.room).toEqual(draft);
});

test("displaying and removing an activity frame changes room state only and can be undone", () => {
  const props = options();
  const onRecordDisplayed = jest.fn();
  const request = { requestId: "display-55", link: "https://example.com/groups/42?tab=activities&post=55" };
  render(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, mode: "decorate", displayRecord: request, onRecordDisplayed }} />);
  expect(onRecordDisplayed).toHaveBeenCalledTimes(1);
  const frame = sceneProps.room.items.find((item) => item.link === request.link);
  expect(frame).toMatchObject({ title: "활동 기록", note: "", photo: "" });
  expect(sceneProps.room.items).toHaveLength(props.initialRoom.items.length + 1);
  fireEvent.click(screen.getByRole("button", { name: "가구 삭제" }));
  expect(sceneProps.room.items).toHaveLength(props.initialRoom.items.length);
  expect(props.onSave).not.toHaveBeenCalled();
  expect(props.clubhouse.onOpenFeature).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "실행 취소" }));
  expect(sceneProps.room.items.find((item) => item.id === frame.id)).toEqual(frame);
});

test("a member cannot activate decorate mode even when parent requests it", () => {
  const props = options();
  const readOnly = { ...props, canEdit: false, christmasConfiguration: { gifts: [] } };
  const { rerender } = render(<SpaceStudioPage {...readOnly} />);
  expect(screen.queryByRole("button", { name: "꾸미기", exact: true })).not.toBeInTheDocument();
  rerender(<SpaceStudioPage {...readOnly} clubhouse={{ ...props.clubhouse, mode: "decorate" }} />);
  expect(sceneProps.editable).toBe(false);
  expect(screen.queryByRole("button", { name: "꾸미기", exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "저장", exact: true })).not.toBeInTheDocument();
});

function navigationOptions() {
  const props = options();
  const navigate = jest.fn();
  const onClick = (event) => {
    const blocked = event.defaultPrevented;
    event.preventDefault();
    if (!blocked) navigate(event.currentTarget.getAttribute("href"));
  };
  props.clubhouse = { ...props.clubhouse, mode: "decorate",
    overlay: <aside aria-label="모임 패널">
      <a href="/groups" onClick={onClick}>모임 목록</a>
      <a href="/groups/42/manage" onClick={onClick}>모임 수정</a>
      <a href={`${window.location.pathname}?panel=activities#record`} onClick={onClick}>활동 패널</a>
    </aside> };
  return { props, navigate };
}

function editFrame() {
  act(() => sceneProps.onSelect("activity-frame"));
  fireEvent.change(screen.getByLabelText("추억 이름"), { target: { value: "저장 전 액자" } });
}

test("immersive links honor the same keep editing, discard and retry choices as the editor exit", async () => {
  const { props, navigate } = navigationOptions();
  props.clubhouse.presentation = "immersive";
  props.onSave.mockRejectedValueOnce(new Error("잠시 후 다시 시도해 주세요.")).mockImplementation(async room => room);
  render(<SpaceStudioPage {...props} />);
  const click = name => fireEvent.click(screen.getByRole("button", { name }));
  const leave = () => fireEvent.click(screen.getByRole("link", { name: "모임 수정" }));
  click("아지트 꾸미기 메뉴");
  click("공간 이름 편집");
  const change = value => fireEvent.change(screen.getByRole("textbox", { name: "공간 이름" }), { target: { value } });
  change("남겨 둘 배치");
  leave();
  click("계속 꾸미기");
  expect(navigate).not.toHaveBeenCalled();
  expect(sceneProps.room.name).toBe("남겨 둘 배치");
  leave();
  await act(async () => click("저장 후 나가기"));
  expect(navigate).not.toHaveBeenCalled();
  await act(async () => click("다시 시도"));
  expect(navigate).toHaveBeenCalledWith("/groups/42/manage");
  expect(navigate).toHaveBeenCalledTimes(1);
  change("버릴 배치");
  leave();
  click("저장 안 함");
  expect(sceneProps.room.name).toBe("남겨 둘 배치");
  expect(navigate).toHaveBeenCalledTimes(2);
});

test("clubhouse exits can be cancelled without losing the room draft, then approved once", () => {
  const { props, navigate } = navigationOptions();
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  try {
    render(<SpaceStudioPage {...props} />);
    editFrame();
    const draft = sceneProps.room;
    fireEvent.click(screen.getByRole("link", { name: "모임 목록" }));
    expect(navigate).not.toHaveBeenCalled();
    expect(sceneProps.room).toEqual(draft);
    expect(screen.getByLabelText("추억 이름")).toHaveValue("저장 전 액자");
    expect(confirm).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("link", { name: "모임 수정" }));
    expect(navigate).toHaveBeenCalledWith("/groups/42/manage");
    expect(confirm).toHaveBeenCalledTimes(2);
  } finally { confirm.mockRestore(); }
});

test("panel query/hash and new-tab clicks do not trigger the room exit prompt", () => {
  const { props, navigate } = navigationOptions();
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  try {
    render(<SpaceStudioPage {...props} />);
    editFrame();
    fireEvent.click(screen.getByRole("link", { name: "활동 패널" }));
    fireEvent.click(screen.getByRole("link", { name: "모임 목록" }), { ctrlKey: true });
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(confirm).not.toHaveBeenCalled();
  } finally { confirm.mockRestore(); }
});

test("clubhouse navigation is blocked while the room is saving without another prompt", async () => {
  const { props, navigate } = navigationOptions();
  props.initialRoom = createInitialRoom();
  let finishSave;
  props.onSave = jest.fn(() => new Promise((resolve) => { finishSave = resolve; }));
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
  try {
    render(<SpaceStudioPage {...props} />);
    act(() => sceneProps.onSelect("sofa"));
    fireEvent.click(screen.getByRole("button", { name: "가구 오른쪽으로 이동" }));
    fireEvent.click(screen.getByRole("button", { name: "저장", exact: true }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("link", { name: "모임 목록" }));
    expect(navigate).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    await act(async () => finishSave(sceneProps.room));
    fireEvent.click(screen.getByRole("link", { name: "모임 목록" }));
    expect(navigate).toHaveBeenCalledWith("/groups");
    expect(confirm).not.toHaveBeenCalled();
  } finally { confirm.mockRestore(); }
});

test("the web hero allows camera navigation without editing and preserves assets across expand and collapse", () => {
  const props = options();
  const onDirtyChange = jest.fn();
  const onHudHiddenChange = jest.fn();
  const web = { ...props.clubhouse, presentation: "web", onDirtyChange, onHudHiddenChange };
  const immersive = { ...web, presentation: "immersive", mode: "decorate" };
  const { rerender } = render(<SpaceStudioPage {...props} clubhouse={web} />);
  const scene = screen.getByTestId("room-scene");
  expect(sceneProps).toMatchObject({ view: "front", zoom: 1, interactive: true, editable: false });
  expect(screen.queryByRole("button", { name: "UI 접기" })).not.toBeInTheDocument();
  rerender(<SpaceStudioPage {...props} clubhouse={immersive} />);
  expect(sceneProps).toMatchObject({ view: "perspective", zoom: 0.7, interactive: true, editable: true });
  fireEvent.click(screen.getByRole("button", { name: "시점 도구 펼치기" }));
  fireEvent.click(screen.getByRole("button", { name: "UI 접기" }));
  expect(onHudHiddenChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "UI 펼치기" }));
  expect(onHudHiddenChange).toHaveBeenLastCalledWith(false);
  act(() => sceneProps.onSelect("activity-frame"));
  fireEvent.change(screen.getByLabelText("추억 이름"), { target: { value: "계속 남아 있는 초안" } });
  const draft = sceneProps.room;
  expect(onDirtyChange).toHaveBeenLastCalledWith(true, false);
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...immersive, presentation: "web" }} />);
  expect(sceneProps).toMatchObject({ view: "front", interactive: true, editable: false });
  expect(sceneProps.room).toBe(draft);
  rerender(<SpaceStudioPage {...props} clubhouse={immersive} />);
  expect(screen.getByLabelText("추억 이름")).toHaveValue("계속 남아 있는 초안");
  expect(screen.getByTestId("room-scene")).toBe(scene);
});

test("live photo slots and the side menu open the same panel, and menus suspend movement", () => {
  const props = options();
  const { rerender } = render(<SpaceStudioPage {...props} />);
  const slot = { kind: "memory", link: "/groups/42?panel=activities&activity=55", title: "최근 활동" };
  act(() => sceneProps.onSelect(slot));
  expect(props.clubhouse.onOpenFeature).toHaveBeenCalledWith("activities", slot);
  expect(screen.queryByRole("button", { name: "시점 도구 펼치기" })).not.toBeInTheDocument();
  const menu = screen.getByRole("button", { name: "메뉴 펼치기" });
  fireEvent.click(menu);
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "활동 기록" }));
  expect(props.clubhouse.onOpenFeature).toHaveBeenLastCalledWith("activities");
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...props.clubhouse, inputBlocked: true }} />);
  expect(sceneProps.walkInputBlocked).toBe(true);
  rerender(<SpaceStudioPage {...props} />);
  expect(sceneProps.walkInputBlocked).toBe(false);
  const settings = screen.getByRole("button", { name: "시점 설정" });
  fireEvent.click(settings);
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(settings).toHaveFocus();
  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(settings).toHaveAttribute("aria-expanded", "false");
  const help = screen.getByRole("button", { name: "조작 도움말" });
  help.focus();
  fireEvent.click(help);
  expect(screen.getByRole("dialog", { name: "조작 도움말" })).toBeVisible();
  expect(sceneProps.walkInputBlocked).toBe(true);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "닫기" }));
  expect(sceneProps.walkInputBlocked).toBe(false);
  expect(help).toHaveFocus();
});

test("visiting from the web hero keeps the canvas and hands control to first person after the camera flight", () => {
  const props = options();
  const web = { ...props.clubhouse, presentation: "web" };
  const immersive = { ...web, presentation: "immersive" };
  const flight = { duration: 720, finish: jest.fn() };
  const { rerender } = render(<SpaceStudioPage {...props} clubhouse={web} />);
  const canvas = screen.getByTestId("room-scene");
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...immersive, cameraFlight: flight }} />);
  expect(sceneProps).toMatchObject({ view: "firstPerson", cameraFlight: flight, interactive: false, editable: false });
  rerender(<SpaceStudioPage {...props} clubhouse={immersive} />);
  expect(sceneProps).toMatchObject({ view: "firstPerson", interactive: true });
  expect(screen.getByTestId("room-scene")).toBe(canvas);
  fireEvent.click(screen.getByRole("button", { name: "점프" }));
  expect(sceneProps.walkCommand).toMatchObject({ action: "jump" });
  rerender(<SpaceStudioPage {...props} clubhouse={{ ...web, cameraFlight: flight }} />);
  expect(sceneProps).toMatchObject({ view: "front", interactive: false });
});


test("a signed-out guest can walk locally without waiting for a room connection", () => {
  const props = options();
  const { rerender } = render(<SpaceStudioPage {...props} memberId={undefined} canEdit={false} />);
  expect(sceneProps).toMatchObject({
    view: "firstPerson", interactive: true, editable: false, realtime: null, roomChatEnabled: false
  });
  expect(props.onSave).not.toHaveBeenCalled();

  rerender(<SpaceStudioPage {...props} memberId="2" canEdit={false} />);
  expect(sceneProps.realtime).toMatchObject({ connection: mockRuntime.connection, canShareScreen: false });
});

test("a signed-in visitor only gets standalone interactions when realtime is explicitly disabled", () => {
  const props = options();
  mockRealtimeStatus = { status: "error", error: { code: "REALTIME_DISABLED", message: "disabled" } };
  const { rerender } = render(<SpaceStudioPage {...props} canEdit={false} />);
  expect(sceneProps.realtime).toBeNull();
  act(() => sceneProps.onSelect(ROOM_LIGHT_SWITCH_ID));
  expect(sceneProps.generalLighting).toBe(false);
  expect(mockSharedCommand).not.toHaveBeenCalled();
  mockRealtimeStatus = { status: "error", error: { code: "ACCESS_DENIED", message: "denied" } };
  rerender(<SpaceStudioPage {...props} canEdit={false} />);
  expect(sceneProps.realtime).not.toBeNull();
  act(() => sceneProps.onSelect(ROOM_LIGHT_SWITCH_ID));
  expect(mockSharedCommand).toHaveBeenCalledTimes(1);
  expect(sceneProps.generalLighting).toBe(false);
});


test("a saved layout replacement is visible in shared use while the editor draft survives", () => {
  const props = options();
  const edit = { ...props.clubhouse, mode: "decorate" };
  const { rerender } = render(<SpaceStudioPage {...props} layoutRevision={1} clubhouse={edit} />);
  act(() => sceneProps.onSelect("activity-frame"));
  fireEvent.change(screen.getByLabelText("추억 이름"), { target: { value: "내가 편집 중인 제목" } });
  const draft = sceneProps.room;
  const updated = { ...props.initialRoom, notice: "서버에서 바뀐 공지" };
  rerender(<SpaceStudioPage {...props} initialRoom={updated} layoutRevision={2} clubhouse={edit} />);
  expect(sceneProps.room).toEqual(draft);
  rerender(<SpaceStudioPage {...props} initialRoom={updated} layoutRevision={2} clubhouse={props.clubhouse} />);
  expect(sceneProps.room).toEqual(updated);
  rerender(<SpaceStudioPage {...props} initialRoom={updated} layoutRevision={2} clubhouse={edit} />);
  expect(sceneProps.room).toEqual(draft);
});


test.each(["a", "b", "c", "d", "e"])("layout %s integrates the full studio catalog with the scene and selection tools", (hudLayout) => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, mode: "decorate", presentation: "immersive", hudLayout };
  render(<SpaceStudioPage {...props} />);
  const click = name => fireEvent.click(screen.getByRole("button", { name, exact: true }));
  expect(sceneProps.selectedId).toBeNull();
  click("가구 추가");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sceneProps.editable).toBe(true);
  expect(screen.getByRole("group", { name: "에셋 모음" })).toBeVisible();
  expect(screen.queryByRole("group", { name: "새 가구를 놓을 곳" })).not.toBeInTheDocument();
  click("가구·조명");
  expect(screen.queryByRole("group", { name: "에셋 모음" })).not.toBeInTheDocument();
  expect(screen.getByRole("group", { name: "새 가구를 놓을 곳" })).toBeVisible();
  click("카테고리로 돌아가기");
  expect(screen.getByRole("button", { name: "가구·조명" })).toHaveFocus();
  const search = screen.getByRole("textbox", { name: "가구와 시설 검색" });
  fireEvent.change(search, { target: { value: "없는가구" } });
  expect(screen.getByText("조건에 맞는 가구가 없어요.")).toBeVisible();
  click("필터 초기화");
  fireEvent.change(search, { target: { value: "초록 친구" } });
  click("초록 친구 추가");
  expect(sceneProps.room.items).toHaveLength(props.initialRoom.items.length + 1);
  expect(sceneProps.selectedId).toBe(sceneProps.room.items.at(-1).id);
  expect(search).not.toBeInTheDocument();
  const placement = screen.getByRole("group", { name: "가구 이동 및 회전" });
  expect(within(placement).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual([
    "가구 왼쪽으로 이동", "가구 뒤로 이동", "가구 앞으로 이동", "가구 오른쪽으로 이동", "가구 90도 회전",
  ]);
  const { rotation } = sceneProps.room.items.at(-1);
  click("가구 90도 회전");
  expect(sceneProps.room.items.at(-1).rotation).toBe((rotation + 1) % 4);
  expect(screen.getByText("크기 · 재질 · 소품 배치")).toBeVisible();
  if (hudLayout !== "d") {
    click("색상 변경");
    click("민트");
    expect(sceneProps.room.items.at(-1).color).toBe("#26a58d");
  }
  click("가구 선택 해제");
  expect(screen.getByText("배치한 가구")).toBeVisible();
  click("벽과 바닥");
  expect(screen.getByRole("complementary", { name: "벽과 바닥 꾸미기" })).toBeVisible();
  expect(screen.getByLabelText("바닥 재질")).toBeVisible();
  click("색상");
  expect(screen.queryByLabelText("바닥 재질")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("벽 색상"), { target: { value: "#e5bba0" } });
  fireEvent.blur(screen.getByLabelText("벽 색상"));
  click("재질");
  click("색상");
  expect(screen.getByLabelText("벽 색상")).toHaveValue("#e5bba0");
  click("벽과 바닥 설정 닫기");
  click("분위기");
  click("시간·날씨 고정");
  expect(screen.getByLabelText("고정할 날씨")).toBeVisible();
  click("조명");
  expect(screen.getByLabelText("공간 밝기")).toBeVisible();
  click("날씨·배경");
  expect(screen.getByLabelText("고정할 날씨")).toBeVisible();
  click("분위기 설정 닫기");
  click("벽과 바닥");
  expect(screen.getByLabelText("바닥 재질")).toBeVisible();
});

test("immersive editor keeps real save and edit history, and keeps the draft when saving on exit fails", async () => {
  const props = options();
  props.onSave = jest.fn()
    .mockRejectedValueOnce(new Error("저장하지 못했어요. 다시 시도해 주세요."))
    .mockImplementation(async room => room);
  props.clubhouse = { ...props.clubhouse, mode: "decorate", presentation: "immersive", onExit: jest.fn() };
  render(<SpaceStudioPage {...props} />);
  const clickButton = name => fireEvent.click(screen.getByRole("button", { name, exact: true }));
  const dock = screen.getByRole("navigation", { name: "꾸미기 도구" });
  expect(within(dock).getByRole("button", { name: "가구 추가" })).toBeVisible();
  expect(within(dock).getByRole("button", { name: "벽과 바닥" })).toBeVisible();
  expect(within(dock).getByRole("button", { name: "분위기" })).toBeVisible();
  clickButton("더 보기");
  const more = screen.getByRole("dialog", { name: "꾸미기 더 보기" });
  expect(within(more).getByRole("button", { name: "공통 기능" })).toBeVisible();
  expect(within(more).getByRole("button", { name: "건물 변경" })).toBeVisible();
  expect(within(more).getByRole("button", { name: "추억 소품" })).toBeVisible();
  clickButton("내 자리");
  const name = screen.getByRole("textbox", { name: "공간 이름" });
  fireEvent.change(name, { target: { value: "다시 저장할 배치" } });
  clickButton("실행 취소");
  expect(sceneProps.room.name).toBe(props.initialRoom.name);
  clickButton("다시 실행");
  expect(name).toHaveValue("다시 저장할 배치");
  clickButton("완료");
  const confirmExit = screen.getByRole("dialog", { name: "변경한 배치를 저장할까요?" });
  expect(sceneProps.editable).toBe(false);
  fireEvent.click(within(confirmExit).getByRole("button", { name: "저장 후 나가기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("저장하지 못했어요.");
  expect(sceneProps.room.name).toBe("다시 저장할 배치");
  expect(props.clubhouse.onModeChange).not.toHaveBeenCalled();

  clickButton("완료");
  await act(async () => clickButton("저장 후 나가기"));
  expect(props.onSave).toHaveBeenCalledTimes(2);
  expect(props.onSave.mock.calls[1][0].name).toBe("다시 저장할 배치");
  expect(props.clubhouse.onModeChange).toHaveBeenCalledWith("use");
  expect(props.clubhouse.onExit).not.toHaveBeenCalled();
});

test("immersive editor can keep editing or discard before returning to the group", () => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, mode: "decorate", presentation: "immersive", onExit: jest.fn(),
    hudLayout: "d", onHudLayoutChange: jest.fn() };
  render(<SpaceStudioPage {...props} />);
  const clickButton = name => fireEvent.click(screen.getByRole("button", { name, exact: true }));
  clickButton("아지트 꾸미기 메뉴");
  clickButton("화면과 소리");
  fireEvent.change(screen.getByLabelText("조작 화면 디자인"), { target: { value: "b" } });
  expect(props.clubhouse.onHudLayoutChange).toHaveBeenCalledWith("b");
  clickButton("메뉴로 돌아가기");
  clickButton("모임 음악");
  expect(mockOpenMusic).toHaveBeenCalledTimes(1);
  clickButton("아지트 꾸미기 메뉴");
  clickButton("공간 이름 편집");
  fireEvent.change(screen.getByRole("textbox", { name: "공간 이름" }), { target: { value: "버릴 배치" } });
  clickButton("아지트 꾸미기 메뉴");
  clickButton("아지트 나가기");
  clickButton("계속 꾸미기");
  expect(props.clubhouse.onExit).not.toHaveBeenCalled();
  expect(sceneProps.room.name).toBe("버릴 배치");
  clickButton("아지트 꾸미기 메뉴");
  clickButton("아지트 나가기");
  clickButton("저장 안 함");
  expect(props.onSave).not.toHaveBeenCalled();
  expect(props.clubhouse.onExit).toHaveBeenCalledTimes(1);
  expect(sceneProps.room.name).toBe(props.initialRoom.name);
});

test("the visitor menu keeps unread messages visible without offering unauthorized editing", () => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, presentation: "immersive", canDecorate: false, canChat: true, unreadCount: 2 };
  render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  const menu = screen.getByRole("button", { name: /메뉴 펼치기.*읽지 않은 메시지 있음/ });
  expect(menu).toHaveAttribute("data-ph-capture-attribute-action", "group_playbar_toggle");
  fireEvent.click(menu);
  expect(screen.queryByRole("button", { name: "아지트 꾸미기" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "모임 채팅, 읽지 않은 메시지 2개" })).toHaveAttribute("data-unread");
});

test("an open visitor list refreshes when the headcount stays the same", () => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, presentation: "immersive", hudLayout: "a", onExit: jest.fn() };
  const snapshot = { type: "ROOM_SNAPSHOT", selfId: "1", serverTime: 1000, controlSeq: 1,
    participants: [{ memberId: "2", displayName: "소라" }] };
  mockRuntime.store.apply(snapshot);
  render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  fireEvent.click(screen.getByRole("button", { name: /참여자 1명/ }));
  fireEvent.click(screen.getByRole("button", { name: "함께 있는 사람" }));
  const list = screen.getByRole("dialog", { name: "함께 있는 사람" });
  expect(list).toHaveTextContent("소라");
  act(() => mockRuntime.store.apply({ ...snapshot, type: "ROOM_STATE", controlSeq: 2,
    participants: [{ memberId: "3", displayName: "하루" }] }));
  expect(list).toHaveTextContent("하루");
  expect(list).not.toHaveTextContent("소라");
});

test("immersive visits open the shared settings, playback and activity actions", () => {
  const props = options();
  props.clubhouse = { ...props.clubhouse, presentation: "immersive", name: "우리 모임",
    onPlayViewChange: jest.fn(), toggleMuted: jest.fn(), muted: false, hudLayout: "d",
    onHudLayoutChange: jest.fn(), onExit: jest.fn() };
  render(<SpaceStudioPage {...props} />);
  act(() => sceneProps.onStatusChange("ready"));
  expect(sceneProps).toMatchObject({ dragLook: true, walkInputBlocked: false });
  expect(screen.queryByRole("button", { name: "아지트 나가기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "아지트 꾸미기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const clickButton = name => fireEvent.click(screen.getByRole("button", { name, exact: true }));
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  clickButton("화면과 소리");
  expect(sceneProps.walkInputBlocked).toBe(true);
  expect(screen.getByLabelText("조작 화면 디자인")).toHaveValue("d");
  fireEvent.change(screen.getByLabelText("조작 화면 디자인"), { target: { value: "c" } });
  expect(props.clubhouse.onHudLayoutChange).toHaveBeenCalledWith("c");
  clickButton("3인칭");
  expect(props.clubhouse.onPlayViewChange).toHaveBeenCalledWith("thirdPerson");
  clickButton("소리와 통화");
  fireEvent.click(screen.getByRole("switch", { name: "음악" }));
  expect(props.clubhouse.toggleMuted).toHaveBeenCalledTimes(1);
  clickButton("닫기");
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  clickButton("화면과 소리");
  clickButton("시점 초기화");
  expect(sceneProps.walkCommand?.action).toBe("reset");
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  clickButton("모임 소식");
  expect(props.clubhouse.onOpenFeature).toHaveBeenCalledWith("dashboard");
  expect(sceneProps.walkInputBlocked).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  clickButton("아지트 나가기");
  expect(props.clubhouse.onExit).not.toHaveBeenCalled();
  clickButton("취소");
  fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
  clickButton("아지트 나가기");
  clickButton("나가기");
  expect(props.clubhouse.onExit).toHaveBeenCalledTimes(1);
});

test("the immersive share menu confirms before browser capture and stops only the presenting member's share", async () => {
  const props = options();
  const room = createInitialRoom("study");
  const projector = room.items.find(item => item.kind === "projectScreen");
  const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const track = { addEventListener: jest.fn(), stop: jest.fn() };
  const getDisplayMedia = jest.fn().mockResolvedValue({ getVideoTracks: () => [track], getTracks: () => [track] });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia } });
  const click = name => fireEvent.click(screen.getByRole("button", { name }));
  const club = { ...props.clubhouse, presentation: "immersive" };
  const roomView = canShareScreen => <SpaceStudioPage {...props} initialRoom={room} clubhouse={{ ...club, canShareScreen }} />;
  try {
    const { rerender } = render(roomView(false));
    act(() => sceneProps.onStatusChange("ready"));
    fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
    expect(screen.queryByRole("button", { name: "화면 공유" })).toBeNull();
    rerender(roomView(true));
    click("화면 공유");
    expect(sceneProps.walkInputBlocked).toBe(true);
    click("메뉴로 돌아가기");
    click("화면 공유");
    click("취소");
    expect(getDisplayMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
    click("화면 공유");
    click("발표 스크린 열기");
    click("화면 공유 시작");
    await act(async () => click("공유할 화면 선택"));
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);
    expect(mockSharedCommand).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId: projector.id });

    act(() => mockRuntime.store.apply({ type: "ROOM_SNAPSHOT", selfId: "1", serverTime: 1000, participants: [],
      screenShares: [{ assetId: projector.id, shareId: "my-share", presenterMemberId: "1", status: "LIVE" }] }));
    fireEvent.click(screen.getByRole("button", { name: /메뉴 펼치기/ }));
    click("화면 공유 종료");
    expect(mockSharedCommand).not.toHaveBeenCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "my-share" });
    click("공유 종료");
    expect(mockSharedCommand).toHaveBeenCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "my-share" });
  } finally {
    if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
    else delete navigator.mediaDevices;
  }
});

test("mobile editor view settings keep each group compact and preserve the selected camera", () => {
  const matchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
  Object.defineProperty(window, "matchMedia", { configurable: true,
    value: query => ({ matches: query === "(pointer: coarse)" }) });
  try {
    const props = options();
    props.clubhouse = { ...props.clubhouse, mode: "decorate", presentation: "immersive", hudLayout: "e" };
    render(<SpaceStudioPage {...props} />);
    const click = name => fireEvent.click(screen.getByRole("button", { name, exact: true }));
    click("시점 도구 펼치기");
    const panel = within(screen.getByRole("group", { name: "층과 카메라 설정" }));
    expect(panel.getByRole("button", { name: "전체 보기" })).toBeVisible();
    expect(panel.queryByLabelText("광각 시야")).toBeNull();
    click("위에서 보기");
    expect(sceneProps.view).toBe("top");
    click("조절");
    expect(panel.queryByRole("button", { name: "전체 보기" })).toBeNull();
    fireEvent.change(panel.getByRole("slider", { name: "광각 시야" }), { target: { value: "25" } });
    expect(sceneProps.studioWideAngle).toBe(25);
    click("확대");
    expect(sceneProps.zoom).toBeGreaterThan(DEFAULT_ROOM_ZOOM);
    click("표시");
    expect(panel.queryByLabelText("광각 시야")).toBeNull();
    expect(panel.getByRole("button", { name: "UI 접기" })).toBeVisible();
    expect(panel.getByRole("button", { name: "건물 외관" })).toBeVisible();
    click("보기 설정 닫기");
    expect(screen.queryByRole("group", { name: "층과 카메라 설정" })).toBeNull();
    click("시점 도구 펼치기");
    expect(panel.getByRole("button", { name: "위에서 보기", pressed: true })).toBeVisible();
    expect(sceneProps.studioWideAngle).toBe(25);
    expect(props.onSave).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(window, "matchMedia", matchMedia);
  }
});
