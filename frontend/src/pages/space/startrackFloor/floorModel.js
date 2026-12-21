import * as THREE from "three";
import { createClearWindowMaterial } from "../roomGlazing";
import {
  atrium, atriumEdges, buildingBounds, galaxyDoor, libraryElevation, libraryStairs, libraryStairSteps, mechanicalDoor, northFacade,
  planPoint, publicPartitions, restroomNorth, restroomSouth, structuralColumns, westFacade, yardBounds
} from "./floorPlan";
import { addGalaxyMeetingRoom } from "./galaxyMeetingRoom";
import { addLibrary, createFacadeGlass, createInteriorEnvelope } from "./buildingDetails";
import { addServiceAreas } from "./serviceAreasModel";
import { addStartrackSurroundings } from "./startrackSurroundings";
import { addWorkspaces } from "./workspacesModel";
import { concreteMap, createBrickCladding, fabricMap, woodMap } from "./surfaceMaps";

const color = {
  floor: "#adaeaa", plaster: "#e4e0d4", concrete: "#c3c3b9", shade: "#777e78",
  trim: "#73827d", glass: "#aec5bd", brick: "#ad6653", brickCap: "#bc7860", column: "#bcb6a9",
  wood: "#d7af7c", woodDark: "#aa815e", white: "#f1ece1", metal: "#a6aaa4",
  charcoal: "#4b5552", olive: "#718565", leaf: "#71906e", leafLight: "#95ae85",
  sand: "#d5c8a8", lawn: "#a7b994", turf: "#90a786", gravel: "#c8c7ae",
  road: "#d8d1bb", teal: "#80aba2", cushion: "#726c75"
};

export function* createFloorModelSteps(winterYard, ceilingHeight, galaxyMeetingRoom) {
  const root = new THREE.Group();
  const seats = [];
  function addSeat(x, z, surfaceY, yaw, floor = 0) {
    seats.push({ x, z, surfaceY, yaw, floor });
  }
  root.name = "startrack-floor-13";
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const disk = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
  const leaf = new THREE.IcosahedronGeometry(0.5, 1);
  const pebble = new THREE.SphereGeometry(0.5, 12, 8);
  const palette = new Map([["facade-glass", createFacadeGlass()]]);
  const batches = new Map();
  const pose = new THREE.Object3D();
  const floorSurfaces = [];
  const floorContacts = [];
  const lowerWalkables = [];
  const guardGlass = createClearWindowMaterial();
  const concrete = concreteMap();
  const wood = woodMap();
  const fabric = fabricMap();
  const finishes = new Map([
    [color.column, { map: concrete, bumpMap: concrete, bumpScale: 0.012, roughness: 0.88 }],
    [color.metal, { metalness: 0.65, roughness: 0.39 }],
    ["#a5afae", { metalness: 0.70, roughness: 0.40 }],
    ["#9caaa9", { metalness: 0.74, roughness: 0.32 }],
    [color.cushion, { map: fabric, bumpMap: fabric, bumpScale: 0.018, roughness: 0.99 }]
  ]);
  for (const tint of [color.wood, color.woodDark, "#cfaa75", "#ae885b", "#e5cfad", "#d7b17a"]) {
    finishes.set(tint, { map: wood, bumpMap: wood, bumpScale: 0.014, roughness: 0.65 });
  }

  function material(tint) {
    if (!palette.has(tint)) {
      palette.set(tint, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.84, ...finishes.get(tint) }));
    }
    return palette.get(tint);
  }

  function place(shape, tint, x, y, z, width, height, depth, yaw = 0) {
    // Plain painted parts differ only in color. Textured, metal and glass
    // finishes still need their own material and lighting parameters.
    const painted = !finishes.has(tint) && tint !== "facade-glass";
    const key = painted ? shape.uuid : shape.uuid + tint;
    if (!batches.has(key)) batches.set(key, { shape, tint, transforms: [], colors: painted ? [] : null });
    pose.position.set(x, y, z);
    pose.rotation.set(0, yaw, 0);
    pose.scale.set(width, height, depth);
    pose.updateMatrix();
    const batch = batches.get(key);
    batch.transforms.push(pose.matrix.clone());
    batch.colors?.push(tint);
  }

  function box(tint, x, z, width, depth, height, bottom = 0, yaw = 0) {
    place(cube, tint, x, bottom + height / 2, z, width, height, depth, yaw);
    // Only fixed walls, cabinets, columns and legs that meet the upper floor.
    if (bottom >= 0 && bottom <= 0.05 && height > 0.12 &&
        x >= buildingBounds.minX && x <= buildingBounds.maxX && z >= buildingBounds.minZ && z <= buildingBounds.maxZ) {
      floorContacts.push({ x, z, width, depth, yaw });
    }
  }

  function slab(tint, x1, x2, z1, z2, top, thickness) {
    box(tint, (x1 + x2) / 2, (z1 + z2) / 2, x2 - x1, z2 - z1, thickness, top - thickness);
  }

  function round(tint, x, z, width, depth, height, bottom = 0) {
    place(disk, tint, x, bottom + height / 2, z, width, height, depth);
  }

  function tree(x, z, size, ground) {
    round(color.woodDark, x, z, size * 0.15, size * 0.15, size * 0.9, ground);
    place(leaf, color.leaf, x, ground + size * 1.28, z, size * 1.28, size * 1.25, size * 1.18);
    place(leaf, color.leafLight, x - size * 0.27, ground + size * 1.4, z - size * 0.18,
      size * 0.76, size * 0.81, size * 0.81);
  }

  function bench(x, z, length, depth, tint, yaw = 0) {
    box(color.shade, x, z, length * 0.89, depth * 0.64, 0.38, 0, yaw);
    box(tint, x, z, length, depth, 0.16, 0.38, yaw);
    for (const offset of [-length / 3, 0, length / 3]) {
      addSeat(x + Math.cos(yaw) * offset, z - Math.sin(yaw) * offset, 0.54, yaw);
    }
  }

  function chair(x, z, yaw, seatTint = color.wood, high = false, seatable = true) {
    const seatY = high ? 0.72 : 0.45;
    for (const dx of [-0.22, 0.22]) for (const dz of [-0.20, 0.20]) {
      box(color.charcoal, x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
        z - dx * Math.sin(yaw) + dz * Math.cos(yaw), 0.045, 0.045, seatY + 0.06);
    }
    box(seatTint, x, z, 0.53, 0.52, 0.07, seatY, yaw);
    box(seatTint, x + Math.sin(yaw) * 0.23, z + Math.cos(yaw) * 0.23, 0.49, 0.065, 0.26, seatY + 0.22, yaw);
    if (seatable) addSeat(x, z, seatY + 0.07, -yaw);
  }

  function table(x, z, topTint, diameter = 1.35) {
    for (const yaw of [0, Math.PI / 2]) box(color.metal, x, z, diameter * 0.72, 0.075, 0.045, 0, yaw);
    round(color.trim, x, z, 0.15, 0.15, 0.70, 0.045);
    round(topTint, x, z, diameter, diameter, 0.065, 0.745);
  }

  function beanbag(x, z, yaw, size = 1.42) {
    place(pebble, color.cushion, x, 0.42, z, size, 0.91, size * 1.20, yaw);
    place(pebble, color.cushion, x + Math.sin(yaw) * 0.43, 0.60, z + Math.cos(yaw) * 0.43,
      size * 0.78, 0.85, size * 0.66, yaw);
    addSeat(x - Math.sin(yaw) * 0.13, z - Math.cos(yaw) * 0.13, 0.56, -yaw);
  }

  function guard(from, to) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const delta = end.clone().sub(start);
    const segments = Math.ceil(Math.hypot(delta.x, delta.z) / 2.25);
    const yaw = Math.atan2(-delta.z, delta.x);
    const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, delta.length(), 10),
      material(color.metal));
    handrail.position.copy(start).lerp(end, 0.5).add(new THREE.Vector3(0, 1.04, 0));
    handrail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    root.add(handrail);
    for (let i = 0; i <= segments; i++) {
      const a = start.clone().lerp(end, i / segments);
      box(color.metal, a.x, a.z, 0.052, 0.052, 1.04, a.y);
      box(color.metal, a.x, a.z, 0.123, 0.096, 0.012, a.y + 0.008, yaw);
      for (const h of [0.22, 0.86]) box(color.metal, a.x, a.z, 0.116, 0.059, 0.046, a.y + h, yaw);
      if (i === segments) break;
      const b = start.clone().lerp(end, (i + 1) / segments);
      const pane = new THREE.BufferGeometry();
      pane.setAttribute("position", new THREE.Float32BufferAttribute([
        a.x, a.y + 0.12, a.z, b.x, b.y + 0.12, b.z,
        b.x, b.y + 0.99, b.z, a.x, a.y + 0.99, a.z
      ], 3));
      pane.setIndex([0, 1, 2, 0, 2, 3]);
      pane.computeVertexNormals();
      root.add(new THREE.Mesh(pane, guardGlass));
    }
  }

  const p = planPoint;
  function block(tint, x1, x2, y1, y2, height, bottom = 0, offsetZ = 0) {
    const a = p(x1, y1), b = p(x2, y2);
    box(tint, (a.x + b.x) / 2, (a.z + b.z) / 2 + offsetZ, b.x - a.x, b.z - a.z, height, bottom);
  }

  function partition(tint, left, right, top, bottom, height) {
    block(tint, left, right, top, bottom, height);
  }

  function wall(x1, y1, x2, y2, tint = color.plaster, height = 1.25) {
    const a = p(x1, y1), b = p(x2, y2);
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    const width = Math.abs(b.x - a.x) || 0.20, depth = Math.abs(b.z - a.z) || 0.20;
    box(tint, x, z, width, depth, height);
  }

  const b = buildingBounds, y = yardBounds;
  function aroundAtrium(bounds) {
    return [
      [bounds.minX, bounds.maxX, bounds.minZ, atrium.minZ],
      [bounds.minX, atrium.minX, atrium.minZ, atrium.maxZ],
      [atrium.maxX, bounds.maxX, atrium.minZ, atrium.maxZ],
      [bounds.minX, bounds.maxX, atrium.maxZ, bounds.maxZ]
    ].filter(([x1, x2, z1, z2]) => x2 > x1 && z2 > z1);
  }
  for (const extent of aroundAtrium(y)) slab(color.sand, ...extent, -2.75, 1.4);
  if (!winterYard) for (const [x1, x2, z1, z2] of [
    [y.minX, y.maxX, y.minZ, b.minZ], [y.minX, y.maxX, b.maxZ, y.maxZ],
    [y.minX, b.minX, b.minZ, b.maxZ], [b.maxX, y.maxX, b.minZ, b.maxZ]
  ]) slab(color.lawn, x1, x2, z1, z2, -0.20, 2.55);

  for (const [x1, x2, z1, z2] of aroundAtrium(b)) {
    slab(color.floor, x1, x2, z1, z2, -0.001, 0.60);
    floorSurfaces.push({ minX: x1, maxX: x2, minZ: z1, maxZ: z2, top: 0 });
  }
  const stairs = libraryStairs;
  slab(color.floor, atrium.minX, atrium.maxX, atrium.minZ, atrium.maxZ, libraryElevation, 0.32);
  floorSurfaces.push({ ...atrium, top: libraryElevation + 0.001 });
  const lowerWallHeight = -libraryElevation - 0.56;
  for (const [index, a] of atriumEdges.entries()) {
    const b = atriumEdges[(index + 1) % atriumEdges.length];
    if (a.z === atrium.minZ && b.z === atrium.minZ) continue;
    box(color.concrete, (a.x + b.x) / 2, (a.z + b.z) / 2,
      Math.abs(b.x - a.x) || 0.18, Math.abs(b.z - a.z) || 0.18, lowerWallHeight, libraryElevation);
    if (a.z === stairs.maxZ && b.z === stairs.maxZ && a.x > stairs.maxX && b.x < stairs.minX) {
      guard([a.x, 0, a.z], [stairs.maxX, 0, a.z]);
      guard([stairs.minX, 0, b.z], [b.x, 0, b.z]);
    } else {
      guard([a.x, 0, a.z], [b.x, 0, b.z]);
    }
  }

  const treadCount = libraryStairSteps;
  const treadDepth = (stairs.maxZ - stairs.minZ) / treadCount;
  const riser = -libraryElevation / treadCount;
  for (let i = 0; i < treadCount; i++) {
    const front = stairs.minZ + i * treadDepth;
    const top = libraryElevation + (i + 1) * riser;
    slab(color.concrete, stairs.minX, stairs.maxX, front, front + treadDepth, top, riser + 0.16);
    slab(color.charcoal, stairs.minX + 0.05, stairs.maxX - 0.05, front + 0.025, front + 0.068, top + 0.003, 0.009);
  }
  for (const x of [stairs.minX, stairs.maxX]) guard([x, libraryElevation, stairs.minZ], [x, 0, stairs.maxZ]);

  for (const [left, top, right, bottom, height, finish] of publicPartitions) {
    partition(color[finish], left, right, top, bottom, height);
  }
  // Full-height exposed columns follow the outside window wall and atrium corners.
  wall(westFacade, northFacade, 1973, northFacade, color.concrete, 0.61);
  wall(westFacade, northFacade, westFacade, 1253, color.concrete, 0.61);
  wall(1973, northFacade, 1973, 1253, color.concrete, 0.61);
  wall(westFacade, 1253, 1166, 1253, color.concrete, 0.58);
  wall(1219, 1253, 1973, 1253, color.concrete, 0.58);
  for (const [left, top, right, bottom, elevation = 0] of structuralColumns) {
    block(color.column, left, right, top, bottom, ceilingHeight - elevation, elevation);
    if (elevation === libraryElevation) {
      const a = p(left, top), b = p(right, bottom);
      lowerWalkables.push({ minX: a.x, maxX: b.x, minZ: a.z, maxZ: b.z });
    }
  }

  wall(1219, northFacade, 1219, 365);
  wall(1219, 365, 1491, 365);
  wall(1540, 365, 1677, 365);
  wall(mechanicalDoor.fixed, northFacade, mechanicalDoor.fixed, restroomNorth);
  wall(galaxyDoor.fixed, restroomSouth, galaxyDoor.fixed, galaxyDoor.start);
  wall(galaxyDoor.fixed, galaxyDoor.end, galaxyDoor.fixed, 1176);
  wall(1784, 1221, 1784, 1253);
  wall(1784, 1038, 1973, 1038);

  const brick = createBrickCladding();
  function brickBlock(group, x, z, width, depth, height, bottom = 0) {
    brick.block(group, x, z, width, depth, height, bottom);
    if (bottom === 0) floorContacts.push({ x, z, width, depth, yaw: 0 });
  }
  const parts = { brickFace: brick.face, brickBlock, root, color, p, box, block, wall, round, tree, material, bench, chair, table, beanbag, addSeat };
  addStartrackSurroundings(parts);
  addLibrary({ ...parts, lowerElevation: libraryElevation, lowerWalkables });
  addServiceAreas(parts);
  if (galaxyMeetingRoom) addGalaxyMeetingRoom(parts);
  yield;
  const interiors = createInteriorEnvelope(b, color, material, floorContacts, ceilingHeight, galaxyMeetingRoom);
  addWorkspaces({ ...parts, interiors, partition, place });
  root.add(interiors);

  if (!winterYard) {
    // The yard approach meets the aisle between the coworking and focus zones.
    const path = p(1192, 1253);
    slab(color.road, path.x - 1.20, path.x + 1.20, b.maxZ, y.maxZ, -0.15, 0.12);
    slab(color.road, b.minX - 1.8, b.maxX + 1.8, b.maxZ, b.maxZ + 2.2, -0.14, 0.12);
    slab(color.road, b.minX - 1.8, b.minX, b.minZ, b.maxZ, -0.15, 0.12);
    slab(color.road, b.maxX, b.maxX + 1.8, b.minZ, b.maxZ, -0.15, 0.12);
    for (const [x, z, radius] of [
      [-58, 16, 3.3], [-57, -16, 3.0], [-30, 37, 2.8], [36, 37, 3.0],
      [60, 16, 3.4], [59, -15, 2.8], [30, -36, 3.0], [-29, -37, 2.7]
    ]) {
      round(color.turf, x, z, radius * 2.4, radius * 1.9, 0.07, -0.20);
      tree(x - radius * 0.16, z, radius, -0.14);
    }
  }
  for (const x of [-20, -14, 20, 26]) bench(x, b.maxZ + 3.8, 2.5, 0.62, color.wood);

  yield;
  for (const { shape, tint, transforms, colors } of batches.values()) {
    yield;
    const mesh = new THREE.InstancedMesh(shape, material(colors ? "#ffffff" : tint), transforms.length);
    mesh.name = shape.name;
    if (shape === pebble || shape.userData.roomFurnishing) mesh.userData.roomFurnishing = true;
    if (shape === cube) mesh.userData.wallBoxes = true;
    transforms.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    if (colors) {
      const paint = new THREE.Color();
      colors.forEach((value, index) => mesh.setColorAt(index, paint.set(value)));
    }
    mesh.castShadow = !mesh.material.transparent;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return { root, interiors, lowerWalkables, seats, floorSurfaces, floorContacts };
}
