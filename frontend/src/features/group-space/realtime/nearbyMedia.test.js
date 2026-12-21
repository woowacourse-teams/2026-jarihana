import { createNearbyMedia } from "./nearbyMedia.js";
import { createRoomStore } from "./roomStore.js";
import { parseRoomMessage } from "./protocol.js";

const originalStream = global.MediaStream;
const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const actor = (memberId, x, y = 0) => ({ memberId, position: { x, y, z: 0 }, yaw: 0, locomotion: "idle",
  displayName: memberId, avatarColor: "#abcdef", seat: null, heldItemId: null, pose: "idle", emote: null });
const snapshot = (extra = {}) => ({ type: "ROOM_SNAPSHOT", protocolVersion: 1, roomId: "42", roomEpoch: "epoch",
  connectionGeneration: "generation", layoutRevision: 1, controlSeq: 1, frameSeq: 1, serverTime: 1000, selfId: "1",
  participants: [actor("1", 0), actor("2", 2)], items: [], assets: {}, nearbyMedia: true, ...extra });
const peer = { memberId: "2", sessionId: "peer-session", publishing: true };
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
const track = kind => Object.assign(new EventTarget(), { kind, stop: jest.fn() });
const disposals = [];

function setup(capabilities = {}, seatPosition, floorHeight) {
  const store = createRoomStore();
  store.apply(parseRoomMessage(JSON.stringify(snapshot(capabilities))));
  let seq = 0;
  const send = (peers, extra = {}) => store.receiveNearbyMedia(parseRoomMessage(JSON.stringify({ ...snapshot(),
    type: "NEARBY_MEDIA", mediaSeq: ++seq, peers, ...extra })), Date.now());
  const command = jest.fn(async ({ action }) => {
    if (action === "JOIN_NEARBY_MEDIA") {
      const peers = store.getNearbyMedia()?.peers ?? [];
      void Promise.resolve().then(() => send(peers));
      return { data: { sessionId: "self-session", token: "private", livekitUrl: "ws://localhost" } };
    }
    return {};
  });
  const handlers = {};
  const room = { on: (event, fn) => { handlers[event] = fn; }, connect: jest.fn().mockResolvedValue(),
    disconnect: jest.fn().mockResolvedValue(), remoteParticipants: new Map(), localParticipant: {
      setTrackSubscriptionPermissions: jest.fn(), publishTrack: jest.fn().mockResolvedValue(), unpublishTrack: jest.fn().mockResolvedValue()
    } };
  const Room = jest.fn(() => room);
  const controller = createNearbyMedia({ store, seatPosition, floorHeight, connection: { command, ready: () => true } }, async () => ({ Room,
    RoomEvent: { TrackSubscribed: "subscribed", TrackUnsubscribed: "unsubscribed", TrackPublished: "published",
      ParticipantConnected: "participant", Reconnecting: "reconnecting", Disconnected: "disconnected" } }));
  const dispose = controller.observe();
  disposals.push(dispose);
  const publication = (source, identity = peer.sessionId) => {
    const pub = { source, isDesired: false, isEnabled: true,
      setSubscribed: jest.fn(value => { pub.isDesired = value; }),
      setEnabled: jest.fn(value => { pub.isEnabled = value; }) };
    const participant = room.remoteParticipants.get(identity) ?? { identity, trackPublications: new Map() };
    participant.trackPublications.set(source, pub);
    room.remoteParticipants.set(identity, participant);
    handlers.published?.();
    return { pub, participant };
  };
  const receive = (kind, source, identity) => {
    const { pub, participant } = publication(source, identity);
    const remoteTrack = { kind, mediaStreamTrack: track(kind) };
    pub.track = remoteTrack;
    handlers.subscribed(remoteTrack, pub, participant);
    return { remoteTrack, pub, participant };
  };
  return { controller, store, send, command, room, handlers, Room, dispose, publication, receive };
}

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  global.MediaStream = class {
    constructor(tracks) { this.tracks = tracks; }
    getTracks() { return this.tracks; }
    getAudioTracks() { return this.tracks.filter(item => item.kind === "audio"); }
    getVideoTracks() { return this.tracks.filter(item => item.kind === "video"); }
  };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: jest.fn(options =>
    Promise.resolve(new MediaStream([track(options.video ? "video" : "audio")])) ) } });
  HTMLMediaElement.prototype.play.mockClear();
});
afterEach(() => {
  disposals.splice(0).forEach(dispose => dispose());
  jest.restoreAllMocks();
  jest.useRealTimers();
  if (originalStream) global.MediaStream = originalStream;
  else delete global.MediaStream;
  if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
  else delete navigator.mediaDevices;
});

test("initial and ongoing reception use the same 20m limit", async () => {
  const { store, send, room, command, receive } = setup({ participants: [actor("1", 0), actor("2", 21)] });
  const self = { memberId: "1", sessionId: "self-session", publishing: true };
  send([self, peer]);
  jest.advanceTimersByTime(8000);
  let frameSeq = 1;
  const move = (...participants) => store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: ++frameSeq, participants }));
  move(actor("2", 20.25));
  expect(command).not.toHaveBeenCalled();
  move(actor("2", 20));
  await flush();
  const permissions = room.localParticipant.setTrackSubscriptionPermissions;
  expect(permissions).toHaveBeenLastCalledWith(false, [{ participantIdentity: peer.sessionId, allowAll: true }]);
  const { pub } = receive("video", "camera");
  expect(pub.isEnabled).toBe(true);
  move(actor("1", -0.25));
  expect(pub.isEnabled).toBe(false);
  expect(permissions).toHaveBeenCalledTimes(2);
  move(actor("1", 0));
  expect(pub.isEnabled).toBe(true);
  move(actor("2", 2, 0.61));
  expect(pub.isEnabled).toBe(false);
  move(actor("2", 2, 0.6));
  expect(pub.isEnabled).toBe(true);
  store.apply(snapshot({ type: "ROOM_STATE", participants: [actor("1", 0)] }));
  expect(permissions).toHaveBeenLastCalledWith(false, []);
  expect(pub.isEnabled).toBe(false);
  expect(room.connect).toHaveBeenCalledTimes(1);
});

test("local movement pauses and resumes the same audio at 20m before movement echoes arrive", async () => {
  const { controller, send, store, receive } = setup({ participants: [actor("1", 0), actor("2", 20)] });
  send([peer]); await flush();
  const { pub } = receive("audio", "microphone");
  const [audio] = HTMLMediaElement.prototype.play.mock.contexts;
  const stream = audio.srcObject;
  expect(audio.volume).toBe(0.25);
  controller.onLocalMove({ x: -0.01, y: 0, z: 0 });
  expect(pub.isEnabled).toBe(false);
  expect(audio.pause).toHaveBeenCalled();
  expect(audio.muted).toBe(true);
  expect(audio.srcObject).toBe(stream);
  controller.toggleAudio();
  controller.toggleAudio();
  expect(audio.muted).toBe(true);
  expect(audio.play).toHaveBeenCalledTimes(1);
  store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: 2, participants: [actor("1", 0)] }));
  expect(pub.isEnabled).toBe(false);
  controller.onLocalMove({ x: 0, y: 0, z: 0 });
  expect(pub.isEnabled).toBe(true);
  expect(audio.play.mock.contexts).toEqual([audio, audio]);
  expect(audio.volume).toBe(0.25);
  expect(audio.muted).toBe(false);
  expect(pub.setSubscribed).toHaveBeenCalledTimes(1);
  store.apply(snapshot({ participants: [actor("1", -1), actor("2", 20)] }));
  expect(pub.isEnabled).toBe(false);
  expect(audio.srcObject).toBeNull();
});

test("paused audio is released when the speaker stops, leaves or the roster expires", async () => {
  const { controller, send, receive } = setup();
  send([peer]); await flush();
  receive("audio", "microphone");
  const [audio] = HTMLMediaElement.prototype.play.mock.contexts;
  controller.onLocalMove({ x: -19, y: 0, z: 0 });
  expect(audio.srcObject).not.toBeNull();
  send([{ ...peer, publishing: false }]);
  expect(audio.srcObject).toBeNull();
  controller.onLocalMove({ x: 0, y: 0, z: 0 });
  send([peer]);
  const resumed = HTMLMediaElement.prototype.play.mock.contexts.at(-1);
  controller.toggleAudio();
  controller.onLocalMove({ x: -19, y: 0, z: 0 });
  controller.onLocalMove({ x: 0, y: 0, z: 0 });
  expect(resumed.muted).toBe(true);
  controller.onLocalMove({ x: -19, y: 0, z: 0 });
  jest.advanceTimersByTime(2000);
  expect(resumed.srcObject).toBeNull();
});

test("the first contact grant lasts until roster removal, never transferring to a new session", async () => {
  const { controller, store, send, room } = setup();
  await controller.toggleCamera();
  const listener = { ...peer, publishing: false };
  const self = { memberId: "1", sessionId: "self-session", publishing: true };
  send([self, listener]);
  const permissions = room.localParticipant.setTrackSubscriptionPermissions;
  expect(permissions).toHaveBeenLastCalledWith(false, [{ participantIdentity: peer.sessionId, allowAll: true }]);
  store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: 2, participants: [actor("1", -19)] }));
  expect(permissions).toHaveBeenCalledTimes(2);
  send([self, { ...listener, sessionId: "replacement" }]);
  expect(permissions).toHaveBeenLastCalledWith(false, []);
  expect(room.disconnect).not.toHaveBeenCalled();
});

test.each(["1", "2"])("losing the seat position of %s also revokes a previously allowed distant listener", async memberId => {
  const { controller, store, send, room } = setup();
  await controller.toggleCamera();
  send([{ memberId: "1", sessionId: "self-session", publishing: true }, { ...peer, publishing: false }]);
  const grants = room.localParticipant.setTrackSubscriptionPermissions;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: 2, participants: [actor("2", 21)] }));
  expect(grants).toHaveBeenLastCalledWith(false, [{ participantIdentity: peer.sessionId, allowAll: true }]);
  const participants = [actor("1", 0), actor("2", 21)].map(person =>
    person.memberId === memberId ? { ...person, seat: { assetId: "missing", slot: 0 } } : person);
  store.apply(snapshot({ type: "ROOM_STATE", participants }));
  expect(grants).toHaveBeenLastCalledWith(false, []);
  send([{ memberId: "1", sessionId: "self-session", publishing: true }, peer]);
  expect(grants).toHaveBeenLastCalledWith(false, []);
});

test("only the moving peer toggles both tracks and each track subscribes once", async () => {
  const { store, send, room, receive } = setup({ participants: [actor("1", 0), actor("2", 1), actor("3", 2)] });
  const other = { ...peer, memberId: "3", sessionId: "other" };
  send([peer, other]);
  await flush();
  const camera = receive("video", "camera").pub;
  const mic = receive("audio", "microphone").pub;
  const third = receive("video", "camera", other.sessionId).pub;
  const grants = room.localParticipant.setTrackSubscriptionPermissions;
  grants.mockClear();
  let frameSeq = 1;
  for (const x of [20.25, 21, 20, 2, 21, 1]) {
    store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: ++frameSeq, participants: [actor("2", x)] }));
  }
  for (const pub of [camera, mic]) {
    expect(pub.setSubscribed.mock.calls).toEqual([[true]]);
    expect(pub.setEnabled.mock.calls).toEqual([[false], [true], [false], [true]]);
  }
  expect(third.setEnabled).not.toHaveBeenCalled();
  expect(grants).not.toHaveBeenCalled();
  expect(room.disconnect).not.toHaveBeenCalled();
});

test("seated peers use the seat instead of their previous position and missing seats fail closed", async () => {
  const { store, send, command, room } = setup({}, seat => seat.slot === 0 ? { x: 2, y: 0, z: 0 } : null);
  const seat = slot => store.apply(snapshot({ type: "ROOM_STATE", participants: [actor("1", 0),
    { ...actor("2", 21), seat: { assetId: "chair", slot } }] }));
  seat(1);
  send([peer]);
  expect(command).not.toHaveBeenCalled();
  seat(0);
  await flush();
  expect(room.connect).toHaveBeenCalledTimes(1);
  seat(1);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
});

test("heartbeats renew a complete roster, never restore a dropped or skipped one", async () => {
  const { store, send, controller } = setup();
  expect(send(undefined)).toBe("resync");
  send([peer]);
  await flush();
  jest.advanceTimersByTime(1300);
  expect(send(undefined)).toBe("applied");
  jest.advanceTimersByTime(1200);
  expect(controller.getState().paused).toBe(false);
  expect(store.getNearbyMedia().peers).toEqual([peer]);
  expect(send(undefined, { mediaSeq: 8 })).toBe("resync");
  store.apply(snapshot());
  expect(send(undefined)).toBe("resync");
});

test("guest listener automatically joins nearby publishers without requesting a device and subscribes only allowed sources", async () => {
  const { controller, send, room, command, publication, receive, dispose } = setup();
  expect(command).not.toHaveBeenCalled();
  send([peer]);
  await flush();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  expect(room.connect).toHaveBeenCalledWith("ws://localhost", "private", { autoSubscribe: false });
  expect(room.localParticipant.setTrackSubscriptionPermissions.mock.calls[0]).toEqual([false, []]);
  expect(room.connect.mock.invocationCallOrder[0])
    .toBeLessThan(room.localParticipant.setTrackSubscriptionPermissions.mock.invocationCallOrder[0]);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false,
    [{ participantIdentity: peer.sessionId, allowAll: true }]);
  const camera = receive("video", "camera");
  expect(camera.pub.setSubscribed).toHaveBeenCalledWith(true);
  expect(publication("screen_share").pub.setSubscribed).not.toHaveBeenCalledWith(true);
  expect(publication("camera", "far-session").pub.setSubscribed).not.toHaveBeenCalledWith(true);
  expect(controller.getState().videos).toHaveLength(1);
  const element = controller.getState().videos[0].video;
  send([]);
  expect(element.srcObject).toBeNull();
  expect(controller.getState().videos).toEqual([]);
  expect(camera.pub.isDesired).toBe(true);
  expect(camera.pub.isEnabled).toBe(false);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
  expect(room.disconnect).not.toHaveBeenCalled();
  send([peer]);
  expect(controller.getState().videos).toHaveLength(1);
  expect(camera.pub.isEnabled).toBe(true);
  expect(camera.pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(command.mock.calls).toEqual([[{ action: "JOIN_NEARBY_MEDIA" }]]);
  dispose();
  expect(room.disconnect).toHaveBeenCalledTimes(1);
});

test("a remote track can return before the updated list without losing the original subscription", async () => {
  const { controller, send, room, receive, handlers } = setup();
  send([peer]); await flush();
  const { pub, remoteTrack, participant } = receive("video", "camera");
  send([]);
  pub.track = undefined;
  handlers.unsubscribed(remoteTrack, pub, participant);
  const replacement = { kind: "video", mediaStreamTrack: track("video") };
  pub.track = replacement;
  handlers.subscribed(replacement, pub, participant);
  expect(controller.getState().videos).toEqual([]);
  send([peer]);
  const video = controller.getState().videos[0].video;
  send([peer]);
  handlers.unsubscribed(remoteTrack, pub, participant);
  expect(controller.getState().videos[0].video).toBe(video);
  expect(video.srcObject.getVideoTracks()).toEqual([replacement.mediaStreamTrack]);
  expect(pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(room.connect).toHaveBeenCalledTimes(1);
});

test("returning after LiveKit detached a track keeps the original request", async () => {
  const { controller, send, room, receive, handlers } = setup();
  send([peer]); await flush();
  const { pub, remoteTrack, participant } = receive("video", "camera");
  send([]);
  pub.track = undefined;
  handlers.unsubscribed(remoteTrack, pub, participant);
  send([]);
  expect(pub.isDesired).toBe(true);
  expect(pub.isEnabled).toBe(false);
  send([peer]);
  send([peer]);
  expect(pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(pub.setEnabled.mock.calls).toEqual([[false], [true]]);
  expect(controller.getState().videos).toEqual([]);
  pub.track = { kind: "video", mediaStreamTrack: track("video") };
  handlers.subscribed(pub.track, pub, participant);
  expect(controller.getState().videos).toHaveLength(1);
  expect(room.connect).toHaveBeenCalledTimes(1);
});

test("camera and microphone use one room, publish after denying all, and turn off independently", async () => {
  const { controller, room, Room, send } = setup();
  await controller.toggleCamera();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: false, video: {
    width: { ideal: 480, max: 480 }, height: { ideal: 360, max: 360 }, frameRate: { ideal: 15, max: 15 } } });
  expect(controller.getState()).toMatchObject({ camera: true, microphone: false });
  expect(room.localParticipant.setTrackSubscriptionPermissions.mock.invocationCallOrder[0])
    .toBeLessThan(room.localParticipant.publishTrack.mock.invocationCallOrder[0]);
  const video = controller.getState().localVideo;
  const camera = video.srcObject.getVideoTracks()[0];
  await controller.toggleMicrophone();
  expect(Room).toHaveBeenCalledTimes(1);
  expect(controller.getState()).toMatchObject({ camera: true, microphone: true });
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenLastCalledWith({ video: false,
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  await controller.toggleCamera();
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(video.srcObject).toBeNull();
  expect(controller.getState()).toMatchObject({ camera: false, microphone: true, localVideo: null });
  expect(room.disconnect).not.toHaveBeenCalled();
  send([]);
  await controller.toggleMicrophone();
  expect(room.disconnect).not.toHaveBeenCalled();
  await controller.toggleMicrophone();
  expect(Room).toHaveBeenCalledTimes(1);
});

test("echo preferences persist without opening a device and only change microphone echo cancellation", async () => {
  const { controller } = setup();
  expect(controller.getState().echoCancellation).toBe(true);
  await controller.toggleEchoCancellation();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  const next = setup().controller;
  expect(next.getState().echoCancellation).toBe(false);
  await next.toggleMicrophone();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ video: false,
    audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
});

test("changing echo during a call restarts only the same input and keeps the publication", async () => {
  const { controller, room } = setup();
  const replacement = Object.assign(track("audio"), { getSettings: () => ({ echoCancellation: false }) });
  const localTrack = { restartTrack: jest.fn().mockResolvedValue(), mediaStreamTrack: replacement };
  room.localParticipant.publishTrack.mockResolvedValueOnce({ track: localTrack });
  await controller.toggleMicrophone();
  const original = room.localParticipant.publishTrack.mock.calls[0][0];
  original.getSettings = () => ({ deviceId: "usb-mic" });
  const pending = controller.toggleEchoCancellation();
  expect(controller.getState().echoPending).toBe(true);
  await controller.toggleEchoCancellation();
  await pending;
  expect(controller.getState()).toMatchObject({ microphone: true, echoCancellation: false, echoPending: false, echoError: null });
  expect(localTrack.restartTrack).toHaveBeenCalledTimes(1);
  expect(localTrack.restartTrack).toHaveBeenCalledWith({ deviceId: { exact: "usb-mic" },
    echoCancellation: { exact: false }, noiseSuppression: true, autoGainControl: true });
  expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(1);
  expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled();
  original.dispatchEvent(new Event("ended"));
  expect(controller.getState().microphone).toBe(true);
  replacement.dispatchEvent(new Event("ended"));
  expect(controller.getState().microphone).toBe(false);
  expect(replacement.stop).toHaveBeenCalled();
  expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(localTrack);
});

test.each([true, false])("a failed or cancelled echo restart stops capture without saving (cancel=%s)", async cancel => {
  const { controller, room } = setup();
  const late = Object.assign(track("audio"), { getSettings: () => ({ echoCancellation: true }) });
  const localTrack = { restartTrack: jest.fn().mockResolvedValue(), mediaStreamTrack: late };
  room.localParticipant.publishTrack.mockResolvedValueOnce({ track: localTrack });
  await controller.toggleMicrophone();
  room.localParticipant.publishTrack.mock.calls[0][0].getSettings = () => ({ deviceId: "mic" });
  const pending = controller.toggleEchoCancellation();
  if (cancel) await controller.toggleMicrophone();
  await pending;
  expect(late.stop).toHaveBeenCalled();
  expect(controller.getState()).toMatchObject({ microphone: false, echoCancellation: true, echoPending: false,
    echoError: cancel ? null : expect.any(String) });
  expect(setup().controller.getState().echoCancellation).toBe(true);
});

test("permission cancellation ignores and stops late capture after a second toggle or teardown", async () => {
  const { controller, dispose, command } = setup();
  let resolve;
  navigator.mediaDevices.getUserMedia.mockImplementation(() => new Promise(done => { resolve = done; }));
  const pending = controller.toggleCamera();
  expect(controller.getState().cameraPending).toBe(true);
  await controller.toggleCamera();
  const camera = track("video");
  resolve(new MediaStream([camera]));
  await pending;
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(command).not.toHaveBeenCalled();
  const leaving = controller.toggleMicrophone();
  dispose();
  const mic = track("audio");
  resolve(new MediaStream([mic]));
  await leaving;
  expect(mic.stop).toHaveBeenCalledTimes(1);
});

test("device rejection leaves the other device active", async () => {
  const { controller } = setup();
  await controller.toggleMicrophone();
  navigator.mediaDevices.getUserMedia.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
  await controller.toggleCamera();
  expect(controller.getState()).toMatchObject({ camera: false, cameraPending: false, microphone: true, error: expect.stringContaining("권한"), errorDevice: "camera", errorPermissionDenied: true });
  navigator.mediaDevices.getUserMedia.mockImplementationOnce(() => Promise.resolve(new MediaStream([track("video")])));
  const retry = controller.toggleCamera();
  expect(controller.getState()).toMatchObject({ error: null, errorDevice: null, errorPermissionDenied: false, cameraPending: true });
  await retry;
  expect(controller.getState()).toMatchObject({ camera: true, microphone: true, cameraPending: false });
});

test("resync immediately blocks both directions until a new roster and preserves only active devices", async () => {
  const { controller, store, send, room, receive } = setup();
  await controller.toggleCamera();
  await controller.toggleMicrophone();
  const [[camera], [mic]] = room.localParticipant.publishTrack.mock.calls;
  send([peer]);
  const { pub } = receive("video", "camera");
  store.setStatus("syncing");
  expect(controller.getState().paused).toBe(true);
  expect(pub.isEnabled).toBe(false);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
  expect(camera.enabled).toBe(false);
  expect(mic.enabled).toBe(false);
  await controller.toggleMicrophone();
  store.apply(snapshot());
  expect(camera.enabled).toBe(false);
  expect(send(undefined)).toBe("resync");
  expect(camera.enabled).toBe(false);
  send([peer]);
  expect(camera.enabled).toBe(true);
  expect(pub.isEnabled).toBe(true);
  expect(camera.stop).not.toHaveBeenCalled();
  expect(mic.stop).toHaveBeenCalledTimes(1);
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
  expect(controller.getState()).toMatchObject({ camera: true, microphone: false, paused: false });
});

test.each(["timeout", "reconnecting", "disabled"])("resync ends capture on %s and never silently reopens devices", async reason => {
  const { controller, store, send, room } = setup();
  await controller.toggleCamera();
  const [[camera]] = room.localParticipant.publishTrack.mock.calls;
  send([peer]);
  store.setStatus("syncing");
  if (reason === "timeout") jest.advanceTimersByTime(6000);
  if (reason === "reconnecting") store.setStatus("reconnecting");
  if (reason === "disabled") store.apply(snapshot({ nearbyMedia: false }));
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(room.disconnect).toHaveBeenCalledTimes(1);
  store.apply(snapshot());
  send([peer]);
  expect(controller.getState().camera).toBe(false);
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
});

test("a late list blocks both directions at two seconds and resumes only fresh peers on the original devices", async () => {
  const { controller, send, room, receive } = setup();
  await controller.toggleCamera();
  await controller.toggleMicrophone();
  const [[camera], [mic]] = room.localParticipant.publishTrack.mock.calls;
  send([peer]);
  const { pub } = receive("video", "camera");
  const remoteVideo = controller.getState().videos[0].video;
  jest.advanceTimersByTime(2000);
  expect(controller.getState().paused).toBe(true);
  expect(remoteVideo.srcObject).toBeNull();
  expect(pub.isDesired).toBe(true);
  expect(pub.isEnabled).toBe(false);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
  expect(camera.enabled).toBe(false);
  expect(mic.enabled).toBe(false);
  await controller.toggleMicrophone();
  expect(mic.stop).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(500);
  expect(send([peer], { mediaSeq: 1 })).toBe("stale");
  expect(camera.enabled).toBe(false);
  send([{ ...peer, sessionId: "new-session" }]);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false,
    [{ participantIdentity: "new-session", allowAll: true }]);
  expect(camera.enabled).toBe(true);
  expect(camera.stop).not.toHaveBeenCalled();
  expect(controller.getState()).toMatchObject({ camera: true, microphone: false, paused: false });
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(2);
  expect(room.disconnect).not.toHaveBeenCalled();
});

test("a receiver can resume after a brief gap without opening any device", async () => {
  const { controller, send, receive, room } = setup();
  send([peer]); await flush();
  const { pub } = receive("audio", "microphone");
  jest.advanceTimersByTime(2400);
  expect(pub.isEnabled).toBe(false);
  send([peer]);
  expect(pub.isEnabled).toBe(true);
  expect(pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(controller.getState().error).toBeNull();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

test("a fresh message queued ahead of a delayed timeout cannot restart a device after a long suspension", async () => {
  const { controller, send, room } = setup();
  await controller.toggleCamera();
  send([peer]);
  jest.setSystemTime(Date.now() + 6500);
  send([peer]);
  expect(room.localParticipant.publishTrack.mock.calls[0][0].stop).toHaveBeenCalledTimes(1);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
  expect(controller.getState().camera).toBe(false);
});

test("a prolonged gap closes devices even if room messages continue and never reopens them", async () => {
  const { controller, send, room, store } = setup();
  await controller.toggleMicrophone();
  const mic = room.localParticipant.publishTrack.mock.calls[0][0];
  send([peer]);
  jest.advanceTimersByTime(1500);
  send([peer]);
  jest.advanceTimersByTime(1999);
  expect(mic.stop).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(mic.enabled).toBe(false);
  store.apply(snapshot({ type: "ROOM_STATE", controlSeq: 2 }));
  jest.advanceTimersByTime(3999);
  expect(mic.stop).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(mic.stop).toHaveBeenCalledTimes(1);
  expect(room.localParticipant.setTrackSubscriptionPermissions).toHaveBeenLastCalledWith(false, []);
  expect(controller.getState()).toMatchObject({ microphone: false, error: expect.stringContaining("위치") });
  store.setStatus("reconnecting");
  store.apply(snapshot({ connectionGeneration: "next" }));
  send([peer], { connectionGeneration: "next" });
  await flush();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
});

test("voice fades on movement without changing subscriptions, notifying React or overriding mute", async () => {
  const { controller, store, send, receive } = setup({}, () => ({ x: 1, y: 0, z: 0 }), () => 0);
  const listener = { memberId: "1", position: { x: 0, y: 0, z: 0 } };
  const speaker = { memberId: "2", position: { x: 11.5, y: 1, z: 0 } };
  store.apply(snapshot({ type: "ROOM_STATE", participants: [listener, speaker] }));
  send([peer]); await flush();
  const { pub } = receive("audio", "microphone");
  await flush();
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  const [audio] = HTMLMediaElement.prototype.play.mock.contexts;
  expect(audio.volume).toBeCloseTo(0.625);
  controller.toggleAudio(); await flush();
  const changed = jest.fn();
  controller.subscribe(changed);
  const move = (x, frameSeq) => store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq,
    participants: [{ ...speaker, position: { x, y: 0, z: 0 } }] }));
  move(20, 2);
  expect(audio.volume).toBeCloseTo(0.25);
  store.apply(snapshot({ type: "ROOM_STATE", participants: [listener, { ...speaker, seat: { assetId: "chair", slot: 0 } }] }));
  expect(audio.volume).toBe(1);
  expect(audio.muted).toBe(true);
  expect(pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(pub.setEnabled).not.toHaveBeenCalled();
  expect(changed).not.toHaveBeenCalled();
});

test("audio is played once per source, supports playback recovery and never echoes the local microphone", async () => {
  const { controller, send, receive, handlers } = setup();
  send([peer]); await flush();
  HTMLMediaElement.prototype.play.mockRejectedValueOnce(new DOMException("autoplay", "NotAllowedError"));
  const first = receive("audio", "microphone");
  await flush();
  expect(controller.getState().audioBlocked).toBe(true);
  controller.retryBlockedAudio(); await flush();
  expect(controller.getState()).toMatchObject({ audioMuted: false, audioBlocked: false });
  expect(HTMLMediaElement.prototype.play.mock.contexts[1]).toBe(HTMLMediaElement.prototype.play.mock.contexts[0]);
  expect(first.pub.setSubscribed.mock.calls).toEqual([[true]]);
  expect(first.pub.setEnabled).not.toHaveBeenCalled();
  const second = receive("audio", "microphone");
  await flush();
  handlers.unsubscribed(first.remoteTrack, first.pub, first.participant);
  controller.toggleAudio();
  expect(controller.getState().audioMuted).toBe(true);
  const playCount = HTMLMediaElement.prototype.play.mock.calls.length;
  controller.retryBlockedAudio();
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(playCount);
  await controller.toggleMicrophone();
  expect(controller.getState().videos).toEqual([]);
  handlers.unsubscribed(second.remoteTrack, second.pub, second.participant);
  expect(controller.getState().audioBlocked).toBe(false);
});

test.each(["reconnecting", "disconnected"])("LiveKit %s stops capture and ignores late track events", async event => {
  const { controller, handlers, room, send, receive } = setup();
  await controller.toggleCamera();
  const camera = room.localParticipant.publishTrack.mock.calls[0][0];
  send([peer]);
  handlers[event]();
  expect(camera.stop).toHaveBeenCalled();
  receive("video", "camera");
  expect(controller.getState().videos).toEqual([]);
  expect(controller.getState().camera).toBe(false);
});

test("legacy server has no capture or auto joining", async () => {
  const { controller, send, command } = setup({ nearbyMedia: false });
  send([peer]);
  await controller.toggleCamera();
  expect(controller.getState().enabled).toBe(false);
  expect(command).not.toHaveBeenCalled();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

test("empty runtime and unrelated room updates do not notify media consumers", () => {
  const empty = createNearbyMedia({});
  const dispose = empty.observe();
  expect(empty.getState().enabled).toBe(false);
  dispose();
  const { controller, store } = setup({ nearbyMedia: false });
  const changed = jest.fn();
  controller.subscribe(changed);
  store.apply(snapshot({ nearbyMedia: false, type: "ROOM_STATE", controlSeq: 2 }));
  store.apply(snapshot({ type: "MOVEMENT_FRAME", controlSeq: 2, frameSeq: 2 }));
  expect(changed).not.toHaveBeenCalled();
});

test("a cancelled media grant is released without loading the SDK", async () => {
  const { controller, command, Room, dispose } = setup();
  let grant;
  command.mockImplementationOnce(() => new Promise(done => { grant = done; }));
  const opening = controller.toggleCamera();
  await flush();
  dispose();
  grant({ data: { sessionId: "late", token: "private", livekitUrl: "ws://localhost" } });
  await opening;
  expect(command).toHaveBeenLastCalledWith({ action: "LEAVE_NEARBY_MEDIA", sessionId: "late" });
  expect(Room).not.toHaveBeenCalled();
});

test("private lists reject old sequence, epoch, generation, room and layout while preserving public state", () => {
  const { store, send } = setup();
  const state = store.getState();
  expect(send([peer], { mediaSeq: 10 })).toBe("applied");
  for (const extra of [{ mediaSeq: 9 }, { roomEpoch: "old" }, { connectionGeneration: "old" }, { roomId: "99" },
    { layoutRevision: 0 }, { controlSeq: 0 }]) expect(send([], { mediaSeq: 11, ...extra })).toBe("stale");
  expect(store.getNearbyMedia().peers).toEqual([peer]);
  expect(store.getState()).toBe(state);
  expect(send([], { mediaSeq: 11, controlSeq: 2 })).toBe("resync");
  store.clear();
  expect(store.getNearbyMedia()).toBeNull();
});

test("a failed join offers a retry for the requested device and releases the capture", async () => {
  const { controller, command } = setup();
  const camera = track("video");
  navigator.mediaDevices.getUserMedia.mockResolvedValueOnce(new MediaStream([camera]));
  command.mockRejectedValueOnce(new Error("offline"));
  await controller.toggleCamera();
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(controller.getState()).toMatchObject({ camera: false, cameraPending: false, errorDevice: "camera" });
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  await controller.toggleCamera();
  expect(controller.getState()).toMatchObject({ camera: true, error: null, errorDevice: null });
});

test("an automatic listener join failure never offers to turn on a device", async () => {
  const { controller, command, send } = setup();
  command.mockRejectedValueOnce(new Error("offline"));
  send([peer]);
  await flush();
  expect(controller.getState()).toMatchObject({ error: expect.any(String), errorDevice: null });
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

test("conversation volume multiplies distance attenuation, survives movement and is restored", async () => {
  const { controller, receive, send } = setup({ participants: [actor("1", 0), actor("2", 11.5)] });
  send([peer]);
  await flush();
  receive("audio", "microphone");
  const audio = HTMLMediaElement.prototype.play.mock.contexts.at(-1);
  controller.setConversationVolume(40);
  expect(audio.volume).toBeCloseTo(0.25);
  controller.onLocalMove({ x: 9, y: 0, z: 0 });
  expect(audio.volume).toBeCloseTo(0.4);
  controller.setConversationVolume(0);
  expect(audio.volume).toBe(0);
  expect(audio.muted).toBe(true);
  expect(setup().controller.getState().conversationVolume).toBe(0);
});

test("microphone volume adjusts the published signal and tears down with the microphone", async () => {
  const originalContext = window.AudioContext;
  const output = track("audio");
  const input = track("audio");
  const inputNode = { connect: jest.fn(), disconnect: jest.fn() };
  const gain = { connect: jest.fn(), gain: { value: 1 } };
  const context = { state: "running", createGain: () => gain, createMediaStreamSource: () => inputNode,
    createMediaStreamDestination: () => ({ stream: new MediaStream([output]) }), close: jest.fn().mockResolvedValue() };
  window.AudioContext = jest.fn(() => context);
  try {
    const { controller, room } = setup();
    controller.setMicrophoneVolume(50);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    navigator.mediaDevices.getUserMedia.mockResolvedValueOnce(new MediaStream([input]));
    await controller.toggleMicrophone();
    expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(output, { source: "microphone" });
    expect(gain.gain.value).toBe(0.5);
    controller.setMicrophoneVolume(20);
    expect(gain.gain.value).toBe(0.2);
    await controller.toggleMicrophone();
    expect(input.stop).toHaveBeenCalled();
    expect(output.stop).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalledTimes(1);
  } finally {
    if (originalContext) window.AudioContext = originalContext;
    else delete window.AudioContext;
  }
});

test("never publishes unattenuated input when the selected microphone gain cannot be applied", async () => {
  const { controller, room } = setup();
  const input = track("audio");
  navigator.mediaDevices.getUserMedia.mockResolvedValueOnce(new MediaStream([input]));
  controller.setMicrophoneVolume(0);
  await controller.toggleMicrophone();
  expect(input.stop).toHaveBeenCalled();
  expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(controller.getState()).toMatchObject({ microphone: false, errorDevice: "microphone" });
});
