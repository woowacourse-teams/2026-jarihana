import { TOUR_SHOTS } from "./roomPreviewTourTiming.js";
import * as THREE from "three";
import { frameRoomPreviewTour } from "./roomPreviewTour.js";
import { buildingBounds } from "./startrackFloor/floorPlan.js";

const layout = {
  architectureStyle: "startrack",
  building: { ...buildingBounds, height: 4.65 },
  grandstandCamera: { x: -27.88, z: -3.6, targetX: -38.36, targetZ: -3.6 }
};

test.each([0.75, 2.7])("uses distinct exterior, lounge and screen poses at aspect %s", aspect => {
  const camera = new THREE.PerspectiveCamera();
  const poses = ["exterior", "lounge", "screen"].map(shot => {
    expect(frameRoomPreviewTour(camera, layout, shot, aspect).halfHeight).toBeGreaterThan(0);
    expect(camera.focus).toBeGreaterThan(1);
    return camera.position.clone();
  });

  expect(poses[0].z).toBeGreaterThan(buildingBounds.maxZ);
  expect(poses[1].z).toBeGreaterThan(buildingBounds.minZ);
  expect(poses[1].x).toBeGreaterThan(buildingBounds.minX);
  expect(poses[2].x).toBe(layout.grandstandCamera.targetX);
  expect(new Set(poses.map(pose => pose.toArray().join(","))).size).toBe(3);
});

test("unsupported layouts and shot IDs leave an existing preview camera alone", () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, 2, 3);
  expect(frameRoomPreviewTour(camera, { ...layout, grandstandCamera: undefined }, "screen", 2)).toBeNull();
  expect(frameRoomPreviewTour(camera, layout, "unknown", 2)).toBeNull();
  expect(camera.position.toArray()).toEqual([1, 2, 3]);
});

test("dollies through intermediate positions, looking at the room throughout", () => {
  const camera = new THREE.PerspectiveCamera();
  const samples = ["window", "garden", "lounge"].map(shot => [0, 0.25, 0.5, 0.75, 1].map(progress => {
    expect(frameRoomPreviewTour(camera, layout, shot, 2.7, progress).halfHeight).toBeGreaterThan(0);
    expect(camera.quaternion.length()).toBeCloseTo(1);
    expect(camera.focus).toBeGreaterThan(1);
    return camera.position.clone();
  }));
  for (const travel of samples) {
    expect(new Set(travel.map(position => position.toArray().join(":"))).size).toBe(5);
  }
  expect(samples[0][4].distanceTo(samples[1][0])).toBeLessThan(0.001);
  expect(samples[1][4].distanceTo(samples[2][0])).toBeLessThan(0.001);
  expect(samples[1][0].x).toBeLessThan(buildingBounds.minX);
  expect(samples[1][4].x).toBeGreaterThan(buildingBounds.minX);
});

test("does not snap the viewing direction or zoom on the way between stops", () => {
  const camera = new THREE.PerspectiveCamera();
  for (const aspect of [0.75, 2.7]) {
    let previousDirection;
    let previousLens;
    for (const { id: shot } of TOUR_SHOTS) {
      for (let frame = 0; frame <= 100; frame++) {
        const lens = frameRoomPreviewTour(camera, layout, shot, aspect, frame / 100);
        const direction = camera.getWorldDirection(new THREE.Vector3());
        if (previousDirection) {
          expect(direction.angleTo(previousDirection)).toBeLessThan(0.16);
          expect(Math.abs(lens.halfHeight - previousLens)).toBeLessThan(0.01);
        }
        expect(camera.focus).toBeGreaterThan(1);
        previousDirection = direction;
        previousLens = lens.halfHeight;
      }
    }
  }
});

test("provides ten distinct, unbroken compositions at a calmer pace", () => {
  const camera = new THREE.PerspectiveCamera();
  expect(TOUR_SHOTS).toHaveLength(10);
  expect(new Set(TOUR_SHOTS.map(({ id }) => id)).size).toBe(10);
  let previousEnd;
  const ends = new Set();
  for (const { id, duration } of TOUR_SHOTS) {
    expect(duration).toBeGreaterThanOrEqual(4000);
    expect(frameRoomPreviewTour(camera, layout, id, 2.7, 0)).not.toBeNull();
    if (previousEnd) expect(camera.position.distanceTo(previousEnd)).toBeLessThan(0.001);
    frameRoomPreviewTour(camera, layout, id, 2.7, 1);
    previousEnd = camera.position.clone();
    ends.add(previousEnd.toArray().join(":"));
  }
  expect(ends.size).toBe(10);
});
