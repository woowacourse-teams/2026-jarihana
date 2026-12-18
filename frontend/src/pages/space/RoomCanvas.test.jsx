import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RoomCanvas } from "./RoomCanvas";
import { createRoomScene, createFurnitureThumbnails } from "./roomScene";
import { createInitialRoom } from "./roomState";

jest.mock("./roomScene", () => ({ createRoomScene: jest.fn(), createFurnitureThumbnails: jest.fn() }));

jest.mock("./YoutubeWatchDialog.jsx", () => ({ YoutubeStageWatch: () => null }));

function props() { return { room: createInitialRoom(), selectedId: "sofa", view: "perspective", zoom: 1,
  onSelect: jest.fn(), onMove: jest.fn(), onInvalid: jest.fn(), onThumbnails: jest.fn() }; }

beforeEach(() => { jest.resetAllMocks(); createFurnitureThumbnails.mockReturnValue({}); });

test("only the third-person scene needs the local webcam texture", async () => {
  const scene = { update: jest.fn(), dispose: jest.fn(), setNearbyVideos: jest.fn() };
  createRoomScene.mockReturnValue(scene);
  const realtime = { store: { getState: () => ({ selfId: "1" }) } };
  const videos = ["1", "2"].map(memberId => ({ memberId, video: document.createElement("video") }));
  const canvas = view => <RoomCanvas {...props()} view={view} playMode realtime={realtime} nearbyVideos={videos} />;
  const { rerender } = render(canvas("firstPerson"));
  await waitFor(() => expect(scene.setNearbyVideos).toHaveBeenLastCalledWith([videos[1]]));
  rerender(canvas("thirdPerson"));
  expect(scene.setNearbyVideos).toHaveBeenLastCalledWith(videos);
  rerender(canvas("firstPerson"));
  expect(scene.setNearbyVideos).toHaveBeenLastCalledWith([videos[1]]);
});

test("clubhouse advertises Q during mouse look and displays the resume button when unlocked", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  render(<RoomCanvas {...props()} view="firstPerson" playMode />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkPointerLock } = createRoomScene.mock.calls[0][1];

  act(() => onWalkPointerLock("locked"));
  expect(screen.getByRole("status")).toHaveTextContent("Q를 누르면 커서가 나타나요");

  act(() => onWalkPointerLock("free"));
  const resume = screen.getByRole("button", { name: "클릭해서 둘러보기" });
  expect(resume).toHaveAttribute("data-ph-capture-attribute-action", "space_walk_lock_pointer");
  fireEvent.click(resume);
  expect(runtime.command).toHaveBeenCalledWith("lockPointer");
});

test("closing help preserves button focus, but returning from the screen picker resumes looking", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const options = { ...props(), view: "firstPerson", playMode: true };
  const draw = blocked => <><button type="button">도움말</button><RoomCanvas {...options} walkInputBlocked={blocked} /></>;
  const { rerender } = render(draw(true));
  const canvas = screen.getByRole("application");
  await waitFor(() => expect(canvas).toHaveAttribute("data-canvas-status", "ready"));
  screen.getByRole("button", { name: "도움말" }).focus();
  rerender(draw(false));
  await new Promise(resolve => requestAnimationFrame(resolve));
  expect(runtime.command).not.toHaveBeenCalledWith("resumeMouseLook");

  rerender(draw(true));
  canvas.focus();
  rerender(draw(false));
  await waitFor(() => expect(runtime.command).toHaveBeenCalledWith("resumeMouseLook"));
});

test("blocking movement while typing keeps the YouTube screen registered until its own block changes", async () => {
  const runtime = { update: jest.fn(), dispose: jest.fn(), setYoutubeScreen: jest.fn(), setWalkInputBlocked: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const options = { ...props(), view: "firstPerson", playMode: true, youtube: { share: { assetId: "stage" } } };
  const { rerender } = render(<RoomCanvas {...options} />);
  await waitFor(() => expect(runtime.setYoutubeScreen).toHaveBeenCalledWith("stage", expect.any(HTMLElement),
    expect.any(Function), expect.any(Function)));
  runtime.setYoutubeScreen.mockClear();

  rerender(<RoomCanvas {...options} walkInputBlocked youtubeProjectionBlocked={false} />);
  expect(runtime.setWalkInputBlocked).toHaveBeenLastCalledWith(true);
  expect(runtime.setYoutubeScreen).not.toHaveBeenCalled();

  rerender(<RoomCanvas {...options} walkInputBlocked youtubeProjectionBlocked />);
  expect(runtime.setYoutubeScreen).toHaveBeenLastCalledWith(null);
});

test("the Christmas event keeps the mouse guide until a dialog blocks walking", async () => {
  createRoomScene.mockReturnValue({ update: jest.fn(), dispose: jest.fn() });
  const options = { ...props(), view: "firstPerson", playMode: true, christmasEvent: { configuration: {} } };
  const { rerender } = render(<RoomCanvas {...options} />);
  const canvas = screen.getByRole("application");
  await waitFor(() => expect(canvas).toHaveAttribute("data-canvas-status", "ready"));
  expect(screen.getByRole("button", { name: "클릭해서 둘러보기" })).toBeInTheDocument();

  act(() => createRoomScene.mock.calls[0][1].onWalkPointerLock("hover"));
  expect(canvas).toHaveAttribute("data-mouse-look", "active");
  expect(screen.getByRole("status")).toHaveTextContent("Q를 누르면 커서가 나타나요");
  rerender(<RoomCanvas {...options} walkInputBlocked />);
  expect(screen.queryByText(/누르면 커서가 나타나요/)).not.toBeInTheDocument();
});

test.each([["cookie", "쿠키 먹기"], ["tea", "마시기"], ["camera", "사진 찍기"]])(
  "held %s exposes an action button and blocks reuse while pending", async (held, label) => {
    const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
    createRoomScene.mockReturnValue(runtime);
    render(<RoomCanvas {...props()} view="thirdPerson" playMode realtime={{}} />);
    await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
    const interaction = { held, consumable: held !== "camera", camera: held === "camera", pending: false };
    act(() => createRoomScene.mock.calls[0][1].onWalkInteraction(interaction));
    const button = screen.getByRole("button", { name: label });
    fireEvent.click(button);
    expect(runtime.command).toHaveBeenCalledWith(held === "camera" ? "capture" : "consume");
    expect(screen.getByRole("application")).toHaveFocus();
    act(() => createRoomScene.mock.calls[0][1].onWalkInteraction({ ...interaction, pending: true }));
    expect(button).toBeDisabled();
  }
);

test("read-only permission blocks keyboard and drag editing and updates without recreating the scene", async () => {
  createRoomScene.mockReturnValue({ update: jest.fn(), dispose: jest.fn() });
  const callbacks = props();
  const { rerender } = render(<RoomCanvas {...callbacks} editable={false} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  expect(createRoomScene.mock.calls[0][1].canEdit()).toBe(false);
  fireEvent.keyDown(screen.getByRole("application"), { key: "ArrowRight" });
  expect(callbacks.onMove).not.toHaveBeenCalled();
  rerender(<RoomCanvas {...callbacks} editable />);
  expect(createRoomScene.mock.calls[0][1].canEdit()).toBe(true);
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});

test.each([
  ["projector", "빔프로젝터", { projector: true, feature: "screenShare", label: "화면 공유하기" }, null],
  ["seat", "좌석에 앉기", { aimedSeat: { slot: 0 }, label: "앉기" }, null],
  ["music", "음악 재생", { feature: "music", label: "재생목록 보기" }, null],
  ["seatScreen", "좌석 화면 공유", { id: "current-seat", label: "일어서기" }, { type: "startSeatScreenShare" }]
])("the %s callout follows the real interaction and never activates it on its own", async (kind, label, target, seatScreen) => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  const onVisitTarget = jest.fn();
  const onOpenVisitHint = jest.fn().mockReturnValue(true);
  createRoomScene.mockReturnValue(runtime);
  render(<RoomCanvas {...props()} view="thirdPerson" playMode dragLook visitHint={kind}
    realtime={{ canShareScreen: true, connection: { ready: () => true } }}
    onVisitTarget={onVisitTarget} onOpenVisitHint={onOpenVisitHint} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkInteraction, onWalkShortcut } = createRoomScene.mock.calls[0][1];
  expect(screen.queryByRole("button", { name: `${label} 안내` })).not.toBeInTheDocument();

  act(() => onWalkInteraction({ target, seatScreen }));
  expect(onVisitTarget).toHaveBeenLastCalledWith(kind);
  const hint = screen.getByRole("button", { name: `${label} 안내` });
  const action = screen.getByRole("button", { name: seatScreen ? "화면 공유하기" : target.label });
  expect(hint.parentElement).toBe(action.parentElement);
  fireEvent.click(hint);
  expect(onOpenVisitHint).toHaveBeenCalledWith(kind);
  expect(runtime.command).not.toHaveBeenCalled();

  fireEvent.click(action);
  expect(onOpenVisitHint).toHaveBeenLastCalledWith(kind);
  expect(onOpenVisitHint).toHaveBeenCalledTimes(2);
  expect(runtime.command).not.toHaveBeenCalled();

  const shortcut = seatScreen || "interact";
  expect(onWalkShortcut(shortcut, target)).toBe(true);
  expect(onOpenVisitHint).toHaveBeenLastCalledWith(kind);

  onOpenVisitHint.mockReturnValue(false);
  expect(onWalkShortcut(shortcut, target)).toBe(false);
  fireEvent.click(action);
  expect(runtime.command).toHaveBeenCalledTimes(1);

  act(() => onWalkInteraction(null));
  expect(onVisitTarget).toHaveBeenLastCalledWith(null);
  expect(hint).not.toBeInTheDocument();
});

test("the seated F control starts and stops sharing independently of standing", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  render(<RoomCanvas {...props()} view="firstPerson" playMode realtime={{ canShareScreen: true, connection: { ready: () => true } }} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const target = { id: "current-seat", action: "space_seat_stand", label: "일어서기" };
  const show = type => {
    const seatScreen = { type, assetId: "bench", seatSlot: 1 };
    act(() => createRoomScene.mock.calls[0][1].onWalkInteraction({ target, seatScreen }));
    return seatScreen;
  };
  const start = show("startSeatScreenShare");
  const startButton = screen.getByRole("button", { name: /화면 공유하기/ });
  expect(startButton).toHaveAttribute("data-ph-capture-attribute-action", "space_screen_share_start");
  expect(startButton).toHaveAttribute("aria-keyshortcuts", "F");
  fireEvent.click(startButton);
  expect(runtime.command).toHaveBeenLastCalledWith(start);
  const stop = show("stopSeatScreenShare");
  const stopButton = screen.getByRole("button", { name: /화면 공유 종료/ });
  expect(stopButton).toHaveAttribute("data-ph-capture-attribute-action", "space_screen_share_stop");
  const standButton = screen.getByRole("button", { name: /일어서기/ });
  fireEvent.keyDown(standButton, { key: "f", code: "KeyF" });
  expect(runtime.command).toHaveBeenLastCalledWith(stop);
  fireEvent.click(standButton);
  expect(runtime.command).toHaveBeenLastCalledWith("interact");
});

test.each(["a", "b", "c", "e"])("%s keeps the target action separate from sharing, poses and held items", async (layout) => {
  const scene = { update: jest.fn(), command: jest.fn(), chooseWalkInteraction: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(scene);
  render(<RoomCanvas {...props()} view="thirdPerson" playMode hudLayout={layout}
    realtime={{ canShareScreen: true, connection: { ready: () => true } }} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkInteraction } = createRoomScene.mock.calls[0][1];
  const seatScreen = { type: "startSeatScreenShare", assetId: "bench", seatSlot: 1 };
  act(() => onWalkInteraction({
    target: { id: "current-seat", label: "일어서기", action: "space_seat_stand" },
    held: "book", seatScreen, poseChoices: [{ id: "empty", label: "편히 앉기", action: "space_seat_relax" }]
  }));
  const stand = screen.getByRole("button", { name: "일어서기" });
  const prompt = stand.closest("[data-anchored]");
  expect(prompt).toHaveTextContent("일어서기");
  expect(prompt.querySelectorAll("button")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "내려놓기" })).toBeVisible();
  fireEvent.keyDown(stand, { code: "KeyF", key: "f" });
  expect(scene.command).toHaveBeenLastCalledWith(seatScreen);
  fireEvent.click(screen.getByRole("button", { name: "편히 앉기" }));
  expect(scene.chooseWalkInteraction).toHaveBeenLastCalledWith("empty", undefined);
  fireEvent.click(stand);
  expect(scene.command).toHaveBeenLastCalledWith("interact");
});

test.each([true, false])("the same action button shows the current input hint (touch %s)", async touch => {
  const previous = Object.getOwnPropertyDescriptor(window, "matchMedia");
  Object.defineProperty(window, "matchMedia", {
    configurable: true, value: query => ({ matches: touch && query === "(pointer: coarse)" })
  });
  try {
    const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
    createRoomScene.mockReturnValue(runtime);
    render(<RoomCanvas {...props()} view="thirdPerson" playMode hudLayout="e" />);
    await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
    const { onWalkInteraction } = createRoomScene.mock.calls[0][1];
    act(() => onWalkInteraction({ target: { id: "bench", label: "앉기", action: "space_seat_sit" } }));
    const button = screen.getByRole("button", { name: "앉기" });
    expect(button.querySelector(touch ? ".room-canvas__tap" : "kbd")).toHaveAttribute("aria-hidden", "true");
    expect(button.querySelector(touch ? "kbd" : ".room-canvas__tap")).toBeNull();
    fireEvent.click(button);
    expect(runtime.command).toHaveBeenCalledWith("interact");
  } finally {
    Object.defineProperty(window, "matchMedia", previous);
  }
});

test("an open fridge shows its numbered buttons with the E close prompt", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), chooseWalkInteraction: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  render(<RoomCanvas {...props()} view="firstPerson" playMode />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkInteraction } = createRoomScene.mock.calls[0][1];
  const fridge = { id: "fridge", name: "아지트 냉장고", action: "space_storage_toggle", label: "문 닫기",
    primaryChoice: { command: { action: "CLOSE", assetId: "fridge" } },
    choices: [{ id: "take-tea", label: "차 꺼내기", action: "space_item_take" }, { id: "take-cookie", label: "쿠키 꺼내기", action: "space_item_take" }] };
  act(() => onWalkInteraction({ target: fridge }));
  const close = screen.getByRole("button", { name: /문 닫기/ });
  const cookie = screen.getByRole("button", { name: /쿠키 꺼내기/ });
  expect(close).toHaveAttribute("data-ph-capture-attribute-action", "space_storage_toggle");
  expect(cookie).toHaveAttribute("aria-keyshortcuts", "2");
  expect(cookie).toHaveAttribute("data-ph-capture-attribute-action", "space_item_take");
  fireEvent.keyDown(close, { code: "Digit2", key: "2" });
  expect(runtime.chooseWalkInteraction).toHaveBeenLastCalledWith(1, "fridge");
  fireEvent.click(cookie);
  expect(runtime.chooseWalkInteraction).toHaveBeenLastCalledWith("take-cookie", "fridge");
  fireEvent.click(close);
  expect(runtime.command).toHaveBeenLastCalledWith("interact");
  act(() => onWalkInteraction({ target: { ...fridge, label: "문 열기", choices: [] } }));
  expect(screen.queryByRole("button", { name: /쿠키 꺼내기/ })).not.toBeInTheDocument();
});

test("play slots select without firing and expose the current touch action", async () => {
  const scene = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(scene);
  render(<RoomCanvas {...props()} view="firstPerson" playMode realtime={{ connection: { ready: () => true } }} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkInteraction } = createRoomScene.mock.calls[0][1];
  expect(screen.queryByRole("group", { name: "놀이 도구" })).not.toBeInTheDocument();
  expect(screen.queryByText("함께 있는 아지트")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "인사" }));
  expect(scene.command).toHaveBeenLastCalledWith("greet");
  scene.command.mockClear();

  act(() => onWalkInteraction({ playAction: "PUNCH", snowballSelected: false }));
  expect(screen.getByRole("button", { name: "맨손", pressed: true })).toHaveAttribute("aria-keyshortcuts", "1");
  const touchSnow = screen.getByRole("button", { name: "눈덩이 모드", pressed: false });
  fireEvent.pointerDown(touchSnow, { button: 0, pointerType: "touch" });
  expect(scene.command).not.toHaveBeenCalled();
  fireEvent.click(touchSnow, { detail: 1 });
  expect(scene.command.mock.calls).toEqual([["toggleSnowball"]]);
  scene.command.mockClear();
  const snow = screen.getByRole("button", { name: "눈덩이", pressed: false });
  fireEvent.click(snow);
  expect(scene.command.mock.calls).toEqual([[{ type: "selectPlayAction", value: "THROW_SNOWBALL" }]]);
  act(() => onWalkInteraction({ playAction: "THROW_SNOWBALL" }));
  expect(snow).toHaveAttribute("aria-pressed", "true");
  const use = screen.getByRole("button", { name: /눈 던지기/ });
  fireEvent.click(use);
  expect(scene.command).toHaveBeenLastCalledWith("play");
  act(() => onWalkInteraction({ playAction: "THROW_SNOWBALL", playRecovering: true }));
  expect(use).toBeDisabled();
  expect(screen.getByRole("button", { name: "맨손" })).toBeEnabled();
  act(() => onWalkInteraction({ playAction: "THROW_SNOWBALL", playRecovering: false }));
  expect(use).toBeEnabled();
  act(() => onWalkInteraction({ held: "camera", camera: true, playAction: null }));
  expect(screen.queryByRole("group", { name: "놀이 도구" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /사진 찍기/ })).toBeInTheDocument();
});

test("snowball return announces the move and shows a noninteractive screen effect", async () => {
  createRoomScene.mockReturnValue({ update: jest.fn(), command: jest.fn(), dispose: jest.fn() });
  const { container } = render(<RoomCanvas {...props()} view="firstPerson" playMode />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const { onWalkInteraction } = createRoomScene.mock.calls[0][1];
  act(() => onWalkInteraction({ feedback: "눈덩이에 맞아 아지트 입구로 돌아왔어요", feedbackKind: "snowball-return" }));
  expect(screen.getByText("눈덩이에 맞아 아지트 입구로 돌아왔어요")).toHaveAttribute("role", "status");
  expect(container.querySelector(".room-canvas__snowball-return")).toHaveAttribute("aria-hidden", "true");
  act(() => onWalkInteraction({ feedback: "" }));
  expect(container.querySelector(".room-canvas__snowball-return")).toBeNull();
});

test("late avatar data and account clearing update the walker without resetting the room", async () => {
  const runtime = { update: jest.fn(), setPlayerAppearance: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const initial = props();
  const { rerender } = render(<RoomCanvas {...initial} />);
  await waitFor(() => expect(runtime.update).toHaveBeenCalledTimes(1));

  const appearance = { version: 1, hair: "curly" };
  rerender(<RoomCanvas {...initial} avatarAppearance={appearance} />);
  expect(runtime.setPlayerAppearance).toHaveBeenLastCalledWith(appearance);
  rerender(<RoomCanvas {...initial} />);
  expect(runtime.setPlayerAppearance).toHaveBeenLastCalledWith(undefined);
  expect(runtime.update).toHaveBeenCalledTimes(1);
});

test("furniture thumbnails are generated only when the catalog requests them", async () => {
  createRoomScene.mockReturnValue({ update: jest.fn(), dispose: jest.fn() });
  const { onThumbnails, ...previewProps } = props();
  const { rerender } = render(<RoomCanvas {...previewProps} />);
  await waitFor(() => expect(screen.getByRole("application")).toHaveAttribute("data-canvas-status", "ready"));
  expect(createFurnitureThumbnails).not.toHaveBeenCalled();

  rerender(<RoomCanvas {...previewProps} onThumbnails={onThumbnails} />);
  await waitFor(() => expect(onThumbnails).toHaveBeenCalledTimes(1));
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});

test("keyboard movement and Escape are alternatives to dragging", async () => {
  createRoomScene.mockReturnValue({ update: jest.fn(), dispose: jest.fn() });
  const callbacks = props();
  render(<RoomCanvas {...callbacks} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const canvas = screen.getByRole("application");
  fireEvent.keyDown(canvas, { key: "ArrowRight" });
  const sofa = callbacks.room.items.find((item) => item.id === "sofa");
  expect(callbacks.onMove).toHaveBeenCalledWith("sofa", sofa.x + 0.25, sofa.z);
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(callbacks.onSelect).toHaveBeenCalledWith(null);
});

test("renderer is disposed when leaving the route", async () => {
  const runtime = { update: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const { unmount } = render(<RoomCanvas {...props()} />);
  await waitFor(() => expect(runtime.update).toHaveBeenCalled());
  unmount();
  expect(runtime.dispose).toHaveBeenCalledTimes(1);
});

test("a graphics initialization error can be retried", async () => {
  createRoomScene.mockImplementationOnce(() => { throw new Error("WebGL unavailable"); });
  createRoomScene.mockReturnValue({ update: jest.fn(), dispose: jest.fn() });
  render(<RoomCanvas {...props()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("3D 공간을 표시하지 못했어요.");
  fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(createRoomScene).toHaveBeenCalledTimes(2);
});

test("walking focuses the canvas and keeps movement keys separate from furniture editing", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const callbacks = { ...props(), view: "thirdPerson", onExitWalk: jest.fn(), onWalkPosition: jest.fn() };
  const { rerender } = render(<RoomCanvas {...callbacks} />);
  const canvas = screen.getByRole("application");
  await waitFor(() => expect(canvas).toHaveFocus());
  fireEvent.keyDown(canvas, { key: "ArrowRight" });
  fireEvent.keyDown(canvas, { key: "w" });
  expect(callbacks.onMove).not.toHaveBeenCalled();
  expect(callbacks.onSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "시선 조작 시작" }));
  expect(runtime.command).toHaveBeenCalledWith("lockPointer");
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(callbacks.onExitWalk).not.toHaveBeenCalled();
  const position = { x: 5, z: 2, zone: "휴게실" };
  createRoomScene.mock.calls[0][1].onWalkPosition(position);
  expect(callbacks.onWalkPosition).toHaveBeenCalledWith(position);
  rerender(<RoomCanvas {...callbacks} view="firstPerson" />);
  expect(runtime.update).toHaveBeenLastCalledWith(callbacks.room, "sofa", "firstPerson", 1, "all", 0);
  expect(canvas).toHaveFocus();
  rerender(<RoomCanvas {...callbacks} view="exterior" />);
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(callbacks.onExitWalk).toHaveBeenCalledTimes(1);
});

test("floor changes reach the existing runtime independently of the camera mode", async () => {
  const runtime = { update: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const callbacks = { ...props(), room: createInitialRoom("climbing") };
  const { rerender } = render(<RoomCanvas {...callbacks} floorView="ground" />);
  await waitFor(() => expect(runtime.update).toHaveBeenLastCalledWith(callbacks.room, "sofa", "perspective", 1, "ground", 0));
  rerender(<RoomCanvas {...callbacks} floorView="mezzanine" />);
  expect(runtime.update).toHaveBeenLastCalledWith(callbacks.room, "sofa", "perspective", 1, "mezzanine", 0);
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});

test("screen commands reach the runtime once per id and cannot move while editing", async () => {
  const runtime = { update: jest.fn(), command: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const callbacks = { ...props(), view: "thirdPerson" };
  const { rerender } = render(<RoomCanvas {...callbacks} walkCommand={{ id: 1, action: "forward" }} />);
  await waitFor(() => expect(runtime.command).toHaveBeenCalledWith("forward"));
  rerender(<RoomCanvas {...callbacks} walkCommand={{ id: 1, action: "forward" }} />);
  expect(runtime.command).toHaveBeenCalledTimes(1);
  rerender(<RoomCanvas {...callbacks} walkCommand={{ id: 2, action: "turnLeft" }} />);
  expect(runtime.command).toHaveBeenLastCalledWith("turnLeft");
  rerender(<RoomCanvas {...callbacks} view="perspective" walkCommand={{ id: 3, action: "forward" }} />);
  expect(runtime.command).toHaveBeenCalledTimes(2);
});


test("wheel zoom and repeated reset reach the existing scene with the latest callbacks", async () => {
  const runtime = { update: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const onZoomChange = jest.fn();
  const nextZoom = jest.fn();
  const callbacks = props();
  const { rerender } = render(<RoomCanvas {...callbacks} zoom={0.7} onZoomChange={onZoomChange} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  createRoomScene.mock.calls[0][1].onZoomChange(0.4);
  expect(onZoomChange).toHaveBeenCalledWith(0.4);
  rerender(<RoomCanvas {...callbacks} zoom={0.7} cameraReset={2} onZoomChange={nextZoom} />);
  expect(runtime.update).toHaveBeenLastCalledWith(callbacks.room, "sofa", "perspective", 0.7, "all", 2);
  createRoomScene.mock.calls[0][1].onZoomChange(2.4);
  expect(nextZoom).toHaveBeenCalledWith(2.4);
  expect(onZoomChange).toHaveBeenCalledTimes(1);
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});

test("a static web hero leaves document keys alone and becomes interactive without a new scene", async () => {
  const runtime = { update: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const callbacks = props();
  const { rerender } = render(<RoomCanvas {...callbacks} view="front" interactive={false} />);
  await waitFor(() => expect(createRoomScene).toHaveBeenCalledTimes(1));
  const preview = screen.getByRole("img", { name: /아지트 미리보기/ });
  expect(preview).not.toHaveAttribute("tabindex");
  fireEvent.keyDown(preview, { key: "ArrowRight" });
  fireEvent.keyDown(preview, { key: "Escape" });
  expect(callbacks.onSelect).not.toHaveBeenCalled();
  expect(callbacks.onMove).not.toHaveBeenCalled();
  expect(createRoomScene.mock.calls[0][1].canInteract()).toBe(false);
  rerender(<RoomCanvas {...callbacks} interactive />);
  expect(screen.getByRole("application")).toBe(preview);
  expect(createRoomScene.mock.calls[0][1].canInteract()).toBe(true);
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});

test("activity authorization reaches the runtime before its first room update and clears without remounting", async () => {
  const runtime = { update: jest.fn(), setActivityExhibit: jest.fn(), dispose: jest.fn() };
  createRoomScene.mockReturnValue(runtime);
  const callbacks = props();
  const loading = { status: "loading", records: [] };
  const { rerender } = render(<RoomCanvas {...callbacks} activityExhibit={loading} />);
  await waitFor(() => expect(runtime.update).toHaveBeenCalled());
  expect(runtime.setActivityExhibit).toHaveBeenCalledWith(loading);
  expect(runtime.setActivityExhibit.mock.invocationCallOrder[0]).toBeLessThan(runtime.update.mock.invocationCallOrder[0]);
  const denied = { status: "denied", records: [] };
  rerender(<RoomCanvas {...callbacks} activityExhibit={denied} />);
  expect(runtime.setActivityExhibit).toHaveBeenLastCalledWith(denied);
  expect(createRoomScene).toHaveBeenCalledTimes(1);
});
