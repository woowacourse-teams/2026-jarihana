import * as THREE from "three";

const cabinetHeight = 2.83;
export const pantryCabinetWidth = 8.16;
const worktop = 0.94;
const face = 1.20;
const boxGeometry = new THREE.BoxGeometry();

function surface(color, roughness, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function brushedSteel() {
  const material = surface("#a8aba4", 0.39, 0.44);
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return material;
  for (let row = 0; row < canvas.height; row++) {
    const shade = 238 + (row * 67 % 29) - Math.round(8 * Math.cos(row * 1.43));
    ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
    ctx.fillRect(0, row, canvas.width, 1);
  }
  material.map = new THREE.CanvasTexture(canvas);
  material.map.colorSpace = THREE.SRGBColorSpace;
  return material;
}

function capsule(width, length, height) {
  const radius = width / 2;
  const straightEnd = length / 2 - radius;
  const shape = new THREE.Shape();
  shape.moveTo(radius, -straightEnd);
  shape.lineTo(radius, straightEnd);
  shape.absarc(0, straightEnd, radius, 0, Math.PI, false);
  shape.lineTo(-radius, -straightEnd);
  shape.absarc(0, -straightEnd, radius, Math.PI, Math.PI * 2, false);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 16 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export function addStartrackPantry(stage, { walkSurface: deck, obstacle: screen }, cabinetWidth = pantryCabinetWidth) {
  const pantry = new THREE.Group();
  pantry.name = "startrack-rear-kitchenette";
  pantry.position.x = screen.x - deck.x;
  pantry.rotation.y = Math.PI / 2;
  pantry.scale.z = cabinetWidth / pantryCabinetWidth;
  stage.add(pantry);

  const cabinets = new THREE.Group();
  cabinets.name = "startrack-pantry-cabinets";
  const island = new THREE.Group();
  island.name = "startrack-pantry-island";
  island.position.set(-0.18, 0, -0.05);
  pantry.add(cabinets, island);

  const brushed = brushedSteel();
  const stainless = surface("#9da49e", 0.30, 0.53);
  const chrome = surface("#cdd0cc", 0.22, 0.57);
  const dark = surface("#303333", 0.67);
  const cream = surface("#deded4", 0.54);
  const paper = surface("#f2f0e3", 0.8);
  const display = surface("#697678", 0.38);
  const panelLight = new THREE.MeshStandardMaterial({ color: "#fff0d2", emissive: "#ffe6c0", emissiveIntensity: 0.8 });

  function mesh(name, geometry, material, x, y, z, parent = cabinets) {
    const part = new THREE.Mesh(geometry, material);
    part.name = name;
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    parent.add(part);
    return part;
  }

  function slab(name, material, x, y, z, width, height, depth, parent) {
    const part = mesh(name, boxGeometry, material, x, y, z, parent);
    part.scale.set(width, height, depth);
    return part;
  }

  function segment(material, from, to, radius = 0.018) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const middle = start.clone().lerp(end, 0.5);
    const geometry = new THREE.CylinderGeometry(radius, radius, start.distanceTo(end), 8);
    const piece = mesh("metal-rod", geometry, material, middle.x, middle.y, middle.z, island);
    piece.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
  }

  const length = pantryCabinetWidth;
  const screenSetback = screen.z - screen.depth / 2 - deck.minZ;
  // Join the cabinet back to the frame above the platform's rear lip.
  slab("screen-backing", brushed, (0.04 - screenSetback) / 2, (cabinetHeight + deck.height) / 2, 0,
    screenSetback + 0.04, cabinetHeight - deck.height, length);
  slab("steel-side-return", brushed, 0.13, cabinetHeight / 2, 0, 0.20, cabinetHeight, length);
  for (const z of [-4.05, -0.43, 1.23, 2.73, 4.05]) {
    slab("full-height-steel-jamb", brushed, 0.63, cabinetHeight / 2, z, 1.18, cabinetHeight, 0.064);
  }

  for (const run of [
    { center: -2.24, length: 3.55, count: 5 },
    { center: 1.98, length: 1.43, count: 2 }
  ]) {
    slab("recessed-toe-kick", dark, 0.57, 0.055, run.center, 0.88, 0.11, run.length);
    slab("backlit-work-surface", cream, 0.72, worktop - 0.035, run.center, 1.0, 0.07, run.length);
    slab("light-colored-backsplash", cream, 0.64, 1.30, run.center, 0.05, 0.69, run.length);
    slab("task-light-strip", panelLight, 1.09, 1.68, run.center, 0.055, 0.028, run.length - 0.11);

    const bay = run.length / run.count;
    for (let i = 0; i < run.count; i++) {
      const z = run.center + ((i + 0.5) * bay - run.length / 2);
      slab("flat-front-base-door", brushed, 0.71, 0.49, z, 0.98, 0.76, bay - 0.014);
      slab("base-door-pull", dark, face - 0.008, 0.806, z, 0.012, 0.022, bay - 0.16);
      slab("flush-upper-cabinet", brushed, 0.84, 2.267, z, 0.72, 1.106, bay - 0.014);
    }
  }

  slab("tall-center-utility-panel", brushed, 0.67, 1.42, 0.40, 1.06, 2.80, 1.58);
  for (const z of [-0.02, 0.57]) {
    slab("appliance-notice", paper, face + 0.007, 1.63, z, 0.007, 0.28, 0.19);
    slab("notice-header", dark, face + 0.012, 1.734, z, 0.003, 0.012, 0.142);
    for (const y of [1.70, 1.67, 1.64, 1.61, 1.58]) {
      slab("printed-notice-line", display, face + 0.012, y, z, 0.003, 0.006, 0.119);
    }
  }

  const dispenser = 3.39;
  slab("dispenser-upper-door", brushed, 0.67, 2.31, dispenser, 1.06, 1.025, 1.27);
  slab("dispenser-lower-door", brushed, 0.67, 0.41, dispenser, 1.06, 0.81, 1.27);
  slab("dispenser-recess", dark, face - 0.16, 1.28, dispenser, 0.07, 0.91, 0.84);
  for (const z of [dispenser - 0.53, dispenser + 0.53]) {
    slab("dispenser-side-trim", brushed, 0.67, 1.28, z, 1.06, 0.96, 0.21);
  }
  for (const y of [0.86, 1.74]) {
    slab("dispenser-recess-trim", stainless, 0.72, y, dispenser, 1.02, 0.079, 1.1);
  }
  slab("dispenser-controls", cream, face - 0.11, 1.61, dispenser, 0.09, 0.26, 0.72);
  slab("dispenser-display", display, face - 0.06, 1.67, dispenser, 0.015, 0.066, 0.52);
  for (const z of [dispenser - 0.13, dispenser + 0.13]) {
    slab("dispensing-nozzle", chrome, face - 0.08, 1.44, z, 0.17, 0.066, 0.072);
  }
  slab("dispenser-drip-tray", stainless, face - 0.10, 0.94, dispenser, 0.30, 0.045, 0.65);

  const sink = 2.30;
  slab("sink-basin-rim", chrome, 0.95, worktop + 0.012, sink, 0.41, 0.027, 0.62);
  slab("sink-basin-inset", dark, 0.95, worktop + 0.028, sink, 0.333, 0.010, 0.544);
  const spout = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.72, worktop, sink), new THREE.Vector3(0.72, worktop + 0.29, sink),
    new THREE.Vector3(0.83, worktop + 0.35, sink), new THREE.Vector3(0.98, worktop + 0.245, sink)
  ]);
  mesh("gooseneck-faucet", new THREE.TubeGeometry(spout, 20, 0.022, 10, false), chrome, 0, 0, 0);

  const islandX = 3.88;
  mesh("capsule-island-steel-base", capsule(0.66, 2.58, 1.02), brushed, islandX - 0.025, 0.035, 0.0, island);
  mesh("capsule-island-steel-top", capsule(0.76, 3.77, 0.055), stainless, islandX, 1.055, 0.0, island);
  for (const z of [-0.98, 0.0, 0.98]) {
    const sx = islandX + 0.80;
    slab("stool-seat", dark, sx, 0.729, z, 0.42, 0.05, 0.43, island);
    slab("stool-back", dark, sx + 0.205, 0.951, z, 0.053, 0.35, 0.41, island);
    for (const dx of [-0.165, 0.165]) for (const dz of [-0.17, 0.17]) {
      segment(dark, [sx + dx * 1.2, 0.018, z + dz * 1.17], [sx + dx, 0.74, z + dz]);
    }
    for (const dz of [-0.18, 0.18]) {
      segment(dark, [sx - 0.183, 0.32, z + dz], [sx + 0.183, 0.32, z + dz], 0.014);
    }
    segment(dark, [sx - 0.183, 0.32, z - 0.18], [sx - 0.183, 0.32, z + 0.18], 0.014);
  }
}
