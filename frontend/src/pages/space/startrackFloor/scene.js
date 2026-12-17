import * as THREE from "three";
import { addConcreteFloor } from "./buildingDetails";
import { bakeFloorLighting } from "./floorOcclusion";
import { addStageCamera } from "./startrackDetails";
import { createFloorModelSteps } from "./floorModel";
import { createStartrackModel } from "./startrackModel";
import { obstacles } from "./walkBounds";
import stagePlan from "./stagePlan.json";
import {
  atrium, buildingBounds, centerOf, floorLabels, libraryElevation, libraryStairs, libraryStairSteps, openCeilingHeight,
  planPoint, startrackAnchor, yardBounds
} from "./floorPlan";

const boundsOf = object => new THREE.Box3().setFromObject(object, true);
const asArea = ({ min, max }) => ({ minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z });
const vector = () => new THREE.Vector3();
const yardDoorRightX = planPoint(1219, 1253).x;

export function createStartrackFloor(...args) {
  const steps = createStartrackFloorSteps(...args);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export function* createStartrackFloorSteps(includeBlueprint = false, winterYard = false, compactStage = false, galaxyMeetingRoom = false) {
  const ceilingHeight = compactStage ? 6.65 : openCeilingHeight;
  const { root, interiors, seats, lowerWalkables, floorSurfaces, floorContacts } = yield* createFloorModelSteps(winterYard, ceilingHeight, galaxyMeetingRoom);
  yield;
  interiors.userData.walkthroughOnly = true;
  const base = createStartrackModel(compactStage);
  const original = centerOf(stagePlan.building);
  base.rotation.y = -Math.PI / 2;
  base.position.set(startrackAnchor.x + original.z, 0, startrackAnchor.z - original.x - 2.15);
  const stage = base.getObjectByName("startrack-presentation");
  const screen = stage.getObjectByName("display-frame");
  const seating = base.getObjectByName("startrack-seating");
  const middleSeat = seating.children.find(item => item.userData.itemId === "bench-middle")
    .getObjectByName("curved-bench-seat");
  base.updateMatrixWorld(true);
  // After the wing rotation, local X follows the length of the grandstand.
  stage.position.x += boundsOf(middleSeat).getCenter(vector()).z - boundsOf(screen).getCenter(vector()).z;
  const southPlanter = base.getObjectByName("startrack-ring-planter");
  const galleryPlanter = southPlanter.clone();
  galleryPlanter.name = "startrack-gallery-ring-planter";
  for (const [planter, px, py, offsetX] of [[southPlanter, 480, 1185, -1.2], [galleryPlanter, 553, 493, -1]]) {
    const { x, z } = planPoint(px, py);
    planter.position.copy(base.worldToLocal(new THREE.Vector3(x + offsetX, 0, z)));
  }
  base.add(galleryPlanter);
  root.add(base);
  root.updateMatrixWorld(true);
  yield;
  if (!includeBlueprint) {
    root.userData.startrackLighting = bakeFloorLighting(buildingBounds, floorContacts, root, interiors.userData.lightPoints);
    addConcreteFloor(interiors, floorSurfaces, stage.getObjectByName("screen-plinth"));
  }
  addStageCamera(interiors, boundsOf(screen), ceilingHeight);
  if (!includeBlueprint) return { root };
  const geometry = floorGeometry({ root, base, stage, screen, seating, seats, lowerWalkables, ceilingHeight });
  if (compactStage) geometry.compactStage = true;
  const spawn = { ...planPoint(1111, 825), y: 0 };
  const yardBoardZ = buildingBounds.maxZ + 0.9;
  const defaultRoom = { ...stagePlan.room, items: [
    ...geometry.fixedItems,
    { id: "music-console", kind: "musicConsole", x: -23, z: 2, rotation: 0, level: 1 },
    { id: "common-clubDashboard", kind: "clubDashboard", x: yardDoorRightX + 1.55, z: yardBoardZ, rotation: 2, level: 1 },
    { id: "common-activityBoard", kind: "activityBoard", x: yardDoorRightX + 4.10, z: yardBoardZ, rotation: 2, level: 1 }
  ] };
  return { root, geometry, spawn, defaultRoom };
}

function floorGeometry({ root, base, stage, screen, seating, seats, lowerWalkables, ceilingHeight }) {
  const building = { ...buildingBounds, height: ceilingHeight };
  const b = building;
  const y = yardBounds;
  const entrance = { ...y, minZ: b.maxZ };
  const exterior = [
    entrance, { ...y, maxZ: b.minZ },
    { ...y, maxX: b.minX, minZ: b.minZ, maxZ: b.maxZ },
    { ...y, minX: b.maxX, minZ: b.minZ, maxZ: b.maxZ }
  ];
  const walls = [];
  const box = (x1, x2, z1, z2) => ({
    x: (x1 + x2) / 2, z: (z1 + z2) / 2, width: x2 - x1, depth: z2 - z1
  });
  const wall = (x1, x2, z1, z2) => walls.push({ ...box(x1, x2, z1, z2), height: ceilingHeight });
  const left = planPoint(1166, 1253).x;
  wall(b.minX, left, b.maxZ - 0.05, b.maxZ + 0.05);
  wall(yardDoorRightX, b.maxX, b.maxZ - 0.05, b.maxZ + 0.05);
  wall(b.minX, b.maxX, b.minZ - 0.05, b.minZ + 0.05);
  wall(b.minX - 0.05, b.minX + 0.05, b.minZ, b.maxZ);
  wall(b.maxX - 0.05, b.maxX + 0.05, b.minZ, b.maxZ);

  const walkFixtures = [
    ...["display-frame", "av-counter", "bleacher-av-rack", "startrack-pantry-cabinets", "capsule-island-steel-top",
      "startrack-ring-planter", "startrack-gallery-ring-planter", "bleacher-rear-bins"]
      .map(name => base.getObjectByName(name)),
    ...root.children.filter(item => item.name === "startrack-window-table")
  ].map(item => asArea(boundsOf(item)));
  const rearFrame = seating.getObjectByName("bleacher-rear-frame");
  for (const rail of rearFrame.userData.floorRails) {
    const points = rail.map(([x, , z]) => rearFrame.localToWorld(new THREE.Vector3(x, 0, z)));
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      walkFixtures.push({
        minX: Math.min(a.x, b.x) - 0.04, maxX: Math.max(a.x, b.x) + 0.04,
        minZ: Math.min(a.z, b.z) - 0.04, maxZ: Math.max(a.z, b.z) + 0.04
      });
    }
  }
  const facilityWalk = [...obstacles, ...walkFixtures].map(area => ({ ...area, level: 1 }));
  const facilityPlacement = [...facilityWalk, { ...atrium, level: 1 }];
  function platform(bounds, height) {
    facilityWalk.push({ level: 1, walkSurface: { shape: "rect", ...bounds, height } });
    facilityPlacement.push({ ...bounds, level: 1 });
  }
  const boards = seating.children.filter(part => part.userData.itemId?.startsWith("bench-"));
  const localSeats = [...seats];
  for (const part of seating.children) {
    if (!/^(step-|landing-bench|wing-bench)/.test(part.userData.itemId ?? "")) continue;
    const top = part.getObjectByName("stair-tread") ?? part.getObjectByName("curved-bench-seat") ?? part;
    const bounds = boundsOf(top);
    platform(asArea(bounds), bounds.max.y);
    if (part.userData.itemId.endsWith("-bench")) {
      const { x, z } = bounds.getCenter(vector());
      localSeats.push({ x, z, floor: bounds.max.y, surfaceY: bounds.max.y, yaw: Math.PI / 2 });
    }
  }

  // Sample across the real curved boards. Each strip uses the same height as its mesh.
  const ray = new THREE.Raycaster(vector(), new THREE.Vector3(0, -1, 0));
  for (const board of boards) {
    const mesh = board.getObjectByName("curved-bench-seat");
    const { min, max } = boundsOf(mesh);
    const span = max.z - min.z;
    const strips = Math.ceil(span / 0.38);
    const step = span / strips;
    function strip(z) {
      let start, end;
      for (let x = min.x; x <= max.x; x += 0.05) {
        ray.ray.origin.set(x, max.y + 0.5, z);
        if (!ray.intersectObject(mesh, false).length) continue;
        start ??= x;
        end = x;
      }
      return start === undefined ? null : [start - 0.025, end + 0.025];
    }
    for (let i = 0; i < strips; i++) {
      const z = min.z + i * step;
      const area = strip(z + step / 2);
      if (area) platform({ minX: area[0], maxX: area[1], minZ: z, maxZ: z + step }, max.y);
    }
    for (let i = 0; i < 10; i++) {
      const z = min.z + (i + 0.5) / 10 * span;
      const area = strip(z);
      if (area) localSeats.push({ x: (area[0] + area[1]) / 2, z, floor: max.y, surfaceY: max.y, yaw: Math.PI / 2 });
    }
  }
  base.traverse(part => {
    if (part.name === "rolled-stainless-seat") {
      const bounds = boundsOf(part);
      const center = bounds.getCenter(vector());
      for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const x = center.x + (bounds.max.x - center.x) * 0.8 * Math.sin(yaw);
        const z = center.z - (bounds.max.z - center.z) * 0.8 * Math.cos(yaw);
        if (z > b.maxZ - 1.1) continue;
        localSeats.push({ x, z, floor: 0, surfaceY: bounds.max.y, yaw });
      }
    }
    if (part.name === "stool-seat" || part.name === "molded-chair") {
      const { x, y, z } = part.getWorldPosition(vector());
      const stool = part.name === "stool-seat";
      const rotation = part.getWorldQuaternion(new THREE.Quaternion());
      const facing = (stool ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, 1)).applyQuaternion(rotation);
      localSeats.push({
        x, z, floor: stool ? 0 : y, surfaceY: y + (stool ? 0.025 : 0.48),
        yaw: Math.atan2(facing.x, -facing.z)
      });
    }
  });
  const stageDeck = stage.getObjectByName("screen-plinth");
  const deck = boundsOf(stageDeck);
  // The rounded lip is low enough to step up to from the presentation aisle.
  const { min, max } = deck;
  for (let z = min.z; max.z - z > 0.000001; z += 0.25) {
    let first, last;
    const endZ = Math.min(z + 0.25, max.z);
    for (let x = min.x; x <= max.x; x += 0.05) {
      ray.ray.origin.set(x, max.y + 0.5, (z + endZ) / 2);
      if (!ray.intersectObject(stageDeck, false).length) continue;
      first ??= x;
      last = x;
    }
    if (first !== undefined) platform({ minX: first, maxX: last, minZ: z, maxZ: endZ }, max.y);
  }

  const seatAnchors = {};
  const fixedItems = localSeats.map(({ x, z, ...anchor }, index) => {
    const id = `floor-seat-${index + 1}`;
    const level = anchor.floor < 0 ? 0 : 1;
    seatAnchors[id] = anchor;
    return { id, kind: "startrackFloorSeat", x, z, rotation: 0, level };
  });
  const display = boundsOf(screen).getCenter(vector());
  const bench = boundsOf(boards[1]).getCenter(vector());
  return {
    displayName: "스타트렉 · 13층", groundName: "라이브러리 · 12층", upperName: "스타트렉 · 13층",
    architectureStyle: "startrack",
    building, walls, entrance, exterior, clearPaths: [],
    mezzanine: { ...y, height: 0 },
    stairs: { ...libraryStairs, height: -libraryElevation, steps: libraryStairSteps, ascendingToward: "maxZ" },
    mezzaninePaths: [], pillars: [],
    stairRails: [libraryStairs.minX, libraryStairs.maxX].map(x =>
      box(x - 0.04, x + 0.04, libraryStairs.minZ, libraryStairs.maxZ)),
    // The opening blocks only the upper floor and leaves the staircase lane clear.
    railings: [
      box(atrium.minX, libraryStairs.minX, atrium.minZ, atrium.maxZ),
      box(libraryStairs.maxX, atrium.maxX, atrium.minZ, atrium.maxZ),
      box(libraryStairs.minX, libraryStairs.maxX, atrium.minZ, libraryStairs.minZ)
    ],
    groundElevation: libraryElevation, groundWalkAreas: [atrium], groundObstacles: lowerWalkables,
    yard: yardBounds, facilityWalk, facilityPlacement, fixedItems, seatAnchors,
    grandstandCamera: { x: display.x - 0.55, z: bench.z, targetX: bench.x, targetZ: bench.z },
    floorLabels
  };
}
