import * as THREE from "three";
import { AVATAR_PRESETS } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { createWalkingCharacters } from "../../../public/sparring-arena/src/walking-characters.js";
import { createRoomStore } from "../../features/group-space/realtime/roomStore.js";
import { drawClubhouseAvatar } from "./clubhouseAvatar.js";
import { createRemotePlayers } from "./roomRemotePlayers.js";
import { createInitialRoom } from "./roomState.js";
import { PLAY_ACTION_DURATION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";
import { createWalkthrough } from "./roomWalkthrough.js";
import { attackGesture, impactGesture, samplePlayerGestures, samplePlayPose } from "./snowAvatarPose.js";

test("a settled third-person scene plays the local throwing arm and the remote flinch without moving the camera or player", () => {
  let now = 1000, frame;
  jest.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { frame = callback; return 1; });
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const room = createInitialRoom("lounge");
  const scene = new THREE.Scene();
  const walk = createWalkthrough(scene, document.createElement("div"), { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  const peers = createRemotePlayers(scene, jest.fn(), () => room, undefined, undefined, walk.setSnowPose);
  const store = createRoomStore({ now: () => now });
  const move = jest.fn();
  const actor = (id, z) => ({ memberId: id, displayName: id, avatarColor: "#536bd6", position: { x: -2, y: 0, z },
    yaw: 0, locomotion: "idle", pose: "relaxed", seat: null, heldItemId: null });
  const snapshot = { type: "ROOM_SNAPSHOT", roomEpoch: "room", selfId: "1", connectionGeneration: "g", layoutRevision: 0,
    controlSeq: 1, frameSeq: 0, serverTime: now, roomPlay: true, items: [], assets: {}, participants: [actor("1", 6), actor("2", 4)] };
  try {
    walk.update("thirdPerson", "#536bd6", true, { playing: true });
    store.apply(snapshot);
    walk.setRealtime({ store, connection: { ready: () => true, move } });
    walk.applyRealtimeState(store.getState());
    peers.setStore(store);
    frame(now);
    const avatar = scene.getObjectByName("mascot"), arm = avatar.getObjectByName("walking-arm-right");
    const target = scene.getObjectByName("remote-player-2").getObjectByName("mascot-motion");
    const origin = avatar.position.clone(), camera = walk.camera.position.clone();
    move.mockClear();
    const event = { id: "snow", actorId: "1", position: { x: -2, y: 1, z: 6 }, at: now };
    store.apply({ ...snapshot, type: "ROOM_STATE", controlSeq: 2, playEvents: [
      { ...event, kind: "SNOWBALL_THROW", velocity: { x: 0, y: 6, z: -12 } },
    ] });
    frame(now);
    expect(arm.rotation.x).toBeLessThan(-1);
    now += 130;
    store.apply({ ...snapshot, type: "ROOM_STATE", serverTime: now, controlSeq: 3, playEvents: [
      { ...event, at: now, kind: "SNOWBALL_END", targetId: "2", position: { x: -2, y: 1.3, z: 4.3 } },
    ] });
    frame(now);
    expect(target.scale.y).toBeLessThan(1);
    expect(target.rotation.x).toBeGreaterThan(0);
    now += 700;
    frame(now);
    expect(target.scale.toArray()).toEqual([1, 1, 1]);
    expect(arm.rotation.x).toBeCloseTo(0);
    expect(avatar.position).toEqual(origin);
    expect(walk.camera.position).toEqual(camera);
    expect(move).not.toHaveBeenCalled();
  } finally { peers.dispose(); walk.dispose(); jest.restoreAllMocks(); }
});

test("personalized rigs swing their throwing hand and reduce their recoil for reduced motion", () => {
  const scene = new THREE.Scene(), rig = createWalkingCharacters(scene, 1);
  const position = new THREE.Vector3();
  const actor = { position, yaw: 0 };
  const appearance = AVATAR_PRESETS[0].appearance;
  const hand = (snowPose) => drawClubhouseAvatar(rig, 0, appearance, position, 1, 0,
    { seated: false, locomotion: "idle", stride: 0, time: 0, snowPose }).rightHand.clone();
  try {
    const rest = hand(null);
    const gesture = attackGesture({ kind: "SNOWBALL_THROW" }, 0);
    const release = hand(samplePlayPose(gesture, 0, false));
    const follow = hand(samplePlayPose(gesture, 125, false));
    expect(release.distanceTo(rest)).toBeGreaterThan(0.2);
    expect(follow.distanceTo(release)).toBeGreaterThan(0.15);
    expect(hand(samplePlayPose(gesture, 600, false)).distanceTo(rest)).toBeCloseTo(0);
    const hit = impactGesture({ kind: "SNOWBALL_END", targetId: "1", position: { x: 0.2, z: -0.3 } }, actor, null, 100);
    const full = samplePlayPose(hit, 170, false), reduced = samplePlayPose(hit, 170, true);
    expect(full.forwardLean).toBeLessThan(0);
    expect(reduced.crouch).toBeLessThan(full.crouch / 2);
    expect(impactGesture({ kind: "SNOWBALL_END" }, actor, null, 100)).toBeNull();
  } finally { rig.dispose(); }
});

test("a third-person jab starts on the player's right, reaches forward and returns", () => {
  const scene = new THREE.Scene(), rig = createWalkingCharacters(scene, 1), position = new THREE.Vector3();
  const gesture = attackGesture({ kind: "PUNCH" }, 0);
  const hand = (at, reduced = false) => drawClubhouseAvatar(rig, 0, AVATAR_PRESETS[0].appearance, position, 1, Math.PI,
    { seated: false, locomotion: "idle", stride: 0, time: 0, snowPose: samplePlayPose(gesture, at, reduced) }).leftHand.clone();
  try {
    // With player yaw 0, the avatar faces world -Z and the player's right is world +X.
    const rest = hand(0), windup = hand(55), contact = hand(PUNCH_CONTACT_MS);
    expect(rest.x).toBeGreaterThan(0);
    expect(windup.x).toBeGreaterThan(0);
    expect(windup.distanceTo(rest)).toBeGreaterThan(0.15);
    expect(contact.z).toBeLessThan(windup.z - 0.14);
    expect(contact.distanceTo(rest)).toBeGreaterThan(0.4);
    expect(hand(PUNCH_CONTACT_MS, true).distanceTo(rest)).toBeLessThan(contact.distanceTo(rest));
    expect(hand(PLAY_ACTION_DURATION_MS.PUNCH).distanceTo(rest)).toBeCloseTo(0);
  } finally { rig.dispose(); }
});

test("a punch rocks the target away from the attacker at contact and lets them keep swinging", () => {
  const event = { kind: "PUNCH", targetId: "target", position: { x: 0, y: 1, z: 0 } };
  const target = { position: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const fromRight = impactGesture(event, target, { position: { x: 1, z: 0 } }, 0);
  const fromLeft = impactGesture(event, target, { position: { x: -1, z: 0 } }, 0);
  const peak = PUNCH_CONTACT_MS + 42;
  expect(samplePlayPose(fromRight, PUNCH_CONTACT_MS - 1).rightArm).toBeCloseTo(0);
  expect(samplePlayPose(fromRight, peak).lean).toBeLessThan(-0.35);
  expect(samplePlayPose(fromLeft, peak).lean).toBeGreaterThan(0.35);
  expect(samplePlayPose(fromLeft, peak, true).lean).toBeLessThan(0.15);
  expect(samplePlayPose(fromLeft, PLAY_ACTION_DURATION_MS.PUNCH - 100).lean).toBeLessThan(0);
  expect(samplePlayPose(fromLeft, PLAY_ACTION_DURATION_MS.PUNCH)).toBeNull();
  const action = attackGesture(event, 0);
  const overlap = samplePlayerGestures({ action, hit: fromRight }, peak);
  expect(overlap.leftArm).toBe(samplePlayPose(action, peak).leftArm);
  expect(overlap.lean).toBeLessThan(samplePlayPose(action, peak).lean - 0.3);
});
