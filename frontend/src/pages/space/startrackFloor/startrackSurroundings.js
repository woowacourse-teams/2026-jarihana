import * as THREE from "three";
import { createRoomBox } from "../roomBoxGeometry";
import { galleryPlanting, westFacade } from "./floorPlan";

const stoneColors = ["#8d8b79", "#aaa38d", "#c0b6a0", "#7d7b6e", "#d2c8b0"];
const leafColors = ["#365338", "#597647", "#748c4b", "#8b9f57", "#496b4f"];
const legMaterial = new THREE.MeshStandardMaterial({ color: "#bfc6c8", metalness: 0.63, roughness: 0.28 });
const furnitureShell = new THREE.MeshStandardMaterial({ color: "#f3f1e9", roughness: 0.42 });
const leafMaterial = new THREE.MeshStandardMaterial({ roughness: 0.68, side: THREE.DoubleSide });
const stoneMaterial = new THREE.MeshStandardMaterial({ roughness: 0.91 });
const branchMaterial = new THREE.MeshStandardMaterial({ color: "#655a40", roughness: 0.95 });

function blades() {
  const vertices = [], triangles = [];
  for (let row = 0; row <= 6; row++) {
    const t = row / 6;
    const wide = Math.sin(Math.PI * t) * 0.28;
    vertices.push(-wide, Math.sin(Math.PI * t) * 0.12, t, 0, Math.sin(Math.PI * t) * 0.21, t,
      wide, Math.sin(Math.PI * t) * 0.12, t);
    if (row < 6) {
      const i = row * 3;
      triangles.push(i, i + 3, i + 1, i + 1, i + 3, i + 4, i + 1, i + 4, i + 2, i + 2, i + 4, i + 5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

function texturedSoil(tint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const surface = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.99 });
  if (!ctx) return surface;
  ctx.fillStyle = "#d5d2c6";
  ctx.fillRect(0, 0, 64, 64);
  const spots = ["#b3b0a4", "#eeeadb", "#c8c4b5", "#8d8c80", "#d9d5c5"];
  for (let i = 0; i < 780; i++) {
    ctx.fillStyle = spots[i % spots.length];
    ctx.globalAlpha = 0.44;
    ctx.fillRect((i * 17.83) % 64, (i * 31.17) % 64, 1.3 + (i % 5) * 0.55, 1 + (i % 3) * 0.6);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  surface.map = map;
  return surface;
}

function chairShellGeometry() {
  const side = new THREE.Shape();
  side.moveTo(-0.255, 0.46);
  side.quadraticCurveTo(-0.14, 0.42, 0.112, 0.459);
  side.quadraticCurveTo(0.203, 0.48, 0.222, 0.59);
  side.lineTo(0.286, 0.869);
  side.lineTo(0.24, 0.874);
  side.lineTo(0.177, 0.61);
  side.quadraticCurveTo(0.153, 0.527, 0.098, 0.506);
  side.quadraticCurveTo(-0.13, 0.466, -0.254, 0.50);
  side.closePath();
  return new THREE.ExtrudeGeometry(side, { depth: 0.47, bevelEnabled: true, bevelSize: 0.021,
    bevelThickness: 0.023, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.235).rotateY(-Math.PI / 2);
}

function tableTopGeometry() {
  const top = new THREE.Shape();
  top.moveTo(-0.52, 0.20);
  top.quadraticCurveTo(-0.51, 0.42, -0.17, 0.48);
  top.quadraticCurveTo(0.17, 0.55, 0.49, 0.24);
  top.quadraticCurveTo(0.63, 0.09, 0.45, -0.14);
  top.quadraticCurveTo(0.13, -0.49, -0.17, -0.48);
  top.quadraticCurveTo(-0.39, -0.46, -0.52, 0.20);
  return new THREE.ExtrudeGeometry(top, { depth: 0.033, bevelEnabled: true, bevelSize: 0.026,
    bevelThickness: 0.013, bevelSegments: 2, curveSegments: 12 }).rotateX(-Math.PI / 2);
}

export function addStartrackSurroundings({ root, p, addSeat }) {
  const garden = new THREE.Group();
  garden.name = "startrack-window-gardens";
  root.add(garden);
  const foliage = [], stone = [], branches = [];
  const pose = new THREE.Object3D();
  let state = 327;
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  function place(batch, x, y, z, width, height, depth, rx, ry, rz, tint) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, ry, rz);
    pose.scale.set(width, height, depth);
    pose.updateMatrix();
    batch.push({ matrix: pose.matrix.clone(), tint });
  }

  function stem(x, y, z, rise, leaningX, leaningZ, thickness) {
    const vector = new THREE.Vector3(leaningX, rise, leaningZ);
    pose.position.set(x + leaningX * 0.5, y + rise * 0.5, z + leaningZ * 0.5);
    pose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector.clone().normalize());
    pose.scale.set(thickness, vector.length(), thickness);
    pose.updateMatrix();
    branches.push({ matrix: pose.matrix.clone() });
  }

  function plant(x, z, scale, kind, base = 0.035) {
    const stems = kind === "sapling" ? 5 : 8;
    const phase = random() * Math.PI * 2;
    for (let i = 0; i < stems; i++) {
      const turn = phase + i * 2.4;
      const s = Math.sin(turn), c = Math.cos(turn);
      const tall = scale * (0.7 + random() * 0.4);
      const lean = scale * (kind === "sapling" ? 0.22 : 0.38);
      stem(x, base, z, tall, s * lean, c * lean, kind === "sapling" ? 0.013 : 0.007);
      const total = kind === "grass" ? 2 : 5;
      for (let j = 0; j < total; j++) {
        const level = (j + 2) / (total + 1);
        const length = scale * (0.27 + random() * 0.30);
        const width = kind === "grass" ? length * 0.22 : length * (kind === "fern" ? 0.63 : 0.91);
        const yaw = turn + 0.4 + (j % 2 ? 1.0 : -0.9);
        place(foliage, x + s * lean * level, base + tall * level, z + c * lean * level,
          width, length, length, -0.40 + j * 0.075, yaw, (random() - 0.5) * 0.56,
          leafColors[Math.floor(random() * leafColors.length)]);
      }
    }
  }

  const gardenSoil = texturedSoil("#bdb694");
  const mossSoil = texturedSoil("#657a43");
  function pocket(x1, z1, x2, z2, plantCount, moss, maxPlantSize = Infinity) {
    const start = p(x1, z1), end = p(x2, z2);
    const cx = (start.x + end.x) / 2, cz = (start.z + end.z) / 2;
    const w = (end.x - start.x) / 2, d = (end.z - start.z) / 2;
    const shape = new THREE.Shape();
    for (let i = 0; i < 34; i++) {
      const angle = i / 34 * Math.PI * 2;
      const contour = 0.92 + Math.sin(angle * 3 + x2) * 0.07 + Math.cos(angle * 7 + z2) * 0.037;
      const x = w * Math.cos(angle) * contour, y = d * Math.sin(angle) * contour;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const soil = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), moss ? mossSoil : gardenSoil);
    soil.position.set(cx, 0.018, cz);
    soil.receiveShadow = true;
    garden.add(soil);
    for (let i = 0; i < plantCount; i++) {
      const cross = ((i % 2) - 0.5) * 0.86;
      const along = (2 * (i + 1) / (plantCount + 1) - 1) * 0.88;
      const x = cx + w * (d > w ? cross : along);
      const z = cz + d * (d > w ? along : cross);
      const kind = ["fern", "grass", "sapling", "fern", "broadleaf"][i % 5];
      const size = kind === "sapling" ? 0.92 + random() * 0.67 : 0.28 + random() * 0.32;
      plant(x, z, Math.min(size, maxPlantSize), kind);
    }
    for (let i = 0; i < plantCount * 11; i++) {
      const angle = random() * Math.PI * 2;
      const spread = Math.sqrt(random()) * 0.86;
      const size = i % 19 === 0 ? 0.24 + random() * 0.33 : 0.037 + random() * 0.080;
      place(stone, cx + Math.cos(angle) * w * spread, 0.014 + size * 0.16,
        cz + Math.sin(angle) * d * spread, size, size * 0.48, size * 0.72,
        0, angle, random() * 0.6, stoneColors[i % stoneColors.length]);
    }
  }

  // The window edge has shallow gravel, moss, small stones and mixed foliage.
  const westPlantingEdge = westFacade + 2;
  pocket(westPlantingEdge, 413, 47, 552, 12, false);
  pocket(westPlantingEdge, 555, 31, 758, 14, true);
  pocket(westPlantingEdge, 765, 30, 955, 14, false);
  pocket(westPlantingEdge, 963, 33, 1112, 13, true);
  pocket(westPlantingEdge, 1125, 54, 1246, 11, false);
  pocket(47, 1228, 143, 1249, 9, true);
  pocket(218, 1221, 365, 1249, 10, false);
  pocket(84, 488, 132, 530, 6, true, 0.65);
  pocket(72, 1191, 131, 1232, 6, true, 0.65);
  for (const [index, bounds] of galleryPlanting.entries()) {
    pocket(...bounds, 10, index % 3 !== 0);
  }

  function batch(name, geometry, material, placements, castsShadow) {
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    mesh.name = name;
    mesh.userData.roomFurnishing = true;
    for (const [index, entry] of placements.entries()) {
      mesh.setMatrixAt(index, entry.matrix);
      if (entry.tint) mesh.setColorAt(index, new THREE.Color(entry.tint));
    }
    mesh.receiveShadow = true;
    mesh.castShadow = castsShadow;
    garden.add(mesh);
  }

  batch("window-garden-leaves", blades(), leafMaterial, foliage, true);
  batch("window-garden-stems", new THREE.CylinderGeometry(0.66, 1, 1, 5), branchMaterial, branches, false);
  batch("window-garden-gravel", new THREE.IcosahedronGeometry(1, 0), stoneMaterial, stone, false);

  function furnitureMesh(parent, geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const tableTop = tableTopGeometry(), chairShell = chairShellGeometry();
  const pedestal = new THREE.CylinderGeometry(0.030, 0.039, 0.678, 16);
  const foot = createRoomBox(0.41, 0.042, 0.059, 2, 0.014);
  const chairLeg = new THREE.CylinderGeometry(0.012, 0.014, 0.47, 10);
  function seatGroup(px, py, turn) {
    const { x, z } = p(px, py);
    const table = new THREE.Group();
    table.name = "startrack-window-table";
    table.userData.roomFurnishing = true;
    table.position.set(x, 0, z);
    table.rotation.y = turn;
    furnitureMesh(table, tableTop, furnitureShell, 0, 0.721, 0);
    furnitureMesh(table, pedestal, legMaterial, 0, 0.372, 0);
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI / 1.5;
      const part = furnitureMesh(table, foot, legMaterial, Math.cos(angle) * 0.19, 0.037, -Math.sin(angle) * 0.19);
      part.rotation.y = angle;
    }
    root.add(table);
    const chair = new THREE.Group();
    chair.name = "startrack-window-chair";
    chair.userData.roomFurnishing = true;
    chair.position.set(x + Math.sin(turn) * 0.80, 0, z + Math.cos(turn) * 0.80);
    chair.rotation.y = turn;
    furnitureMesh(chair, chairShell, furnitureShell, 0, 0, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = furnitureMesh(chair, chairLeg, legMaterial, sx * 0.22, 0.236, sz * 0.19);
      leg.rotation.set(-sz * 0.12, 0, sx * 0.14);
    }
    root.add(chair);
    addSeat(chair.position.x, chair.position.z, 0.49, -turn);
  }

  // Keep the window-side tables close to the planting at either end of the frame.
  seatGroup(62, 437, 0.68);
  seatGroup(49, 556, 0.46);
  seatGroup(74, 1159, 0.23);
  seatGroup(181, 1224, -1.50);
}
