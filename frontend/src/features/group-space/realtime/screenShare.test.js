import { createScreenShare } from "./screenShare.js";
import { createRoomStore } from "./roomStore.js";
import { parseRoomMessage } from "./protocol.js";

const credentials = { shareId: "first", livekitUrl: "ws://localhost:7880", token: "private" };
const share = { assetId: "projector", shareId: "first", presenterMemberId: "1", status: "LIVE" };
const originalStream = global.MediaStream;
const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

function snapshot(screenShare) {
  return parseRoomMessage(JSON.stringify({ type: "ROOM_SNAPSHOT", protocolVersion: 1, roomId: "42",
    roomEpoch: "epoch", connectionGeneration: "generation", layoutRevision: 1, controlSeq: 1, frameSeq: 1,
    serverTime: 1000, selfId: "1", participants: [], items: [], assets: {}, screenShare }));
}
function setup(initialShare = null) {
  const store = createRoomStore();
  store.apply(snapshot(initialShare));
  const command = jest.fn().mockResolvedValue({ data: credentials });
  const ready = jest.fn(() => true);
  const handlers = {};
  const room = { connect: jest.fn(), disconnect: jest.fn().mockResolvedValue(), on: (event, listener) => { handlers[event] = listener; },
    localParticipant: { publishTrack: jest.fn() } };
  const sdk = { Room: jest.fn(() => room), Track: { Source: { ScreenShare: "screen_share", ScreenShareAudio: "screen_share_audio" } },
    RoomEvent: { Disconnected: "disconnected", TrackSubscribed: "subscribed", TrackUnsubscribed: "unsubscribed" } };
  const controller = createScreenShare({ connection: { command, ready }, store }, async () => sdk);
  const dispose = controller.observe();
  const track = Object.assign(new EventTarget(), { stop: jest.fn() });
  const stream = new MediaStream([track]);
  navigator.mediaDevices.getDisplayMedia.mockResolvedValue(stream);
  return { controller, store, dispose, command, ready, room, handlers, track };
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
});

test("starting opens the picker immediately and browser stop releases the presentation", async () => {
  const { controller, command, room, track } = setup();
  const published = controller.start("projector");
  expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: false });
  expect(command).not.toHaveBeenCalled();
  await published;
  expect(command).toHaveBeenCalledWith({ action: "START_SCREEN_SHARE", assetId: "projector" });
  expect(room.connect).toHaveBeenCalledWith(credentials.livekitUrl, credentials.token);
  expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(track, { source: "screen_share" });
  const { projection } = controller.getState();
  expect(projection.assetId).toBe("projector");
  expect(projection.video.srcObject.getTracks()).toEqual([track]);
  track.dispatchEvent(new Event("ended"));
  expect(controller.getState().phase).toBe("idle");
  expect(command).toHaveBeenLastCalledWith({ action: "STOP_SCREEN_SHARE", shareId: "first" });
  expect(projection.video.srcObject).toBeNull();
  expect(room.disconnect).toHaveBeenCalledTimes(1);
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

test("cancelling the screen picker does not reserve the presentation", async () => {
  const { controller, command } = setup();
  navigator.mediaDevices.getDisplayMedia.mockRejectedValue(new DOMException("cancelled", "NotAllowedError"));
  await controller.start("projector");
  expect(controller.getState()).toMatchObject({ projection: null, phase: "idle", error: expect.stringContaining("취소") });
  expect(command).not.toHaveBeenCalled();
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
  expect(controller.getState().projection).toBeNull();
  handlers.subscribed(video, { source: "screen_share" });
  expect(controller.getState().phase).toBe("watching");
  store.apply(snapshot(null));
  expect(controller.getState().projection).toBeNull();
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  handlers.unsubscribed(video, { source: "screen_share" });
  expect(controller.getState().phase).toBe("idle");
  expect(command.mock.calls).toEqual([[{ action: "WATCH_SCREEN_SHARE", shareId: "first" }]]);
});

test("late viewers join an existing presentation and stopping locally lasts until the next presentation", async () => {
  const live = { ...share, presenterMemberId: "2" };
  const { controller, store, command } = setup(live);
  expect(command).toHaveBeenCalledTimes(1);
  controller.stop();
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
  controller.stop();
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  finish();
  await result;
  expect(room.disconnect).toHaveBeenCalledTimes(2);
  expect(controller.getState().phase).toBe("idle");
});
