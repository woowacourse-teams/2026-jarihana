import * as THREE from "three";
import { createRoomPlayEffects } from "./roomPlayEffects.js";
import { PLAY_ACTION_DURATION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";

const state = { selfId: "1", participants: [
  { memberId: "1", yaw: 0, position: { x: 0, y: 0, z: 0 }, avatarColor: "#5599bb" },
  { memberId: "2", yaw: 0, position: { x: -1, y: 0, z: 0 }, avatarColor: "#dd9977" },
] };
const whiff = { id: "jab", kind: "PUNCH", actorId: "1", at: 1000, targetId: null, position: { x: 0, y: 1, z: -1.5 } };

test("a first-person miss winds up, swings across the view and retracts without a hit effect", () => {
  const layer = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.08, 100);
  const effects = createRoomPlayEffects(layer, () => camera);
  effects.add(whiff, state, 1000);
  const fist = layer.getObjectByName("first-person-grip");
  effects.update(1055, false);
  const windup = fist.position.clone();
  effects.update(1000 + PUNCH_CONTACT_MS, false);
  const contact = fist.position.clone();
  expect(contact.x).toBeLessThan(windup.x);
  expect(contact.y).toBeGreaterThan(windup.y);
  expect(contact.z).toBeLessThan(windup.z);
  expect(layer.getObjectByName("punch-impact")).toBeUndefined();
  effects.update(1000 + PLAY_ACTION_DURATION_MS.PUNCH - 1, false);
  expect(fist.position.y).toBeLessThan(windup.y);
  expect(effects.update(1000 + PLAY_ACTION_DURATION_MS.PUNCH, false)).toBe(false);
  expect(layer.children).toHaveLength(0);
});

test("a hit marks the struck torso at contact and gives only the first-person target an edge cue", () => {
  const layer = new THREE.Group();
  let camera = null;
  const effects = createRoomPlayEffects(layer, () => camera);
  effects.add({ ...whiff, actorId: "2", targetId: "1", position: { x: 0, y: 1, z: 0 } }, state, 1000);
  const impact = layer.getObjectByName("punch-impact");
  const cue = layer.getObjectByName("punch-hit-cue");
  effects.update(1000 + PUNCH_CONTACT_MS - 1, false);
  expect(impact.visible).toBe(false);
  effects.update(1000 + PUNCH_CONTACT_MS, false);
  expect(impact.visible).toBe(true);
  expect(impact.position.x).toBeCloseTo(-0.31);
  expect(impact.position.y).toBe(1);
  expect(cue.visible).toBe(false);
  camera = new THREE.PerspectiveCamera(62, 1, 0.08, 100);
  effects.update(1000 + PUNCH_CONTACT_MS + 10, true);
  expect(cue.visible).toBe(true);
  expect(cue.position.x).toBeLessThan(0);
  const mark = impact.scale.x;
  const opacity = cue.material.opacity;
  effects.update(1400, true);
  expect(impact.scale.x).toBe(mark);
  expect(cue.material.opacity).toBeLessThan(opacity);
  expect(layer.getObjectByName("first-person-grip")).toBeUndefined();
  const dispose = jest.spyOn(impact.geometry, "dispose");
  effects.clear();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(effects.update(1450, false)).toBe(false);
});
