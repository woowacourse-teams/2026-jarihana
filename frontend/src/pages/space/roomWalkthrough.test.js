import * as THREE from "three";
import { blueprint } from "../../../tests/fixtures/clubhouse-seeds.cjs";
import { AVATAR_BASIC_APPEARANCE } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { createWalkthrough } from "./roomWalkthrough";
import { createRemotePlayers } from "./roomRemotePlayers.js";
import { createInitialRoom, placedItemElevation } from "./roomState";
import { bindRoomBlueprint, getRoomLayout, PLAYER } from "./roomLayout";
import { isWalkablePosition } from "./roomNavigation";
import { itemInteraction, lightInteraction } from "./walkInteractions";
import { installSpaceCatalog } from "../../features/group-space/furnitureCatalog.js";
import { renderedHatTopY } from "./speechTestGeometry.js";
import { createAvatarVideos } from "./avatarVideoSurface.js";

let frames;
let frameId;
beforeEach(() => {
  frames = new Map(); frameId = 0;
  jest.spyOn(performance, "now").mockReturnValue(0);
  jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frames.set(++frameId, callback); return frameId; });
  jest.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => frames.delete(id));
});
afterEach(() => { jest.restoreAllMocks(); document.body.innerHTML = ""; });
function setup(obstacles = [], template = "climbing", callbacks = {}) {
  const scene = new THREE.Scene();
  const container = document.createElement("div"); container.tabIndex = 0; document.body.append(container);
  const onPosition = jest.fn();
  const room = createInitialRoom(template);
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => obstacles, render: jest.fn(), onPosition, ...callbacks });
  return { scene, container, onPosition, walk };
}
function advance(time) {
  performance.now.mockReturnValue(time);
  const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach((callback) => callback(time));
}

test("my webcam follows the head without speech and detaches in first person", () => {
  const videos = createAvatarVideos(jest.fn());
  const { scene, walk } = setup([], "climbing", { placeAvatarVideo: (model, head, space) => videos.place("self", model, head, space) });
  const video = document.createElement("video");
  try {
    videos.set([{ memberId: "self", video }]);
    walk.setPlayerAppearance(AVATAR_BASIC_APPEARANCE);
    walk.update("thirdPerson", "#536bd6");
    const face = scene.getObjectByName("avatar-webcam");
    expect(face.parent).toBe(scene.getObjectByName("player-avatar"));
    expect(face.position.y).toBeCloseTo(0.82 * (0.78 + 0.91));
    expect(face.visible).toBe(true);
    walk.update("firstPerson", "#536bd6");
    expect(face.parent).toBeNull();
    walk.update("thirdPerson", "#536bd6");
    expect(scene.getObjectByName("avatar-webcam")).toBe(face);
  } finally { walk.dispose(); videos.dispose(); }
});

test("the first-person view eases toward a rising firework and stops following on manual look", () => {
  const { walk } = setup();
  walk.update("firstPerson", "#536bd6");
  const target = walk.camera.position.clone().add(new THREE.Vector3(0, 10, -12));
  const direction = new THREE.Vector3();
  walk.followFirework(() => target);
  walk.updateFireworkLook(0);
  const initialTilt = walk.camera.getWorldDirection(direction).y;
  expect(initialTilt).toBeGreaterThan(0);
  expect(initialTilt).toBeLessThan(.35);
  walk.updateFireworkLook(80);
  expect(walk.camera.getWorldDirection(direction).y).toBeGreaterThan(.55);
  walk.command("lookDown");
  const manualTilt = walk.camera.getWorldDirection(direction).y;
  walk.updateFireworkLook(160);
  expect(walk.camera.getWorldDirection(direction).y).toBe(manualTilt);
  walk.dispose();
});

test("the first-person view returns smoothly to its original angle after the burst", () => {
  const { walk } = setup();
  walk.update("firstPerson", "#536bd6");
  walk.command("lookDown");
  const originalDirection = walk.camera.getWorldDirection(new THREE.Vector3());
  let target = walk.camera.position.clone().add(new THREE.Vector3(4, 15, -8));
  walk.followFirework(() => target);
  walk.updateFireworkLook(0);
  walk.updateFireworkLook(80);
  const direction = new THREE.Vector3();
  const burstTilt = walk.camera.getWorldDirection(direction).y;
  expect(burstTilt).toBeGreaterThan(.65);

  target = undefined;
  walk.updateFireworkLook(1200);
  expect(walk.camera.getWorldDirection(direction).y).toBeCloseTo(burstTilt);
  walk.updateFireworkLook(1675);
  const returningTilt = walk.camera.getWorldDirection(direction).y;
  expect(returningTilt).toBeLessThan(burstTilt);
  expect(returningTilt).toBeGreaterThan(originalDirection.y);
  walk.updateFireworkLook(2150);
  expect(walk.camera.getWorldDirection(direction).distanceTo(originalDirection)).toBeLessThan(.0001);
  walk.dispose();
});

test("first and third person share position; first person hides the avatar; exit preserves furniture", () => {
  const { scene, walk, onPosition } = setup();
  walk.update("firstPerson", "#536bd6");
  expect(walk.camera.position.y).toBe(PLAYER.eyeHeight);
  expect(scene.getObjectByName("mascot").visible).toBe(false);
  walk.command("forward");
  const before = walk.camera.position.clone();
  expect(before.z).toBeLessThan(PLAYER.spawn.z);
  walk.update("thirdPerson", "#536bd6");
  expect(scene.getObjectByName("mascot").position.z).toBeCloseTo(before.z);
  expect(scene.getObjectByName("mascot").visible).toBe(true);
  walk.update("perspective", "#536bd6");
  expect(scene.getObjectByName("mascot").visible).toBe(false);
  walk.command("forward");
  expect(scene.getObjectByName("mascot").position.z).toBeCloseTo(before.z);
  expect(onPosition).toHaveBeenCalledWith(expect.objectContaining({ zone: "현관 앞 마당" }));
  walk.dispose();
});

test("a saved avatar joins the current walk, moves with it and hides in first person", () => {
  const { scene, walk, container } = setup();
  const color = "#536bd6";
  try {
    walk.update("thirdPerson", color);
    walk.command("forward");
    const before = scene.getObjectByName("mascot").position.clone();
    walk.setPlayerAppearance({ ...AVATAR_BASIC_APPEARANCE, hair: "curly", outfit: "navy" });
    const avatar = scene.getObjectByName("player-avatar");
    expect(scene.getObjectByName("mascot")).toBeUndefined();
    expect(avatar.position.toArray()).toEqual(before.toArray());
    expect(avatar.visible).toBe(true);

    const part = avatar.children.find((mesh) => mesh.isInstancedMesh && mesh.count > 0);
    const idle = new THREE.Matrix4();
    part.getMatrixAt(0, idle);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    advance(100); advance(150);
    expect(avatar.position.z).toBeLessThan(before.z);
    const walking = new THREE.Matrix4();
    part.getMatrixAt(0, walking);
    expect(walking.equals(idle)).toBe(false);
    container.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" }));

    container.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    advance(200);
    expect(avatar.position.y).toBeGreaterThan(before.y);
    walk.update("firstPerson", color);
    expect(avatar.visible).toBe(false);
    walk.update("thirdPerson", color);
    expect(avatar.visible).toBe(true);
    const after = avatar.position.clone();
    walk.setPlayerAppearance(undefined);
    expect(scene.getObjectByName("player-avatar")).toBeUndefined();
    expect(scene.getObjectByName("mascot").position.toArray()).toEqual(after.toArray());
  } finally {
    walk.dispose();
  }
});

test("my speech follows the current avatar, stays out of first person and disappears on expiry", () => {
  const { scene, walk } = setup();
  const sprite = new THREE.Sprite();
  const makeSprite = jest.fn(() => sprite);
  try {
    walk.update("thirdPerson", "#536bd6");
    walk.setSpeech({ memberName: "나", content: "반가워요" }, makeSprite);
    const anchor = sprite.parent;
    expect(anchor.parent).toBe(scene.getObjectByName("mascot"));
    expect(anchor.position.y).toBeCloseTo(1.69 + 0.045);
    walk.setPlayerAppearance({ ...AVATAR_BASIC_APPEARANCE, face: "round", hair: "bald", hat: "none" });
    expect(anchor.parent).toBe(scene.getObjectByName("player-avatar"));
    const baldHeight = anchor.position.y;
    expect(baldHeight).toBeCloseTo(0.82 * (0.78 + 0.91 + 1.13 * 0.32) + 0.045);
    walk.setPlayerAppearance({ ...AVATAR_BASIC_APPEARANCE, face: "round", hair: "bald", hat: "beanie" });
    expect(anchor.getWorldPosition(new THREE.Vector3()).y - renderedHatTopY(scene)).toBeCloseTo(0.045);
    walk.update("firstPerson", "#536bd6");
    expect(anchor.parent.visible).toBe(false);
    walk.setSpeech({ memberName: "나", content: "반가워요" }, makeSprite);
    expect(makeSprite).toHaveBeenCalledTimes(1);
    walk.setSpeech(undefined, makeSprite);
    expect(sprite.parent).toBeNull();
  } finally {
    walk.dispose();
  }
});

test("applying a new architecture revision in the same theme returns the walker to the entrance", () => {
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  let room = { ...createInitialRoom("band"), version: 10, items: [] };
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [], render: jest.fn(), onPosition: jest.fn() });
  try {
    walk.update("firstPerson", room.avatarColor);
    walk.command("forward");
    expect(walk.camera.position.z).toBeLessThan(PLAYER.spawn.z);
    const spawn = { x: -1.5, z: 7.2 };
    room = bindRoomBlueprint({ ...room, version: 11 }, {
      blueprintRef: { templateKey: "band", version: 13 }, geometry: getRoomLayout("band", 11), spawn
    });
    walk.update("firstPerson", room.avatarColor);
    expect(walk.camera.position.x).toBe(spawn.x);
    expect(walk.camera.position.z).toBe(spawn.z);
  } finally { walk.dispose(); }
});

test("returning from decorating keeps the exact walk pose and a new visit starts in front again", () => {
  const { scene, walk } = setup();
  const options = { preservePose: true, playing: true };
  try {
    walk.update("front", "#536bd6");
    walk.update("firstPerson", "#536bd6", true, options);
    const arrival = walk.camera.position.toArray();
    walk.command("forward");
    walk.command("turnRight");
    walk.command("lookUp");
    const before = walk.camera.position.toArray();
    const direction = walk.camera.getWorldDirection(new THREE.Vector3()).toArray();

    walk.update("thirdPerson", "#536bd6", true, options);
    const beforeEditing = walk.camera.position.toArray();
    const thirdPersonDirection = walk.camera.getWorldDirection(new THREE.Vector3()).toArray();
    walk.update("perspective", "#536bd6", true, { preservePose: true });
    expect(scene.getObjectByName("mascot").visible).toBe(false);
    walk.update("thirdPerson", "#536bd6", true, options);
    expect(walk.camera.position.toArray()).toEqual(beforeEditing);
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).toArray()).toEqual(thirdPersonDirection);
    walk.update("firstPerson", "#536bd6", true, options);
    expect(walk.camera.position.toArray()).toEqual(before);
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).toArray()).toEqual(direction);

    walk.update("front", "#536bd6");
    walk.update("firstPerson", "#536bd6", true, options);
    expect(walk.camera.position.toArray()).toEqual(arrival);
  } finally { walk.dispose(); }
});

test("decorating keeps a legal pose across a room revision, but returns to the entrance if a new object blocks it", () => {
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  let room = { ...createInitialRoom("band"), items: [] };
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  const options = { preservePose: true };
  try {
    walk.update("firstPerson", room.avatarColor, true, options);
    walk.command("forward");
    walk.command("turnLeft");
    const before = walk.camera.position.clone();
    walk.update("perspective", room.avatarColor, true, options);
    room = { ...room, version: room.version + 1 };
    walk.update("perspective", room.avatarColor, true, options);
    walk.update("firstPerson", room.avatarColor, true, options);
    expect(walk.camera.position.toArray()).toEqual(before.toArray());

    walk.update("perspective", room.avatarColor, true, options);
    const position = { x: before.x, z: before.z };
    room = { ...room, items: [{ id: "new-table", kind: "gameTable", rotation: 0, ...position }] };
    expect(isWalkablePosition(position, room)).toBe(false);
    walk.update("perspective", room.avatarColor, true, options);
    walk.update("firstPerson", room.avatarColor, true, options);
    const { x, z } = walk.camera.position;
    expect(isWalkablePosition({ x, z }, room)).toBe(true);
    expect([x, z]).not.toEqual([before.x, before.z]);
  } finally { walk.dispose(); }
});

test("held movement stops on blur, keyup, mode exit and disposal", () => {
  const { container, walk } = setup();
  walk.update("firstPerson", "#536bd6");
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
  advance(100); advance(150);
  expect(walk.camera.position.z).toBeLessThan(PLAYER.spawn.z);
  window.dispatchEvent(new Event("blur"));
  expect(frames.size).toBe(0);
  const stopped = walk.camera.position.z;
  advance(200);
  expect(walk.camera.position.z).toBe(stopped);
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  container.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" }));
  expect(frames.size).toBe(0);
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  walk.update("perspective", "#536bd6");
  expect(frames.size).toBe(0);
  walk.update("firstPerson", "#536bd6");
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  walk.dispose();
  expect(frames.size).toBe(0);
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  expect(frames.size).toBe(0);
});

test("an open overlay releases drag capture and stops movement and shortcuts without moving the camera", () => {
  const { container, walk } = setup();
  const surface = document.createElement("canvas");
  container.append(surface);
  surface.setPointerCapture = jest.fn();
  surface.hasPointerCapture = jest.fn(() => true);
  surface.releasePointerCapture = jest.fn();
  const pressW = () => container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  try {
    walk.update("firstPerson", "#536bd6");
    walk.onDown({ currentTarget: surface, pointerType: "touch", pointerId: 3, clientX: 100, clientY: 100 });
    pressW();
    advance(100); advance(150);
    const position = walk.camera.position.clone();
    const direction = walk.camera.getWorldDirection(new THREE.Vector3());
    walk.setInputBlocked(true);
    expect(surface.releasePointerCapture).toHaveBeenCalledWith(3);
    expect(frames.size).toBe(0);
    pressW();
    walk.onDown({ currentTarget: surface, pointerType: "touch", pointerId: 4, clientX: 100, clientY: 100 });
    walk.onMove({ pointerType: "touch", pointerId: 4, clientX: 160, clientY: 100 });
    walk.command("turnRight");
    walk.command("forward");
    walk.command("jump");
    expect(surface.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    expect(walk.camera.position.toArray()).toEqual(position.toArray());
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).toArray()).toEqual(direction.toArray());
    walk.setInputBlocked(false);
    expect(frames.size).toBe(0);
    pressW();
    advance(250); advance(300);
    expect(walk.camera.position.z).toBeLessThan(position.z);
  } finally { walk.dispose(); }
});

test("WASD resumes from restored HUD focus without taking over chat input or native button keys", () => {
  const { container, walk } = setup();
  const studio = document.createElement("div");
  studio.className = "space-studio";
  const trigger = document.createElement("button");
  const chatInput = document.createElement("textarea");
  studio.append(container, trigger, chatInput);
  document.body.append(studio);
  const press = (target, type, code, key = "") => target.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.setInputBlocked(true);
    chatInput.focus();
    expect(press(chatInput, "keydown", "KeyW")).toBe(true);
    expect(frames.size).toBe(0);

    trigger.focus();
    walk.setInputBlocked(false);
    expect(press(trigger, "keydown", "Space", " ")).toBe(true);
    expect(press(trigger, "keydown", "Enter", "Enter")).toBe(true);
    expect(press(trigger, "keydown", "KeyW")).toBe(false);
    advance(100); advance(150);
    expect(walk.camera.position.z).toBeLessThan(PLAYER.spawn.z);
    expect(trigger).toHaveFocus();
    chatInput.focus();
    expect(frames.size).toBe(0);
    expect(press(chatInput, "keydown", "KeyW")).toBe(true);

    chatInput.remove();
    expect(press(document.body, "keydown", "KeyW")).toBe(false);
    press(document.body, "keyup", "KeyW");
    expect(frames.size).toBe(0);
  } finally { walk.dispose(); }
});

test("third person camera pulls forward instead of crossing a wall behind the player", () => {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 0.2), new THREE.MeshBasicMaterial());
  wall.position.set(PLAYER.spawn.x, 4, PLAYER.spawn.z + 1.5);
  wall.updateMatrixWorld(true);
  const { walk } = setup([wall]);
  walk.update("thirdPerson", "#536bd6");
  expect(walk.camera.position.z).toBeLessThan(wall.position.z - 0.1);
  expect(walk.camera.position.z).toBeGreaterThan(PLAYER.spawn.z);
  walk.dispose(); wall.geometry.dispose(); wall.material.dispose();
});

test("look controls and reset restore an upright, correctly sized eye camera", () => {
  const { walk } = setup();
  walk.update("firstPerson", "#536bd6");
  walk.command("turnRight"); walk.command("lookUp"); walk.command("forward");
  const direction = walk.camera.getWorldDirection(new THREE.Vector3());
  expect(direction.x).toBeGreaterThan(0);
  expect(direction.y).toBeGreaterThan(0);
  walk.command("reset");
  expect(walk.camera.position.x).toBe(PLAYER.spawn.x);
  expect(walk.camera.position.z).toBe(PLAYER.spawn.z);
  expect(walk.camera.getWorldDirection(new THREE.Vector3()).y).toBeCloseTo(0);
  walk.resize(390, 700);
  expect(walk.camera.aspect).toBeCloseTo(390 / 700);
  walk.dispose();
});

test("climbing stairs lift both eye camera and third-person avatar onto the mezzanine", () => {
  const CLIMBING = getRoomLayout("climbing");
  const { walk, scene, onPosition } = setup();
  walk.update("firstPerson", "#536bd6");
  for (let step = 0; step < 3; step += 1) walk.command("forward");
  for (let step = 0; step < 16; step += 1) walk.command("right");
  for (let step = 0; step < 10; step += 1) walk.command("forward");
  expect(walk.camera.position.y).toBeGreaterThan(PLAYER.eyeHeight + 1);
  expect(walk.camera.position.y).toBeLessThan(PLAYER.eyeHeight + CLIMBING.mezzanine.height);
  for (let step = 0; step < 5; step += 1) walk.command("forward");
  expect(walk.camera.position.y).toBeCloseTo(PLAYER.eyeHeight + CLIMBING.mezzanine.height);
  expect(onPosition).toHaveBeenLastCalledWith(expect.objectContaining({ zone: "중층 라운지" }));
  walk.update("thirdPerson", "#536bd6");
  expect(scene.getObjectByName("mascot").position.y).toBeCloseTo(CLIMBING.mezzanine.height);
  walk.command("reset");
  expect(scene.getObjectByName("mascot").position.y).toBe(0);
  walk.dispose();
});


test("boardgame left stairs raise first-person eyes and allow returning to the ground floor", () => {
  const BOARDGAME = getRoomLayout("boardgame");
  const { walk, scene, onPosition } = setup([], "boardgame");
  walk.update("firstPerson", "#536bd6");
  for (let i = 0; i < 3; i++) walk.command("forward");
  for (let i = 0; i < 10; i++) walk.command("left");
  for (let i = 0; i < 18; i++) walk.command("forward");
  expect(walk.camera.position.y).toBeCloseTo(PLAYER.eyeHeight + BOARDGAME.mezzanine.height);
  expect(onPosition).toHaveBeenLastCalledWith(expect.objectContaining({ zone: "중층 라운지" }));
  walk.update("thirdPerson", "#536bd6");
  expect(scene.getObjectByName("mascot").position.y).toBeCloseTo(BOARDGAME.mezzanine.height);
  for (let i = 0; i < 18; i++) walk.command("backward");
  expect(scene.getObjectByName("mascot").position.y).toBe(0);
  walk.dispose();
});


test("functional sprites never participate in third-person wall collision", () => {
  const group = new THREE.Group();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
  const raycast = jest.spyOn(sprite, "raycast");
  group.add(sprite);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 0.2), new THREE.MeshBasicMaterial());
  wall.position.set(PLAYER.spawn.x, 4, PLAYER.spawn.z + 1.5);
  group.add(wall);
  group.updateMatrixWorld(true);
  const { walk } = setup([group]);
  try {
    expect(() => walk.update("thirdPerson", "#536bd6")).not.toThrow();
    expect(raycast).not.toHaveBeenCalled();
    expect(walk.camera.position.z).toBeLessThan(wall.position.z - 0.1);
  } finally { walk.dispose(); wall.geometry.dispose(); wall.material.dispose(); sprite.material.dispose(); }
});

test("a third-person visitor starts at the same entrance as a first-person visitor", () => {
  const { walk } = setup([], "boardgame");
  try {
    const options = { playing: true, preservePose: true };
    walk.update("front", "#536bd6");
    walk.update("thirdPerson", "#536bd6", true, options);
    walk.update("firstPerson", "#536bd6", true, options);
    const arrival = walk.camera.position.clone();
    walk.update("front", "#536bd6");
    walk.update("firstPerson", "#536bd6", true, options);
    expect(arrival.toArray()).toEqual(walk.camera.position.toArray());
  } finally { walk.dispose(); }
});

test("visiting from the web hero starts in the yard facing the entrance and pauses input during the flight", () => {
  const { walk, container } = setup([], "boardgame");
  walk.update("front", "#536bd6");
  walk.update("firstPerson", "#536bd6", false);
  const arrival = walk.camera.position.clone();
  expect(arrival.z).toBeGreaterThan(PLAYER.spawn.z + 5);
  expect(arrival.y).toBe(PLAYER.eyeHeight);
  expect(walk.camera.getWorldDirection(new THREE.Vector3()).z).toBeLessThan(-0.9);
  container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
  expect(frames.size).toBe(0);
  walk.update("firstPerson", "#536bd6");
  walk.command("forward");
  expect(walk.camera.position.z).toBeLessThan(arrival.z);
  walk.update("front", "#536bd6");
  walk.update("firstPerson", "#536bd6");
  expect(walk.camera.position.toArray()).toEqual(arrival.toArray());
  walk.dispose();
});

test.each([false, true])(
  "defers snow footstep audio until the first control input (snowy yard: %s)", snowy => {
    const base = createInitialRoom("climbing");
    const room = bindRoomBlueprint(base, {
      blueprintRef: { templateKey: base.template, version: base.version },
      geometry: { ...getRoomLayout(base), christmasScenery: snowy ? {} : null },
      spawn: PLAYER.spawn
    });
    const original = window.AudioContext;
    window.AudioContext = jest.fn(() => { throw new Error("Audio unavailable"); });
    const { walk, container } = setup([], "climbing", { getRoom: () => room });
    try {
      walk.update("front", "#536bd6");
      walk.requestVisitPointerLock();
      expect(window.AudioContext).not.toHaveBeenCalled();
      walk.update("firstPerson", "#536bd6");
      container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
      expect(window.AudioContext).toHaveBeenCalledTimes(snowy ? 1 : 0);
    } finally {
      walk.dispose();
      if (original) window.AudioContext = original;
      else delete window.AudioContext;
    }
  }
);

test("mouse movement over the scene still works on the first visit if pointer lock is denied", () => {
  const { walk, container } = setup();
  container.requestPointerLock = () => document.dispatchEvent(new Event("pointerlockerror"));
  const direction = () => walk.camera.getWorldDirection(new THREE.Vector3()).x;
  const move = (target) => {
    const event = new MouseEvent("mousemove", { bubbles: true });
    Object.defineProperty(event, "movementX", { value: 35 });
    target.dispatchEvent(event);
  };
  try {
    walk.update("front", "#536bd6");
    walk.requestVisitPointerLock();
    walk.update("firstPerson", "#536bd6", false, { allowFlightLook: true });
    move(document.body);
    expect(direction()).toBeCloseTo(0);
    move(container);
    expect(direction()).toBeGreaterThan(0.1);
    walk.update("firstPerson", "#536bd6");
    container.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    const released = direction();
    move(container);
    expect(direction()).toBeCloseTo(released);
  } finally {
    walk.dispose();
  }
});

test("the visit locks the pointer through the camera flight and rotates until Escape releases it", () => {
  const { walk, container } = setup();
  let owner = null;
  const changeOwner = (element) => {
    owner = element;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = jest.fn(() => changeOwner(null));
  container.requestPointerLock = jest.fn(() => changeOwner(container));
  const direction = () => walk.camera.getWorldDirection(new THREE.Vector3()).x;
  const mouseMove = () => {
    const event = new MouseEvent("mousemove", { clientX: 1280, clientY: 100 });
    Object.defineProperty(event, "movementX", { value: 35 });
    document.dispatchEvent(event);
  };
  const keyDown = (key, code = key) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
  try {
    walk.update("front", "#536bd6");
    walk.requestVisitPointerLock();
    expect(owner).toBe(container);
    expect(container).toHaveFocus();

    walk.update("front", "#536bd6", false);
    walk.update("firstPerson", "#536bd6", false, { allowFlightLook: true });
    expect(owner).toBe(container);
    mouseMove();
    expect(direction()).toBeGreaterThan(0.1);
    keyDown("w", "KeyW");
    expect(frames.size).toBe(0);

    walk.update("firstPerson", "#536bd6");
    expect(container.requestPointerLock).toHaveBeenCalledTimes(1);
    mouseMove();
    expect(direction()).toBeGreaterThan(0.1);
    const firstTurn = direction();
    mouseMove();
    expect(direction()).toBeGreaterThan(firstTurn);
    container.focus();
    keyDown("w", "KeyW");
    changeOwner(null);
    expect(frames.size).toBe(0);
    const unlockedDirection = direction();
    mouseMove();
    expect(direction()).toBeCloseTo(unlockedDirection);
    expect(walk.active()).toBe(true);
    expect(container.requestPointerLock).toHaveBeenCalledTimes(1);

    walk.update("thirdPerson", "#536bd6");
    walk.command("lockPointer");
    expect(owner).toBe(container);
    walk.setInputBlocked(true);
    expect(owner).toBeNull();
    keyDown("Enter");
    expect(owner).toBeNull();
    walk.setInputBlocked(false);
    keyDown("Enter");
    expect(owner).toBe(container);
    keyDown("Escape");
    expect(owner).toBeNull();
    expect(walk.active()).toBe(true);
    keyDown("Enter");
    walk.update("perspective", "#536bd6");
    expect(owner).toBeNull();
  } finally {
    walk.dispose();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});

test("returning to the tab resumes mouse look without restarting held keys or overriding Escape", () => {
  jest.useFakeTimers({ doNotFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  const { walk, container } = setup();
  let owner = null;
  let focused = true;
  let hidden = false;
  jest.spyOn(document, "hasFocus").mockImplementation(() => focused);
  jest.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  const changeOwner = (element) => {
    owner = element;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = jest.fn(() => changeOwner(null));
  container.requestPointerLock = jest.fn(() => changeOwner(container));
  const changeTab = (away) => {
    hidden = away;
    if (away) {
      focused = false;
      window.dispatchEvent(new Event("blur"));
    }
    document.dispatchEvent(new Event("visibilitychange"));
    if (!away) {
      focused = true;
      window.dispatchEvent(new Event("focus"));
    }
  };
  try {
    walk.update("firstPerson", "#536bd6");
    walk.command("lockPointer");
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    expect(frames.size).toBe(1);
    changeTab(true);
    expect(owner).toBeNull();
    expect(frames.size).toBe(0);
    changeTab(false);
    expect(owner).toBe(container);
    expect(frames.size).toBe(0);
    const mouseMove = new MouseEvent("mousemove");
    Object.defineProperty(mouseMove, "movementX", { value: 35 });
    document.dispatchEvent(mouseMove);
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.1);

    // Chrome emits the unlock before updating focus or visibility on tab switch.
    changeOwner(null);
    changeTab(true);
    jest.runOnlyPendingTimers();
    changeTab(false);
    expect(owner).toBe(container);
    container.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    changeTab(true);
    changeTab(false);
    expect(owner).toBeNull();
    expect(container.requestPointerLock).toHaveBeenCalledTimes(3);

    walk.command("lockPointer");
    changeOwner(null);
    jest.runOnlyPendingTimers();
    changeTab(true);
    changeTab(false);
    expect(owner).toBeNull();
    expect(container.requestPointerLock).toHaveBeenCalledTimes(4);
  } finally {
    walk.dispose();
    jest.useRealTimers();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});

test("a held joystick moves continuously at the selected speed and releases on input blocking", () => {
  const { walk } = setup();
  try {
    walk.update("firstPerson", "#536bd6");
    const before = walk.camera.position.clone();
    walk.setStick(0.3, 0.4);
    advance(100);
    const first = walk.camera.position.clone();
    advance(150);
    expect(before.z).toBeGreaterThan(first.z);
    expect(walk.camera.position.z).toBeCloseTo(first.z - PLAYER.speed * 0.05 * 0.3);
    expect(walk.camera.position.x).toBeCloseTo(first.x + PLAYER.speed * 0.05 * 0.4);
    const beforeRun = walk.camera.position.z;
    walk.setStick(1, 0, true);
    advance(200);
    expect(walk.camera.position.z).toBeCloseTo(beforeRun - PLAYER.speed * 0.05 * 1.7);
    walk.setStick(0, 0);
    const released = walk.camera.position.clone();
    advance(250);
    expect(walk.camera.position.toArray()).toEqual(released.toArray());
    walk.setStick(1, 0);
    walk.setInputBlocked(true);
    walk.setStick(1, 0);
    walk.setInputBlocked(false);
    advance(300);
    expect(walk.camera.position.toArray()).toEqual(released.toArray());
  } finally { walk.dispose(); }
});

test("touch can drag to look without locking the pointer", () => {
  const { walk, container } = setup();
  container.requestPointerLock = jest.fn();
  const surface = { setPointerCapture: jest.fn() };
  walk.update("firstPerson", "#536bd6");
  walk.onDown({ currentTarget: surface, pointerType: "touch", pointerId: 1, clientX: 100, clientY: 100 });
  walk.onMove({ pointerType: "touch", pointerId: 1, clientX: 135, clientY: 100 });
  expect(walk.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.1);
  expect(container.requestPointerLock).not.toHaveBeenCalled();
  walk.dispose();
});

test.each(["firstPerson", "thirdPerson"])("%s keeps mouse look locked while choosing a plant action with number keys", (view) => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const plant = itemInteraction({ id: "qa-plant", kind: "plant", scaleY: 2, rotation: 0, x: PLAYER.spawn.x, z: PLAYER.spawn.z - 1.2 }, 0, false, room);
  const scene = new THREE.Scene();
  const container = document.body.appendChild(document.createElement("div"));
  container.tabIndex = 0;
  const onInteract = jest.fn();
  const walker = createWalkthrough(scene, container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(), getInteractionTargets: () => [plant], onInteract
  });
  let owner = null;
  const changeOwner = (element) => {
    owner = element;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = jest.fn(() => changeOwner(null));
  container.requestPointerLock = jest.fn(() => changeOwner(container));
  const press = (key, code = key) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
  try {
    walker.update(view, room.avatarColor, true, { playing: true });
    press("Enter");
    expect(owner).toBe(container);
    press("e", "KeyE");
    expect(owner).toBe(container);
    press("1", "Digit1");
    expect(onInteract).toHaveBeenCalledWith(plant, expect.objectContaining({ id: "water" }));
    expect(owner).toBe(container);
    expect(container).toHaveFocus();

    const direction = () => walker.camera.getWorldDirection(new THREE.Vector3()).x;
    const beforeTurn = direction();
    const mouseMove = new MouseEvent("mousemove");
    Object.defineProperty(mouseMove, "movementX", { value: 35 });
    document.dispatchEvent(mouseMove);
    expect(direction()).toBeGreaterThan(beforeTurn + 0.1);
    const avatar = scene.getObjectByName("mascot");
    const beforeWalk = avatar.position.z;
    press("s", "KeyS");
    advance(100);
    expect(avatar.position.z).toBeGreaterThan(beforeWalk);
    container.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyS" }));

    walker.command("reset");
    press("e", "KeyE");
    expect(owner).toBe(container);
    press("e", "KeyE");
    expect(owner).toBe(container);
    press("e", "KeyE");
    press("2", "Digit2");
    expect(onInteract).toHaveBeenCalledWith(plant, expect.objectContaining({ id: "flowerPink" }));
    expect(owner).toBe(container);
    expect(container.requestPointerLock).toHaveBeenCalledTimes(1);
    expect(document.exitPointerLock).not.toHaveBeenCalled();
    press("Escape");
    expect(owner).toBeNull();
  } finally {
    walker.dispose();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});

test("Shift increases held movement speed and Space completes one jump even after keyup", () => {
  const { walk, container } = setup();
  const key = (type, code, repeat = false) => container.dispatchEvent(new KeyboardEvent(type, { code, repeat }));
  walk.update("firstPerson", "#536bd6");
  key("keydown", "KeyW");
  advance(100); advance(150);
  key("keyup", "KeyW");
  const walkDistance = PLAYER.spawn.z - walk.camera.position.z;
  walk.command("reset");
  key("keydown", "ShiftLeft");
  expect(frames.size).toBe(0);
  key("keydown", "KeyW");
  advance(200); advance(250);
  key("keyup", "KeyW");
  key("keyup", "ShiftLeft");
  expect(PLAYER.spawn.z - walk.camera.position.z).toBeCloseTo(walkDistance * 1.7);

  key("keydown", "Space");
  key("keyup", "Space");
  for (let time = 300; time <= 650; time += 50) advance(time);
  const apex = walk.camera.position.y;
  expect(apex).toBeGreaterThan(PLAYER.eyeHeight + 0.5);
  key("keydown", "Space");
  advance(700);
  expect(walk.camera.position.y).toBeLessThan(apex);
  for (let time = 750; time <= 1100; time += 50) {
    key("keydown", "Space", true);
    advance(time);
  }
  expect(walk.camera.position.y).toBe(PLAYER.eyeHeight);
  for (let time = 1150; time <= 1350; time += 50) advance(time);
  expect(walk.camera.position.y).toBe(PLAYER.eyeHeight);
  expect(frames.size).toBe(0);
  walk.dispose();
});


test.each([
  ["table", .9, 1.5, 24],
  ["musicConsole", .925, .8, 22],
  ["bench", .78, .8, 19],
  ["roundChair", .62, 1.4, 20],
  ["startrackPlanterBench", .49, 3.3, 22]
])("Space and forward land on %s and let the walker step down", (kind, height, depth, movingFrames) => {
  const asset = { id: "jump-test", kind, x: PLAYER.spawn.x, z: PLAYER.spawn.z - depth / 2 - .35, rotation: 0 };
  const room = { ...createInitialRoom("lounge"), items: [asset] };
  const { walk, container } = setup([], "lounge", { getRoom: () => room });
  const key = (type, code) => container.dispatchEvent(new KeyboardEvent(type, { code }));
  let time = 0;
  const framesFor = count => { for (let i = 0; i < count; i++) advance(time += 16); };
  try {
    walk.update("firstPerson", room.avatarColor);
    key("keydown", "KeyW");
    framesFor(20);
    expect(walk.camera.position.z).toBeGreaterThan(asset.z + depth / 2);
    key("keydown", "Space");
    framesFor(movingFrames);
    key("keyup", "KeyW");
    framesFor(32);
    expect(walk.camera.position.y).toBeCloseTo(PLAYER.eyeHeight + height);
    key("keydown", "KeyW");
    framesFor(130);
    expect(walk.camera.position.y).toBeCloseTo(PLAYER.eyeHeight);
    expect(walk.camera.position.z).toBeLessThan(asset.z - depth / 2);
  } finally {
    walk.dispose();
  }
});

test.each(["firstPerson", "thirdPerson"])("%s requires a nearby target under the camera's aim before E can interact", (view) => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const front = lightInteraction({ x: PLAYER.spawn.x, y: 1.35, z: PLAYER.spawn.z - 1.05 });
  const back = { ...lightInteraction({ x: PLAYER.spawn.x, y: 1.35, z: PLAYER.spawn.z + 0.8 }), id: "back" };
  const container = document.createElement("div");
  const onInteract = jest.fn();
  const onInteractionChange = jest.fn();
  const walk = createWalkthrough(new THREE.Scene(), container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(),
    getInteractionTargets: () => [back, front], onInteractionChange, onInteract
  });
  const pressE = () => container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
  try {
    walk.update(view, room.avatarColor);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: front }));
    pressE();
    expect(onInteract).toHaveBeenLastCalledWith(front);

    walk.command("turnRight");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: null }));
    pressE();
    expect(onInteract).toHaveBeenCalledTimes(1);

    for (let step = 0; step < 8; step += 1) walk.command("turnRight");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: back }));
    pressE();
    expect(onInteract).toHaveBeenLastCalledWith(back);
  } finally {
    walk.dispose();
  }
});

test("a cursor can click a nearby object, and dragging from it leaves the camera and object alone", () => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const target = lightInteraction({ x: PLAYER.spawn.x, y: 1.35, z: PLAYER.spawn.z - 1.05 });
  const container = document.createElement("div");
  const onInteract = jest.fn();
  const walk = createWalkthrough(new THREE.Scene(), container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(), getInteractionTargets: () => [target], onInteract
  });
  const surface = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture: jest.fn(), hasPointerCapture: () => true, releasePointerCapture: jest.fn()
  };
  const pointer = { currentTarget: surface, button: 0, pointerType: "mouse", pointerId: 1, clientX: 200, clientY: 200 };
  try {
    walk.update("firstPerson", room.avatarColor, true, { playing: true });
    walk.onDown(pointer);
    walk.onUp({ ...pointer, type: "pointerup" });
    expect(onInteract).toHaveBeenCalledWith(target);

    const direction = walk.camera.getWorldDirection(new THREE.Vector3());
    walk.onDown(pointer);
    walk.onMove({ ...pointer, clientX: 206 });
    walk.onUp({ ...pointer, type: "pointerup", clientX: 206 });
    expect(onInteract).toHaveBeenCalledTimes(1);
    expect(walk.camera.getWorldDirection(new THREE.Vector3())).toEqual(direction);
  } finally {
    walk.dispose();
  }
});

test("the cursor highlights the neighboring Startrack seat and E sits in the highlighted seat", () => {
  const plan = blueprint("startrack", 19);
  const [closest, neighbor] = [156, 157].map(number => plan.defaultRoom.items.find(item => item.id === "floor-seat-" + number));
  const room = createInitialRoom("startrack", { blueprint: { ...plan, spawn: { x: closest.x + 1.25, y: 0, z: closest.z } } });
  const targets = [closest, neighbor].map(item => itemInteraction(item, 0, false, room));
  const onInteractionChange = jest.fn();
  const { container, scene, walk } = setup([], "startrack", {
    getRoom: () => room, getInteractionTargets: () => targets, onInteractionChange
  });
  try {
    walk.update("thirdPerson", room.avatarColor, true, { playing: true });
    for (let step = 0; step < 4; step += 1) walk.command("turnLeft");
    expect(onInteractionChange.mock.lastCall[0].target.id).toBe(closest.id);

    const seat = targets[1].seatAnchors[0];
    walk.camera.updateMatrixWorld();
    const aim = new THREE.Vector3(seat.x, seat.y, seat.z).project(walk.camera);
    const pointer = { pointerId: 1, pointerType: "mouse", clientX: (aim.x + 1) * 200, clientY: (1 - aim.y) * 200,
      currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) } };
    walk.onMove(pointer);
    expect(onInteractionChange.mock.lastCall[0].target.id).toBe(neighbor.id);
    const prompt = document.createElement("button");
    prompt.className = "space-studio__interaction-prompt";
    walk.onLeave({ relatedTarget: prompt });
    expect(onInteractionChange.mock.lastCall[0].target.id).toBe(neighbor.id);
    walk.onLeave();
    expect(onInteractionChange.mock.lastCall[0].target.id).toBe(closest.id);
    walk.onMove(pointer);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
    for (let time = 0; time <= 800; time += 16) advance(time);
    expect(onInteractionChange.mock.lastCall[0].target.action).toBe("space_seat_stand");
    expect(scene.getObjectByName("mascot").position.z).toBeCloseTo(seat.z);
  } finally {
    walk.dispose();
  }
});

test("touch use can reach a low object ahead without aiming directly at it", () => {
  const matchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
  Object.defineProperty(window, "matchMedia", { configurable: true, value: query => ({ matches: query === "(pointer: coarse)" }) });
  const onInteractionChange = jest.fn(), onInteract = jest.fn();
  const target = { ...lightInteraction({ x: PLAYER.spawn.x + 0.35, y: 0.5, z: PLAYER.spawn.z - 1.05 }), floor: 0 };
  const behind = { ...target, id: "behind", x: PLAYER.spawn.x, z: PLAYER.spawn.z + 0.5 };
  const { walk } = setup([], "lounge", { getInteractionTargets: () => [behind, target], onInteractionChange, onInteract });
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target }));
    walk.command("interact");
    expect(onInteract).toHaveBeenCalledWith(target);
  } finally {
    walk.dispose();
    Object.defineProperty(window, "matchMedia", matchMedia);
  }
});

test("a server wave stays on the right side of a narrow first-person camera and expires", () => {
  const { walk, scene } = setup();
  const connection = { command: jest.fn(), move: jest.fn() };
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0, locomotion: "idle",
    seat: null, heldItemId: null, emote: { kind: "wave", startedAt: 1000, expiresAt: 2100 }, pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "wave", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.camera.aspect = 0.62;
    walk.camera.updateProjectionMatrix();
    walk.setRealtime({ connection, store: { getState: () => state, serverNow: () => 1000 + performance.now() } });
    walk.applyRealtimeState(state);
    const hand = scene.getObjectByName("first-person-grip");
    const screen = hand.position.clone().project(walk.camera);
    expect(screen.x).toBeGreaterThan(0);
    expect(screen.x).toBeLessThan(0.8);
    expect(Math.abs(screen.y)).toBeLessThan(0.8);
    const rotation = hand.quaternion.clone();
    advance(260);
    expect(hand.quaternion.angleTo(rotation)).toBeGreaterThan(0.05);
    advance(1101);
    expect(hand.parent).toBeNull();
    expect(connection.command).not.toHaveBeenCalled();
  } finally { walk.dispose(); }
});

test("a Christmas visitor can wave and throw a local snowball which clears on exit", () => {
  const onInteractionChange = jest.fn();
  const { walk, scene } = setup([], "lounge", { hasChristmasEvent: () => true, onInteractionChange });
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ canPracticeSnowball: true }));
    walk.command("greet");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedback: "손을 흔들었어요." }));
    expect(scene.getObjectByName("first-person-grip")).toBeDefined();
    walk.command("toggleSnowball");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ snowballSelected: true }));
    expect(scene.getObjectByName("room-play-0")).toBeUndefined();
    const surface = { setPointerCapture: jest.fn(), hasPointerCapture: () => false };
    const touch = { currentTarget: surface, button: 0, pointerType: "touch", pointerId: 1, clientX: 180, clientY: 160 };
    walk.onDown(touch);
    walk.onUp({ ...touch, type: "pointerup" });
    const snowball = scene.getObjectByName("room-play-0");
    expect(snowball?.visible).toBe(true);
    advance(400);
    expect(snowball.position.z).toBeLessThan(walk.camera.position.z - 1);
    walk.command("toggleSnowball");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ snowballSelected: false }));
    walk.update("front", "#536bd6");
    expect(snowball.parent).toBe(null);
    expect(scene.getObjectByName("first-person-grip")).toBeUndefined();
  } finally { walk.dispose(); }
});

test("a short touch on the room swings once, while a drag, hold, or cancelled touch does not", () => {
  const { walk, scene } = setup([], "lounge", { hasChristmasEvent: () => true });
  const surface = { setPointerCapture: jest.fn(), hasPointerCapture: () => false };
  const touch = { currentTarget: surface, button: 0, pointerType: "touch", pointerId: 1, clientX: 180, clientY: 160 };
  const release = { ...touch, type: "pointerup" };
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.onDown(touch);
    walk.onMove({ ...touch, clientX: 215 });
    walk.onUp({ ...release, clientX: 215 });
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.1);
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();

    walk.onDown(touch);
    advance(400);
    walk.onUp(release);
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();

    walk.onDown(touch);
    walk.onUp({ ...release, type: "pointercancel" });
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();

    const hitTest = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true, value: () => document.createElement("button")
    });
    try {
      walk.onDown(touch);
      walk.onUp(release);
      expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();
    } finally {
      if (hitTest) Object.defineProperty(document, "elementFromPoint", hitTest);
      else delete document.elementFromPoint;
    }

    walk.onDown(touch);
    const before = walk.camera.quaternion.clone();
    walk.onMove({ ...touch, clientX: 184 });
    walk.onUp({ ...release, clientX: 184 });
    expect(walk.camera.quaternion.angleTo(before)).toBeCloseTo(0.02, 5);
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();

    walk.onDown(touch);
    walk.onMove({ ...touch, clientX: 182 });
    walk.onUp({ ...release, clientX: 182 });
    const effect = scene.getObjectByName("room-play-400");
    expect(effect?.getObjectByName("first-person-thumb")).toBeDefined();
    walk.onUp(release);
    expect(scene.getObjectByName("room-play-400")).toBe(effect);
  } finally { walk.dispose(); }
});

test.each(["pointerup", "pointercancel", "lostpointercapture"])(
  "passes camera control to the remaining finger after %s without jumping or firing", type => {
    const { walk, scene } = setup([], "lounge", { hasChristmasEvent: () => true });
    const surface = { setPointerCapture: jest.fn(), hasPointerCapture: () => false };
    const finger = (pointerId, clientX) => ({
      currentTarget: surface, button: 0, pointerType: "touch", pointerId, clientX, clientY: 150
    });
    try {
      walk.update("firstPerson", "#536bd6", true, { playing: true });
      walk.onDown(finger(1, 200));
      walk.onMove(finger(1, 212));
      walk.onDown(finger(2, 470));
      expect(surface.setPointerCapture).toHaveBeenCalledWith(2);
      const before = walk.camera.quaternion.clone();
      walk.onMove(finger(2, 500));
      walk.onUp({ ...finger(1, 212), type });
      walk.onUp({ ...finger(1, 212), type: "lostpointercapture" });
      expect(walk.camera.quaternion.equals(before)).toBe(true);
      walk.onMove(finger(2, 501));
      expect(walk.camera.quaternion.angleTo(before)).toBeCloseTo(0.005, 5);
      walk.onUp({ ...finger(2, 501), type: "pointerup" });
      expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();
    } finally { walk.dispose(); }
  }
);

test("a second finger lifting early or an input block cannot leave a stale drag or trigger a tap", () => {
  const { walk, scene, container } = setup([], "lounge", { hasChristmasEvent: () => true });
  const canvas = container.appendChild(document.createElement("canvas"));
  canvas.setPointerCapture = jest.fn();
  canvas.hasPointerCapture = () => true;
  canvas.releasePointerCapture = jest.fn();
  const first = { currentTarget: canvas, button: 0, pointerType: "touch", pointerId: 1, clientX: 200, clientY: 150 };
  const second = { ...first, pointerId: 2, clientX: 400 };
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.onDown(first);
    walk.onDown(second);
    walk.onUp({ ...second, type: "pointerup" });
    walk.onUp({ ...first, type: "pointerup" });
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();
    const before = walk.camera.quaternion.clone();
    canvas.releasePointerCapture.mockClear();
    walk.onDown(first);
    walk.onDown(second);
    walk.setInputBlocked(true);
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(2);
    walk.setInputBlocked(false);
    walk.onMove({ ...second, clientX: 440 });
    expect(walk.camera.quaternion.equals(before)).toBe(true);
    walk.onDown(first);
    walk.onMove({ ...first, clientX: 210 });
    expect(walk.camera.quaternion.angleTo(before)).toBeCloseTo(0.05, 5);
  } finally { walk.dispose(); }
});

test("touch play suppresses long-press selection without cancelling taps, input or dialogs", () => {
  const hud = document.body.appendChild(document.createElement("div"));
  hud.className = "group-clubhouse";
  const container = hud.appendChild(document.createElement("div"));
  const canvas = container.appendChild(document.createElement("canvas"));
  const stick = hud.appendChild(document.createElement("button"));
  stick.className = "clubhouse-walk-joystick";
  const thumb = stick.appendChild(document.createElement("span"));
  const action = hud.appendChild(document.createElement("button"));
  const input = hud.appendChild(document.createElement("input"));
  const dialog = hud.appendChild(document.createElement("div"));
  dialog.setAttribute("role", "dialog");
  const close = dialog.appendChild(document.createElement("button"));
  const room = createInitialRoom("lounge");
  const walk = createWalkthrough(new THREE.Scene(), container, { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  const allowed = (element, type) => element.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  try {
    expect(allowed(canvas, "touchstart")).toBe(true);
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    for (const target of [canvas, thumb]) {
      expect(allowed(target, "touchstart")).toBe(false);
      expect(allowed(target, "selectstart")).toBe(false);
    }
    expect(allowed(action, "touchstart")).toBe(true);
    expect(allowed(action, "selectstart")).toBe(false);
    for (const target of [input, close]) {
      expect(allowed(target, "touchstart")).toBe(true);
      expect(allowed(target, "selectstart")).toBe(true);
    }
    walk.setInputBlocked(true);
    expect(allowed(canvas, "touchstart")).toBe(true);
  } finally { walk.dispose(); }
  expect(allowed(canvas, "selectstart")).toBe(true);
});

test("a HUD swipe turns from the button origin and a later tap still works", () => {
  const hud = document.body.appendChild(document.createElement("div"));
  hud.className = "group-clubhouse";
  const container = hud.appendChild(document.createElement("div"));
  const canvas = container.appendChild(document.createElement("canvas"));
  canvas.setPointerCapture = jest.fn();
  canvas.hasPointerCapture = () => false;
  const button = hud.appendChild(document.createElement("button"));
  button.className = "room-canvas__touch-action";
  const icon = button.appendChild(document.createElement("span"));
  button.onclick = jest.fn();
  const room = createInitialRoom("lounge");
  const walk = createWalkthrough(new THREE.Scene(), container, { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  const send = (type, x, primary = true) => icon.dispatchEvent(Object.assign(new MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: x, clientY: 100, detail: 1
  }), { pointerType: "touch", pointerId: 7, isPrimary: primary }));
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    const before = walk.camera.quaternion.clone();
    send("pointerdown", 300);
    send("pointermove", 295);
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    send("pointermove", 275);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(7);
    expect(walk.camera.quaternion.angleTo(before)).toBeCloseTo(25 * 0.005, 5);
    const release = { currentTarget: canvas, pointerType: "touch", pointerId: 7, clientX: 200, clientY: 100 };
    walk.onMove(release);
    walk.onUp({ ...release, type: "pointerup" });
    expect(walk.camera.quaternion.angleTo(before)).toBeCloseTo(100 * 0.005, 5);
    send("click", 200);
    expect(button.onclick).not.toHaveBeenCalled();
    send("pointerdown", 300, false);
    send("pointerup", 300, false);
    send("click", 300, false);
    expect(button.onclick).toHaveBeenCalledTimes(1);
    send("pointerdown", 300);
    send("pointercancel", 300);
    send("pointermove", 310);
    walk.setInputBlocked(true);
    send("pointerdown", 300);
    send("pointermove", 320);
    expect(canvas.setPointerCapture).toHaveBeenCalledTimes(1);
  } finally { walk.dispose(); }
});

test("a directly tapped interaction takes priority over swinging", () => {
  const target = lightInteraction({ x: PLAYER.spawn.x, y: 1.35, z: PLAYER.spawn.z - 1.05 });
  const onInteract = jest.fn();
  const { walk, scene } = setup([], "lounge", { hasChristmasEvent: () => true, getInteractionTargets: () => [target], onInteract });
  const surface = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture: jest.fn(), hasPointerCapture: () => false
  };
  const touch = { currentTarget: surface, button: 0, pointerType: "touch", pointerId: 1, clientX: 200, clientY: 200 };
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.onDown(touch);
    walk.onUp({ ...touch, type: "pointerup" });
    expect(onInteract).toHaveBeenCalledWith(target);
    expect(scene.getObjectByName("first-person-thumb")).toBeUndefined();
  } finally { walk.dispose(); }
});

test("E toggles the nearest reachable seat and number keys change seated poses across views", () => {
  const room = createInitialRoom("lounge");
  const bench = { id: "qa-bench", kind: "bench", rotation: 0, x: PLAYER.spawn.x - 2.4, z: PLAYER.spawn.z };
  room.items = [bench];
  const target = itemInteraction(bench, 0, false, room);
  expect(itemInteraction(bench, 0, true, room)).toBeNull();
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  const stage = document.createElement("div");
  stage.className = "group-clubhouse";
  stage.dataset.hudPrompt = "bubble";
  stage.append(container);
  let interaction;
  const onInteractionShortcut = jest.fn().mockReturnValueOnce(true);
  const walk = createWalkthrough(scene, container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(),
    getInteractionTargets: () => [target], onInteractionShortcut, onInteractionChange: (state) => { interaction = state; }
  });
  try {
    const press = (key, code, repeat = false) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code, repeat }));
    walk.update("firstPerson", room.avatarColor);
    walk.command("left");
    for (let step = 0; step < 5; step += 1) walk.command("turnLeft");
    walk.command("lookDown");
    walk.command("lookDown");
    expect(interaction.target).toMatchObject({ id: target.id, aimedSeat: target.modelSeats[1] });
    const direction = walk.camera.getWorldDirection(new THREE.Vector3());
    press("e", "KeyE");
    expect(onInteractionShortcut).toHaveBeenCalledWith("interact", interaction.target);
    for (let time = 50; time <= 500; time += 50) advance(time);
    expect(interaction.target.id).toBe(target.id);
    expect(interaction.poseChoices).toBeNull();

    press("e", "KeyE");
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).toArray()).toEqual(direction.toArray());
    expect(interaction.menu).toBeNull();
    for (let time = 550; time <= 2500; time += 50) advance(time);
    expect(interaction.target.id).toBe("current-seat");
    expect(interaction.poseChoices.map(({ id }) => id)).toEqual(["cup", "book", "empty"]);
    const avatar = scene.getObjectByName("mascot");
    expect(avatar.position.x).toBeCloseTo(bench.x + 0.48);
    press("e", "KeyE", true);
    expect(interaction.target.id).toBe("current-seat");
    press("1", "Digit1");
    expect(interaction.held).toBe("cup");
    press("2", "Numpad2");
    expect(interaction.held).toBe("book");
    walk.update("thirdPerson", room.avatarColor, true, { playing: true });
    expect(parseFloat(stage.style.getPropertyValue("--interaction-y"))).toBeLessThan(50);
    expect(scene.getObjectByName("mascot").visible).toBe(true);
    expect(scene.getObjectByName("walk-prop").visible).toBe(true);
    press("3", "Digit3");
    expect(interaction.held).toBeNull();
    expect(scene.getObjectByName("walk-prop")).toBeUndefined();
    press("1", "Digit1");
    press("e", "KeyE");
    expect(interaction.target?.id).not.toBe("current-seat");
    expect(interaction.poseChoices).toBeNull();
    expect(interaction.held).toBe("cup");
    press("r", "KeyR");
    expect(interaction.held).toBeNull();
    walk.update("perspective", room.avatarColor);
    expect(scene.getObjectByName("walk-prop")).toBeUndefined();
  } finally {
    walk.dispose();
  }
});

test.each([
  ["wall switch", null, "전체 조명"],
  ["floor lamp", "floorLamp", "조명"],
  ["stage light", "stageLight", "조명"]
])("E toggles the shared %s without opening a menu", async (_name, kind, label) => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const position = { ...PLAYER.spawn, y: 0 };
  const location = { x: position.x, z: position.z - 1.05 };
  const target = kind
    ? itemInteraction({ id: kind, kind, ...location, rotation: 0 }, 0, false, room)
    : lightInteraction({ ...location, y: PLAYER.eyeHeight });
  const command = jest.fn().mockResolvedValue(undefined);
  const actor = { memberId: "1", avatarColor: room.avatarColor, position, yaw: 0, locomotion: "idle", pose: "relaxed" };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const onInteractionChange = jest.fn();
  const { walk, container } = setup([], "lounge", { getRoom: () => room, getInteractionTargets: () => [target], onInteractionChange });
  const pressE = (repeat = false) => container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", repeat }));
  try {
    walk.setRealtime({
      connection: { command, move: jest.fn() },
      store: { getState: () => state, serverNow: () => 1000 }
    });
    walk.update("firstPerson", room.avatarColor);
    walk.applyRealtimeState(state);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({
      target: expect.objectContaining({ label: `${label} 끄기`, action: "space_general_lighting_toggle" }), menu: null
    }));

    pressE();
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenLastCalledWith({ action: "TOGGLE", assetId: target.id });
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ menu: null }));
    await Promise.resolve();
    await Promise.resolve();

    state = { ...state, type: "ROOM_STATE", assets: { [target.id]: { on: false } } };
    walk.applyRealtimeState(state);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({
      target: expect.objectContaining({ label: `${label} 켜기` }), menu: null
    }));
    pressE(true);
    expect(command).toHaveBeenCalledTimes(1);
    pressE();
    expect(command).toHaveBeenCalledTimes(2);
    expect(command).toHaveBeenLastCalledWith({ action: "TOGGLE", assetId: target.id });
  } finally {
    walk.dispose();
  }
});

test("E opens and closes a shared fridge while numbers follow the server's door and item state", async () => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const position = { ...PLAYER.spawn, y: 0 };
  const target = itemInteraction({ id: "fridge", kind: "cafeFridge", x: position.x, z: position.z - 1.05, rotation: 0 }, 0, false, room);
  const command = jest.fn().mockResolvedValue(undefined);
  const actor = { memberId: "1", avatarColor: room.avatarColor, position, yaw: 0, locomotion: "idle", pose: "relaxed" };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const onInteractionChange = jest.fn();
  const { walk, container } = setup([], "lounge", { getRoom: () => room, getInteractionTargets: () => [target], onInteractionChange });
  const press = (key, code) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
  const updateDoor = (open) => {
    state = { ...state, type: "ROOM_STATE", assets: { fridge: { open } } };
    walk.applyRealtimeState(state);
  };
  try {
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 1000 } });
    walk.update("firstPerson", room.avatarColor);
    walk.applyRealtimeState(state);

    press("1", "Digit1");
    expect(command).not.toHaveBeenCalled();
    press("e", "KeyE");
    expect(command).toHaveBeenLastCalledWith({ action: "OPEN", assetId: "fridge" });
    press("2", "Digit2");
    expect(command).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();

    updateDoor(true);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({
      menu: null, target: expect.objectContaining({ label: "문 닫기", choices: [
        expect.objectContaining({ id: "take-tea" }), expect.objectContaining({ id: "take-cookie" })
      ] })
    }));
    press("2", "Digit2");
    expect(command).toHaveBeenLastCalledWith({ action: "TAKE", assetId: "fridge", kind: "cookie" });
    await Promise.resolve();
    await Promise.resolve();

    press("e", "KeyE");
    expect(command).toHaveBeenLastCalledWith({ action: "CLOSE", assetId: "fridge" });
    await Promise.resolve();
    await Promise.resolve();
    updateDoor(false);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({
      menu: null, target: expect.objectContaining({ label: "문 열기", choices: [] })
    }));

    updateDoor(true);
    walk.command("turnRight");
    walk.command("turnRight");
    walk.command("turnRight");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: null }));
    press("1", "Digit1");
    expect(command).toHaveBeenCalledTimes(3);
  } finally {
    walk.dispose();
  }
});

test.each([
  ["leafyPlant", false, "물 주기"],
  ["leafyPlant", true, "물 주기"],
  ["plant", true, "물 주기"],
  ["photoTripod", false, "사진 찍기"],
  ["photoTripod", true, "사진 찍기"]
])("E performs the single action on %s (shared: %s)", (kind, shared, label) => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const position = { ...PLAYER.spawn, y: 0 };
  const target = itemInteraction({ id: kind, kind, x: position.x, z: position.z - 1.05, rotation: 0 }, 0, false, room);
  const command = jest.fn().mockResolvedValue(undefined);
  const onInteract = jest.fn();
  const onCapture = jest.fn();
  const onInteractionChange = jest.fn();
  const actor = { memberId: "1", avatarColor: room.avatarColor, position, yaw: 0, locomotion: "idle", pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const { walk, container } = setup([], "lounge", { getRoom: () => room, getInteractionTargets: () => [target],
    onInteract, onCapture, onInteractionChange });
  try {
    if (shared) walk.setRealtime({ connection: { command, move: jest.fn() },
      store: { getState: () => state, serverNow: () => 1000 } });
    walk.update("firstPerson", room.avatarColor);
    if (shared) walk.applyRealtimeState(state);
    if (target.maxY < PLAYER.eyeHeight) walk.command("lookDown");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({
      menu: null, target: expect.objectContaining({ label })
    }));
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ menu: null }));
    if (kind === "photoTripod") {
      expect(onCapture).toHaveBeenCalledTimes(1);
      expect(command).not.toHaveBeenCalled();
    } else if (shared) expect(command).toHaveBeenCalledWith({ action: "WATER", assetId: kind });
    else expect(onInteract).toHaveBeenCalledWith(target, expect.objectContaining({ id: "water" }));
  } finally {
    walk.dispose();
  }
});

test.each(["touch", "mouse", "joystick"])("%s picks the indicated bench slot, never a replacement if it becomes occupied", source => {
  const pointerType = source === "joystick" ? "touch" : source;
  const room = createInitialRoom("lounge");
  const bench = { id: "near-bench", kind: "bench", rotation: 0, x: PLAYER.spawn.x - 0.39, z: PLAYER.spawn.z - 1.2 };
  room.items = [bench];
  const target = itemInteraction(bench, 0, false, room);
  const scene = new THREE.Scene();
  const hud = document.createElement("div");
  hud.className = "group-clubhouse";
  const container = hud.appendChild(document.createElement("div"));
  const stick = hud.appendChild(document.createElement("button"));
  stick.className = "clubhouse-walk-joystick";
  const surface = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }),
    setPointerCapture: jest.fn(), hasPointerCapture: () => true, releasePointerCapture: jest.fn() };
  const state = { participants: [], items: [], assets: {} };
  const command = jest.fn().mockResolvedValue({});
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [], dragLook: () => true,
    getInteractionTargets: () => [target], render: jest.fn() });
  try {
    walk.update("thirdPerson", room.avatarColor, true, { playing: true });
    walk.resize(844, 390);
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 0 } });
    walk.refreshInteractions();
    const markers = () => scene.getObjectsByProperty("name", "walk-seat-marker").filter(ring => ring.visible);
    expect(markers()).toHaveLength(2);
    expect(markers()[1].material).toBe(markers()[0].material);
    const seat = target.modelSeats[0];
    const ndc = new THREE.Vector3(seat.x, seat.y + 0.025, seat.z).project(walk.camera);
    const down = { button: 0, pointerId: 8, pointerType, currentTarget: surface,
      clientX: (ndc.x + 1) * 422, clientY: (1 - ndc.y) * 195 };
    const up = { ...down, type: "pointerup" };
    if (source === "joystick") {
      container.getBoundingClientRect = surface.getBoundingClientRect;
      const send = (type, dx = 0) => stick.dispatchEvent(Object.assign(new MouseEvent(type, {
        bubbles: true, clientX: down.clientX + dx, clientY: down.clientY
      }), { pointerType, pointerId: 8 }));
      send("pointerdown");
      send("pointermove", 6);
      send("pointerup");
      send("pointerdown");
      send("pointerup", 6);
      expect(command).not.toHaveBeenCalled();
      send("pointerdown");
      send("pointerup");
      expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: bench.id, slot: 0 });
      return;
    }
    walk.onDown(down);
    state.participants.push({ memberId: "2", seat: { assetId: bench.id, slot: 0 } });
    walk.refreshInteractions();
    expect(markers()).toHaveLength(1);
    walk.onUp(up);
    expect(command).not.toHaveBeenCalled();
    // A new tap on the now occupied seat must not fall back to its empty neighbour.
    walk.onDown(down);
    walk.onUp(up);
    expect(command).not.toHaveBeenCalledWith(expect.objectContaining({ action: "SIT" }));
    state.participants.pop();
    walk.refreshInteractions();
    walk.onDown(down);
    walk.onUp({ ...up, type: "pointercancel" });
    expect(command).not.toHaveBeenCalled();
    walk.onDown(down);
    walk.onUp(up);
    expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: bench.id, slot: 0 });
  } finally { walk.dispose(); }
  expect(scene.getObjectByName("walk-seat-marker")).toBeUndefined();
});

test("the ring marks the same unoccupied bench slot that E takes and follows the HUD palette", () => {
  const room = createInitialRoom("lounge");
  const bench = { id: "near-bench", kind: "bench", rotation: 0, x: PLAYER.spawn.x, z: PLAYER.spawn.z - 1.2 };
  room.items = [bench];
  const target = itemInteraction(bench, 0, false, room);
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  const hud = document.createElement("div");
  hud.className = "group-clubhouse";
  hud.dataset.hudLayout = "e";
  hud.style.setProperty("--clubhouse-seat-ring", "#28f2ca");
  hud.append(container);
  document.body.append(hud);
  const command = jest.fn().mockResolvedValue({});
  const state = { participants: [{ memberId: "2", seat: { assetId: bench.id, slot: 0 } }], items: [], assets: {} };
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [],
    getInteractionTargets: () => [target], render: jest.fn() });
  try {
    walk.update("thirdPerson", room.avatarColor, true, { playing: true });
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 0 } });
    walk.refreshInteractions();
    const ring = scene.getObjectByName("walk-seat-marker");
    const seat = target.modelSeats[1];
    expect(ring.position.toArray()).toEqual([seat.x, seat.y + 0.025, seat.z]);
    expect(ring.isMesh).toBe(true);
    expect(ring.children).toHaveLength(0);
    expect(ring.material).toMatchObject({ transparent: true, depthWrite: false });
    expect(ring.material.uniforms.tint.value.getHexString()).toBe("28f2ca");
    hud.dataset.hudLayout = "a";
    hud.style.setProperty("--clubhouse-seat-ring", "#25eace");
    walk.refreshInteractions();
    expect(ring.visible).toBe(true);
    expect(container.querySelector(".room-canvas__seat-pin").hidden).toBe(true);
    expect(ring.material.uniforms.tint.value.getHexString()).toBe("25eace");
    walk.command("interact");
    expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: bench.id, slot: 1 });
    state.participants.push({ memberId: "3", seat: { assetId: bench.id, slot: 1 } });
    walk.refreshInteractions();
    expect(ring.visible).toBe(false);
  } finally {
    walk.dispose();
    hud.remove();
  }
});

test("the third-person notice prompt opens the board without a wireframe box", () => {
  const board = itemInteraction({
    id: "notice", kind: "clubDashboard", rotation: 0, x: PLAYER.spawn.x, z: PLAYER.spawn.z - 1.2
  }, 0, false, createInitialRoom("lounge"));
  const onInteract = jest.fn();
  const onInteractionChange = jest.fn();
  const { scene, walk, container } = setup([], "lounge", {
    getInteractionTargets: () => [board], onInteractionChange, onInteract
  });
  try {
    walk.update("thirdPerson", "#336699", true, { playing: true });
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: board }));
    expect(scene.getObjectByName("walk-interaction-highlight")).toBeUndefined();
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
    expect(onInteract).toHaveBeenCalledWith(board);
  } finally {
    walk.dispose();
  }
});

test("E toggles asset menus, numbers choose drinks or garden actions and R clears held items", () => {
  const room = createInitialRoom("lounge");
  const item = { id: "qa-counter", kind: "cafeCounter", rotation: 0, x: PLAYER.spawn.x, z: PLAYER.spawn.z - 1.2 };
  room.items = [];
  const counter = itemInteraction(item, 0, false, room);
  const plant = itemInteraction({ ...item, id: "qa-plant", kind: "plant" }, 0, false, room);
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  let target = counter, interaction;
  const onInteract = jest.fn();
  const walk = createWalkthrough(scene, container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(), onInteract,
    getInteractionTargets: () => [target], onInteractionChange: (state) => { interaction = state; }
  });
  try {
    const press = (key, code) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
    walk.update("thirdPerson", room.avatarColor, true, { playing: true });
    expect(interaction.target.label).toBe("커피 내리기");
    expect(scene.getObjectByName("walk-interaction-highlight")).toBeUndefined();
    press("e", "KeyE");
    expect(interaction.menu.target).toBe(counter);
    press("e", "KeyE");
    expect(interaction.menu).toBeNull();
    expect(interaction.target).toBe(counter);
    press("2", "Digit2");
    expect(interaction.held).toBeNull();
    press("e", "KeyE");
    press("2", "Digit2");
    expect(interaction.feedback).toContain("라테");
    expect(interaction.held).toBe("latte");
    expect(scene.getObjectByName("walk-prop").visible).toBe(true);
    for (let step = 0; step < 3; step += 1) walk.command("backward");
    expect(interaction.target).toBeNull();
    press("r", "KeyR");
    expect(interaction.held).toBeNull();
    expect(scene.getObjectByName("walk-prop")).toBeUndefined();

    target = plant;
    walk.command("reset");
    walk.command("interact");
    press("4", "Digit4");
    expect(onInteract).toHaveBeenCalledWith(plant, expect.objectContaining({ color: "#b495f0" }));
  } finally {
    walk.dispose();
  }
});

test("shared pickup waits for authority and a removed seat restores the server safe position", async () => {
  const scene = new THREE.Scene();
  const container = document.createElement("div"); container.tabIndex = 0; document.body.append(container);
  const room = { ...createInitialRoom(), items: [{ id: "sofa", kind: "sofa", x: 0, z: 0, rotation: 0 }] };
  const command = jest.fn().mockRejectedValue(new Error("연결을 확인해 주세요"));
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0, locomotion: "idle",
    seat: null, heldItemId: null, emote: null, pose: "relaxed" };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const runtime = { connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 1000 } };
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  try {
    walk.update("thirdPerson", "#536bd6"); walk.setRealtime(runtime); walk.applyRealtimeState(state);
    walk.command("greet"); await Promise.resolve(); await Promise.resolve();
    expect(command).toHaveBeenCalledWith({ action: "EMOTE", kind: "wave" });
    expect(scene.getObjectByName("greeting-hand")).toBeUndefined();
    state = { ...state, type: "ROOM_STATE", participants: [{ ...actor, heldItemId: "cookie", seat: { assetId: "sofa", slot: 0 } }],
      items: [{ id: "cookie", kind: "cookie", remaining: .5 }] };
    walk.applyRealtimeState(state);
    expect(scene.getObjectByName("walk-prop")).toBeDefined();
    expect(scene.getObjectByName("mascot").position.y).toBeCloseTo(.381);
    state = { ...state, layoutRevision: 2, participants: [{ ...actor, position: { x: 2, y: 0, z: 8 } }], items: [] };
    walk.applyRealtimeState(state);
    expect(scene.getObjectByName("mascot").position.toArray()).toEqual([2, 0, 8]);
    expect(scene.getObjectByName("walk-prop")).toBeUndefined();
  } finally { walk.dispose(); }
});

test.each([
  ["bench-front", 0, 0], ["bench-middle", 5, 0.84], ["bench-back", 9, 1.68]
])("entering and leaving %s at seat %s keeps the visitor on its curved aisle", (id, slot, ground) => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 14);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const bench = room.items.find(item => item.id === id);
  expect(placedItemElevation(bench, room)).toBeCloseTo(ground);
  const x = 8.1 - slot * 1.8;
  const seatZ = bench.z - 2.4 * ((x / 9.6) ** 2 - 0.5) - 0.14;
  const approach = { x, y: ground, z: seatZ - 0.83 };
  expect(isWalkablePosition(approach, room)).toBe(true);
  const localRoom = bindRoomBlueprint(room, { ...plan, spawn: approach });
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  const target = itemInteraction(bench, ground, false, localRoom);
  const walk = createWalkthrough(scene, container, { getRoom: () => localRoom, getObstacles: () => [],
    getInteractionTargets: () => [target], render: jest.fn() });
  try {
    walk.update("firstPerson", room.avatarColor);
    expect(walk.camera.position.y).toBeCloseTo(ground + PLAYER.eyeHeight);
    for (let i = 0; i < 9; i++) walk.command("turnRight");
    for (let i = 0; i < 4; i++) walk.command("lookDown");
    walk.command("interact");
    for (let t = 50; t <= 300; t += 50) advance(t);
    expect(walk.camera.position.x).toBeCloseTo(x);
    expect(walk.camera.position.z).toBeCloseTo(seatZ);
    expect(walk.camera.position.y).toBeCloseTo(ground + .5 - .34 + .005 + 1.16);
    const plinth = plan.geometry.facilityWalk.find(area => area.id === "screen-plinth");
    const forward = new THREE.Vector3((plinth.minX + plinth.maxX) / 2 - walk.camera.position.x, 0,
      (plinth.minZ + plinth.maxZ) / 2 - walk.camera.position.z).normalize();
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).dot(forward)).toBeCloseTo(1);
    walk.command("interact");
    expect(walk.camera.position.x).toBeCloseTo(x);
    expect(walk.camera.position.y).toBeCloseTo(ground + PLAYER.eyeHeight);
    expect(walk.camera.position.z).toBeLessThan(seatZ);
    expect(Math.abs(walk.camera.position.z - approach.z)).toBeLessThan(0.35);
    expect(isWalkablePosition({ x, y: ground, z: walk.camera.position.z }, room)).toBe(true);
  } finally { walk.dispose(); }
});

test.each([false, true])("an unlocked visitor can click either numbered place on the same bench (playing=%s)", async playing => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 15);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const bench = room.items.find(item => item.id === "bench-front");
  const target = itemInteraction(bench, 0, false, room);
  const position = { x: 0.2, y: 0, z: target.seatAnchors[4].z - 1.2 };
  const actor = { memberId: "1", position, yaw: Math.PI, avatarColor: room.avatarColor, locomotion: "idle", pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const command = jest.fn().mockRejectedValueOnce(new Error("이미 사용 중인 자리예요.")).mockResolvedValue({});
  const walk = createWalkthrough(new THREE.Scene(), document.createElement("div"), {
    getRoom: () => room, getObstacles: () => [], getInteractionTargets: () => [target], render: jest.fn()
  });
  const surface = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 400 }),
    setPointerCapture: jest.fn(), hasPointerCapture: () => true, releasePointerCapture: jest.fn() };
  try {
    walk.update("firstPerson", room.avatarColor, true, { playing });
    walk.resize(800, 400);
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 0 } });
    walk.applyRealtimeState(state);
    for (let i = 0; i < 4; i++) walk.command("lookDown");
    walk.camera.updateMatrixWorld();
    for (const slot of [4, 5]) {
      const seat = target.seatAnchors[slot];
      const pixel = new THREE.Vector3(seat.x, target.maxY, seat.z).project(walk.camera);
      expect(Math.max(Math.abs(pixel.x), Math.abs(pixel.y))).toBeLessThan(1);
      const event = { currentTarget: surface, button: 0, pointerType: "mouse", pointerId: 1,
        clientX: (pixel.x + 1) * 400, clientY: (1 - pixel.y) * 200 };
      walk.onDown(event);
      walk.onUp({ ...event, type: "pointerup" });
      expect(command).toHaveBeenLastCalledWith({ action: "SIT", assetId: bench.id, slot });
      await Promise.resolve();
      await Promise.resolve();
    }
  } finally { walk.dispose(); }
});

test.each([
  ["bench-front", 4], ["bench-middle", 4], ["bench-back", 4],
  ["step-left-7", 0], ["step-right-7", 0], ["step-left-12", 0], ["landing-bench", 0],
])("a visitor standing by %s can sit while looking straight ahead", async (id, slot) => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 16);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const targets = room.items.map(item => itemInteraction(item, 0, false, room)).filter(target => target?.seatAnchors);
  const target = targets.find(target => target.id === id);
  const anchor = target.seatAnchors[slot];
  const position = { x: anchor.x, y: target.floor, z: anchor.z - 0.12 };
  expect(isWalkablePosition(position, room)).toBe(true);
  const actor = { memberId: "1", position, yaw: 0, avatarColor: room.avatarColor, locomotion: "idle", pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const command = jest.fn().mockRejectedValueOnce(new Error("이미 사용 중인 자리예요.")).mockResolvedValue({});
  const onInteractionChange = jest.fn();
  const container = document.createElement("div");
  const scene = new THREE.Scene();
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [],
    getInteractionTargets: () => targets, onInteractionChange, render: jest.fn() });
  try {
    walk.update("firstPerson", room.avatarColor);
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 0 } });
    walk.applyRealtimeState(state);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: expect.objectContaining({ id, label: `${slot + 1}번 자리에 앉기` }) }));
    const pin = container.querySelector(".room-canvas__seat-pin");
    const ring = scene.getObjectByName("walk-seat-marker");
    expect(pin.textContent).toBe(`발밑 · ${slot + 1}번`);
    expect(pin.hidden).toBe(false);
    expect(ring.visible).toBe(true);
    expect(ring.position.toArray()).toEqual([anchor.x, anchor.y + 0.025, anchor.z]);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
    expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: id, slot });
    await Promise.resolve();
    await Promise.resolve();
    walk.command("interact");
    expect(command).toHaveBeenCalledTimes(2);

    const light = { ...lightInteraction({ x: position.x, z: position.z - 1, y: position.y + PLAYER.eyeHeight }), floor: position.y };
    targets.push(light);
    walk.refreshInteractions();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ target: expect.objectContaining({ id: light.id }) }));
    expect(pin.hidden).toBe(true);
    // The light owns E, while nearby seats remain available for direct clicks.
    expect(ring.visible).toBe(true);
    expect(ring.scale.x).toBeLessThan(0.72);
  } finally { walk.dispose(); }
});

test.each(["seated", "rejected", "reconnected"])("SIT ignores movement until the server responds (%s)", async outcome => {
  const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 16) });
  const target = itemInteraction(room.items.find(item => item.id === "bench-front"), 0, false, room);
  const anchor = target.seatAnchors[4];
  const actor = { memberId: "1", position: { x: anchor.x, y: target.floor, z: anchor.z - 0.12 },
    yaw: 0, avatarColor: room.avatarColor, locomotion: "idle", pose: "relaxed", seat: null };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", connectionGeneration: "g", layoutRevision: 1,
    selfId: "1", participants: [actor], items: [], assets: {} };
  const command = jest.fn().mockResolvedValue({});
  if (outcome === "rejected") command.mockRejectedValueOnce(new Error("이미 사용 중인 자리예요."));
  const move = jest.fn(() => true);
  const container = document.createElement("div");
  const press = (code, repeat = false) => container.dispatchEvent(new KeyboardEvent("keydown", { code, repeat }));
  const walk = createWalkthrough(new THREE.Scene(), container, { getRoom: () => room, getObstacles: () => [],
    getInteractionTargets: () => [target], render: jest.fn() });
  try {
    walk.update("firstPerson", room.avatarColor, true, { playing: true });
    walk.setRealtime({ connection: { command, move, ready: () => true }, store: { getState: () => state, serverNow: () => 0 } });
    walk.applyRealtimeState(state);
    const before = walk.camera.position.clone();
    press("KeyW");
    walk.setStick(1, 0);
    press("KeyE");
    expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: target.id, slot: 4 });
    press("KeyD");
    walk.command("jump");
    walk.command("forward");
    advance(50);
    expect(walk.camera.position).toEqual(before);
    expect(move).not.toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    if (outcome !== "rejected") {
      const direction = walk.camera.getWorldDirection(new THREE.Vector3());
      walk.command("turnRight");
      expect(walk.camera.getWorldDirection(new THREE.Vector3())).not.toEqual(direction);
      walk.resize(800, 400);
      window.dispatchEvent(new Event("blur"));
      press("KeyQ");
      press("KeyW");
      walk.setStick(1, 0);
      advance(100);
      expect(move).not.toHaveBeenCalled();
      state = outcome === "seated"
        ? { ...state, type: "ROOM_STATE", participants: [{ ...actor, seat: { assetId: target.id, slot: 4 } }] }
        : { ...state, connectionGeneration: "next" };
      walk.applyRealtimeState(state);
    }
    if (outcome === "seated") {
      press("KeyW", true);
      walk.setStick(0.9, 0);
      advance(150);
      expect(command).toHaveBeenCalledTimes(1);
      expect(move).not.toHaveBeenCalled();
      walk.setStick(0, 0);
      walk.setStick(1, 0);
      advance(200);
      expect(command).toHaveBeenLastCalledWith({ action: "STAND" });
    } else {
      press("KeyW");
      // Stepping off the bench makes the first few frames airborne.
      for (let t = 150; t <= 400; t += 50) advance(t);
      expect(walk.camera.position.z).toBeLessThan(before.z);
      expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ locomotion: "walking" }), false);
    }
  } finally { walk.dispose(); }
});

test("a shared visitor takes the next reachable upper seat after another visitor and faces the presentation", async () => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 14);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const bench = room.items.find(item => item.id === "bench-back");
  const floor = placedItemElevation(bench, room);
  expect(floor).toBeCloseTo(1.68);
  const x = 7.65;
  const approach = { x, y: floor, z: bench.z - 2.4 * ((x / 9.6) ** 2 - 0.5) - 0.97 };
  expect(isWalkablePosition(approach, room)).toBe(true);
  const actor = { memberId: "1", displayName: "방문자", avatarColor: room.avatarColor, seat: null,
    heldItemId: null, pose: "relaxed", position: approach, yaw: Math.PI, locomotion: "idle" };
  const firstVisitor = { ...actor, memberId: "2", seat: { assetId: bench.id, slot: 0 } };
  const scene = new THREE.Scene(), container = document.createElement("div");
  const target = itemInteraction(bench, floor, false, room);
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [],
    getInteractionTargets: () => [target], render: jest.fn() });
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: actor.memberId,
    participants: [actor, firstVisitor], items: [], assets: {} };
  const command = jest.fn().mockResolvedValue({});
  const store = { getState: () => state, serverNow: () => 1000 };
  try {
    walk.update("firstPerson", room.avatarColor);
    walk.setRealtime({ connection: { command, move: jest.fn() }, store });
    walk.applyRealtimeState(state);
    for (let i = 0; i < 4; i++) walk.command("lookDown");
    const pin = container.querySelector(".room-canvas__seat-pin");
    expect(pin.textContent).toMatch(/2번$/);
    const ring = scene.getObjectByName("walk-seat-marker");
    const anchor = target.seatAnchors[1];
    expect(ring.position.toArray()).toEqual([anchor.x, anchor.y + 0.025, anchor.z]);
    walk.command("interact");
    expect(command).toHaveBeenCalledWith({ action: "SIT", assetId: bench.id, slot: 1 });
    expect(walk.camera.position.y).toBeCloseTo(floor + PLAYER.eyeHeight);
    await Promise.resolve();
    state = { ...state, type: "ROOM_STATE", participants: [{ ...actor, seat: { assetId: bench.id, slot: 1 } }, firstVisitor] };
    walk.applyRealtimeState(state);
    expect(pin.hidden).toBe(true);
    expect(ring.visible).toBe(false);
    expect(walk.camera.position.x).toBeCloseTo(6.3);
    expect(walk.camera.position.z).toBeCloseTo(bench.z + 0.02641);
    expect(walk.camera.position.y).toBeCloseTo(floor + .5 - .34 + .005 + 1.16);
    const plinth = plan.geometry.facilityWalk.find(area => area.id === "screen-plinth");
    const forward = new THREE.Vector3((plinth.minX + plinth.maxX) / 2 - walk.camera.position.x, 0,
      (plinth.minZ + plinth.maxZ) / 2 - walk.camera.position.z).normalize();
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).dot(forward)).toBeCloseTo(1);
    walk.update("thirdPerson", room.avatarColor);
    expect(scene.getObjectByName("mascot").position.y).toBeCloseTo(floor + .5 - .34 + .005);
    expect(scene.getObjectByName("mascot").scale.x).toBe(1);
  } finally { walk.dispose(); }
  expect(container.querySelector(".room-canvas__seat-pin")).toBeNull();
  expect(scene.getObjectByName("walk-seat-marker")).toBeUndefined();
});

test("first person, local and remote avatars share the fit of a rotated, scaled loft seat", () => {
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const scene = new THREE.Scene();
  const container = document.createElement("div");
  const sofa = { id: "sofa", kind: "sofa", x: -2, z: -6, rotation: 1, level: 1, scaleX: 1.35, scaleY: 0.75, scaleZ: 1.2 };
  const room = { ...createInitialRoom("lounge"), version: 12, items: [sofa] };
  const actor = { memberId: "1", avatarColor: "#536bd6", displayName: "test", position: { x: -1, y: 4.45, z: -5.3 },
    yaw: 0, locomotion: "idle", seat: { assetId: "sofa", slot: 2 }, heldItemId: null, emote: null, pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const store = { getState: () => state, serverNow: () => 1000 };
  const walk = createWalkthrough(scene, container, { getRoom: () => room, getObstacles: () => [], render: jest.fn() });
  const players = createRemotePlayers(scene, jest.fn(), () => room);
  try {
    walk.update("firstPerson", actor.avatarColor);
    walk.setRealtime({ connection: { move: jest.fn() }, store });
    walk.applyRealtimeState(state);
    players.setStore({ ...store, getState: () => ({ ...state, selfId: "other" }), interpolate: () => actor });
    advance(1000);

    const x = -1.604, y = 4.73685, z = -7.0935;
    expect(walk.camera.position.x).toBeCloseTo(x);
    expect(walk.camera.position.y).toBeCloseTo(y + 1.16 * 0.66);
    expect(walk.camera.position.z).toBeCloseTo(z);
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).x).toBeCloseTo(1);

    walk.update("thirdPerson", actor.avatarColor);
    const local = scene.getObjectByName("mascot");
    const remote = scene.getObjectByName("remote-player-1");
    expect(local.position.x).toBeCloseTo(x);
    expect(local.position.y).toBeCloseTo(y);
    expect(local.position.z).toBeCloseTo(z);
    expect(local.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(local.scale.x).toBeCloseTo(0.66);
    expect(remote.position.toArray()).toEqual(local.position.toArray());
    expect(remote.rotation.y).toBe(local.rotation.y);
    expect(remote.scale.x).toBe(local.scale.x);
  } finally { players.dispose(); walk.dispose(); }
});

test("only my seat share hides the held prop in both camera modes", () => {
  const { walk, scene } = setup([], "lounge");
  const sofa = createInitialRoom("lounge").items.find(item => item.kind === "sofa");
  const seat = { assetId: sofa.id, slot: 0 };
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0,
    locomotion: "idle", seat, heldItemId: "cookie", emote: null, pose: "relaxed" };
  const item = { id: "cookie", kind: "cookie", remaining: 0.25 };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [item], assets: {} };
  const connection = { ready: () => true, command: jest.fn(), move: jest.fn() };
  const update = (...screenShares) => {
    state = { ...state, type: "ROOM_STATE", screenShares };
    walk.applyRealtimeState(state);
  };
  const seatShare = { assetId: sofa.id, seatSlot: seat.slot, presenterMemberId: actor.memberId, status: "PREPARING" };
  try {
    walk.update("firstPerson", actor.avatarColor);
    walk.setRealtime({ connection, store: { getState: () => state, serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    const prop = scene.getObjectByName("walk-prop");
    expect(prop.visible).toBe(true);

    update({ ...seatShare, presenterMemberId: "2" });
    expect(prop.visible).toBe(true);
    update({ ...seatShare, assetId: "projector", seatSlot: undefined });
    expect(prop.visible).toBe(true);

    update(seatShare);
    expect(prop.visible).toBe(false);
    walk.update("thirdPerson", actor.avatarColor);
    update({ ...seatShare, status: "LIVE" });
    expect(prop.visible).toBe(false);

    update();
    expect(scene.getObjectByName("walk-prop")).toBe(prop);
    expect(prop.visible).toBe(true);
    expect(prop.userData.remaining).toBe(0.25);
  } finally { walk.dispose(); }
});

test("F shares the occupied seat and stops only that seat's own screen while E still stands", () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia: jest.fn() } });
  const onSeatScreenShare = jest.fn();
  const onInteractionChange = jest.fn();
  const onInteractionShortcut = jest.fn().mockReturnValueOnce(true);
  const { walk, container } = setup([], "lounge", { onSeatScreenShare, onInteractionChange, onInteractionShortcut });
  const sofa = createInitialRoom("lounge").items.find(item => item.kind === "sofa");
  const seat = { assetId: sofa.id, slot: 1 };
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0, locomotion: "idle",
    seat, heldItemId: null, emote: null, pose: "relaxed" };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  const connection = { ready: jest.fn(() => true), command: jest.fn().mockResolvedValue({}), move: jest.fn() };
  const runtime = { canShareScreen: true, connection, store: { getState: () => state, serverNow: () => 1000 } };
  const press = code => container.dispatchEvent(new KeyboardEvent("keydown", { code }));
  const prompt = () => onInteractionChange.mock.lastCall[0].seatScreen;
  try {
    walk.update("thirdPerson", actor.avatarColor);
    walk.setRealtime(runtime);
    walk.applyRealtimeState(state);
    const start = prompt();
    expect(start).toEqual({ type: "startSeatScreenShare", assetId: sofa.id, seatSlot: 1 });
    press("KeyF");
    expect(onInteractionShortcut).toHaveBeenCalledWith(start);
    expect(onSeatScreenShare).not.toHaveBeenCalled();

    press("KeyF");
    expect(onSeatScreenShare).toHaveBeenCalledWith(sofa.id, { type: "startSeatScreenShare", seatSlot: 1 });
    const own = { assetId: sofa.id, seatSlot: 1, presenterMemberId: "1", status: "LIVE" };
    const neighbor = { ...own, presenterMemberId: "2", seatSlot: 0 };
    state = { ...state, type: "ROOM_STATE", screenShares: [neighbor, own] };
    walk.applyRealtimeState(state);
    walk.command(start);
    expect(onSeatScreenShare).toHaveBeenCalledTimes(1);
    walk.command(prompt());
    expect(onSeatScreenShare).toHaveBeenLastCalledWith(sofa.id, { type: "stopSeatScreenShare", seatSlot: 1 });
    state = { ...state, screenShares: [neighbor] };
    walk.applyRealtimeState(state);
    expect(prompt()).toEqual(start);
    press("KeyF");
    expect(onSeatScreenShare).toHaveBeenLastCalledWith(sofa.id, { type: "startSeatScreenShare", seatSlot: 1 });
    for (const other of [{ ...own, seatSlot: 0 }, { ...own, seatSlot: undefined, assetId: "projector" }]) {
      state = { ...state, screenShares: [neighbor, other] };
      walk.applyRealtimeState(state);
      expect(prompt()).toBeNull();
      press("KeyF");
    }
    state = { ...state, screenShares: [] };
    connection.ready.mockReturnValue(false);
    walk.applyRealtimeState(state);
    expect(prompt()).toBeNull();
    press("KeyF");
    runtime.canShareScreen = false;
    connection.ready.mockReturnValue(true);
    walk.applyRealtimeState(state);
    expect(prompt()).toBeNull();
    press("KeyF");
    expect(onSeatScreenShare).toHaveBeenCalledTimes(3);
    press("KeyE");
    expect(connection.command).toHaveBeenCalledWith({ action: "STAND" });
  } finally {
    walk.dispose();
    if (original) Object.defineProperty(navigator, "mediaDevices", original);
    else delete navigator.mediaDevices;
  }
});

test("a sprint that starts just before a frame only moves for the elapsed time", () => {
  const { walk, container } = setup();
  try {
    walk.update("firstPerson", "#536bd6");
    const start = walk.camera.position.z;
    advance(100);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "ShiftLeft" }));
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    advance(104);
    expect(start - walk.camera.position.z).toBeCloseTo(PLAYER.speed * 1.7 * .004, 5);
    advance(112);
    expect(start - walk.camera.position.z).toBeCloseTo(PLAYER.speed * 1.7 * .012, 5);
  } finally { walk.dispose(); }
});

test("rapid shared direction clicks move at walking speed and end at idle", () => {
  const { walk } = setup();
  const move = jest.fn(() => true);
  const state = { participants: [], items: [], assets: {} };
  try {
    walk.update("firstPerson", "#536bd6");
    walk.setRealtime({ connection: { move, ready: () => true }, store: { getState: () => state, serverNow: () => 1000 } });
    const start = walk.camera.position.z;
    for (let click = 0; click < 6; click += 1) walk.command("forward");
    expect(walk.camera.position.z).toBe(start);
    advance(16);
    expect(start - walk.camera.position.z).toBeCloseTo(PLAYER.speed / 60);
    for (let time = 32; time <= 320; time += 16) advance(time);
    expect(start - walk.camera.position.z).toBeCloseTo(0.8);
    expect(move).toHaveBeenCalledWith(expect.objectContaining({ locomotion: "idle" }), true);
  } finally { walk.dispose(); }
});

test("shared input retains throttled paths, pauses during recovery and resets the path at a snapshot", () => {
  const { walk, container } = setup();
  let ready = true, send = false;
  const onLocalMove = jest.fn();
  const sent = [];
  const move = jest.fn((payload) => { if (send) sent.push(JSON.parse(JSON.stringify(payload))); return send; });
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { ...PLAYER.spawn, y: 0 }, yaw: 0,
    locomotion: "idle", seat: null, heldItemId: null, emote: null, pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  try {
    walk.update("firstPerson", "#536bd6");
    walk.setRealtime({ onLocalMove, connection: { move, ready: () => ready }, store: { getState: () => state, serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    advance(100); advance(150); advance(200);
    expect(sent).toHaveLength(0);
    expect(onLocalMove.mock.calls.at(-1)[0].z).toBeCloseTo(walk.camera.position.z);
    send = true; advance(250);
    expect(sent.at(-1).path.length).toBeGreaterThan(3);
    const beforePause = walk.camera.position.z;
    ready = false; advance(300);
    expect(walk.camera.position.z).toBe(beforePause);
    ready = true;
    const corrected = { ...actor, position: { ...actor.position, z: actor.position.z + .5 } };
    walk.applyRealtimeState({ ...state, participants: [corrected] });
    advance(350);
    expect(sent.at(-1).path[0]).toEqual(corrected.position);
    expect(sent.at(-1).path.at(-1).z).toBeCloseTo(sent.at(-1).z);
  } finally { walk.dispose(); }
});

test("a server that validates only speed receives movement without waypoints", () => {
  const { walk, container } = setup();
  const move = jest.fn(() => true);
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { ...PLAYER.spawn, y: 0 }, yaw: 0,
    locomotion: "idle", seat: null, heldItemId: null, emote: null, pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  try {
    walk.update("firstPerson", "#536bd6");
    walk.setRealtime({ connection: { move, ready: () => true },
      store: { getState: () => state, getStatus: () => ({ speedOnlyMovement: true }), serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    advance(100); advance(150);
    const [payload] = move.mock.calls.at(-1);
    expect(payload.z).toBeLessThan(actor.position.z);
    expect(payload).not.toHaveProperty("path");
  } finally { walk.dispose(); }
});

test("jump correction keeps the path on the floor instead of adding jump height twice", () => {
  const { walk } = setup();
  const move = jest.fn();
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { ...PLAYER.spawn, y: .6 }, yaw: 0,
    locomotion: "jumping", seat: null, heldItemId: null, emote: null, pose: "relaxed" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor], items: [], assets: {} };
  try {
    walk.update("firstPerson", "#536bd6");
    walk.setRealtime({ connection: { move, ready: () => true }, store: { getState: () => state, serverNow: () => 1000 } });
    walk.applyRealtimeState(state); walk.command("turnRight");
    expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ y: .6, path: [{ ...PLAYER.spawn, y: 0 }] }), false);
  } finally { walk.dispose(); }
});

test("jumping mounts each Star Track tier and walking forward drops smoothly through all three", () => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 16);
  const room = bindRoomBlueprint(createInitialRoom("startrack", { blueprint: plan }),
    { ...plan, spawn: { x: 0, y: 0, z: -1.4 } });
  const { walk, container } = setup([], "startrack", { getRoom: () => room });
  const sent = [];
  let time = 0;
  const framesFor = count => { for (let i = 0; i < count; i++) advance(time += 16); };
  const key = (type, code) => container.dispatchEvent(new KeyboardEvent(type, { code }));
  try {
    walk.update("firstPerson", room.avatarColor);
    walk.setRealtime({ connection: { ready: () => true, move: packet => {
      sent.push({ ...packet, floor: packet.path.at(-1).y });
      return true;
    } }, store: { getState: () => ({}), serverNow: () => time } });
    key("keydown", "KeyS");
    for (const height of [.42, 1.47, 2.52]) {
      framesFor(38);
      expect(sent.at(-1).floor).toBeLessThan(height);
      key("keydown", "Space");
      framesFor(42);
      expect(sent.at(-1).floor).toBeCloseTo(height);
      expect(sent.at(-1).y).toBeCloseTo(height);
    }
    key("keyup", "KeyS");
    const descent = sent.length;
    key("keydown", "KeyW");
    framesFor(135);
    expect(sent.at(-1).y).toBe(0);
    expect([...new Set(sent.slice(descent).map(frame => +frame.floor.toFixed(2)))]).toEqual([2.52, 1.47, .42, 0]);
    for (const [i, frame] of sent.entries()) {
      if (!i) continue;
      expect(Math.abs(frame.y - sent[i - 1].y)).toBeLessThan(.12);
      if (frame.floor - sent[i - 1].floor > .4) expect(frame.locomotion).toBe("jumping");
    }
  } finally { walk.dispose(); }
});

test("shared movement ends with idle and looking around does not report walking", () => {
  const { walk, container } = setup();
  const move = jest.fn(() => true);
  const state = { participants: [], items: [], assets: {} };
  const realtime = { connection: { move, ready: () => true }, store: { getState: () => state, serverNow: () => 1000 } };
  try {
    walk.update("firstPerson", "#536bd6"); walk.setRealtime(realtime);
    walk.command("turnRight");
    expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ locomotion: "idle" }), false);
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
    advance(100); advance(200);
    expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ locomotion: "walking" }), false);
    move.mockReturnValueOnce(false);
    container.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW", bubbles: true }));
    expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ locomotion: "idle" }), true);
    move.mockClear();
    advance(250);
    expect(move).toHaveBeenCalledWith(expect.objectContaining({ locomotion: "idle" }), true);
  } finally { walk.dispose(); }
});

test("a free mouse click consumes once and the final cookie stays attached until the bite", async () => {
  const { scene, walk } = setup();
  let now = 1000;
  const command = jest.fn().mockResolvedValue(undefined);
  const actor = { memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0,
    locomotion: "idle", seat: null, heldItemId: "cookie", emote: null, pose: "relaxed" };
  let state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", connectionGeneration: "g", controlSeq: 1,
    serverTime: now, layoutRevision: 1, selfId: "1", participants: [actor],
    items: [{ id: "cookie", kind: "cookie", location: "HELD", holderId: "1", remaining: .32 }], assets: {} };
  try {
    walk.update("thirdPerson", "#536bd6");
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => now } });
    walk.applyRealtimeState(state);
    const prop = scene.getObjectByName("walk-prop");
    const hand = scene.getObjectByName("mascot-grip-hand");
    const start = { hand: hand.position.y, cookie: prop.position.y };
    walk.onDown({ button: 0, pointerType: "mouse" });
    expect(command).toHaveBeenCalledWith({ action: "CONSUME", itemId: "cookie" });
    await Promise.resolve(); await Promise.resolve();
    now = 1100;
    state = { ...state, type: "ROOM_STATE", controlSeq: 2, serverTime: now,
      participants: [{ ...actor, heldItemId: null }], items: [] };
    walk.applyRealtimeState(state);
    expect(scene.getObjectByName("walk-prop")).toBe(prop);
    walk.command("consume");
    expect(command).toHaveBeenCalledTimes(1);
    now = 1450; advance(now);
    expect(prop.visible).toBe(true);
    expect(hand.position.y - start.hand).toBeCloseTo(.4);
    expect(prop.position.y - start.cookie).toBeCloseTo(.4);
    now = 1550; advance(now);
    expect(prop.visible).toBe(false);
    now = 2050; advance(now);
    expect(scene.getObjectByName("walk-prop")).toBeUndefined();
  } finally { walk.dispose(); }
});

test("locked mouse clicks reach the lock owner and consume once without affecting HUD clicks", () => {
  const { walk, container } = setup();
  const command = jest.fn().mockResolvedValue(undefined);
  const actor = { memberId: "1", position: { x: 0, y: 0, z: 8 }, yaw: 0, seat: null, heldItemId: "cookie" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor],
    items: [{ id: "cookie", kind: "cookie", remaining: 1 }], assets: {} };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, value: container });
  document.exitPointerLock = jest.fn();
  try {
    walk.update("firstPerson", "#536bd6");
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    const hud = document.createElement("button"); container.append(hud);
    hud.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
    container.dispatchEvent(new MouseEvent("mousedown", { button: 2, bubbles: true }));
    expect(command).not.toHaveBeenCalled();
    container.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
    container.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith({ action: "CONSUME", itemId: "cookie" });
  } finally { walk.dispose(); delete document.pointerLockElement; delete document.exitPointerLock; }
});

test.each(["locked", "hover"])("empty-hand selection and left click use the latest facing in %s look", async (lookMode) => {
  const onInteractionChange = jest.fn();
  const onCapture = jest.fn();
  const { walk, container } = setup([], "climbing", { onInteractionChange, onCapture });
  const canvas = container.appendChild(document.createElement("canvas"));
  canvas.setPointerCapture = jest.fn();
  canvas.hasPointerCapture = () => false;
  let owner = null;
  const changeOwner = next => { owner = next; document.dispatchEvent(new Event("pointerlockchange")); };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = () => changeOwner(null);
  if (lookMode === "locked") container.requestPointerLock = () => changeOwner(container);
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "room", layoutRevision: 1, selfId: "1", assets: {}, items: [],
    participants: [{ memberId: "1", avatarColor: "#536bd6", position: { x: 0, y: 0, z: 8 }, yaw: 0, heldItemId: null, seat: null }] };
  const move = jest.fn().mockReturnValue(true), command = jest.fn().mockResolvedValue({});
  const status = { roomPlay: true };
  let receivePlay;
  const press = (key, code) => container.dispatchEvent(new KeyboardEvent("keydown", { key, code }));
  const pressScene = (pointerType = "mouse") => {
    const pointer = { currentTarget: canvas, button: 0, pointerType, pointerId: 1, clientX: 100, clientY: 100 };
    walk.onDown(pointer);
    walk.onUp({ ...pointer, type: "pointerup" });
  };
  const click = () => owner ? container.dispatchEvent(new MouseEvent("mousedown", { button: 0 })) : pressScene();
  const settle = async () => { await Promise.resolve(); await Promise.resolve(); };
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.setRealtime({ connection: { move, command, ready: () => true }, store: {
      getState: () => state, getStatus: () => status, serverNow: () => 1000,
      subscribePlay: listener => { receivePlay = listener; } } });
    walk.applyRealtimeState(state);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ playAction: "PUNCH" }));
    pressScene();
    expect(command).not.toHaveBeenCalled();
    press("2", "Digit2");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ playAction: "THROW_SNOWBALL" }));
    expect(command).not.toHaveBeenCalled();
    const turn = new MouseEvent("mousemove", { bubbles: true });
    Object.defineProperties(turn, { movementX: { value: 100 }, movementY: { value: -50 } });
    canvas.dispatchEvent(turn);
    click();
    expect(move).toHaveBeenLastCalledWith(expect.objectContaining({ yaw: 0.5 }), true);
    expect(move.mock.invocationCallOrder.at(-1)).toBeLessThan(command.mock.invocationCallOrder[0]);
    const aimPitch = Math.asin(walk.camera.getWorldDirection(new THREE.Vector3()).y);
    expect(aimPitch).toBeGreaterThan(0);
    expect(command.mock.calls).toEqual([[{ action: "THROW_SNOWBALL", aimPitch: expect.closeTo(aimPitch, 5) }]]);
    await settle();
    advance(40);
    receivePlay({ actorId: "1", kind: "SNOWBALL_THROW" });
    press("1", "Digit1");
    press("q", "KeyQ");
    pressScene();
    expect(command).toHaveBeenCalledTimes(1);
    advance(519);
    click();
    expect(command).toHaveBeenCalledTimes(1);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ playRecovering: true, feedback: "" }));
    advance(520);
    click();
    expect(command).toHaveBeenLastCalledWith({ action: "PUNCH" });
    await settle();
    press("2", "Digit2");
    walk.applyRealtimeState({ ...state, participants: [{ ...state.participants[0], heldItemId: "c" }],
      items: [{ id: "c", kind: "camera", remaining: 1 }] });
    click();
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ playAction: null }));
    walk.applyRealtimeState(state);
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ playAction: "THROW_SNOWBALL" }));
    advance(969);
    click();
    expect(command).toHaveBeenCalledTimes(2);
    advance(970);
    receivePlay({ actorId: "2", kind: "PUNCH", targetId: "1" });
    receivePlay({ actorId: "1", kind: "SNOWBALL_END" });
    move.mockReturnValueOnce(false);
    walk.command("play");
    expect(command).toHaveBeenCalledTimes(2);
    pressScene("touch");
    walk.setInputBlocked(true);
    click();
    walk.command("play");
    walk.setInputBlocked(false);
    status.roomPlay = false;
    walk.command("play");
    expect(command).toHaveBeenCalledTimes(2);
  } finally { walk.dispose(); delete document.pointerLockElement; delete document.exitPointerLock; }
});

test("only a play cooldown is silent and rejected swings leave the hand ready", async () => {
  const onInteractionChange = jest.fn();
  const { walk } = setup([], "climbing", { onInteractionChange });
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", items: [], assets: {},
    participants: [{ memberId: "1", position: { x: 0, y: 0, z: 8 }, yaw: 0, seat: null }] };
  const cooldown = Object.assign(new Error("잠시 뒤 다시 사용할 수 있어요."), { code: "COOLDOWN" });
  const command = jest.fn().mockRejectedValue(cooldown);
  try {
    walk.update("firstPerson", "#536bd6", true, { playing: true });
    walk.setRealtime({ connection: { command, move: () => true, ready: () => true }, store: {
      getState: () => state, getStatus: () => ({ roomPlay: true }), serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    walk.command("play");
    await Promise.resolve(); await Promise.resolve();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedback: "", playRecovering: false }));
    command.mockRejectedValueOnce(Object.assign(new Error("연결을 확인해 주세요."), { code: "DISCONNECTED" }));
    walk.command("play");
    await Promise.resolve(); await Promise.resolve();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedback: "연결을 확인해 주세요." }));
    walk.command("greet");
    await Promise.resolve(); await Promise.resolve();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ feedback: cooldown.message }));
  } finally { walk.dispose(); }
});

test("live portable rules gate held-item shortcuts, HUD actions and camera use", async () => {
  const { spaceCatalog, portableItems } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const onInteractionChange = jest.fn();
  const onCapture = jest.fn();
  const { walk, container } = setup([], "climbing", { onInteractionChange, onCapture });
  const command = jest.fn().mockResolvedValue(undefined);
  const actor = { memberId: "1", position: { x: 0, y: 0, z: 8 }, yaw: 0, seat: null };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", assets: {} };
  const hold = (kind) => walk.applyRealtimeState({ ...state, participants: [{ ...actor, heldItemId: kind }],
    items: [{ id: kind, kind, location: "HELD", remaining: 1 }] });
  const throwKey = () => container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyG" }));
  const changed = { ...spaceCatalog, portableItems: { ...portableItems,
    cookie: { ...portableItems.cookie, throwable: false, consumable: false },
    camera: { ...portableItems.camera, camera: false } } };
  try {
    walk.update("thirdPerson", "#536bd6");
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 1000 } });
    hold("cookie");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ throwable: true, consumable: true }));
    installSpaceCatalog(changed);
    walk.refreshInteractions();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ held: "cookie", throwable: false, consumable: false }));
    throwKey();
    walk.command("throw");
    walk.command("consume");
    expect(command).not.toHaveBeenCalled();
    hold("camera");
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ held: "camera", camera: false }));
    walk.command("capture");
    expect(onCapture).not.toHaveBeenCalled();
    installSpaceCatalog(spaceCatalog);
    walk.refreshInteractions();
    expect(onInteractionChange).toHaveBeenLastCalledWith(expect.objectContaining({ camera: true }));
    walk.command("capture");
    expect(onCapture).toHaveBeenCalledTimes(1);
    hold("cookie");
    throwKey();
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ action: "THROW", itemId: "cookie" }));
    await Promise.resolve();
  } finally {
    walk.dispose();
    installSpaceCatalog(spaceCatalog);
  }
});

test.each(["unavailable", "denied"])("mouse look recovers when pointer lock is %s", (mode) => {
  const { walk, container } = setup();
  const canvas = document.createElement("canvas"); container.append(canvas);
  canvas.setPointerCapture = jest.fn(); canvas.hasPointerCapture = () => true; canvas.releasePointerCapture = jest.fn();
  if (mode === "denied") container.requestPointerLock = () => document.dispatchEvent(new Event("pointerlockerror"));
  try {
    walk.update("firstPerson", "#536bd6");
    if (mode === "denied") walk.onDown({ currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 });
    else walk.command("lockPointer");
    const event = new MouseEvent("mousemove", { bubbles: true });
    Object.defineProperty(event, "movementX", { value: 35 });
    canvas.dispatchEvent(event);
    expect(walk.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(.1);
  } finally { walk.dispose(); }
});

test("relocking immediately after an unlock cancels the previous delayed pause", () => {
  jest.useFakeTimers({ doNotFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  const { walk, container } = setup();
  let owner;
  const changeOwner = (value) => { owner = value; document.dispatchEvent(new Event("pointerlockchange")); };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = jest.fn(() => changeOwner(null));
  container.requestPointerLock = jest.fn(() => changeOwner(container));
  try {
    walk.update("firstPerson", "#536bd6");
    walk.command("lockPointer");
    changeOwner(null);
    walk.command("lockPointer");
    jest.advanceTimersByTime(150);
    expect(owner).toBe(container);
    expect(container.requestPointerLock).toHaveBeenCalledTimes(2);
  } finally { walk.dispose(); jest.useRealTimers(); delete document.pointerLockElement; delete document.exitPointerLock; }
});

test("sharing restores mouse look only after the presenter returns to the room", () => {
  const onPointerLockChange = jest.fn();
  const { walk, container } = setup([], "climbing", { onPointerLockChange });
  const focused = jest.spyOn(document, "hasFocus").mockReturnValue(false);
  container.requestPointerLock = jest.fn(() => document.dispatchEvent(new Event("pointerlockerror")));
  try {
    walk.update("firstPerson", "#536bd6");
    walk.command("resumeMouseLook");
    expect(container.requestPointerLock).not.toHaveBeenCalled();
    focused.mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    expect(onPointerLockChange).toHaveBeenLastCalledWith("hover");
    container.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onPointerLockChange).toHaveBeenLastCalledWith("free");
  } finally {
    walk.dispose();
  }
});

test.each(["firstPerson", "thirdPerson"])("Q keeps %s in cursor mode until a scene click resumes mouse look", (view) => {
  const onPointerLockChange = jest.fn();
  const { walk, container } = setup([], "climbing", { onPointerLockChange });
  const canvas = container.appendChild(document.createElement("canvas"));
  canvas.setPointerCapture = jest.fn();
  canvas.hasPointerCapture = () => false;
  const command = jest.fn().mockResolvedValue(undefined);
  const mouse = { currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 };
  const mouseMotion = new MouseEvent("mousemove", { bubbles: true });
  Object.defineProperty(mouseMotion, "movementX", { value: 35 });
  const direction = () => walk.camera.getWorldDirection(new THREE.Vector3());
  const actor = { memberId: "1", position: { x: 0, y: 0, z: 8 }, yaw: 0, seat: null, heldItemId: "cookie" };
  const state = { type: "ROOM_SNAPSHOT", roomEpoch: "e", layoutRevision: 1, selfId: "1", participants: [actor],
    items: [{ id: "cookie", kind: "cookie", remaining: 1 }], assets: {} };
  let owner = null;
  const changeOwner = (element) => {
    owner = element;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = () => changeOwner(null);
  container.requestPointerLock = jest.fn(() => changeOwner(container));
  try {
    walk.update(view, "#536bd6", true, { playing: true });
    walk.setRealtime({ connection: { command, move: jest.fn() }, store: { getState: () => state, serverNow: () => 1000 } });
    walk.applyRealtimeState(state);
    walk.command("resumeMouseLook");
    expect(container.requestPointerLock).not.toHaveBeenCalled();
    walk.command("lockPointer");
    expect(owner).toBe(container);

    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" }));
    expect(owner).toBeNull();
    expect(onPointerLockChange).toHaveBeenLastCalledWith("free");

    walk.setInputBlocked(true);
    walk.setInputBlocked(false);
    walk.command("resumeMouseLook");
    window.dispatchEvent(new Event("focus"));
    const releasedDirection = direction();
    canvas.dispatchEvent(mouseMotion);
    walk.onDown(mouse);
    walk.onMove({ ...mouse, clientX: 140, clientY: 125 });
    walk.onUp({ ...mouse, type: "pointerup", clientX: 140, clientY: 125 });
    expect(direction()).toEqual(releasedDirection);
    expect(container.requestPointerLock).toHaveBeenCalledTimes(1);

    walk.onDown(mouse);
    walk.onUp({ ...mouse, type: "pointerup" });
    expect(command).not.toHaveBeenCalled();
    expect(container.requestPointerLock).toHaveBeenCalledTimes(2);
    expect(owner).toBe(container);
    expect(onPointerLockChange).toHaveBeenLastCalledWith("locked");
    canvas.dispatchEvent(mouseMotion);
    expect(direction()).not.toEqual(releasedDirection);

    container.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
    expect(command).toHaveBeenCalledWith({ action: "CONSUME", itemId: "cookie" });
  } finally {
    walk.dispose();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});

test.each(["relock", "escape", "blocked"])("a click during the browser unlock cooldown handles %s", (outcome) => {
  jest.useFakeTimers({ doNotFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  const onPointerLockChange = jest.fn();
  const { walk, container } = setup([], "climbing", { onPointerLockChange });
  const canvas = container.appendChild(document.createElement("canvas"));
  canvas.setPointerCapture = jest.fn();
  canvas.hasPointerCapture = () => false;
  let owner = null;
  const changeOwner = (element) => {
    owner = element;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
  document.exitPointerLock = () => changeOwner(null);
  container.requestPointerLock = jest.fn()
    .mockImplementationOnce(() => changeOwner(container))
    .mockImplementationOnce(() => document.dispatchEvent(new Event("pointerlockerror")))
    .mockImplementationOnce(() => changeOwner(container));
  try {
    walk.update("firstPerson", "#536bd6");
    walk.command("lockPointer");
    changeOwner(null);
    jest.advanceTimersByTime(50);
    performance.now.mockReturnValue(50);
    walk.onDown({ currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 });
    walk.onUp({ currentTarget: canvas, type: "pointerup", pointerId: 1 });
    expect(owner).toBeNull();
    expect(onPointerLockChange).toHaveBeenLastCalledWith("free");

    if (outcome === "escape") container.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    if (outcome === "blocked") walk.setInputBlocked(true);
    jest.advanceTimersByTime(1300);
    expect(owner).toBe(outcome === "relock" ? container : null);
    expect(container.requestPointerLock).toHaveBeenCalledTimes(outcome === "relock" ? 3 : 2);
  } finally {
    walk.dispose();
    jest.useRealTimers();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});


test.each(["gift", "tree", "snowman"])("Christmas %s interaction releases mouse lock only when it opens a dialog", (kind) => {
  const room = { ...createInitialRoom("lounge"), items: [] };
  const target = { ...lightInteraction({ x: PLAYER.spawn.x, y: 1.35, z: PLAYER.spawn.z - 1.05 }), feature: "christmas", christmasKind: kind };
  const container = document.createElement("div");
  const onInteract = jest.fn();
  const walk = createWalkthrough(new THREE.Scene(), container, {
    getRoom: () => room, getObstacles: () => [], render: jest.fn(), getInteractionTargets: () => [target], onInteract
  });
  try {
    walk.update("firstPerson", room.avatarColor);
    Object.defineProperty(document, "pointerLockElement", { configurable: true, value: container });
    document.exitPointerLock = jest.fn();
    container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
    expect(onInteract).toHaveBeenCalledWith(target);
    expect(document.exitPointerLock).toHaveBeenCalledTimes(kind === "tree" ? 1 : 0);
  } finally {
    walk.dispose();
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  }
});

describe("winter demo visit controls", () => {
  test("a blank third-person scene click starts mouse look without dragging when pointer lock is unavailable", () => {
    const onPointerLockChange = jest.fn();
    const { walk, container } = setup([], "climbing", { dragLook: () => true, onPointerLockChange });
    const canvas = container.appendChild(document.createElement("canvas"));
    canvas.setPointerCapture = jest.fn();
    canvas.hasPointerCapture = () => false;
    const click = { currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 };
    const moveMouse = () => {
      const event = new MouseEvent("mousemove", { bubbles: true });
      Object.defineProperty(event, "movementX", { value: 30 });
      canvas.dispatchEvent(event);
    };
    const direction = () => walk.camera.getWorldDirection(new THREE.Vector3());
    try {
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      const start = direction();
      walk.onDown(click);
      walk.onUp({ ...click, type: "pointerup" });
      expect(onPointerLockChange).toHaveBeenLastCalledWith("hover");
      moveMouse();
      expect(direction()).not.toEqual(start);
      container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" }));
      expect(onPointerLockChange).toHaveBeenLastCalledWith("free");
      const afterQ = direction();
      moveMouse();
      expect(direction()).toEqual(afterQ);

      walk.onDown(click);
      walk.onMove({ ...click, clientX: 160 });
      walk.onUp({ ...click, clientX: 160, type: "pointerup" });
      expect(direction()).not.toEqual(afterQ);
      expect(onPointerLockChange).toHaveBeenLastCalledWith("free");

      walk.onDown(click);
      walk.onUp({ ...click, type: "pointerup" });
      expect(onPointerLockChange).toHaveBeenLastCalledWith("hover");
    } finally { walk.dispose(); }
  });

  test("third person can enter mouse look without dragging and return to drag mode with Q", () => {
    const onPointerLockChange = jest.fn();
    const { walk, container } = setup([], "climbing", { dragLook: () => true, onPointerLockChange });
    let owner = null;
    const setOwner = element => {
      owner = element;
      document.dispatchEvent(new Event("pointerlockchange"));
    };
    Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => owner });
    document.exitPointerLock = () => setOwner(null);
    container.requestPointerLock = jest.fn(() => setOwner(container));
    const direction = () => walk.camera.getWorldDirection(new THREE.Vector3());
    const moveMouse = () => {
      const event = new MouseEvent("mousemove", { bubbles: true });
      Object.defineProperty(event, "movementX", { value: 30 });
      container.dispatchEvent(event);
    };
    try {
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      const initial = direction();
      moveMouse();
      expect(direction()).toEqual(initial);
      expect(container.requestPointerLock).not.toHaveBeenCalled();
      walk.command("lockPointer");
      expect(owner).toBe(container);
      expect(onPointerLockChange).toHaveBeenLastCalledWith("locked");
      moveMouse();
      expect(direction()).not.toEqual(initial);
      container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyQ" }));
      expect(owner).toBeNull();
      expect(onPointerLockChange).toHaveBeenLastCalledWith("free");
      const afterQ = direction();
      moveMouse();
      expect(direction()).toEqual(afterQ);
      walk.command("lockPointer");
      expect(owner).toBe(container);
    } finally {
      walk.dispose();
      delete document.pointerLockElement;
      delete document.exitPointerLock;
    }
  });

  test("matches the two demo lenses and third-person framing while visiting", () => {
    const { walk } = setup([], "climbing", { dragLook: () => true });
    try {
      walk.resize(1280, 720);
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      expect(walk.camera.fov).toBe(50);
      const third = walk.camera.position.clone();
      walk.resize(390, 844);
      expect(walk.camera.fov).toBe(60);
      walk.update("firstPerson", "#536bd6", true, { playing: true });
      expect(walk.camera.fov).toBe(62);
      expect(third.clone().sub(walk.camera.position).toArray()).toEqual([
        expect.closeTo(0, 4), expect.closeTo(1.85, 4), expect.closeTo(7.3, 4)
      ]);
    } finally { walk.dispose(); }
  });

  test("the demo chase camera follows ground movement immediately without following jumps", () => {
    const { scene, walk, container } = setup([], "climbing", { dragLook: () => true });
    try {
      walk.setPlayerAppearance(AVATAR_BASIC_APPEARANCE);
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      const avatar = scene.getObjectByName("player-avatar");
      const offset = () => walk.camera.position.clone().sub(avatar.position).toArray();
      const direction = walk.camera.getWorldDirection(new THREE.Vector3());
      const expected = [expect.closeTo(0, 4), expect.closeTo(3.3, 4), expect.closeTo(7.3, 4)];
      expect(offset()).toEqual(expected);
      container.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS" }));
      advance(40);
      expect(offset()).toEqual(expected);
      container.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyS" }));
      const beforeJump = walk.camera.position.clone();
      const ground = avatar.position.y;
      container.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
      advance(80);
      expect(avatar.position.y).toBeGreaterThan(ground);
      expect(walk.camera.position.toArray()).toEqual(beforeJump.toArray());
      expect(walk.camera.getWorldDirection(new THREE.Vector3()).distanceTo(direction)).toBeCloseTo(0);
    } finally { walk.dispose(); }
  });

  test("the demo chase rotates its offset and aims one unit ahead of the player", () => {
    const { walk, container } = setup([], "climbing", { dragLook: () => true });
    const canvas = container.appendChild(document.createElement("canvas"));
    canvas.setPointerCapture = jest.fn();
    canvas.hasPointerCapture = () => false;
    const pointer = { currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 };
    try {
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      walk.onDown(pointer);
      walk.onMove({ ...pointer, clientX: 200, clientY: 120 });
      const yaw = 100 * 0.006;
      const pitch = 20 * 0.005;
      const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
      const expected = new THREE.Vector3(PLAYER.spawn.x, 3.3 + 6 * pitch, PLAYER.spawn.z).addScaledVector(forward, -7.3);
      const aim = new THREE.Vector3(PLAYER.spawn.x, 1.62, PLAYER.spawn.z).add(forward);
      expect(walk.camera.position.distanceTo(expected)).toBeCloseTo(0);
      expect(walk.camera.getWorldDirection(new THREE.Vector3()).distanceTo(aim.sub(expected).normalize())).toBeCloseTo(0);
    } finally { walk.dispose(); }
  });

  test("the demo chase camera keeps its distance and hides only intervening scenery for the draw", () => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.4), new THREE.MeshBasicMaterial());
    const hidden = wall.clone();
    hidden.visible = false;
    wall.position.set(PLAYER.spawn.x, 2, PLAYER.spawn.z + 2);
    hidden.position.copy(wall.position);
    const { walk, scene } = setup([wall, hidden], "climbing", { dragLook: () => true });
    try {
      scene.add(wall, hidden);
      scene.updateMatrixWorld(true);
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      expect(walk.camera.position.z).toBeCloseTo(PLAYER.spawn.z + 7.3);
      const cutaway = walk.cameraCutaway();
      expect(cutaway).toEqual([wall]);
      expect(wall.visible).toBe(true);
      walk.update("firstPerson", "#536bd6", true, { playing: true });
      expect(walk.cameraCutaway()).toEqual([]);
      expect(hidden.visible).toBe(false);
    } finally { walk.dispose(); }
  });

  test("left-drag uses the demo gain and slop without capturing the mouse cursor", () => {
    const { walk, container } = setup([], "climbing", { dragLook: () => true });
    const canvas = container.appendChild(document.createElement("canvas"));
    canvas.setPointerCapture = jest.fn();
    canvas.hasPointerCapture = () => false;
    container.requestPointerLock = jest.fn();
    const pointer = { currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 };
    try {
      walk.update("firstPerson", "#536bd6", true, { playing: true });
      const direction = () => walk.camera.getWorldDirection(new THREE.Vector3());
      const start = direction();
      walk.onMove({ ...pointer, clientX: 160 });
      expect(direction().distanceTo(start)).toBeCloseTo(0);
      walk.onDown(pointer);
      walk.onMove({ ...pointer, clientX: 104 });
      expect(direction().distanceTo(start)).toBeCloseTo(0);
      walk.onMove({ ...pointer, clientX: 200, clientY: 120 });
      expect(Math.atan2(direction().x, -direction().z)).toBeCloseTo(0.6);
      expect(Math.asin(direction().y)).toBeCloseTo(-0.1);
      walk.onUp({ ...pointer, clientX: 200, clientY: 120, type: "pointerup" });
      expect(container.requestPointerLock).not.toHaveBeenCalled();
    } finally { walk.dispose(); }
  });

  test("backpedaling moves immediately and turns the avatar gradually without turning the camera", () => {
    const { scene, walk, container } = setup([], "climbing", { dragLook: () => true });
    try {
      walk.setPlayerAppearance(AVATAR_BASIC_APPEARANCE);
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      const avatar = scene.getObjectByName("player-avatar");
      expect(avatar.rotation.y).toBeCloseTo(Math.PI);
      const orientation = walk.camera.quaternion.clone();
      container.dispatchEvent(new KeyboardEvent("keydown", { key: "s", code: "KeyS" }));
      const startZ = avatar.position.z;
      advance(40);
      expect(avatar.position.z - startZ).toBeCloseTo(3.25 * 0.04);
      const firstTurn = Math.abs(Math.atan2(Math.sin(avatar.rotation.y), Math.cos(avatar.rotation.y)));
      expect(firstTurn).toBeGreaterThan(0.3);
      expect(firstTurn).toBeLessThan(Math.PI);
      expect(walk.camera.quaternion.angleTo(orientation)).toBeCloseTo(0);
      container.dispatchEvent(new KeyboardEvent("keyup", { key: "s", code: "KeyS" }));
      const stopZ = avatar.position.z;
      for (let time = 56; time <= 440; time += 16) advance(time);
      expect(avatar.position.z).toBeCloseTo(stopZ);
      expect(Math.sin(avatar.rotation.y)).toBeCloseTo(0);
      expect(Math.cos(avatar.rotation.y)).toBeCloseTo(1);
    } finally { walk.dispose(); }
  });

  test("a shallow travel turn across the angle seam never spins the avatar around", () => {
    const { scene, walk, container } = setup([], "climbing", { dragLook: () => true });
    const canvas = container.appendChild(document.createElement("canvas"));
    canvas.setPointerCapture = jest.fn();
    canvas.hasPointerCapture = () => false;
    const pointer = { currentTarget: canvas, button: 0, pointerType: "mouse", pointerId: 1, clientX: 100, clientY: 100 };
    const drag = (pixels) => {
      walk.onDown(pointer);
      walk.onMove({ ...pointer, clientX: 100 + pixels });
      walk.onUp({ ...pointer, clientX: 100 + pixels, type: "pointerup" });
    };
    try {
      walk.setPlayerAppearance(AVATAR_BASIC_APPEARANCE);
      walk.update("thirdPerson", "#536bd6", true, { playing: true });
      const avatar = scene.getObjectByName("player-avatar");
      drag(20);
      container.dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW" }));
      for (let time = 16; time <= 256; time += 16) advance(time);
      expect(Math.sin(avatar.rotation.y)).toBeGreaterThan(0.05);
      drag(-40);
      for (let time = 272; time <= 512; time += 16) {
        advance(time);
        expect(Math.cos(avatar.rotation.y)).toBeLessThan(-0.98);
      }
      expect(Math.sin(avatar.rotation.y)).toBeLessThan(-0.05);
    } finally { walk.dispose(); }
  });

  test("arrow keys strafe just like WASD in visit mode", () => {
    const { walk, container } = setup([], "climbing", { dragLook: () => true });
    try {
      walk.update("firstPerson", "#536bd6", true, { playing: true });
      const start = walk.camera.position.clone(), direction = walk.camera.quaternion.clone();
      container.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight" }));
      advance(40);
      expect(walk.camera.position.x - start.x).toBeCloseTo(3.25 * 0.04);
      expect(walk.camera.position.z).toBeCloseTo(start.z);
      expect(walk.camera.quaternion.angleTo(direction)).toBeCloseTo(0);
    } finally { walk.dispose(); }
  });
});
