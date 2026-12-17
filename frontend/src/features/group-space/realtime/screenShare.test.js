import { createScreenShare } from "./screenShare.js";
import { createRoomStore } from "./roomStore.js";
import { parseRoomMessage, RoomConnectionError } from "./protocol.js";

const credentials = { shareId: "first", livekitUrl: "ws://localhost:7880", token: "private", audioEnabled: true };
const share = { assetId: "projector", shareId: "first", presenterMemberId: "1", status: "LIVE" };
const originalStream = global.MediaStream;
const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const originalCaptureController = Object.getOwnPropertyDescriptor(window, "CaptureController");
const originalFeaturePolicy = Object.getOwnPropertyDescriptor(document, "featurePolicy");

function snapshot(screenShare) {
  return parseRoomMessage(JSON.stringify({ type: "ROOM_SNAPSHOT", protocolVersion: 1, roomId: "42",
    roomEpoch: "epoch", connectionGeneration: "generation", layoutRevision: 1, controlSeq: 1, frameSeq: 1,
    serverTime: 1000, selfId: "1", participants: [], items: [], assets: {}, ...(Array.isArray(screenShare) ? { screenShares: screenShare } : { screenShare }) }));
}
function setup(initialShare = null) {
  const store = createRoomStore();
  store.apply(snapshot(initialShare));
  const command = jest.fn(async ({ shareId = "first" }) => ({ data: { ...credentials, shareId } }));
  const ready = jest.fn(() => true);
  function makeRoom() {
    const handlers = {};
    return { handlers, connect: jest.fn(), disconnect: jest.fn().mockResolvedValue(), on: (event, listener) => { handlers[event] = listener; },
      localParticipant: { publishTrack: jest.fn() } };
  }
  const room = makeRoom();
  const rooms = [];
  const sdk = { Room: jest.fn(() => {
    const next = rooms.length ? makeRoom() : room;
    rooms.push(next);
    return next;
  }), Track: { Source: { ScreenShare: "screen_share", ScreenShareAudio: "screen_share_audio" } },
    RoomEvent: { Disconnected: "disconnected", TrackSubscribed: "subscribed", TrackUnsubscribed: "unsubscribed" } };
  const loadSdk = jest.fn().mockResolvedValue(sdk);
  const controller = createScreenShare({ connection: { command, ready }, store }, loadSdk);
  const dispose = controller.observe();
  const track = Object.assign(new EventTarget(), { stop: jest.fn() });
  const stream = new MediaStream([track]);
  navigator.mediaDevices.getDisplayMedia.mockResolvedValue(stream);
  return { controller, store, dispose, command, ready, room, rooms, handlers: room.handlers, track, loadSdk };
}

beforeEach(() => {
  global.MediaStream = class {
    constructor(tracks) { this.tracks = tracks; }
    getTracks() { return this.tracks; }
    getVideoTracks() { return this.tracks.filter(track => track.kind !== "audio"); }
    getAudioTracks() { return this.tracks.filter(track => track.kind === "audio"); }
  };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia: jest.fn() } });
  jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => {
  jest.restoreAllMocks();
  if (originalStream) global.MediaStream = originalStream;
  else delete global.MediaStream;
  if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
  else delete navigator.mediaDevices;
  if (originalCaptureController) Object.defineProperty(window, "CaptureController", originalCaptureController);
  else delete window.CaptureController;
  if (originalFeaturePolicy) Object.defineProperty(document, "featurePolicy", originalFeaturePolicy);
  else delete document.featurePolicy;
});

test("starting opens the picker immediately and browser stop releases the presentation", async () => {
  const { controller, command, room, track } = setup();
  const published = controller.start("projector");
  expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: true });
  expect(command).not.toHaveBeenCalled();
  await published;
  expect(command).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId: "projector" });
  expect(room.connect).toHaveBeenCalledWith(credentials.livekitUrl, credentials.token);
  expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(track, { source: "screen_share" });
  const { projection } = controller.getState().local;
  expect(projection.assetId).toBe("projector");
  expect(projection.video.srcObject.getTracks()).toEqual([track]);
  track.dispatchEvent(new Event("ended"));
  expect(controller.getState().local).toBeNull();
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(projection.video.srcObject).toBeNull();
  expect(room.disconnect).toHaveBeenCalledTimes(1);
});

test.each([undefined, 0])("a timed out start releases only its recovered reservation once (seat %s)", async seatSlot => {
  const { controller, store, command, track, ready } = setup();
  const assetId = seatSlot === undefined ? "projector" : "sofa";
  if (seatSlot !== undefined) sit(store, { assetId, slot: seatSlot });
  command.mockImplementationOnce(async () => {
    ready.mockReturnValue(false);
    store.setStatus("syncing");
    throw new RoomConnectionError("TIMEOUT", "timeout");
  });
  await controller.start(assetId, { seatSlot });
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(command).toHaveBeenCalledTimes(1);
  ready.mockReturnValue(true);
  const recovered = snapshot({ ...share, assetId, seatSlot, status: "PREPARING" });
  store.apply(recovered);
  store.apply(recovered);
  expect(command).toHaveBeenCalledTimes(2);
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
});

test.each(["other", "live", "seat", "existing", "rejoined", "absent"])("a timed out start leaves unrelated reservations alone (%s)", async reason => {
  const pending = { ...share, status: "PREPARING" };
  const { controller, store, command, ready } = setup(reason === "existing" ? pending : null);
  command.mockImplementationOnce(async () => {
    ready.mockReturnValue(false);
    store.setStatus("syncing");
    throw new RoomConnectionError("TIMEOUT", "timeout");
  });
  await controller.start("projector");
  ready.mockReturnValue(true);
  const recovery = snapshot(reason === "absent" ? null : { ...pending,
    presenterMemberId: reason === "other" ? "2" : "1", status: reason === "live" ? "LIVE" : "PREPARING",
    seatSlot: reason === "seat" ? 0 : undefined });
  if (reason === "rejoined") recovery.connectionGeneration = "new";
  store.apply(recovery);
  store.apply(snapshot(pending));
  expect(command).toHaveBeenCalledTimes(1);
});

test("starting tells the browser to keep focus before opening the picker", async () => {
  const setFocusBehavior = jest.fn();
  class CaptureController {
    setFocusBehavior(behavior) { setFocusBehavior(behavior); }
  }
  Object.defineProperty(window, "CaptureController", { configurable: true, value: CaptureController });
  const { controller } = setup();
  const picker = navigator.mediaDevices.getDisplayMedia;

  const starting = controller.start("projector");
  expect(picker).toHaveBeenCalledWith({ video: true, audio: true, controller: expect.any(CaptureController) });
  expect(setFocusBehavior).toHaveBeenCalledWith("no-focus-change");
  expect(setFocusBehavior.mock.invocationCallOrder[0]).toBeLessThan(picker.mock.invocationCallOrder[0]);
  await starting;
});

test("optional settings cap video and publish display audio as its own source", async () => {
  const { controller, room, track } = setup();
  const audio = { kind: "audio", stop: jest.fn() };
  navigator.mediaDevices.getDisplayMedia.mockResolvedValue(new MediaStream([track, audio]));
  await controller.start("projector", { height: 1080, frameRate: 60, audio: true });
  expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({
    video: { height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 60, max: 60 } }, audio: true
  });
  expect(room.localParticipant.publishTrack).toHaveBeenNthCalledWith(1, audio, { source: "screen_share_audio" });
  expect(room.localParticipant.publishTrack).toHaveBeenNthCalledWith(2, track, {
    source: "screen_share", screenShareEncoding: { maxFramerate: 60, maxBitrate: 6_000_000 }
  });
  controller.stop();
  expect(audio.stop).toHaveBeenCalledTimes(1);
});

test("a failed audio publication leaves the captured video live", async () => {
  const { controller, room, track } = setup();
  const audio = { kind: "audio", stop: jest.fn() };
  navigator.mediaDevices.getDisplayMedia.mockResolvedValue(new MediaStream([track, audio]));
  room.localParticipant.publishTrack.mockRejectedValueOnce(new Error("audio unavailable"));
  await controller.start("projector");
  expect(audio.stop).toHaveBeenCalledTimes(1);
  expect(room.localParticipant.publishTrack).toHaveBeenLastCalledWith(track, { source: "screen_share" });
  expect(controller.getState()).toMatchObject({ local: { phase: "presenting" }, error: expect.stringContaining("영상만") });
});

test("a YouTube share is parsed and never opens a LiveKit viewer session", () => {
  const { command, loadSdk, store } = setup({ ...share, presenterMemberId: "2",
    youtube: { videoId: "dQw4w9WgXcQ", playing: true, positionSeconds: 4, anchorTime: 1000 } });
  expect(store.getState().screenShares[0].youtube).toMatchObject({ positionSeconds: 4, playing: true });
  expect(command).not.toHaveBeenCalled();
  expect(loadSdk).not.toHaveBeenCalled();
});

test("cancelling the screen picker returns to idle silently and can retry from the same seat", async () => {
  const { controller, command, store } = setup();
  sit(store, { assetId: "sofa", slot: 0 });
  navigator.mediaDevices.getDisplayMedia.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
  await controller.start("sofa", { seatSlot: 0 });
  expect(controller.getState()).toMatchObject({ local: null, sessions: {}, error: null });
  expect(command).not.toHaveBeenCalled();
  await controller.start("sofa", { seatSlot: 0 });
  expect(command).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId: "sofa", seatSlot: 0 });
  expect(controller.getState().local.phase).toBe("presenting");
});

test("a known display capture policy block explains why sharing cannot start", async () => {
  Object.defineProperty(document, "featurePolicy", { configurable: true, value: {
    features: () => ["display-capture"], allowsFeature: () => false
  } });
  const { controller, command } = setup();
  navigator.mediaDevices.getDisplayMedia.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
  await controller.start("projector");
  expect(controller.getState()).toMatchObject({ local: null, error: expect.stringContaining("차단") });
  expect(command).not.toHaveBeenCalled();
});

test("a browser capture failure after selecting a screen reports how to check permissions", async () => {
  const { controller, command } = setup();
  navigator.mediaDevices.getDisplayMedia.mockRejectedValueOnce(new DOMException("Capture failed", "NotReadableError"));
  await controller.start("projector");
  expect(controller.getState()).toMatchObject({ local: null, error: expect.stringContaining("화면 기록 권한") });
  expect(command).not.toHaveBeenCalled();
});

test("a publish rejection surfaces an error and releases the presentation", async () => {
  const { controller, command, room, track } = setup();
  room.localParticipant.publishTrack.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
  await controller.start("projector");
  expect(controller.getState()).toMatchObject({ local: null, error: expect.stringContaining("다시 시도") });
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(track.stop).toHaveBeenCalledTimes(1);
});

test("a transient chunk failure retries without a second picker or seat reservation", async () => {
  const { controller, command, store, loadSdk } = setup();
  sit(store, { assetId: "sofa", slot: 0 });
  loadSdk.mockRejectedValueOnce(Object.assign(new Error(), { name: "ChunkLoadError" }));
  await controller.start("sofa", { seatSlot: 0 });
  expect(loadSdk).toHaveBeenCalledTimes(2);
  expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledTimes(1);
  expect(command).toHaveBeenCalledTimes(1);
  expect(controller.getState().local.phase).toBe("presenting");
});

test("a missing share module releases the seat and suggests refreshing", async () => {
  const { controller, command, store, track, loadSdk } = setup();
  sit(store, { assetId: "sofa", slot: 0 });
  loadSdk.mockRejectedValue(Object.assign(new Error(), { name: "ChunkLoadError" }));
  await controller.start("sofa", { seatSlot: 0 });
  expect(loadSdk).toHaveBeenCalledTimes(2);
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(controller.getState()).toMatchObject({ local: null, error: expect.stringContaining("새로고침") });
});

test("a missing token releases the reservation and identifies the failed step", async () => {
  const { controller, command, loadSdk } = setup();
  command.mockResolvedValueOnce({ data: { shareId: "first" } });
  await controller.start("projector");
  expect(loadSdk).not.toHaveBeenCalled();
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(controller.getState().error).toContain("접속 정보");
});

test("a failed media connection reports a connection error even when Disconnected fires first", async () => {
  const { controller, room, command } = setup();
  room.connect.mockImplementationOnce(async () => {
    room.handlers.disconnected();
    throw Object.assign(new Error("internal details"), { code: 1 });
  });
  await controller.start("projector");
  expect(controller.getState().error).toContain("서버에 연결하지 못했어요");
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(command).toHaveBeenCalledTimes(2);
});

test("room permissions retain the actionable server message", async () => {
  const { controller, command } = setup();
  command.mockRejectedValueOnce(new RoomConnectionError("SCREEN_SHARE_FORBIDDEN"));
  await controller.start("projector");
  expect(controller.getState().error).toContain("공유를 사용할 권한이 없어요");
});

test("a reservation returned after stopping is released", async () => {
  const { controller, command, room, track } = setup();
  let approve;
  command.mockImplementationOnce(() => new Promise(resolve => { approve = resolve; }));
  const starting = controller.start("projector");
  await Promise.resolve();
  controller.stop();
  approve({ data: credentials });
  await starting;
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(room.connect).not.toHaveBeenCalled();
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
});

function sit(store, seat) {
  const state = snapshot(null);
  store.apply({ ...state, participants: [{ memberId: state.selfId, seat }] });
}

test("only the current seat opens the picker; the reservation identifies its slot even when it is zero", async () => {
  const { controller, store, command, room, track } = setup();
  sit(store, { assetId: "sofa", slot: 0 });
  await controller.start("sofa", { seatSlot: 1 });
  expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
  await controller.start("sofa", { seatSlot: 0 });
  expect(command).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId: "sofa", seatSlot: 0 });
  expect(controller.getState().local.projection.shareId).toBe("first");
  sit(store, null);
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  expect(command).toHaveBeenCalledTimes(1);
  expect(controller.getState().local).toBeNull();
});

test("changing seats while the picker is open discards the selected track", async () => {
  const { controller, store, command, track } = setup();
  let choose;
  navigator.mediaDevices.getDisplayMedia.mockImplementation(() => new Promise(resolve => { choose = resolve; }));
  sit(store, { assetId: "sofa", slot: 1 });
  const selecting = controller.start("sofa", { seatSlot: 1 });
  sit(store, { assetId: "sofa", slot: 0 });
  choose(new MediaStream([track]));
  await selecting;
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(command).not.toHaveBeenCalled();
});

test("a captured track returned after leaving is stopped without reserving the presentation", async () => {
  const { controller, command, room, track, dispose } = setup();
  let approve;
  navigator.mediaDevices.getDisplayMedia.mockImplementationOnce(() => new Promise(resolve => { approve = resolve; }));
  const starting = controller.start("projector");
  dispose();
  approve(new MediaStream([track]));
  await starting;
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(command).not.toHaveBeenCalled();
  expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
});

test("a viewer accepts only screen video and closes locally when the share ends", async () => {
  const { controller, command, handlers, store, room, track } = setup();
  const live = { ...share, presenterMemberId: "2" };
  store.apply(snapshot({ ...live, status: "PREPARING" }));
  expect(command).not.toHaveBeenCalled();
  const connected = new Promise(resolve => room.connect.mockImplementationOnce(resolve));
  store.apply(snapshot(live));
  store.apply(snapshot(live));
  await connected;
  const video = { kind: "video", mediaStreamTrack: track };
  handlers.subscribed(video, { source: "camera" });
  expect(controller.getState().sessions.first.projection).toBeNull();
  handlers.subscribed(video, { source: "screen_share" });
  expect(controller.getState().sessions.first.phase).toBe("watching");
  store.apply(snapshot(null));
  expect(controller.getState().sessions).toEqual({});
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  handlers.unsubscribed(video, { source: "screen_share" });
  expect(controller.getState().sessions).toEqual({});
  expect(command.mock.calls).toEqual([[{ action: "WATCH_SCREEN_SHARE", shareId: "first" }]]);
});

test("late viewers join an existing presentation and stopping locally lasts until the next presentation", async () => {
  const live = { ...share, presenterMemberId: "2" };
  const { controller, store, command } = setup(live);
  expect(command).toHaveBeenCalledTimes(1);
  controller.stop("first");
  store.refresh();
  expect(command).toHaveBeenCalledTimes(1);
  store.apply(snapshot({ ...live, shareId: "second" }));
  expect(command.mock.calls).toEqual([
    [{ action: "WATCH_SCREEN_SHARE", shareId: "first" }],
    [{ action: "WATCH_SCREEN_SHARE", shareId: "second" }]
  ]);
  expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
});

test("automatic viewing waits for the local layout, resumes on reconnect, and skips the presenter's own share", () => {
  const live = { ...share, presenterMemberId: "2" };
  const { command, ready, store } = setup(share);
  expect(command).not.toHaveBeenCalled();
  ready.mockReturnValue(false);
  store.apply(snapshot(live));
  expect(command).not.toHaveBeenCalled();
  ready.mockReturnValue(true);
  store.refresh();
  expect(command).toHaveBeenCalledTimes(1);
  store.setStatus("syncing");
  store.apply(snapshot(live));
  expect(command).toHaveBeenCalledTimes(1);
  store.setStatus("reconnecting");
  store.apply(snapshot(live));
  expect(command).toHaveBeenCalledTimes(2);
});

test("a media connection completing after cancellation is disconnected again", async () => {
  const { controller, room, store } = setup();
  let finish;
  let started;
  const connecting = new Promise(resolve => { started = resolve; });
  room.connect.mockImplementation(() => { started(); return new Promise(resolve => { finish = resolve; }); });
  store.apply(snapshot(share));
  const result = controller.join("projector", "first");
  await connecting;
  controller.stop("first");
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  finish();
  await result;
  expect(room.disconnect).toHaveBeenCalledTimes(2);
  expect(controller.getState().sessions.first).toMatchObject({ phase: "idle", projection: null });
});

const otherLaptop = { ...share, shareId: "other", assetId: "sofa", seatSlot: 0, presenterMemberId: "2" };
const myLaptop = { ...share, assetId: "sofa", seatSlot: 1 };
function setSeats(store, shares, seat = { assetId: "sofa", slot: 1 }) {
  const state = snapshot(shares);
  store.apply({ ...state, participants: [{ memberId: state.selfId, seat }] });
}
function showRemote(room, track = new EventTarget()) {
  room.handlers.subscribed({ kind: "video", mediaStreamTrack: track }, { source: "screen_share" });
  return track;
}

test("two seats on one sofa keep their local and remote video while either presenter starts and stops", async () => {
  const { store, command, controller, rooms, room, track } = setup();
  const watching = new Promise(resolve => room.connect.mockImplementationOnce(resolve));
  setSeats(store, [otherLaptop]);
  await watching;
  const otherTrack = showRemote(room);
  const otherVideo = controller.getState().sessions.other.projection.video;

  await controller.start("sofa", { seatSlot: 1 });
  setSeats(store, [myLaptop, otherLaptop]);
  const { local, sessions } = controller.getState();
  expect(local).toMatchObject({ seatSlot: 1, phase: "presenting" });
  expect(sessions.first.projection.video.srcObject.getTracks()).toEqual([track]);
  expect(sessions.other.projection.video.srcObject.getTracks()).toEqual([otherTrack]);
  expect(command.mock.calls).toEqual([
    [{ action: "WATCH_SCREEN_SHARE", shareId: "other" }],
    [{ action: "START_SCREEN_SHARE", assetId: "sofa", seatSlot: 1 }]
  ]);
  expect(rooms).toHaveLength(2);

  controller.stop("other");
  expect(controller.getState().sessions.other.phase).toBe("idle");
  expect(otherVideo.srcObject).toBeNull();
  expect(track.stop).not.toHaveBeenCalled();
  expect(controller.getState().local.phase).toBe("presenting");

  await controller.join("sofa", "other");
  const retry = rooms[2];
  showRemote(retry);
  controller.stop();
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(retry.disconnect).not.toHaveBeenCalled();
  setSeats(store, [otherLaptop], null);
  expect(controller.getState().sessions.other.phase).toBe("watching");
  expect(controller.getState().local).toBeNull();
});

test("remote shares join during local publication and late events cannot stop another room", async () => {
  const { store, command, controller, rooms, track } = setup();
  setSeats(store, []);
  await controller.start("sofa", { seatSlot: 1 });
  const another = { ...otherLaptop, shareId: "third", assetId: "desk", presenterMemberId: "3" };
  setSeats(store, [myLaptop, otherLaptop, another]);
  await new Promise(resolve => setTimeout(resolve, 0));
  const [, other, third] = rooms;
  const otherTrack = showRemote(other);
  const thirdTrack = showRemote(third);
  expect(command).toHaveBeenCalledTimes(3);
  setSeats(store, [myLaptop, another]);
  other.handlers.unsubscribed({ mediaStreamTrack: otherTrack }, { source: "screen_share" });
  other.handlers.disconnected();
  expect(track.stop).not.toHaveBeenCalled();
  expect(controller.getState().sessions.other).toBeUndefined();
  expect(controller.getState().sessions.third.projection.video.srcObject.getTracks()).toEqual([thirdTrack]);
  setSeats(store, [another], null);
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(controller.getState().sessions.third.phase).toBe("watching");
  expect(command).toHaveBeenCalledTimes(3);
});

test("cancelling a new capture leaves the remote video playing", async () => {
  const { store, controller, room, command } = setup();
  const watching = new Promise(resolve => room.connect.mockImplementationOnce(resolve));
  setSeats(store, [otherLaptop]);
  await watching;
  const otherTrack = showRemote(room);
  navigator.mediaDevices.getDisplayMedia.mockRejectedValue(new DOMException("cancelled", "NotAllowedError"));
  await controller.start("sofa", { seatSlot: 1 });
  expect(controller.getState().local).toBeNull();
  expect(controller.getState().error).toBeNull();
  expect(controller.getState().sessions.other.projection.video.srcObject.getTracks()).toEqual([otherTrack]);
  expect(command).toHaveBeenCalledTimes(1);
});

test("failed remote subscriptions can retry individually while local capture stays live", async () => {
  const { store, controller, command, rooms } = setup();
  setSeats(store, []);
  await controller.start("sofa", { seatSlot: 1, audio: false });
  command.mockRejectedValueOnce(new Error("connection lost"));
  setSeats(store, [myLaptop, otherLaptop]);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(controller.getState().sessions.other).toMatchObject({ phase: "idle", error: expect.any(String) });
  expect(controller.getState().error).toBeNull();
  expect(controller.getState().local.phase).toBe("presenting");
  await controller.join("sofa", "other");
  showRemote(rooms[1]);
  expect(controller.getState().sessions.other).toMatchObject({ phase: "watching", error: null });
  expect(controller.getState().local.phase).toBe("presenting");
});

test("audio playback and its blocked prompt belong to the matching subscription", async () => {
  const { store, controller, rooms } = setup();
  setSeats(store, [otherLaptop, { ...otherLaptop, shareId: "third", presenterMemberId: "3" }]);
  await new Promise(resolve => setTimeout(resolve, 0));
  const blocked = new DOMException("autoplay denied", "NotAllowedError");
  HTMLMediaElement.prototype.play.mockRejectedValueOnce(blocked).mockRejectedValueOnce(blocked);
  for (const room of rooms) room.handlers.subscribed({ kind: "audio", mediaStreamTrack: { kind: "audio" } }, { source: "screen_share_audio" });
  await Promise.resolve();
  expect(controller.getState().sessions.other.audioBlocked).toBe(true);
  expect(controller.getState().sessions.third.audioBlocked).toBe(true);
  await controller.playAudio("other");
  expect(controller.getState().sessions.other.audioBlocked).toBe(false);
  expect(controller.getState().audioBlocked).toBe(true);
  controller.stop("third");
  expect(controller.getState().audioBlocked).toBe(false);
});

test("a late joiner connects to every live share without exhausting room command slots", async () => {
  const { store, controller, command, rooms } = setup();
  const shares = Array.from({ length: 20 }, (_, i) => ({
    ...otherLaptop, assetId: "seat-" + i, shareId: "share-" + i, presenterMemberId: "other-" + i
  }));
  setSeats(store, shares);
  expect(command.mock.calls.length).toBeLessThan(16);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(command).toHaveBeenCalledTimes(shares.length);
  expect(rooms).toHaveLength(shares.length);
  expect(Object.keys(controller.getState().sessions)).toHaveLength(shares.length);
});

test("a store refresh between a grant and its broadcast preserves the local capture", async () => {
  const { store, controller, command, track } = setup();
  setSeats(store, []);
  command.mockResolvedValueOnce({ data: credentials, controlSeq: 3 });
  await controller.start("sofa", { seatSlot: 1 });
  store.refresh();
  expect(controller.getState().local.phase).toBe("presenting");
  setSeats(store, [myLaptop, otherLaptop]);
  setSeats(store, [otherLaptop]);
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(controller.getState().local).toBeNull();
  expect(controller.getState().sessions.other).toBeDefined();
});
