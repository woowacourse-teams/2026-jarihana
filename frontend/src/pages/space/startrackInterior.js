import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { curveCenterAt, curveProfile } from "../../features/group-space/curveProfile";
import { createSurfaceMaterial } from "./architecturalMaterials";
import { createReferenceFurnishing } from "./referenceFurnishings";
import { legacyScreenFacility } from "./startrackScreenPlinth";
import { createClearWindowMaterial } from "./roomGlazing";

// Draw horizontal profiles in plan, then extrude upward in room coordinates.
function slab(profile, height) {
  return new THREE.ExtrudeGeometry(profile, {
    depth: height, bevelEnabled: false, curveSegments: 32
  }).rotateX(-Math.PI / 2);
}

const avCabinetFinish = "#bdbab1";
const avCabinetRoughness = 0.54;
const stairTreadThickness = 0.045;

const galleryCurvature = 2.4 / 9.6 ** 2;
const mainSupports = Array.from({ length: 9 }, (_, i) => -9 + i * 2.25);

// Each editable piece has its own origin at the center of its bounding box.
// The parabola's vertex can lie outside that piece, as it does over the AV station.
function rowSection(halfSpan, vertexX, curvature, supports) {
  // Only the centerline is needed here. Each seat, fascia and stringer has its own depth.
  const profile = curveProfile(2 * halfSpan, 0, curvature * halfSpan ** 2, vertexX);
  return {
    halfSpan, supports, spanZ: profile.spanZ,
    centerAt: x => curveCenterAt(profile, x),
    slopeAt: x => 2 * profile.coefficient * (x - profile.mid)
  };
}

const gallerySections = {
  startrackBench: rowSection(9.6, 0, 0.45 / 9.6 ** 2, mainSupports),
  startrackCurvedBench: rowSection(9.6, 0, galleryCurvature, mainSupports),
  startrackLandingBench: rowSection(0.8, 10.4, galleryCurvature, [-0.49, 0.49]),
  startrackWingBench: rowSection(1.6, 12.8, galleryCurvature, [-1.18, 1.18]),
  startrackTier: rowSection(9.6, 0, 0, mainSupports),
  startrackCurvedTier: rowSection(9.6, 0, -galleryCurvature, mainSupports),
  // The deck faces +Z and the seats face -Z in the saved floor plan.
  startrackWingDeck: rowSection(1.6, -12.8, -galleryCurvature, [-1.23, 1.23])
};

function curvedBoard(depth, section, height, offset = 0, bevel = 0) {
  const { halfSpan, centerAt, spanZ } = section;
  const left = offset + centerAt(-halfSpan), right = offset + centerAt(halfSpan);
  const control = 2 * (offset + centerAt(0)) - (left + right) / 2;
  const profile = new THREE.Shape();
  profile.moveTo(-halfSpan, -left - depth / 2);
  profile.quadraticCurveTo(0, -control - depth / 2, halfSpan, -right - depth / 2);
  profile.lineTo(halfSpan, -right + depth / 2);
  profile.quadraticCurveTo(0, -control + depth / 2, -halfSpan, -left + depth / 2);
  profile.closePath();
  if (!bevel) return slab(profile, height);
  const board = new THREE.ExtrudeGeometry(profile, { depth: height - 2 * bevel, bevelEnabled: true,
    bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: Math.max(6, Math.ceil(2 * halfSpan / 0.6)) }).translate(0, 0, bevel).rotateX(-Math.PI / 2);
  // Three expands an extrusion's outline at a bevel. Keep the published footprint and seat height.
  board.computeBoundingBox();
  const extent = board.boundingBox.getSize(new THREE.Vector3());
  return board.scale(2 * halfSpan / extent.x, 1, (depth + spanZ) / extent.z);
}

export function createStartrackBench(kit, color) {
  const section = gallerySections[kit.group.name];
  const swept = kit.group.name !== "startrackBench";
  const tint = color ?? (swept ? "#b2d749" : "#6fa32a");
  const fascia = new THREE.Color(tint).multiplyScalar(swept ? 0.57 : 0.40).getHex();
  kit.mesh(curvedBoard(0.70, section, 0.034), fascia, 0, 0.402, 0).name = "bench-edge";
  const finish = swept ? new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.43,
    clearcoat: 0.42, clearcoatRoughness: 0.28 }) : kit.material(tint, 0.38);
  if (swept) finish.userData.receivesWindowLight = true;
  const seat = new THREE.Mesh(curvedBoard(0.70, section, 0.064, 0, swept ? 0.012 : 0), finish);
  seat.position.y = 0.436;
  seat.castShadow = seat.receiveShadow = true;
  kit.group.add(seat);
  seat.name = "curved-bench-seat";
  seat.userData.customFinish = true;
  for (const [name, width, height, depth, tint, y] of [
    ["bench-foot", 0.18, 0.025, 0.42, "#818b8a", 0.0125],
    ["bench-post", 0.10, 0.36, 0.18, "#adb7b0", 0.205],
    ["bench-bracket", 0.21, 0.04, 0.57, "#788580", 0.382]
  ]) {
    const metal = kit.material(tint, 0.49);
    metal.metalness = 0.38;
    const batch = fixedInstances(kit.group, name, new RoundedBoxGeometry(width, height, depth, 1, 0.007),
      metal, section.supports.map(x => [x, y, section.centerAt(x)]));
    if (swept) {
      const matrix = new THREE.Matrix4();
      for (const [i, x] of section.supports.entries()) {
        matrix.makeRotationY(-Math.atan(section.slopeAt(x)));
        batch.setMatrixAt(i, matrix.setPosition(x, y, section.centerAt(x)));
      }
    }
  }
  return kit.group;
}

function curvedSection({ width, depth, curveRise, curveCenterX }) {
  const profile = curveProfile(width, depth, curveRise, curveCenterX);
  return { halfSpan: width / 2, centerAt: x => curveCenterAt(profile, x), spanZ: profile.spanZ,
    stripDepth: 2 * profile.halfStrip };
}

// The top of this single board is both the walking surface and the seat.
export function createStartrackPlank(kit, definition, scaleY, color = "#b2d749") {
  const { width, walkableHeight } = definition;
  const section = curvedSection(definition);
  const { halfSpan } = section;
  const thickness = 0.105;
  const top = curvedBoard(section.stripDepth, section, thickness, 0, 0.012);
  top.scale(1, 1 / scaleY, 1);
  const seat = kit.mesh(top, color, 0, walkableHeight - thickness / scaleY, 0);
  seat.name = "curved-bench-seat";
  seat.userData.customFinish = true;
  seat.material.roughness = 0.39;
  seat.material.userData.receivesWindowLight = true;

  const legHeight = walkableHeight - thickness / scaleY;
  const supports = Math.max(2, Math.round(width / 2.3) + 1);
  const posts = [];
  for (let i = 0; i < supports; i++) {
    const x = THREE.MathUtils.lerp(-halfSpan + 0.36, halfSpan - 0.36, i / (supports - 1));
    for (const inset of [-0.56, 0.56]) posts.push([x, legHeight / 2, section.centerAt(x) + inset]);
  }
  const steel = kit.material("#b0b5ac", 0.4);
  steel.metalness = 0.46;
  fixedInstances(kit.group, "bench-post", new THREE.BoxGeometry(0.095, legHeight, 0.095), steel, posts);
  return kit.group;
}

export function createStartrackTier(kit, color = "#a3a7a1") {
  const section = gallerySections[kit.group.name];
  const swept = kit.group.name !== "startrackTier";
  const top = kit.group.name === "startrackWingDeck" ? 1.68 : swept ? 0.84 : 0.60;
  const deck = swept
    ? kit.mesh(curvedBoard(1.85, section, 0.083), color, 0, top - 0.083, 0)
    : kit.box(19.2, 0.083, 1.85, color, 0, top - 0.0415, 0, 0.012);
  deck.name = "tier-deck";
  deck.userData.customFinish = true;
  const steel = kit.material("#9ba6a1", 0.49);
  steel.metalness = 0.43;
  if (swept) {
    for (const z of [-0.87, 0.87]) {
      const stringer = new THREE.Mesh(curvedBoard(0.07, section, 0.062, z), steel);
      stringer.name = "deck-stringer";
      stringer.position.y = top - 0.144;
      stringer.castShadow = stringer.receiveShadow = true;
      kit.group.add(stringer);
    }
  } else {
    fixedInstances(kit.group, "deck-stringer", new THREE.BoxGeometry(19.16, 0.062, 0.07), steel,
      [-0.87, 0.87].map(z => [0, top - 0.113, z]));
  }
  fixedInstances(kit.group, "deck-joist", new THREE.BoxGeometry(0.09, 0.047, 1.73), steel,
    section.supports.map(x => [x, top - 0.11, section.centerAt(x)]));
  const postHeight = top - 0.13;
  fixedInstances(kit.group, "deck-post", new THREE.BoxGeometry(0.075, postHeight, 0.11), steel,
    section.supports.flatMap(x => [-0.70, 0.70].map(z => [x, postHeight / 2, section.centerAt(x) + z])));
  return kit.group;
}

export function createStartrackDeckExtension(kit, color = "#a3a7a1") {
  const width = 4.8, depth = 2.6, height = 1.68;
  const deck = kit.box(width, 0.105, depth, color, 0, height - 0.0525, 0, 0.01);
  deck.name = "upper-landing";
  deck.userData.customFinish = true;
  const frame = kit.material("#899792", 0.49);
  frame.metalness = 0.42;
  fixedInstances(kit.group, "landing-rim", new THREE.BoxGeometry(width - 0.06, 0.14, 0.09), frame,
    [-1.23, 1.23].map(z => [0, 1.505, z]));
  fixedInstances(kit.group, "landing-joist", new THREE.BoxGeometry(0.10, 0.14, depth - 0.09), frame,
    [-2.33, 0, 2.33].map(x => [x, 1.505, 0]));
  fixedInstances(kit.group, "landing-post", new THREE.BoxGeometry(0.12, 1.44, 0.12), frame,
    [-2.27, 0, 2.27].flatMap(x => [-1.21, 1.21].map(z => [x, 0.72, z])));
  return kit.group;
}

export function createStartrackStep(kit, color = "#9e9a90") {
  kit.box(1.6, 0.56, 1, "#8f8d84", 0, 0.28, 0, 0.005).name = "stair-riser";
  const tread = kit.box(1.6, 0.04, 1, color, 0, 0.58, 0, 0.006);
  tread.name = "stair-tread";
  tread.userData.customFinish = true;
  kit.box(1.53, 0.003, 0.032, "#737973", 0, 0.599, -0.447, 0.001).name = "tread-grip";
  return kit.group;
}

export function createStartrackCurvedStep(kit, definition, scaleY, color = "#b2d749") {
  const section = curvedSection(definition);
  const thickness = stairTreadThickness / scaleY;
  const riser = definition.walkableHeight - thickness;
  const besideMonitorStation = kit.group.name.startsWith("startrackRightStair");
  const side = kit.mesh(curvedBoard(section.stripDepth, section, riser),
    besideMonitorStation ? avCabinetFinish : "#a6a59d", 0, 0, 0);
  side.name = "stair-riser";
  if (besideMonitorStation) side.material.roughness = avCabinetRoughness;
  const tread = kit.mesh(curvedBoard(section.stripDepth, section, thickness), color, 0, riser, 0);
  tread.name = "stair-tread";
  tread.userData.customFinish = true;
  tread.material.userData.receivesWindowLight = true;
  return kit.group;
}

function presentationSlide() {
  if (typeof CanvasRenderingContext2D === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const background = ctx.createLinearGradient(0, 720, 1280, 0);
  background.addColorStop(0, "#172021");
  background.addColorStop(0.68, "#1c302e");
  background.addColorStop(1, "#364c39");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1280, 720);

  // Three nested tracks echo the curved rows of seats across the aisle.
  for (const [i, stroke] of ["#adca81", "#6d967a", "#52796b"].entries()) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(1295, 700, 410 + i * 60, 710 + i * 50, 0.55, Math.PI, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.fillStyle = "#d0e996";
  ctx.font = '600 33px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText("우아한테크코스 8기", 78, 104);
  ctx.fillStyle = "#f5f7eb";
  ctx.font = '700 150px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText("스타트렉", 68, 389);
  ctx.fillStyle = "#c0da8f";
  ctx.font = "500 45px sans-serif";
  ctx.fillText("STAR TRACK", 78, 458);
  ctx.fillStyle = "#b8c7bb";
  ctx.font = "400 24px sans-serif";
  ctx.fillText("PANGYO CAMPUS", 78, 649);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addScreen(root, bounds, box) {
  const display = new THREE.Group();
  display.name = "startrack-presentation";
  const facility = bounds.walkSurface ? bounds : legacyScreenFacility(bounds);
  const { walkSurface: deck, obstacle, freestanding = true } = facility;
  const halfSpan = deck.halfWidth, arcStart = deck.arcStartZ - deck.minZ;
  display.position.set(deck.x, 0, deck.minZ);
  root.add(display);

  // The low D-shaped plinth stays on its published floor footprint.
  const plan = new THREE.Shape();
  plan.moveTo(-halfSpan, 0);
  plan.lineTo(halfSpan, 0);
  plan.lineTo(halfSpan, -arcStart);
  plan.absellipse(0, -arcStart, halfSpan, deck.radiusZ, 0, -Math.PI, true);
  plan.closePath();
  const top = new THREE.MeshStandardMaterial({ color: "#a9a69d", roughness: 0.48, metalness: 0.15 });
  const plinth = new THREE.Mesh(slab(plan, deck.height), freestanding
    ? [top, new THREE.MeshStandardMaterial({ color: "#a6aaab", roughness: 0.32, metalness: 0.68 })] : top);
  plinth.name = "screen-plinth";
  plinth.castShadow = plinth.receiveShadow = true;
  display.add(plinth);
  if (!obstacle) return;
  const { width, depth } = obstacle;
  const frameX = obstacle.x - deck.x, frameZ = freestanding ? obstacle.z - deck.minZ : 0.19;
  const activeWidth = width - 0.08, activeHeight = activeWidth * 9 / 16;
  const height = activeHeight + 0.08, centerY = deck.height + 0.07 + height / 2;
  const mount = freestanding ? display : root.getObjectByName("startrack-back-wall-construction");
  if (freestanding) {
    for (const x of [-0.36, 0.36]) box("display-foot", 0.24, 0.07, 0.48, "#52585c", frameX + width * x, deck.height + 0.035, frameZ, display);
  }
  const frame = box("display-frame", width, height, depth, "#333a3e", frameX, centerY, frameZ, mount);
  const slide = presentationSlide();
  const pixels = new THREE.Mesh(new THREE.PlaneGeometry(activeWidth, activeHeight),
    new THREE.MeshBasicMaterial({ color: slide ? "#ffffff" : "#1c302e", map: slide, toneMapped: false }));
  pixels.name = "presentation-screen";
  pixels.position.z = depth / 2 + 0.001;
  frame.add(pixels);
  if (freestanding) return display.position.z + frameZ + 0.2;
}

function addConcretePiers(parent, name, points, radius, height, walkthroughOnly = false) {
  const form = new THREE.CylinderGeometry(radius, radius, height, 32);
  const concrete = createSurfaceMaterial("concrete", "#afa99b", 2 * Math.PI * radius, height, 0.65);
  concrete.bumpScale = 0.014;
  concrete.userData.receivesWindowLight = true;
  const joint = new THREE.MeshStandardMaterial({ color: "#87877c", roughness: 0.95 });
  const joints = new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, 0.012, 32);
  for (const [x, z] of points) {
    const pier = new THREE.Mesh(form, concrete);
    pier.name = name;
    pier.position.set(x, height / 2, z);
    pier.castShadow = pier.receiveShadow = true;
    pier.userData.walkthroughOnly = walkthroughOnly;
    parent.add(pier);
    fixedInstances(pier, "concrete-formwork-joints", joints, joint,
      [1.28, 2.66, 4.04, 5.42].filter(y => y < height).map(y => [0, y - height / 2, 0]));
  }
}

function addWindowDetails(root, layout, box) {
  const windowWall = root.getObjectByName("startrack-back-wall-construction");
  const pierPoints = [];
  for (const win of layout.openings?.back || []) {
    const width = win.width / win.divisions;
    for (let bay = 0; bay < win.divisions; bay++) {
      const x = win.x - win.width / 2 + width * (bay + 0.5);
      const drop = [0.63, 0.94, 0.79][bay % 3];
      box("roller-blind", width - 0.07, drop, 0.035, "#e8e6db", x, win.top - drop / 2, 0.14, windowWall);
      box("blind-hem", width - 0.06, 0.035, 0.045, "#a4aaa6", x, win.top - drop, 0.14, windowWall);
    }
    for (const x of [win.x - win.width / 2, win.x + win.width / 2]) pierPoints.push([x, 0.11]);
  }
  addConcretePiers(windowWall, "concrete-column", pierPoints, 0.34, layout.building.height);
}

function finishWindowMaterials(root) {
  // A high pane catches more sky. Below the blinds the view stays transparent at eye level.
  const height = 64, width = 64;
  const sky = new Uint8Array(height * 4), cloth = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const reflection = Math.round(93 + 152 * THREE.MathUtils.smoothstep(v, 0.05, 1));
    sky.set([reflection, reflection, reflection, 255], y * 4);
    for (let x = 0; x < width; x++) {
      const weave = (x % 2 + y % 3) * 1.45;
      const shade = 244 - 31 * v ** 5 - weave;
      cloth.set([shade, shade, shade, 255], (y * width + x) * 4);
    }
  }
  const skyMap = new THREE.DataTexture(sky, 1, height);
  const fabricMap = new THREE.DataTexture(cloth, width, height);
  fabricMap.colorSpace = THREE.SRGBColorSpace;
  for (const map of [skyMap, fabricMap]) {
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
  }
  const fabric = new THREE.MeshStandardMaterial({
    color: "#e7e8df", map: fabricMap, emissiveMap: fabricMap, roughness: 0.95
  });
  fabric.userData.skyReflectance = 0.4;
  root.traverse(object => {
    if (object.userData.roomWindow) {
      const { geometry, material } = object;
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < position.count; i++) uv.setY(i, (position.getY(i) - min.y) / (max.y - min.y));
      uv.needsUpdate = true;
      material.color.set("#b7dbe8");
      const panoramic = material.userData.panoramic === true;
      material.opacity = panoramic ? 0.19 : 0.44;
      material.alphaMap = skyMap;
      material.userData.skyReflectance = panoramic ? 0.36 : 0.94;
    } else if (object.name === "roller-blind" || object.name === "clerestory-blind") {
      object.material = fabric;
    }
  });
}

// The office blocks across the plaza are separate three-dimensional buildings.
// The nearby gallery glass can stay clear, with plants on the indoor side.
function officeElevation() {
  if (typeof CanvasRenderingContext2D === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 448;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 125, 320);
  sky.addColorStop(0, "#d8edf4");
  sky.addColorStop(0.38, "#80c9e5");
  sky.addColorStop(1, "#669db5");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 448, 320);
  // Adjacent towers interrupt the sky reflected across continuous bands of glass.
  for (const [left, top, span] of [[-16, 112, 74], [58, 174, 102], [276, 126, 51], [327, 93, 84]]) {
    ctx.fillStyle = "rgba(52,106,132,0.17)";
    ctx.fillRect(left, top, span, 320 - top);
  }
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 14; col++) {
      const light = Math.sin(row * 3.37 + col * 5.21);
      ctx.fillStyle = light > 0 ? "rgba(231,241,237,0.16)" : "rgba(39,75,91,0.12)";
      ctx.fillRect(col * 32 + 1, row * 32 + 1, 30, 26);
    }
    ctx.fillStyle = "rgba(61,100,124,0.34)";
    ctx.fillRect(0, row * 32 + 27, 448, 5);
    ctx.fillStyle = "rgba(222,237,240,0.76)";
    ctx.fillRect(0, row * 32, 448, 1);
  }
  for (let x = 0; x < 448; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? "#c5dbe2" : "rgba(224,239,240,0.62)";
    ctx.fillRect(x, 0, x % 32 === 0 ? 2 : 1, 320);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addCampusOffices(root, walkable) {
  const campus = new THREE.Group();
  campus.name = "pangyo-campus-offices";
  campus.userData.walkthroughOnly = true;
  root.add(campus);
  const elevation = officeElevation();
  const glass = new THREE.MeshStandardMaterial({
    color: "#c5e1e9", map: elevation, emissiveMap: elevation, metalness: 0.18, roughness: 0.35
  });
  glass.userData.skyReflectance = 0.83;
  const edges = new THREE.MeshStandardMaterial({ color: "#94abb0", roughness: 0.57 });
  const towers = [
    [walkable.minX - 3.6, 10, 16, 7.05, 18],
    [walkable.minX - 5.3, 14, 31, 9, 9.3],
    [-17, 9.2, walkable.maxZ + 4.2, 11.9, 8],
    [-7.4, 12.8, walkable.maxZ + 7.9, 7.4, 8],
    [4.3, 7.8, walkable.maxZ + 2.9, 10.2, 5.1],
    [16, 12.1, walkable.maxZ + 6.3, 9.2, 9.3],
    [walkable.maxX + 3.5, 13.4, 19.4, 6.85, 18],
    [walkable.maxX + 5.2, 8.7, 5.4, 8.1, 7]
  ];
  const mass = new THREE.BoxGeometry(1, 1, 1);
  const blocks = new THREE.InstancedMesh(mass, [glass, glass, edges, edges, glass, glass], towers.length);
  blocks.name = "campus-curtain-walls";
  const copings = new THREE.InstancedMesh(mass, edges, towers.length);
  copings.name = "campus-roof-copings";
  const transform = new THREE.Object3D();
  for (const [i, [x, height, z, width, depth]] of towers.entries()) {
    transform.position.set(x, height / 2 - 0.1, z);
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    blocks.setMatrixAt(i, transform.matrix);
    transform.position.y += height / 2;
    transform.scale.set(width + 0.09, 0.1, depth + 0.09);
    transform.updateMatrix();
    copings.setMatrixAt(i, transform.matrix);
  }
  campus.add(blocks, copings);
}

function addBleacherWindows(root, bounds, building, box) {
  const width = bounds.maxX - bounds.minX;
  const band = new THREE.Group();
  band.name = "bleacher-window-band";
  band.userData.walkthroughOnly = true;
  band.position.set((bounds.minX + bounds.maxX) / 2, 0, bounds.maxZ - 0.065);
  root.add(band);
  const sill = 0.22, head = building.height - 0.27;
  const material = createClearWindowMaterial();
  material.userData.panoramic = true;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.08, head - sill), material);
  glass.name = "bleacher-panoramic-glass";
  glass.position.set(0, (head + sill) / 2, 0.044);
  glass.rotation.y = Math.PI;
  glass.userData.roomWindow = true;
  band.add(glass);
  const bayWidth = width / 8;
  for (let i = 0; i <= 8; i++) {
    const x = (i - 4) * bayWidth;
    const outer = i === 0 || i === 8;
    const pier = outer || i === 3 || i === 6;
    const thickness = pier ? 0.18 : 0.057;
    const inset = outer ? -Math.sign(x) * thickness / 2 : 0;
    box("bleacher-window-upright", thickness, head, 0.10, pier ? "#bac1bc" : "#818e89", x + inset, head / 2, 0, band);
    if (i === 8) break;
    const center = x + bayWidth / 2;
    const drop = [1.24, 1.08, 1.42, 1.31][i % 4];
    box("roller-blind", bayWidth - 0.04, drop, 0.028, "#e9e7dc", center, head - drop / 2, -0.03, band);
    box("blind-hem", bayWidth - 0.04, 0.033, 0.04, "#a2aaa5", center, head - drop, -0.03, band);
  }
  for (const y of [sill, head])
    box("window-transom", width, 0.065, 0.1, "#94a29d", 0, y, 0, band);

  // Carry the upper glazing across the two open approaches with walk-through clearance below.
  const wings = new THREE.Group();
  wings.name = "campus-entry-clerestories";
  wings.userData.walkthroughOnly = true;
  wings.position.copy(band.position);
  root.add(wings);
  const entryHeight = 2.48;
  for (const [left, right] of [[building.minX, bounds.minX], [bounds.maxX, building.maxX]]) {
    const span = right - left;
    const center = (left + right) / 2;
    const wingGlass = new THREE.Mesh(new THREE.PlaneGeometry(span, head - entryHeight), material);
    wingGlass.rotation.y = Math.PI;
    wingGlass.position.set(center, (head + entryHeight) / 2, 0.044);
    wingGlass.userData.roomWindow = true;
    wings.add(wingGlass);
    for (const y of [entryHeight, head]) box("clerestory-transom", span, 0.075, 0.11, "#84948d", center, y, 0, wings);
    for (let i = 0; i < 3; i++) {
      const x = left + (i + 0.5) * span / 3;
      const drop = i === 1 ? 0.88 : 1.13;
      box("clerestory-blind", span / 3 - 0.055, drop, 0.033, "#e3e2d7", x, head - drop / 2, -0.03, wings);
      box("clerestory-mullion", 0.053, head - entryHeight, 0.085, "#96a29d",
        left + i * span / 3, (head + entryHeight) / 2, 0, wings);
    }
  }
}

function addBleacherRail(root, bounds, box, raised = false) {
  const rail = new THREE.Group();
  rail.name = "bleacher-back-rail";
  root.add(rail);
  const width = bounds.maxX - bounds.minX;
  const center = (bounds.minX + bounds.maxX) / 2;
  const z = (bounds.minZ + bounds.maxZ) / 2;
  const top = raised ? 2.81 : 2.4;
  for (const y of [top - 0.57, top])
    box("gallery-rail", width, 0.055, 0.06, "#a8b3af", center, y, z, rail);
  for (let i = 0; i <= 8; i++) {
    const x = THREE.MathUtils.lerp(bounds.minX + 0.08, bounds.maxX - 0.08, i / 8);
    box("gallery-rail-post", 0.06, top, 0.06, "#9ca7a4", x, top / 2, z, rail);
  }
}

function raisedStairPath(bounds) {
  // The AV counter and rack guard the first part of the right flight.
  // Interpolate the handrail's first post at the actual end of that cabinet.
  const start = bounds.minZ + 0.035, end = bounds.maxZ - 0.035;
  // On the wing side the last four treads rise sooner so walkers can turn
  // onto the new deck in front of the continuous upper bench.
  const shortFlight = bounds.id === "right-stair-rail" && bounds.maxZ < 0;
  const path = [[-2.47, 1.20], [-1.39, 1.86], [shortFlight ? -1.01 : -0.65, 1.86],
    [shortFlight ? -0.26 : 0.47, 2.70], [2.33, 2.70]];
  const at = z => {
    const i = path.findIndex(point => point[0] >= z);
    if (i <= 0) return i === 0 ? path[0][1] : path.at(-1)[1];
    const [az, ay] = path[i - 1], [bz, by] = path[i];
    return THREE.MathUtils.lerp(ay, by, (z - az) / (bz - az));
  };
  return [[start, at(start)], ...path.filter(([z]) => z > start && z < end), [end, at(end)]];
}

function addStairRail(root, bounds, box, raised = false) {
  const rail = new THREE.Group();
  rail.name = bounds.id;
  const x = (bounds.minX + bounds.maxX) / 2;
  root.add(rail);
  // Both flights have a mid landing beside row two and finish level with row three.
  const corners = raised ? raisedStairPath(bounds) : [[bounds.minZ + 0.035, 1.03], [0.64, 1.62], [1.81, 1.62],
    [2.69, 2.22], [bounds.maxZ - 0.035, 2.22]];
  if (raised) {
    const side = new THREE.Shape();
    side.moveTo(-bounds.minZ, 0);
    side.lineTo(-bounds.minZ, corners[0][1] - 0.72);
    for (const [z, y] of corners) side.lineTo(-z, y - 0.72);
    side.lineTo(-bounds.maxZ, corners.at(-1)[1] - 0.72);
    side.lineTo(-bounds.maxZ, 0);
    side.closePath();
    const thickness = bounds.maxX - bounds.minX;
    const cheek = new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: thickness, bevelEnabled: false })
      .rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ color: x > 0 ? "#d2d0c4" : "#adafa5", roughness: 0.62 }));
    cheek.name = "stair-side-panel";
    cheek.castShadow = cheek.receiveShadow = true;
    cheek.position.x = bounds.minX;
    rail.add(cheek);
  }
  for (const [i, [z, height]] of corners.entries()) {
    box("stair-baluster", 0.065, height, 0.065, "#89958f", x, height / 2, z, rail);
    if (i === 0) continue;
    const [fromZ, fromHeight] = corners[i - 1];
    const dz = z - fromZ, rise = height - fromHeight;
    for (const offset of [0, -0.47]) {
      const beam = box("stair-handrail", 0.065, 0.055, Math.hypot(dz, rise), "#b6c0bb",
        x, (height + fromHeight) / 2 + offset, (z + fromZ) / 2, rail);
      beam.rotation.x = -Math.atan2(rise, dz);
    }
  }
}

function addLandingRail(root, bounds, box) {
  const rail = new THREE.Group();
  rail.name = bounds.id;
  root.add(rail);
  const x = (bounds.minX + bounds.maxX) / 2, z = (bounds.minZ + bounds.maxZ) / 2;
  for (const y of [2.19, 2.70])
    box("landing-handrail", 0.069, 0.057, bounds.maxZ - bounds.minZ, "#a7b3b0", x, y, z, rail);
  for (const postZ of [bounds.minZ + 0.055, z, bounds.maxZ - 0.055])
    box("landing-rail-post", 0.065, 1.02, 0.065, "#919d99", x, 2.19, postZ, rail);
}

function addGuardRail(root, { id, points }, steel, sharedPosts, box) {
  const rail = new THREE.Group();
  rail.name = id;
  root.add(rail);
  const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.065, 0.055, 1), steel, (points.length - 1) * 2);
  beams.name = "guard-handrail";
  beams.castShadow = beams.receiveShadow = true;
  rail.add(beams);
  const transform = new THREE.Object3D();
  let lastPost = null;
  for (const [i, [x, floor, z]] of points.entries()) {
    // Tessellating the bend needs more points than supporting the handrail does.
    if (!lastPost || i === points.length - 1 || Math.hypot(x - lastPost[0], z - lastPost[1]) >= 1.45) {
      const key = points[i].join(",");
      if (!sharedPosts.has(key)) {
        box("guard-post", 0.065, 1.02, 0.065, "#a2ada6", x, floor + 0.51, z, rail);
        sharedPosts.add(key);
      }
      if (id === "rack-front-rail")
        box("guard-mounting-arm", 0.085, 0.065, 0.52, "#919d99", x, floor - 0.0325, z + 0.22, rail);
      lastPost = [x, z];
    }
    if (!i) continue;
    const [lastX, lastFloor, lastZ] = points[i - 1];
    const dx = x - lastX, dz = z - lastZ, dy = floor - lastFloor;
    transform.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, "YXZ");
    transform.scale.z = Math.hypot(dx, dy, dz);
    for (const [bar, height] of [0.51, 1.02].entries()) {
      transform.position.set((x + lastX) / 2, (floor + lastFloor) / 2 + height, (z + lastZ) / 2);
      transform.updateMatrix();
      beams.setMatrixAt((i - 1) * 2 + bar, transform.matrix);
    }
  }
}

const avWorktopFinish = "#f1eee7";

function roundedAvPart(parent, name, size, position, color, radius, roughness = 0.55) {
  const part = new THREE.Mesh(new RoundedBoxGeometry(...size, 3, radius),
    new THREE.MeshStandardMaterial({ color, roughness }));
  part.name = name;
  part.position.set(...position);
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}

function monitorCounterProfile(bounds, rack) {
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const left = bounds.minX - centerX + 0.01;
  const right = bounds.maxX - centerX - 0.01;
  const front = bounds.minZ - centerZ + 0.01;
  const join = rack.minZ - centerZ + 0.009;
  const rackEdge = rack.maxX - centerX;
  const radius = 0.036;
  const profile = new THREE.Shape();
  profile.moveTo(left + radius, -front);
  profile.lineTo(right - radius, -front);
  profile.quadraticCurveTo(right, -front, right, -front - radius);
  const bend = join * 0.24;
  profile.lineTo(right, -bend);
  profile.bezierCurveTo(right, -join * 0.72, rackEdge, -join * 0.52, rackEdge, -join);
  profile.lineTo(left + 0.032, -join);
  profile.quadraticCurveTo(left, -join, left, -join + radius);
  profile.lineTo(left, -front - radius);
  profile.quadraticCurveTo(left, -front, left + radius, -front);
  profile.closePath();
  return profile;
}

function curvedMonitorCounter(bounds, firstTread) {
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const [stairX, , stairZ] = firstTread;
  const left = stairX - centerX;
  const right = bounds.maxX - centerX;
  const depth = bounds.maxZ - stairZ;
  // Extend the same parabola that defines the front of the stair tread.
  const frontAt = x => stairZ - centerZ - galleryCurvature * (x - left) * (x - left + 2 * stairX);
  const strip = thickness => {
    const shape = new THREE.Shape();
    const midpoint = (left + right) / 2;
    const controlZ = 2 * frontAt(midpoint) - (frontAt(left) + frontAt(right)) / 2;
    shape.moveTo(left, -frontAt(left));
    shape.quadraticCurveTo(midpoint, -controlZ, right, -frontAt(right));
    shape.lineTo(right, -frontAt(right) - thickness);
    shape.quadraticCurveTo(midpoint, -controlZ - thickness, left, -frontAt(left) - thickness);
    shape.closePath();
    return shape;
  };
  return { profile: strip(depth), fascia: strip(0.045), frontAt, depth };
}

function addCounterSection(station, profile, name, bottom, height, color) {
  const section = new THREE.Mesh(slab(profile, height),
    new THREE.MeshStandardMaterial({ color, roughness: avCabinetRoughness }));
  section.name = name;
  section.position.y = bottom;
  section.castShadow = section.receiveShadow = true;
  station.add(section);
}

function addMonitorStation(root, bounds, box, integrated, rack, stairRail) {
  const station = new THREE.Group();
  station.name = "startrack-monitor-station";
  station.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  root.add(station);
  const width = bounds.maxX - bounds.minX - 0.02, depth = bounds.maxZ - bounds.minZ - 0.02;
  const joinsRack = integrated && rack && Math.abs(rack.minZ - bounds.maxZ) < 0.04 &&
    rack.maxX > bounds.minX && rack.maxX < bounds.maxX;
  const firstTread = stairRail?.points[0];
  const curved = firstTread && Math.abs(bounds.minX - firstTread[0]) < 0.01 &&
      bounds.minZ < firstTread[2] && bounds.maxZ > firstTread[2]
    ? curvedMonitorCounter(bounds, firstTread) : null;
  if (curved) {
    addCounterSection(station, curved.profile, "av-counter", 0, 0.95, avCabinetFinish);
    addCounterSection(station, curved.fascia, "counter-raised-front", 0.95, 0.13, avCabinetFinish);
  } else if (joinsRack) {
    const profile = monitorCounterProfile(bounds, rack);
    addCounterSection(station, profile, "av-counter", 0.03, 0.88, avCabinetFinish);
    addCounterSection(station, profile, "av-curved-worktop-return", 0.91, 0.04, avWorktopFinish);
    addCounterSection(station, profile, "counter-plinth", 0, 0.03, "#a8ada6");
  } else {
    roundedAvPart(station, "av-counter", [width, 0.92, depth], [0, 0.49, 0], avCabinetFinish, 0.07);
    box("counter-plinth", width - 0.15, 0.04, depth - 0.12, "#a8ada6", 0, 0.02, 0, station);
  }

  for (const x of [-width * 0.22, width * 0.22]) {
    const monitorOffset = x < 0 ? -0.045 : 0.018;
    const monitorZ = (curved ? curved.frontAt(x) + curved.depth / 2 : 0) + monitorOffset;
    const monitorY = x < 0 ? 1.295 : 1.26;
    const monitorWidth = Math.min(width * 0.40, 0.58);
    roundedAvPart(station, "monitor-foot", [0.29, 0.025, 0.22], [x, 0.963, monitorZ - 0.035], "#e0dfd8", 0.01);
    roundedAvPart(station, "monitor-neck", [0.063, 0.29, 0.039], [x, 1.115, monitorZ - 0.08], "#f0efe9", 0.013);
    roundedAvPart(station, "monitor-back", [monitorWidth, 0.348, 0.061], [x, monitorY, monitorZ], "#f1f0ec", 0.018);
    roundedAvPart(station, "monitor-mount", [0.119, 0.099, 0.038], [x, monitorY - 0.032, monitorZ - 0.039],
      "#deddd6", 0.012);
    roundedAvPart(station, "monitor-display", [monitorWidth - 0.025, 0.318, 0.009], [x, monitorY + 0.003, monitorZ + 0.031],
      "#252a2d", 0.004, 0.31);
    const cable = new THREE.CubicBezierCurve3(
      new THREE.Vector3(x + 0.037, monitorY - 0.086, monitorZ - 0.046),
      new THREE.Vector3(x + 0.132, monitorY - 0.093, monitorZ - 0.106),
      new THREE.Vector3(x + 0.102, 0.98, monitorZ - 0.136),
      new THREE.Vector3(x + 0.102, 0.947, monitorZ - 0.136)
    );
    const lead = new THREE.Mesh(new THREE.TubeGeometry(cable, 12, 0.006, 5, false),
      new THREE.MeshStandardMaterial({ color: "#323231", roughness: 0.78 }));
    lead.name = "monitor-cable";
    station.add(lead);
  }
  if (typeof CanvasRenderingContext2D !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 88;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#252d2e";
    ctx.font = 'bold 68px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText("스타트렉", 4, 69);
    const left = ctx.measureText("스타트렉").width + 21;
    ctx.font = "600 43px sans-serif";
    ctx.fillText("Star Track", left, 66);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const labelX = width * 0.17;
    const labelZ = curved ? curved.frontAt(labelX) : -depth / 2;
    const label = new THREE.PlaneGeometry(width * 0.54, width * 0.54 * 88 / 512, curved ? 32 : 1);
    if (curved) {
      const vertices = label.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        vertices.setZ(i, labelZ - curved.frontAt(labelX - vertices.getX(i)));
      }
    }
    const lettering = new THREE.Mesh(label,
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    lettering.name = "counter-lettering";
    lettering.rotation.y = Math.PI;
    lettering.position.set(labelX, 0.78, labelZ - 0.002);
    station.add(lettering);
    if (integrated && !curved) {
      const sideLettering = lettering.clone();
      sideLettering.name = "counter-aisle-lettering";
      sideLettering.scale.setScalar(Math.min(1, depth / width));
      sideLettering.position.set(-width / 2 - 0.002, 0.78, -depth * 0.13);
      sideLettering.rotation.y = -Math.PI / 2;
      station.add(sideLettering);
    }
  }
}

function addGalleryFoliage(group, width, depth) {
  // Small folded leaflets catch light on both sides of the central vein.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0, -0.42, 0.33, 0.03, 0, 0.34, 0.13, 0.42, 0.33, 0.03,
    -0.48, 0.64, 0.05, 0, 0.66, 0.12, 0.48, 0.64, 0.05, 0, 1, -0.08
  ], 3));
  blade.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 5, 4, 2, 3, 5, 3, 6, 5, 4, 5, 7, 5, 6, 7]);
  blade.computeVertexNormals();
  const palette = ["#568946", "#72a345", "#9ebc57", "#669642", "#87b652"].map(color => new THREE.Color(color));
  const leaves = [], stems = [], colors = [];
  const transform = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  let seed = 527;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function stemSegment(from, to, radius) {
    const axis = new THREE.Vector3().subVectors(to, from);
    transform.position.copy(from).lerp(to, 0.5);
    transform.scale.set(radius, axis.length(), radius);
    transform.quaternion.setFromUnitVectors(up, axis.normalize());
    transform.updateMatrix();
    stems.push(transform.matrix.clone());
  }
  function shoot(x, z, height, lean, tall) {
    const base = new THREE.Vector3(x, 0.47, z);
    const mid = new THREE.Vector3(x + lean * 0.24, base.y + height * 0.55, z);
    const tip = new THREE.Vector3(x + lean, base.y + height, z + (random() - 0.5) * 0.13);
    stemSegment(base, mid, tall ? 0.014 : 0.009);
    stemSegment(mid, tip, tall ? 0.009 : 0.006);
    const pairs = tall ? 8 : 4;
    for (let pair = 0; pair < pairs; pair++) {
      const t = 0.16 + 0.84 * pair / (pairs - 1);
      const node = t < 0.55 ? base.clone().lerp(mid, t / 0.55) : mid.clone().lerp(tip, (t - 0.55) / 0.45);
      for (const side of [-1, 1]) {
        const length = (tall ? 0.34 : 0.22) * (1 - 0.3 * t) * (0.78 + 0.4 * random());
        transform.position.copy(node);
        transform.rotation.set((random() - 0.5) * 0.62, (random() - 0.5) * 1.6, side * (0.56 + 0.56 * random()), "YXZ");
        transform.scale.set(length * (0.47 + random() * 0.16), length, length);
        transform.updateMatrix();
        leaves.push(transform.matrix.clone());
        colors.push(palette[Math.floor(random() * palette.length)]);
      }
    }
  }
  // Closely interleaved ground cover and spaced tall sprays leave patches of open glazing.
  const beds = Math.floor(width / 0.42);
  for (let i = 0; i < beds; i++) {
    const x = (width - 0.8) * ((i + 0.5) / beds - 0.5);
    for (let j = -1; j <= 1; j++) shoot(x, (random() - 0.5) * depth * 0.32,
      0.38 + random() * 0.7, j * (0.19 + random() * 0.16), false);
  }
  const shrubs = Math.floor(width / 1.45);
  for (let i = 0; i < shrubs; i++) {
    const x = (width - 1.0) * ((i + 0.5) / shrubs - 0.5) + (random() - 0.5) * 0.4;
    const height = 1.96 + random() * 0.31 + (i % 4 === 1 ? 0.26 : 0);
    for (let j = -1; j <= 1; j++) shoot(x + j * 0.11, (random() - 0.5) * depth * 0.2,
      height * (1 - Math.abs(j) * (0.12 + random() * 0.13)), j * (0.28 + random() * 0.23), true);
  }
  const surface = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, side: THREE.DoubleSide });
  surface.userData.receivesWindowLight = true;
  const foliage = new THREE.InstancedMesh(blade, surface, leaves.length);
  foliage.name = "curved-leaf";
  leaves.forEach((matrix, i) => { foliage.setMatrixAt(i, matrix); foliage.setColorAt(i, colors[i]); });
  const stalks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.68, 1, 1, 5, 1, true),
    new THREE.MeshStandardMaterial({ color: "#60814c", roughness: 0.84 }), stems.length);
  stalks.name = "plant-stems";
  stems.forEach((matrix, i) => stalks.setMatrixAt(i, matrix));
  foliage.receiveShadow = true;
  stalks.receiveShadow = true;
  group.add(stalks, foliage);
}

function addWindowPlanter(root, bounds, height, box, raised) {
  const group = new THREE.Group();
  group.name = "bleacher-window-planter";
  group.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  root.add(group);
  const width = bounds.maxX - bounds.minX, depth = bounds.maxZ - bounds.minZ;
  box("planter-trough", width, 0.46, depth, "#b6beb4", 0, 0.23, 0, group);
  box("planter-gravel", width - 0.08, 0.025, depth - 0.08, "#e0dfd3", 0, 0.47, 0, group);
  addConcretePiers(group, "gallery-concrete-pier", [[-width * 0.36, -0.03], [width * 0.36, -0.03]], 0.37, height, true);
  if (raised) {
    addGalleryFoliage(group, width, depth);
    return;
  }
  const plant = createReferenceFurnishing("leafyPlant", { color: "#dddcd0" });
  const count = Math.ceil(width / 1.15);
  const bush = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  for (const part of plant.children) {
    part.updateMatrix();
    const batch = new THREE.InstancedMesh(part.geometry, part.material, count);
    batch.name = part.name || "planter-pot";
    batch.castShadow = batch.receiveShadow = true;
    for (let i = 0; i < count; i++) {
      const tall = i % 4 === 1 || i % 6 === 3;
      const scaleY = tall ? 1.15 : 0.53 + (i % 3) * 0.1;
      bush.position.set(width * ((i + 0.5) / count - 0.5), 0.46 - scaleY * 0.45, 0);
      bush.scale.set(0.83 + (i % 3) * 0.12, scaleY, Math.min(0.84, depth * 0.87));
      bush.rotation.y = i * 2.4;
      bush.updateMatrix();
      batch.setMatrixAt(i, matrix.multiplyMatrices(bush.matrix, part.matrix));
    }
    group.add(batch);
  }
}

function addEquipmentRack(root, bounds, box, integrated = false) {
  const rack = new THREE.Group();
  rack.name = "bleacher-av-rack";
  rack.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  root.add(rack);
  const spanX = bounds.maxX - bounds.minX, spanZ = bounds.maxZ - bounds.minZ;
  const w = integrated ? spanZ : spanX, d = integrated ? spanX : spanZ;
  if (integrated) rack.rotation.y = -Math.PI / 2;
  const face = -d / 2;
  const rackHeight = integrated ? 1.08 : 0.96;
  roundedAvPart(rack, "av-cabinet", [w, rackHeight - 0.04, d], [0, (rackHeight + 0.04) / 2, 0], "#25282a", 0.022);
  box("rack-toekick", w - 0.04, 0.043, d - 0.05, "#242628", 0, 0.0215, 0.008, rack);
  if (integrated) {
    roundedAvPart(rack, "av-rack-head", [w - 0.018, 0.12, d - 0.024], [0, 1.012, 0], "#323536", 0.016);
  }
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const y = 0.20 + i * 0.18;
    const panelWidth = w - 0.18;
    box("rack-unit", panelWidth, 0.142, 0.025, i % 2 ? "#2f3335" : "#1c1f21", 0.025, y, face + 0.013, rack);
    for (const side of [-1, 1]) {
      box("rack-pull", 0.015, 0.083, 0.016, "#4b4f50", 0.025 + side * (panelWidth / 2 - 0.03), y, face + 0.008, rack);
    }
    for (let column = 0; column < 12; column++) {
      slots.push([0.024 + (column - 5.5) * panelWidth * 0.042, y - 0.019, face + 0.001]);
    }
    box("rack-indicator", 0.011, 0.008, 0.008, i === 2 ? "#a0cf78" : "#65716b",
      0.025 - panelWidth * 0.27, y + 0.035, face + 0.004, rack);
    if (i === 2) {
      box("rack-indicator", 0.011, 0.008, 0.008, "#d7a66d", 0.042 - panelWidth * 0.27, y + 0.035, face + 0.004, rack);
    }
  }
  fixedInstances(rack, "rack-vent-slots", new THREE.BoxGeometry(0.008, 0.033, 0.003),
    new THREE.MeshStandardMaterial({ color: "#0e1112", roughness: 0.84 }), slots);
}

function fixedInstances(parent, name, geometry, material, positions) {
  const batch = new THREE.InstancedMesh(geometry, material, positions.length);
  batch.name = name;
  const matrix = new THREE.Matrix4();
  positions.forEach(([x, y, z], i) => batch.setMatrixAt(i, matrix.makeTranslation(x, y, z)));
  batch.castShadow = batch.receiveShadow = true;
  parent.add(batch);
  return batch;
}

function addDuctElbow(parent, steel, x, y, z, box) {
  const branch = new THREE.Group();
  branch.name = "ventilation-branch";
  branch.position.set(x, y, z);
  parent.add(branch);
  const elbow = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.23, 16, 20, Math.PI / 2), steel);
  elbow.name = "galvanized-elbow";
  elbow.rotation.x = -Math.PI / 2;
  elbow.position.z = 0.44;
  branch.add(elbow);
  const horizontal = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 3.5, 24), steel);
  horizontal.rotation.z = Math.PI / 2;
  horizontal.position.x = -1.75;
  branch.add(horizontal);
  fixedInstances(branch, "duct-couplings", new THREE.CylinderGeometry(0.243, 0.243, 0.045, 24)
    .rotateZ(Math.PI / 2), steel, [-3.44, -2.32, -1.16, -0.02].map(at => [at, 0, 0]));
  const outlet = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.54, 24), steel);
  outlet.rotation.x = Math.PI / 2;
  outlet.position.set(0.44, 0, 0.71);
  branch.add(outlet);
  box("return-grille-case", 0.68, 0.49, 0.3, "#949c98", 0.44, 0, 1.12, branch);
  box("return-grille-opening", 0.59, 0.40, 0.016, "#3f4847", 0.44, 0, 1.28, branch);
  fixedInstances(branch, "return-grille-slats", new THREE.BoxGeometry(0.56, 0.014, 0.029), steel,
    Array.from({ length: 7 }, (_, i) => [0.44, (i - 3) * 0.051, 1.295]));
  return branch;
}

function addCeilingServices(root, roof, b, box, screenClearanceZ) {
  const width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
  const zMid = (b.maxZ + b.minZ) / 2;
  const rear = new THREE.Group();
  rear.name = "screen-wall-service-frame";
  root.add(rear);
  const ceiling = roof.getObjectByName("ceiling");
  ceiling.material.dispose();
  ceiling.material = createSurfaceMaterial("castConcrete", "#85827d", width, depth);
  ceiling.material.bumpScale = 0.011;
  ceiling.material.userData.receivesWindowLight = true;
  const steel = createSurfaceMaterial("galvanized", "#a3abaa", 2, 6, 0.55);
  steel.userData.receivesWindowLight = true;
  steel.name = "galvanized-steel";
  steel.metalness = 0.6;
  steel.roughness = 0.56;
  steel.bumpScale = 0.0007;
  const seam = new THREE.MeshStandardMaterial({ color: "#84908f", roughness: 0.39, metalness: 0.53 });
  const hanger = new THREE.MeshStandardMaterial({ color: "#424a48", roughness: 0.7, metalness: 0.3 });
  // A narrow permanent strip of building fabric caps the screen wall in both camera modes.
  const headerZ = b.minZ + 0.21;
  for (const y of [b.height - 0.37, b.height - 0.045])
    box("header-flange", width - 0.1, 0.065, 0.52, "#69747a", 0, y, headerZ, rear);
  box("header-web", width - 0.12, 0.32, 0.14, "#525e62", 0, b.height - 0.205, headerZ, rear);
  const returnTrunk = box("return-air-trunk", width - 0.32, 0.32, 0.64, "#879394", 0, b.height - 0.29, b.minZ + 0.9, rear);
  returnTrunk.material = steel;
  const seamPoints = [];
  for (let x = b.minX + 0.95; x < b.maxX; x += 1.76) seamPoints.push([x, returnTrunk.position.y, returnTrunk.position.z]);
  fixedInstances(rear, "header-duct-flanges", new THREE.BoxGeometry(0.043, 0.35, 0.67), seam, seamPoints);
  const pipeLength = width * 0.74;
  const pipeX = b.maxX - pipeLength / 2 - 0.17;
  const pipeY = b.height - 0.67, pipeZ = b.minZ + 1.23;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.162, pipeLength, 24, 1, true).rotateZ(Math.PI / 2), steel);
  pipe.name = "header-round-duct";
  pipe.position.set(pipeX, pipeY, pipeZ);
  rear.add(pipe);
  const joints = [];
  for (let x = pipeX - pipeLength / 2; x < pipeX + pipeLength / 2; x += 1.38) joints.push([x, pipeY, pipeZ]);
  joints.push([pipeX + pipeLength / 2, pipeY, pipeZ]);
  fixedInstances(rear, "round-duct-joints", new THREE.CylinderGeometry(0.173, 0.173, 0.044, 24, 1, true)
    .rotateZ(Math.PI / 2), seam, joints);
  fixedInstances(rear, "duct-recessed-ends", new THREE.CylinderGeometry(0.158, 0.158, 0.026, 24)
    .rotateZ(Math.PI / 2), hanger, [[pipeX - pipeLength / 2 + 0.08, pipeY, pipeZ], [pipeX + pipeLength / 2 - 0.08, pipeY, pipeZ]]);
  const cantilevers = [-13.95, -9.85, -5.75, 0, 5.75, 9.85, 13.95].map(x => [x, b.height - 0.515, b.minZ + 0.98]);
  fixedInstances(rear, "rear-cantilevers", new THREE.BoxGeometry(0.082, 0.08, 1.75), hanger, cantilevers);
  const serviceStart = screenClearanceZ ?? b.minZ + 1.22, serviceEnd = b.maxZ - 0.12;
  const length = serviceEnd - serviceStart, centerZ = (serviceStart + serviceEnd) / 2;
  for (const [x, radius] of [[-3.8, 0.24], [5.3, 0.17]]) {
    const tube = new THREE.CylinderGeometry(radius, radius, length, 24);
    const duct = new THREE.Mesh(tube, steel);
    duct.name = "ventilation-duct";
    duct.rotation.x = Math.PI / 2;
    duct.position.set(x, b.height - 0.36, centerZ);
    roof.add(duct);
    const rings = [];
    for (let z = serviceStart + 0.09; z < serviceEnd; z += 1.36) rings.push([x, duct.position.y, z]);
    fixedInstances(roof, "duct-bands", new THREE.CylinderGeometry(radius + 0.011, radius + 0.011,
      0.042, 24).rotateX(Math.PI / 2), seam, rings);
  }
  const diffusers = [], clamps = [], supports = [];
  for (const x of [-8.5, 1.1, 9.45]) {
    box("supply-air-trunk", 0.86, 0.34, length, "#8c9899", x, b.height - 0.27, centerZ, roof).material = steel;
    for (let z = serviceStart + 0.27; z < serviceEnd; z += 1.8) clamps.push([x, b.height - 0.27, z]);
    for (const z of [zMid - 2.5, zMid + 2.6]) {
      box("supply-box", 1.02, 0.21, 0.85, "#7e898a", x, b.height - 0.43, z, roof);
      diffusers.push([x, b.height - 0.55, z]);
    }
  }
  fixedInstances(roof, "rectangular-duct-seams", new THREE.BoxGeometry(0.89, 0.37, 0.035), seam, clamps);
  fixedInstances(roof, "ceiling-air-diffuser", new THREE.CylinderGeometry(0.32, 0.35, 0.085, 32), hanger, diffusers);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.CylinderGeometry(0.116 + i * 0.095, 0.088 + i * 0.095, 0.038, 32, 1, true);
    const lips = diffusers.map(([x, y, z]) => [x, y - 0.098 + i * 0.015, z]);
    fixedInstances(roof, "diffuser-cones", cone, steel, lips);
  }
  addDuctElbow(roof, steel, 1.3, b.height - 0.39, zMid + 0.52, box);
  // A wall bracket supports this short exposed run even when the roof is cut away.
  const perimeter = addDuctElbow(rear, steel, b.minX + 4.3, b.height - 0.69, b.minZ + 0.64, box);
  for (const x of [-3.24, -1.14])
    box("wall-duct-bracket", 0.09, 0.09, 0.84, "#616b67", x, -0.27, -0.25, perimeter);
  const gridStart = screenClearanceZ ?? b.minZ + 0.08, gridEnd = b.maxZ - 0.08;
  for (let x = b.minX + 1.5; x < b.maxX; x += 3.75)
    box("ceiling-grid-runner", 0.06, 0.075, gridEnd - gridStart, "#384142", x, b.height - 0.69, (gridStart + gridEnd) / 2, roof);
  const lens = new THREE.MeshStandardMaterial({ color: "#e1e1d7", roughness: 0.68 });
  const lensCount = 8, pitch = (width - 0.48) / lensCount;
  const lenses = new Map([[rear, [[], []]], [roof, [[], []]]]);
  for (let z = b.minZ + 1.55; z < b.maxZ; z += 3.15) {
    const frame = z === b.minZ + 1.55 ? rear : roof;
    box("lighting-channel", width - 0.36, 0.085, 0.125, "#32393a", 0, b.height - 0.71, z, frame);
    for (let x = b.minX + 1.5; x < b.maxX; x += 7.5) supports.push([x, b.height - 0.34, z]);
    // Individual opal lenses sit below the dark continuous lighting channel.
    const row = Math.round((z - b.minZ - 1.55) / 3.15);
    for (let i = 0; i < lensCount; i++) {
      const x = (i + 0.5 - lensCount / 2) * pitch;
      lenses.get(frame)[(i + row) % 3 === 0 ? 0 : 1].push([x, b.height - 0.764, z]);
    }
  }
  for (const [frame, positions] of lenses) {
    for (const [i, recess] of [0.8, 0.27].entries()) {
      const strip = fixedInstances(frame, "strip-diffuser", new THREE.BoxGeometry(pitch - recess, 0.028, 0.072), lens, positions[i]);
      strip.userData.roomGeneralBulb = true;
    }
  }
  fixedInstances(roof, "lighting-suspension-rods", new THREE.CylinderGeometry(0.013, 0.013, 0.68, 6), hanger, supports);
}

export function addStartrackInterior(root, roof, layout, box) {
  const { handrails = [] } = layout;
  const raised = handrails.length > 0 || layout.facilityWalk?.some(area => area.id === "upper-deck-side-rail");
  if (handrails.length) {
    const steel = new THREE.MeshStandardMaterial({ color: "#b5c0b9", metalness: 0.48, roughness: 0.4 });
    const posts = new Set();
    for (const rail of handrails) addGuardRail(root, rail, steel, posts, box);
  }
  const facilities = layout.facilityWalk ?? [];
  const equipmentRack = facilities.find(area => area.id === "bleacher-av-rack");
  const stairRail = handrails.find(rail => rail.id === "right-stair-rail");
  let screenClearanceZ;
  for (const area of facilities) {
    switch (area.id) {
    case "screen-plinth": screenClearanceZ = addScreen(root, area, box); break;
    case "bleacher-back-rail": addBleacherRail(root, area, box, raised); break;
    case "left-stair-rail":
    case "right-stair-rail": addStairRail(root, area, box, raised); break;
    case "upper-deck-side-rail": addLandingRail(root, area, box); break;
    case "presenter-counter":
      addMonitorStation(root, area.renderBounds ?? area, box, raised, equipmentRack, stairRail);
      break;
    case "rear-planter":
      addWindowPlanter(root, area, layout.building.height, box, raised);
      addBleacherWindows(root, area, layout.building, box);
      break;
    case "bleacher-av-rack":
      addEquipmentRack(root, area, box, raised);
      break;
    }
  }
  addWindowDetails(root, layout, box);
  finishWindowMaterials(root);
  if (layout.island?.walkable) addCampusOffices(root, layout.island.walkable);
  // The shared light switch has a freestanding post on the open approach.
  box("light-switch-post", 0.22, 1.57, 0.09, "#8c9890", -0.38, 0.785, layout.building.maxZ - 0.055, roof);
  addCeilingServices(root, roof, layout.building, box, screenClearanceZ);
}
