import * as THREE from "three";
import { PLAY_ACTION_DURATION_MS } from "./roomPlayTiming.js";
import { createSnowballEffects, projectilePosition } from "./roomSnowballs.js";

const state = { selfId: "1", participants: [{ memberId: "1", avatarColor: "#5599bb" }] };
const launch = { id: "snow", actorId: "1", kind: "SNOWBALL_THROW", at: 1000,
  position: { x: 1, y: 1.05, z: 0 }, velocity: { x: 11, y: 9, z: 0 } };

test("snow dust trails the arc and reduced motion keeps the ball without a trail", () => {
  const layer = new THREE.Group();
  const effects = createSnowballEffects(layer, () => null);
  effects.add(launch, state, 1000);
  effects.update(1420, false);
  const root = layer.getObjectByName("room-play-snow");
  const trail = root.getObjectByName("snow-trail");
  const frame = new THREE.Matrix4();
  trail.getMatrixAt(0, frame);
  const nearestFlake = new THREE.Vector3().setFromMatrixPosition(frame).add(root.position);
  const expected = projectilePosition(launch.position, launch.velocity, 0.405);
  expect(nearestFlake.x).toBeCloseTo(expected.x, 1);
  expect(nearestFlake.y).toBeCloseTo(expected.y, 4);
  expect(trail.count).toBeGreaterThan(1);
  effects.update(2100, true);
  expect(root.parent).toBe(layer);
  expect(trail.visible).toBe(false);
  effects.update(2610, false);
  expect(layer.children).toHaveLength(0);
});

test("a nearby impact does not cut off the throwing hand; impact flakes disperse and are disposed", () => {
  const layer = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 100);
  const effects = createSnowballEffects(layer, () => camera);
  effects.add(launch, state, 1000);
  effects.update(1020, false);
  const hand = layer.getObjectByName("first-person-grip");
  const start = hand.position.z;
  const contact = { x: 2, y: 1.35, z: 0 };
  effects.add({ ...launch, kind: "SNOWBALL_END", targetId: "2", position: contact, at: 1035 }, state, 1035);
  effects.update(1110, false);
  expect(hand.position.z).toBeLessThan(start);
  const chips = layer.getObjectByName("snow-chips");
  expect(chips.parent.position.toArray()).toEqual([2, 1.35, 0]);
  const first = new THREE.Matrix4();
  chips.getMatrixAt(0, first);
  effects.update(1390, false);
  const later = new THREE.Matrix4();
  chips.getMatrixAt(0, later);
  expect(new THREE.Vector3().setFromMatrixPosition(later).distanceTo(new THREE.Vector3().setFromMatrixPosition(first))).toBeGreaterThan(0.1);
  expect(hand.parent).toBe(layer);
  effects.update(1000 + PLAY_ACTION_DURATION_MS.THROW_SNOWBALL, false);
  expect(hand.parent).toBeNull();
  const dispose = jest.spyOn(chips.geometry, "dispose");
  effects.clear();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(effects.update(1500, false)).toBe(false);
  expect(layer.children).toHaveLength(0);
});
