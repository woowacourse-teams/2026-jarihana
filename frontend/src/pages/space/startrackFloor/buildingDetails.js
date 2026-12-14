import * as THREE from "three";
import { createClearWindowMaterial } from "../roomGlazing";
import {
  atrium, eastLiftCoreOutside, enclosedCeilingAreas, entranceCeilingHeight, entranceFrameHead, entrancePortals, entranceSouth,
  galaxyDoor, libraryLounge, libraryWindowBayEnd, mechanicalDoor, northFacade, openCeilingHeight, originalWestX,
  planPoint as point, publicPartitions, restroomCorridorCenter, restroomEntrances, restroomNorth, restroomSouth,
  restroomWalls, restroomY, windowFrameDepth
} from "./floorPlan";
import { tileMap } from "./surfaceMaps";

const palette = {
  frame: "#d8dbd5",
  steel: "#9caaa9",
  brick: ["#a85d48", "#b26751", "#ae624d", "#a15a48", "#ac614a"],
  ceiling: "#494c4d",
  rail: "#30383b",
  duct: "#858a89"
};

export function createFacadeGlass() {
  const glass = createClearWindowMaterial(THREE.FrontSide);
  glass.userData.skyReflectance = 0.32;
  return glass;
}

export function addConcreteFloor(group, surfaces, plinth) {
  const map = tileMap();
  const material = new THREE.MeshStandardMaterial({
    color: "#b7b7b0", map, bumpMap: map, bumpScale: 0.007, roughness: 0.63
  });
  // Project the same tile grid over the slabs and the rotated presentation deck.
  const repeatMetres = 1.20;
  const point = new THREE.Vector3();
  function alignTiles(mesh) {
    const { position, uv } = mesh.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      uv.setXY(i, point.x / repeatMetres, point.z / repeatMetres);
    }
  }
  for (const { minX, maxX, minZ, maxZ, top } of surfaces) {
    const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ).rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(geometry, material);
    floor.position.set((minX + maxX) / 2, top, (minZ + maxZ) / 2);
    floor.receiveShadow = true;
    group.add(floor);
    floor.updateMatrixWorld();
    alignTiles(floor);
  }
  plinth.material[0] = material;
  alignTiles(plinth);
}

export function addLibrary({
  root, color, p, box, block, round, beanbag, material, addSeat, brickBlock,
  lowerElevation, lowerWalkables = []
}) {
  const bookColors = ["#c3baa8", "#a65e48", "#777c62", "#d2c39e", "#59686d", "#9b8a7d"];
  const paleOak = "#d7b17a";
  const spineLabel = "#d4c8ad";
  const { minX, maxX, minZ, maxZ } = atrium;

  function lowerBox(tint, x, z, width, depth, height, base = 0, yaw = 0) {
    box(tint, x, z, width, depth, height, lowerElevation + base, yaw);
  }

  function occupies(x, z, width, depth) {
    lowerWalkables.push({
      minX: x - width / 2, maxX: x + width / 2,
      minZ: z - depth / 2, maxZ: z + depth / 2
    });
  }

  // The two tiers of windows seen across the atrium share the concrete bay rhythm.
  const windowPitch = (libraryWindowBayEnd - minX) / 10;
  const windowEdges = Array.from({ length: 10 }, (_, bay) => minX + bay * windowPitch);
  windowEdges.push(libraryWindowBayEnd, maxX);
  for (let bay = 0; bay < windowEdges.length - 1; bay++) {
    const startX = windowEdges[bay], endX = windowEdges[bay + 1];
    const centerX = (startX + endX) / 2;
    const width = endX - startX - 0.37;
    lowerBox("facade-glass", centerX, minZ + 0.1, width, 0.09, 2.64, 0.57);
    lowerBox(color.concrete, startX, minZ + 0.16, 0.38, 0.26, 3.57);
    lowerBox(palette.frame, centerX, minZ + 0.16, width, 0.12, 0.07, 0.58);
    lowerBox(palette.frame, centerX, minZ + 0.16, width, 0.12, 0.065, 1.39);
    lowerBox(palette.frame, centerX, minZ + 0.16, width, 0.12, 0.07, 3.16);
    lowerBox(palette.frame, centerX, minZ + 0.17, 0.065, 0.10, 2.61, 0.61);
  }
  const midX = (minX + maxX) / 2;
  lowerBox(color.concrete, maxX, minZ + 0.16, 0.38, 0.26, 3.57);
  lowerBox(color.concrete, midX, minZ + 0.12, maxX - minX, 0.22, 0.60);
  lowerBox(color.concrete, midX, minZ + 0.10, maxX - minX, 0.24, 0.64, 3.20);

  // The cylindrical book tower and wood stacks are visible from the glass railing.
  const tower = p(432, 211);
  round("#676e69", tower.x, tower.z, 2.77, 2.77, 0.13, lowerElevation);
  for (let shelf = 0; shelf < 8; shelf++) {
    const base = 0.14 + shelf * 0.36;
    round(palette.steel, tower.x, tower.z, 2.72, 2.72, 0.075, lowerElevation + base);
    round("#707a75", tower.x, tower.z, 1.77, 1.77, 0.285, lowerElevation + base + 0.075);
    for (let book = 0; book < 33; book++) {
      if ((book + shelf * 3) % 8 === 0) continue;
      const angle = book * Math.PI * 2 / 33;
      const height = 0.16 + ((book * 7 + shelf * 5) % 11) * 0.01;
      lowerBox(bookColors[(book * 5 + shelf * 3) % bookColors.length],
        tower.x + Math.sin(angle) * 1.11, tower.z + Math.cos(angle) * 1.11,
        0.12, 0.25, height, base + 0.075, angle);
      if ((book + shelf) % 3 !== 1) {
        lowerBox(spineLabel, tower.x + Math.sin(angle) * 1.237, tower.z + Math.cos(angle) * 1.237,
          0.078, 0.004, 0.018, base + 0.075 + height * 0.73, angle);
      }
    }
  }
  round(palette.steel, tower.x, tower.z, 2.73, 2.73, 0.06, lowerElevation + 3.02);
  occupies(tower.x, tower.z, 2.82, 2.82);

  for (const [px, py, runLength] of [[263, 155, 8.3], [615, 155, 10.5], [698, 261, 6.4]]) {
    const { x, z } = p(px, py);
    lowerBox(paleOak, x, z, runLength, 0.65, 0.12);
    for (let tier = 0; tier < 3; tier++) {
      const base = 0.14 + tier * 0.34;
      const depth = 0.68 - tier * 0.13;
      lowerBox(paleOak, x, z - tier * 0.08, runLength, depth, 0.06, base);
      for (const sign of [-1, 1]) {
        lowerBox(paleOak, x + sign * (runLength / 2 - 0.03), z - tier * 0.08, 0.06, depth, 0.32, base);
      }
      for (let book = 0; book < Math.floor(runLength / 0.16); book++) {
        if ((book + tier * 2) % 15 >= 11) continue;
        const height = 0.15 + ((book * 3 + tier * 7) % 13) * 0.01;
        const bookX = x - runLength / 2 + 0.11 + book * 0.16;
        const bookZ = z - 0.04 - tier * 0.08;
        const bookDepth = Math.min(depth - 0.03, 0.26);
        lowerBox(bookColors[(book + tier) % bookColors.length], bookX, bookZ,
          0.107, bookDepth, height, base + 0.06);
        if ((book + tier) % 3 !== 1) {
          lowerBox(spineLabel, bookX, bookZ + bookDepth / 2 + 0.002,
            0.067, 0.004, 0.017, base + 0.06 + height * 0.69);
        }
      }
    }
    lowerBox(paleOak, x, z - 0.16, runLength, 0.42, 0.08, 1.16);
    occupies(x, z - 0.06, runLength, 0.78);
  }

  const readingTable = p(595, 216);
  for (const dx of [-1.82, 1.82]) for (const dz of [-0.39, 0.39]) {
    lowerBox(color.charcoal, readingTable.x + dx, readingTable.z + dz, 0.075, 0.075, 0.74);
  }
  lowerBox(paleOak, readingTable.x, readingTable.z, 4.12, 1.08, 0.065, 0.74);
  for (const dx of [-1.28, 0, 1.28]) {
    for (const sign of [-1, 1]) {
      const x = readingTable.x + dx, z = readingTable.z + sign * 0.93;
      for (const legX of [-0.19, 0.19]) for (const legZ of [-0.18, 0.18]) {
        lowerBox(color.charcoal, x + legX, z + legZ, 0.04, 0.04, 0.45);
      }
      lowerBox(paleOak, x, z, 0.48, 0.48, 0.055, 0.44);
      lowerBox(paleOak, x, z + sign * 0.23, 0.45, 0.055, 0.27, 0.56);
      addSeat(x, z, lowerElevation + 0.495, sign < 0 ? Math.PI : 0, lowerElevation);
    }
  }
  occupies(readingTable.x, readingTable.z, 4.12, 2.36);

  const brickDepth = 2.8;
  const readingNook = p(244, 299);
  lowerBox("#9a5440", readingNook.x, maxZ - brickDepth / 2 - 0.30, 8.3, brickDepth, 0.015);
  brickBlock(root, readingNook.x, maxZ - 0.27, 8.3, 0.19, 2.68, lowerElevation);
  occupies(readingNook.x, maxZ - 0.27, 8.3, 0.19);

  const seatShape = new THREE.SphereGeometry(0.5, 20, 12);
  for (const [dx, dz, turn] of [[-2.7, 0.55, -0.2], [-0.4, -0.07, 0.4], [2.0, 0.59, -0.55]]) {
    const x = readingNook.x + dx, z = readingNook.z + dz;
    const seat = new THREE.Mesh(seatShape, material(color.cushion));
    seat.position.set(x, lowerElevation + 0.36, z);
    seat.rotation.y = turn;
    seat.scale.set(1.41, 0.80, 1.58);
    seat.castShadow = seat.receiveShadow = true;
    root.add(seat);
    const back = new THREE.Mesh(seatShape, seat.material);
    back.position.set(x + Math.sin(turn) * 0.26, lowerElevation + 0.50, z + 0.38);
    back.rotation.y = turn;
    back.scale.set(1.32, 0.86, 0.83);
    back.castShadow = back.receiveShadow = true;
    root.add(back);
    addSeat(x, z - 0.11, lowerElevation + 0.56, -turn, lowerElevation);
    occupies(x, z + 0.03, 1.56, 1.73);
  }

  // The 13F brick lounge sits beside the staircase and outside the floor opening.
  const { floorStart, floorEnd, wall, wallThickness, start, end } = libraryLounge;
  block("#8b5948", floorStart, wall + wallThickness, start, floorEnd, 0.018);
  for (let z = start, row = 0; z < floorEnd; z += 7.6, row++) {
    for (let x = floorStart, tile = 0; x < wall; x += 15, tile++) {
      block(palette.brick[(row + tile * 3) % palette.brick.length],
        x, Math.min(wall, x + 14.7), z, Math.min(floorEnd, z + 7.25), 0.021);
    }
  }
  const wallStart = p(wall, start), wallEnd = p(wall + wallThickness, end);
  brickBlock(root, (wallStart.x + wallEnd.x) / 2, (wallStart.z + wallEnd.z) / 2,
    wallEnd.x - wallStart.x, wallEnd.z - wallStart.z, 3.02);
  for (const [px, py, size, yaw] of [
    [1174, 128, 1.12, 1.4], [1168, 183, 1.40, 1.23], [1148, 239, 1.51, 1.57], [1124, 295, 1.32, 1.89]
  ]) {
    const seat = p(px, py);
    beanbag(seat.x, seat.z, yaw, size);
  }

  // The lounge mural shows a ringed star, books and smaller planets.
  const art = document.createElement("canvas");
  art.width = 512;
  art.height = 256;
  const ctx = art.getContext("2d");
  ctx.strokeStyle = "#e6cfba";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  function outline(points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    ctx.stroke();
  }
  function ellipse(x, y, rx, ry, tilt) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, 0, 2 * Math.PI);
    ctx.stroke();
  }
  outline([[215, 62], [257, 89], [287, 53], [296, 101], [344, 116],
    [293, 144], [282, 211], [255, 159], [212, 178], [226, 128], [185, 110], [230, 103]]);
  ellipse(264, 128, 106, 28, -0.40);
  outline([[235, 117], [252, 106], [266, 117], [249, 129]]);
  outline([[250, 133], [270, 120], [286, 132], [265, 146]]);
  outline([[277, 146], [294, 130], [308, 139], [290, 154]]);
  for (const [x, y, rx, ry] of [[100, 128, 12, 8], [369, 53, 16, 11]]) {
    ellipse(x, y, rx, ry, -0.22);
    ellipse(x, y, rx + 7, ry * 0.52, 0.37);
  }
  for (const [x, y, r] of [[85, 172, 5], [146, 104, 6], [341, 174, 8], [409, 101, 5], [322, 207, 4]]) {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.stroke();
  }
  const muralMap = new THREE.CanvasTexture(art);
  muralMap.colorSpace = THREE.SRGBColorSpace;
  const mural = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 2.4),
    new THREE.MeshStandardMaterial({ map: muralMap, transparent: true, depthWrite: false })
  );
  const brick = p(wall - 2, 211);
  mural.position.set(brick.x - 0.006, 2.0, brick.z);
  mural.rotation.y = -Math.PI / 2;
  root.add(mural);
}

export function createInteriorEnvelope(bounds, color, wallMaterial, floorContacts = []) {
  const group = new THREE.Group();
  group.name = "interior-walls-and-ceiling";
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const material = new Map();
  const batches = new Map();
  const pose = new THREE.Object3D();
  const lights = [];
  const pipes = [];
  const diffusers = [];
  const lightColor = "#fff2dd";
  material.set(lightColor, new THREE.MeshStandardMaterial({ color: "#aaa69c", emissive: lightColor }));
  material.set(palette.frame, new THREE.MeshStandardMaterial({ color: palette.frame, metalness: 0.30, roughness: 0.36 }));
  material.set("window", createFacadeGlass());

  function box(tint, x, z, width, depth, height, bottom) {
    if (!batches.has(tint)) batches.set(tint, []);
    pose.position.set(x, bottom + height / 2, z);
    pose.scale.set(width, height, depth);
    pose.updateMatrix();
    batches.get(tint).push(pose.matrix.clone());
  }

  function block(tint, x1, y1, x2, y2, height, bottom) {
    const a = point(x1, y1), b = point(x2, y2);
    box(tint, (a.x + b.x) / 2, (a.z + b.z) / 2, b.x - a.x, b.z - a.z, height, bottom);
  }

  const { minX, maxX, minZ, maxZ } = bounds;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  box(palette.ceiling, centerX, centerZ, width, depth, 0.24, openCeilingHeight);

  // Window bays alternate concrete columns, aluminum mullions and white roller blinds.
  function windowRow(start, end, fixed, acrossX, gridStart = start) {
    const count = Math.ceil((end - gridStart) / 3.1);
    const pitch = (end - gridStart) / count;
    function section(offset, length, thickness, height, bottom, tint) {
      const left = gridStart < start ? Math.max(start, offset - length / 2) : offset - length / 2;
      const right = offset + length / 2;
      if (right <= left) return;
      const middle = (left + right) / 2;
      box(tint, acrossX ? middle : fixed, acrossX ? fixed : middle,
        acrossX ? right - left : thickness, acrossX ? thickness : right - left, height, bottom);
    }
    const windowHead = openCeilingHeight - 0.53;
    const blindTop = windowHead - 0.10;
    section((start + end) / 2, end - start, 0.24, 0.49, windowHead + 0.04, color.concrete);
    if (start > gridStart) {
      section(start + 0.037, 0.074, windowFrameDepth, openCeilingHeight - 0.59, 0.59, palette.frame);
    }
    for (let bay = 0; bay < count; bay++) {
      const edge = gridStart + bay * pitch;
      const mid = edge + pitch / 2;
      section(edge, 0.074, windowFrameDepth, openCeilingHeight - 0.59, 0.59, palette.frame);
      section(mid, pitch, 0.09, 0.065, 0.62, palette.frame);
      section(mid, pitch, windowFrameDepth, 0.065, 1.40, palette.frame);
      section(mid, pitch - 0.09, 0.035, windowHead - 0.68, 0.68, "window");
      section(mid, pitch - 0.14, 0.13, 0.084, windowHead - 0.07, palette.frame);
      if (bay % 4 !== 2) {
        const drop = [1.26, 1.66, 0, 1.32][bay % 4];
        section(mid, pitch - 0.21, 0.074, drop, blindTop - drop, "#e5e3d9");
        section(mid, pitch - 0.21, 0.13, 0.034, blindTop - 0.01 - drop, palette.frame);
      }
    }
  }
  windowRow(minX, maxX, minZ, true, originalWestX);
  windowRow(minX, point(1166, 1253).x, maxZ, true, originalWestX);
  windowRow(point(1219, 1253).x, maxX, maxZ, true);
  windowRow(minZ, maxZ, minX, false);
  block(color.concrete, 1968, northFacade, 1973, 1253, openCeilingHeight - 0.6, 0.6);

  // Exposed service runs sit above the linear fixtures seen through the public spaces.
  const lightRailBase = openCeilingHeight - 0.57;
  const pipeCenter = openCeilingHeight - 0.25;
  const ductBase = openCeilingHeight - 0.33;
  const clearance = 0.22;
  function exposedSpans(acrossX, offset, breadth, start, end) {
    let spans = [[start, end]];
    for (const { minX, maxX, minZ, maxZ } of enclosedCeilingAreas) {
      const [near, far, from, to] = acrossX ? [minZ, maxZ, minX, maxX] : [minX, maxX, minZ, maxZ];
      if (offset + breadth / 2 <= near - clearance || offset - breadth / 2 >= far + clearance) continue;
      spans = spans.flatMap(([a, b]) =>
        [[a, Math.min(b, from - clearance)], [Math.max(a, to + clearance), b]].filter(([low, high]) => high > low));
    }
    return spans;
  }
  function serviceBox(tint, x, z, width, depth, height, bottom, acrossX = false) {
    const [center, offset, length, breadth] = acrossX ? [x, z, width, depth] : [z, x, depth, width];
    const spans = exposedSpans(acrossX, offset, breadth, center - length / 2, center + length / 2);
    for (const [a, b] of spans) {
      const mid = (a + b) / 2;
      box(tint, acrossX ? mid : x, acrossX ? z : mid,
        acrossX ? b - a : width, acrossX ? depth : b - a, height, bottom);
    }
    return spans;
  }
  function servicePipe(x, y, z, diameter, length, acrossX = false) {
    const [center, offset] = acrossX ? [x, z] : [z, x];
    for (const [a, b] of exposedSpans(acrossX, offset, diameter, center - length / 2, center + length / 2)) {
      const mid = (a + b) / 2;
      pipes.push([acrossX ? mid : x, y, acrossX ? z : mid, diameter, b - a, acrossX]);
    }
  }
  for (let x = originalWestX + 3; x < maxX - 1; x += 5.6) {
    serviceBox(palette.rail, x, centerZ, 0.12, depth - 0.4, 0.12, lightRailBase);
    for (let z = minZ + 2.1; z < maxZ - 1; z += 4.8) {
      serviceBox("#3c4243", x, z, 0.130, 3.03, 0.065, lightRailBase - 0.021);
      for (const [a, b] of serviceBox(lightColor, x, z, 0.082, 2.98, 0.025, lightRailBase - 0.04)) {
        lights.push(new THREE.Vector3(x, lightRailBase - 0.11, (a + b) / 2));
      }
    }
    for (const offset of [1.05, 1.34]) {
      servicePipe(x + offset, pipeCenter, centerZ, 0.12, depth - 0.45);
      for (let z = minZ + 3.5; z < maxZ; z += 6.3) {
        servicePipe(x + offset, pipeCenter, z, 0.145, 0.105);
        serviceBox("#6e7373", x + offset, z, 0.042, 0.040, 0.22, openCeilingHeight - 0.22);
      }
    }
  }
  for (let z = minZ + 3; z < maxZ - 1; z += 5.4) {
    serviceBox(palette.rail, centerX, z, width - 0.5, 0.105, 0.12, lightRailBase + 0.11, true);
    serviceBox(palette.duct, centerX, z + 1.56, width - 0.6, 0.74, 0.30, ductBase, true);
    servicePipe(centerX, pipeCenter - 0.03, z + 2.17, 0.14, width - 0.6, true);
    for (let x = originalWestX + 2.4; x < maxX - 1.2; x += 3.20) {
      serviceBox("#a1a4a2", x, z + 1.56, 0.034, 0.76, 0.315, ductBase - 0.012, true);
      serviceBox("#666c6c", x, z + 1.23, 0.042, 0.047, 0.18, openCeilingHeight - 0.16);
    }
    const ductZ = z + 1.56;
    if (ductZ <= maxZ - 0.5) {
      for (let x = originalWestX + 4.9; x < maxX - 1.2; x += 10.4) {
        const [[start, end] = []] = exposedSpans(true, ductZ, 0.46, x - 0.23, x + 0.23);
        if (end - start >= 0.459) diffusers.push([x, ductZ]);
      }
    }
  }

  const diffuserLayers = [
    [0.23, 0.038, -0.016, "#b7b8b1"],
    [0.19, 0.018, -0.035, "#525653"],
    [0.158, 0.031, -0.046, "#bfc1b9"],
    [0.105, 0.012, -0.061, "#989b95"]
  ];
  for (const [radius, height, offset, tint] of diffuserLayers) {
    const grille = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, height, 24),
      new THREE.MeshStandardMaterial({ color: tint, metalness: 0.27, roughness: 0.45 }), diffusers.length);
    grille.name = "ceiling-air-diffusers";
    diffusers.forEach(([x, z], i) => {
      pose.position.set(x, ductBase + offset, z);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      grille.setMatrixAt(i, pose.matrix);
    });
    group.add(grille);
  }
  const conduit = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    new THREE.MeshStandardMaterial({ color: "#a6a6a0", metalness: 0.16, roughness: 0.54 }), pipes.length);
  pipes.forEach(([x, y, z, diameter, length, acrossX], i) => {
    pose.position.set(x, y, z);
    pose.scale.set(diameter, length, diameter);
    pose.rotation.set(acrossX ? 0 : Math.PI / 2, 0, acrossX ? Math.PI / 2 : 0);
    pose.updateMatrix();
    conduit.setMatrixAt(i, pose.matrix);
  });
  conduit.receiveShadow = true;
  group.add(conduit);
  pose.rotation.set(0, 0, 0);

  // The lifts and restroom use dropped gypsum ceilings in the reference photos.
  block("#e4e2d9", 1032, 472, 1192, 796, 0.20, entranceCeilingHeight);
  block(color.concrete, 652, 472, 1032, 796, openCeilingHeight - 1.30, 1.30);
  block(color.concrete, 1192, 472, 1596, 796, openCeilingHeight - 1.30, 1.30);
  for (const [x1, y1, x2, y2, bottom, finish] of publicPartitions) {
    block(color[finish], x1, y1, x2, y2, openCeilingHeight - bottom, bottom);
  }
  for (const { y, hallLeft, hallRight, frameLeft, frameRight } of entrancePortals) {
    const z = point(hallLeft, y).z;
    const header = (left, right, bottom) => {
      if (right <= left) return;
      const start = point(left, y).x, end = point(right, y).x;
      box(color.concrete, (start + end) / 2, z, end - start, 0.20, openCeilingHeight - bottom, bottom);
    };
    header(frameLeft, frameRight, entranceFrameHead);
    header(hallLeft - (frameLeft > hallLeft ? 1 : 0), frameLeft, entranceCeilingHeight);
    header(frameRight, hallRight, entranceCeilingHeight);
  }
  for (const [x1, x2] of [[1034, 1038], [1186, 1190]]) {
    block(lightColor, x1, 477, x2, 792, 0.025, entranceCeilingHeight - 0.015);
    for (let z = 506; z < 792; z += 53) {
      const lamp = point((x1 + x2) / 2, z);
      lights.push(new THREE.Vector3(lamp.x, entranceCeilingHeight - 0.11, lamp.z));
    }
  }
  block("#e1dfd6", 1677, restroomNorth, 1973, restroomSouth, 0.17, 2.73);
  const halfWall = 0.10;
  const restroomCorridorCeiling = 2.75;
  const soffitThickness = 0.17;
  // Keep the soffit and the wall above it flush with the gallery face of the lift partition.
  block("#e1dfd6", 1596, restroomNorth, 1677, entranceSouth, soffitThickness, restroomCorridorCeiling);
  const headerStart = point(eastLiftCoreOutside, entranceSouth);
  const headerEndX = point(1677, entranceSouth).x - halfWall;
  box(color.plaster, (headerStart.x + headerEndX) / 2, headerStart.z - halfWall,
    headerEndX - headerStart.x, halfWall * 2, openCeilingHeight - restroomCorridorCeiling, restroomCorridorCeiling);
  const liftCoreFace = point(1190, entranceSouth);
  const liftCoreEndX = point(1596, entranceSouth).x;
  box(color.concrete, (liftCoreFace.x + liftCoreEndX) / 2, liftCoreFace.z,
    liftCoreEndX - liftCoreFace.x, 0.20, openCeilingHeight - 1.48, 1.48);
  function downlight(px, py, ceiling) {
    const { x, z } = point(px, restroomY(py));
    box(lightColor, x, z, 0.22, 0.16, 0.025, ceiling - 0.025);
    lights.push(new THREE.Vector3(x, ceiling - 0.11, z));
  }
  for (let py = 475; py + 3 < entranceSouth; py += 46) {
    downlight(restroomCorridorCenter, py, restroomCorridorCeiling);
    downlight(1821, py, 2.73);
  }
  // Bridge the unlit vestibules between the corridor and the sinks.
  for (const py of [514, 740]) {
    downlight(1711, py, 2.73);
    downlight(1766, py, 2.73);
  }
  downlight(1766, 590, 2.73);
  for (const x of [1877, 1933]) {
    downlight(x, 558, 2.73);
    downlight(x, 710, 2.73);
  }

  // Fit the jambs, headers and return walls to the same finished edges.
  const wallWidth = halfWall * 2;
  function restroomWall(tint, x, z, width, depth) {
    box(tint, x, z, width, depth, openCeilingHeight, 0);
    floorContacts.push({ x, z, width, depth, yaw: 0 });
  }
  for (const [x1, y1, x2, y2, , tint = color.plaster] of restroomWalls) {
    const a = point(x1, y1), b = point(x2, y2);
    if (x1 === x2) {
      const startZ = a.z - (y1 === restroomNorth ? 0 : halfWall);
      const endZ = b.z + (y2 === restroomSouth ? -halfWall : halfWall);
      restroomWall(tint, a.x, (startZ + endZ) / 2, wallWidth, endZ - startZ);
    } else {
      // The end wall turns the outside corner. The interior returns meet the back of the jambs.
      const startX = a.x + (y1 === restroomSouth ? -halfWall : halfWall);
      restroomWall(tint, (startX + b.x) / 2, a.z, b.x - startX, wallWidth);
    }
  }
  const restroomDoorHead = 2.16;
  for (const [start, end] of restroomEntrances) {
    const a = point(1677, start), b = point(1677, end);
    box(color.plaster, a.x, (a.z + b.z) / 2, wallWidth, b.z - a.z - wallWidth,
      openCeilingHeight - restroomDoorHead, restroomDoorHead);
  }

  // Full heights for enclosed spaces are used only at eye level.
  for (const [x1, y1, x2, y2] of [
    [1219, northFacade, 1219, 365], [1219, 365, 1491, 365],
    [1784, restroomSouth, 1784, galaxyDoor.start], [1784, galaxyDoor.end, 1784, 1176],
    [1784, 1221, 1784, 1253], [1784, 1038, 1973, 1038]
  ]) {
    const a = point(x1, y1), b = point(x2, y2);
    box(color.plaster, (a.x + b.x) / 2, (a.z + b.z) / 2,
      b.x - a.x || 0.20, b.z - a.z || 0.20, openCeilingHeight - 1.25, 1.25);
  }

  // Meet the lower partitions flush at the service-room corner.
  const corner = point(mechanicalDoor.fixed, 365);
  const left = point(1540, 365).x;
  const north = point(0, northFacade).z, south = point(0, restroomNorth).z;
  box(color.plaster, (left + corner.x) / 2, corner.z, corner.x - left, 0.20, openCeilingHeight - 1.25, 1.25);
  box(color.plaster, corner.x, (north + south) / 2, 0.20, south - north, openCeilingHeight - 1.25, 1.25);

  // The doorway crosses a change of plan scale. Size both leaves in metres on the corridor face.
  const faceX = corner.x - 0.10;
  const halfWidth = mechanicalDoor.width / 2;
  const middle = point(mechanicalDoor.fixed, mechanicalDoor.start).z + halfWidth;
  box(palette.steel, faceX - 0.045, middle, 0.09, mechanicalDoor.width, 0.10, 2.25);
  for (const side of [-1, 1]) {
    box(palette.steel, faceX - 0.045, middle + side * (halfWidth - 0.025), 0.09, 0.05, 2.25, 0);
    box(mechanicalDoor.tint, faceX - 0.022, middle + side * (halfWidth - 0.04) / 2, 0.044, halfWidth - 0.06, 2.22, 0.025);
    box(palette.steel, faceX - 0.07, middle + side * 0.13, 0.06, 0.15, 0.045, 1.02);
  }
  box("#777973", faceX - 0.017, middle, 0.034, 0.02, 2.22, 0.025);
  box(palette.steel, faceX - 0.056, middle + halfWidth - 0.24, 0.024, 0.25, 0.06, 2.12);

  // The diagram supplies the doors of the rooms without interior photos.
  for (const { fixed, start, end, acrossX, tint } of [
    { fixed: 365, start: 1491, end: 1540, acrossX: true, tint: "#d3cfc5" },
    galaxyDoor,
    { fixed: 1784, start: 1176, end: 1221, acrossX: false, tint: "#cbc7be" }
  ]) {
    function part(color, begin, finish, thickness, height, bottom) {
      const low = fixed - thickness / 2, high = fixed + thickness / 2;
      if (acrossX) block(color, begin, low, finish, high, height, bottom);
      else block(color, low, begin, high, finish, height, bottom);
    }
    part(color.plaster, start, end, 7, openCeilingHeight - 2.35, 2.35);
    part(palette.steel, start, end, 6, 0.10, 2.25);
    part(palette.steel, start, start + 2, 6, 2.25, 0);
    part(palette.steel, end - 2, end, 6, 2.25, 0);
    part(tint, start + 2, end - 2, 2, 2.22, 0.025);
    part(palette.steel, end - 9, end - 6, 5, 0.07, 1.02);
  }

  for (const [tint, matrices] of batches) {
    const surface = material.get(tint) ??
      (tint === color.concrete || tint === color.plaster ? wallMaterial?.(tint) : undefined) ??
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.88 });
    const mesh = new THREE.InstancedMesh(cube, surface, matrices.length);
    if (tint === color.concrete || tint === color.plaster) mesh.userData.wallBoxes = true;
    if (tint === lightColor) mesh.userData.roomGeneralBulb = true;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.userData.lightPoints = lights;
  return group;
}
