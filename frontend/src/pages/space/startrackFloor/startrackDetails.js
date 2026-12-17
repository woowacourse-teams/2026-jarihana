import * as THREE from "three";
import { createReferenceFurnishing } from "../referenceFurnishings";

const steel = new THREE.MeshStandardMaterial({ color: "#89938f", metalness: 0.46, roughness: 0.38 });
const black = new THREE.MeshStandardMaterial({ color: "#252729", roughness: 0.57 });
const screenGlass = new THREE.MeshStandardMaterial({ color: "#171c1a", metalness: 0.18, roughness: 0.28 });
const ivory = new THREE.MeshStandardMaterial({ color: "#efeee7", roughness: 0.43 });
const plywood = new THREE.MeshStandardMaterial({ color: "#bd8b55", roughness: 0.58 });
const railSteel = new THREE.MeshStandardMaterial({ color: "#bfc3b8", metalness: 0.39, roughness: 0.45 });
const redPlastic = new THREE.MeshStandardMaterial({ color: "#923f35", roughness: 0.58 });
const unitBox = new THREE.BoxGeometry();

function part(parent, name, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function box(parent, name, material, x, y, z, w, h, d) {
  const mesh = part(parent, name, unitBox, material, x, y, z);
  mesh.scale.set(w, h, d);
  return mesh;
}

function cable(parent, points) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return part(parent, "stage-signal-cable", new THREE.TubeGeometry(curve, 36, 0.008, 5, false), black, 0, 0, 0);
}

export function addStageCamera(ceiling, displayBounds, ceilingHeight) {
  const center = displayBounds.getCenter(new THREE.Vector3());
  const camera = new THREE.Group();
  camera.name = "startrack-ceiling-camera";
  camera.position.set(displayBounds.min.x - 0.12, ceilingHeight, center.z);
  ceiling.add(camera);
  part(camera, "mount", new THREE.CylinderGeometry(0.085, 0.085, 0.045, 20), ivory, 0, -0.022, 0);
  part(camera, "stem", new THREE.CylinderGeometry(0.029, 0.029, 0.18, 12), ivory, 0, -0.13, 0);
  part(camera, "housing", new THREE.CylinderGeometry(0.073, 0.087, 0.12, 20), ivory, 0, -0.24, 0);
  const swivel = new THREE.Group();
  swivel.position.y = -0.30;
  swivel.rotation.z = -0.62;
  camera.add(swivel);
  part(swivel, "swivel", new THREE.SphereGeometry(0.077, 20, 10), ivory, 0, 0, 0);
  part(swivel, "lens-bezel", new THREE.CylinderGeometry(0.046, 0.041, 0.022, 16), black, 0, -0.065, 0);
  part(swivel, "lens", new THREE.SphereGeometry(0.025, 16, 8), screenGlass, 0, -0.063, 0);
}

function chairShell(material) {
  // Bend a single sheet from the front edge of the seat up into the chair back.
  const profile = new THREE.Shape();
  profile.moveTo(0.23, 0.46);
  profile.quadraticCurveTo(0.02, 0.42, -0.15, 0.45);
  profile.quadraticCurveTo(-0.23, 0.46, -0.24, 0.56);
  profile.lineTo(-0.29, 0.85);
  profile.lineTo(-0.26, 0.86);
  profile.lineTo(-0.21, 0.57);
  profile.quadraticCurveTo(-0.20, 0.49, -0.14, 0.485);
  profile.quadraticCurveTo(0.03, 0.46, 0.23, 0.49);
  profile.closePath();
  const width = 0.46;
  const shell = new THREE.ExtrudeGeometry(profile, {
    depth: width, curveSegments: 8, bevelEnabled: true, bevelSegments: 2,
    bevelThickness: 0.014, bevelSize: 0.012
  }).translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
  const chair = new THREE.Group();
  chair.name = "molded-chair";
  part(chair, "bent-seat", shell, material, 0, 0, 0);
  for (const x of [-0.17, 0.17]) for (const z of [-0.16, 0.16]) {
    const leg = box(chair, "chair-leg", steel, x, 0.23, z, 0.019, 0.46, 0.019);
    leg.rotation.set(-Math.sign(z) * 0.14, 0, Math.sign(x) * 0.13);
  }
  return chair;
}

function addStageProps(stage, bounds) {
  const { walkSurface: deck, obstacle, stageMounted } = bounds;
  const frameZ = obstacle.z - deck.minZ;
  const panel = stage.getObjectByName("presentation-screen");
  panel.material.map?.dispose();
  panel.material = new THREE.MeshStandardMaterial({ color: "#323631", roughness: 0.78 });

  // Approximate the hidden warm strip by the spill it casts on the floor at the curved step.
  const spillPositions = [], spillColors = [], spillFaces = [];
  const spillTint = new THREE.Color("#fff3d5");
  const arcStart = deck.arcStartZ - deck.minZ;
  for (let step = 0; step <= 64; step++) {
    const angle = step * Math.PI / 64;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (const [reach, alpha] of [[0.010, 0.47], [0.05, 0.22], [0.27, 0]]) {
      spillPositions.push((deck.halfWidth + reach) * c, 0.008, arcStart + (deck.radiusZ + reach) * s);
      spillColors.push(spillTint.r, spillTint.g, spillTint.b, alpha * Math.min(1, s * 7));
    }
    if (step === 64) continue;
    for (let layer = 0; layer < 2; layer++) {
      const i = step * 3 + layer;
      spillFaces.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
    }
  }
  const spillGeometry = new THREE.BufferGeometry();
  spillGeometry.setAttribute("position", new THREE.Float32BufferAttribute(spillPositions, 3));
  spillGeometry.setAttribute("color", new THREE.Float32BufferAttribute(spillColors, 4));
  spillGeometry.setIndex(spillFaces);
  const spill = new THREE.Mesh(spillGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  spill.name = "stage-step-light-spill";
  stage.add(spill);

  const table = createReferenceFurnishing("cafeTable", { color: "#f4f3ee" });
  table.name = "stage-presenter-table";
  table.userData.roomFurnishing = true;
  table.scale.set(0.80, 1, 0.80);
  table.position.set(stageMounted ? deck.halfWidth + 0.85 : deck.halfWidth * 0.70,
    stageMounted ? 0 : deck.height, frameZ + 0.72);
  stage.add(table);
  const chair = chairShell(ivory);
  chair.userData.roomFurnishing = true;
  chair.rotation.y = 0.50;
  chair.position.set(table.position.x + (stageMounted ? 0.64 : -0.42), table.position.y, table.position.z - 0.26);
  stage.add(chair);

  if (stageMounted) return;
  // Two confidence displays sit on the floor, angled inward toward the presenter.
  for (const side of [-1, 1]) {
    const monitor = new THREE.Group();
    monitor.name = "stage-side-display";
    monitor.userData.roomFurnishing = true;
    monitor.position.set(side * (deck.halfWidth + 0.53), 0, frameZ + 0.63);
    monitor.rotation.y = -side * 1.76;
    stage.add(monitor);
    const panel = new THREE.Group();
    panel.rotation.x = -0.13;
    panel.position.y = 0.61;
    monitor.add(panel);
    box(panel, "side-display-frame", black, 0, 0, 0, 1.32, 0.78, 0.065);
    box(panel, "side-display-glass", screenGlass, 0, 0, 0.035, 1.29, 0.745, 0.008);
    box(panel, "side-display-bracket", black, 0, -0.05, -0.065, 0.41, 0.18, 0.09);
    for (let vent = -0.48; vent <= 0.48; vent += 0.08) {
      box(panel, "side-display-vent", steel, vent, 0.23, -0.035, 0.035, 0.065, 0.004);
    }
    box(panel, "side-display-input-panel", steel, 0.30, -0.20, -0.035, 0.18, 0.10, 0.004);
    for (const x of [0.25, 0.30, 0.35]) {
      box(panel, "side-display-input", black, x, -0.20, -0.039, 0.028, 0.012, 0.008);
    }
    for (const x of [-0.35, 0.35]) {
      box(monitor, "screen-stand", black, x, 0.25, -0.084, 0.037, 0.48, 0.037);
      box(monitor, "screen-stand-foot", black, x, 0.025, -0.10, 0.085, 0.05, 0.55);
    }
    const x = monitor.position.x, z = monitor.position.z;
    cable(stage, [[x, 0.50, z], [x + side * 0.16, 0.035, z + 0.12],
      [x + side * 0.42, 0.016, z + 0.40], [x + side * 0.72, 0.016, z + 0.25],
      [x + side * 0.57, 0.016, z - 0.14], [x - side * 0.05, 0.016, z - 0.24],
      [x - side * 0.68, 0.016, z - 0.47]]);
  }
}

function addRearFrame(seating, handrails) {
  const railIds = ["bleacher-back-rail", "left-landing-side", "upper-deck-side-rail"];
  const rearRails = handrails.filter(rail => railIds.includes(rail.id));
  const lowerHeights = [0.44, 1.25, 1.93];
  const matrices = [];
  const transform = new THREE.Object3D();
  function addBar(x, y, z, width, height, depth, angle = 0) {
    transform.position.set(x, y, z);
    transform.rotation.y = angle;
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    matrices.push(transform.matrix.clone());
  }
  for (const { id, points } of rearRails) {
    const rail = seating.getObjectByName(id);
    for (const post of rail.children.filter(child => child.name === "guard-post")) {
      const { x, y, z } = post.position;
      const baseHeight = y - 0.51;
      addBar(x, baseHeight / 2, z, 0.065, baseHeight, 0.065);
    }
    for (let i = 1; i < points.length; i++) {
      const [fromX, , fromZ] = points[i - 1];
      const [x, , z] = points[i];
      const dx = x - fromX, dz = z - fromZ;
      for (const y of lowerHeights) {
        addBar((fromX + x) / 2, y, (fromZ + z) / 2, 0.055, 0.050,
          Math.hypot(dx, dz) + 0.016, Math.atan2(dx, dz));
      }
    }
  }
  const frame = new THREE.InstancedMesh(unitBox, railSteel, matrices.length);
  frame.name = "bleacher-rear-frame";
  frame.userData.floorRails = rearRails.map(rail => rail.points);
  frame.castShadow = frame.receiveShadow = true;
  matrices.forEach((matrix, index) => frame.setMatrixAt(index, matrix));
  seating.add(frame);

  const bins = new THREE.Group();
  bins.name = "bleacher-rear-bins";
  bins.position.set(13.05, 0, -1.80);
  seating.add(bins);
  for (const x of [-0.30, 0.30]) {
    box(bins, "bin-body", black, x, 0.40, 0, 0.51, 0.80, 0.53);
    box(bins, "bin-base", black, x, 0.045, 0, 0.46, 0.09, 0.47);
    box(bins, "bin-lid", redPlastic, x, 0.83, 0, 0.56, 0.13, 0.57);
    box(bins, "bin-lid-grip", black, x, 0.854, 0.285, 0.19, 0.035, 0.022);
  }
}

function finishDesk(station, rackEndX) {
  // The source already fits the label mesh to the curved fascia.
  const label = station.getObjectByName("counter-lettering")?.material.map;
  if (label) {
    const image = label.image;
    const ctx = image.getContext("2d");
    ctx.clearRect(0, 0, image.width, image.height);
    ctx.fillStyle = "#242727";
    ctx.font = 'bold 68px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText("스타트랙", 4, 69);
    const right = ctx.measureText("스타트랙").width + 21;
    ctx.font = "600 43px sans-serif";
    ctx.fillText("Star Track", right, 66);
    label.needsUpdate = true;
  }
  const monitors = station.children.filter(part => part.name === "monitor-back");
  // The reference AV desk has a small white stationery caddy between its monitors.
  if (monitors.length === 2) {
    const caddy = new THREE.Group();
    caddy.name = "av-stationery-caddy";
    caddy.position.set(
      (monitors[0].position.x + monitors[1].position.x) / 2,
      0.95,
      (monitors[0].position.z + monitors[1].position.z) / 2 + 0.13
    );
    station.add(caddy);
    box(caddy, "caddy-base", ivory, 0, 0.012, 0, 0.23, 0.024, 0.16);
    for (const side of [-1, 1]) {
      box(caddy, "caddy-end", ivory, side * 0.108, 0.075, 0, 0.014, 0.15, 0.16);
      box(caddy, "caddy-side", ivory, 0, 0.075, side * 0.073, 0.23, 0.15, 0.014);
    }
    box(caddy, "caddy-divider", ivory, 0, 0.07, 0, 0.01, 0.14, 0.14);
    const barrel = new THREE.CylinderGeometry(0.009, 0.009, 0.19, 8);
    const cap = new THREE.CylinderGeometry(0.010, 0.010, 0.04, 8);
    for (const [index, tint] of ["#bd5448", "#487b8d", "#c3a657", "#4f6e52"].entries()) {
      const x = -0.075 + index * 0.045;
      part(caddy, "marker-barrel", barrel, ivory, x, 0.125, 0);
      part(caddy, "marker-cap", cap, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.58 }),
        x, 0.23, 0);
    }
  }
  const chair = chairShell(plywood);
  for (const [i, monitor] of monitors.entries()) {
    const { x, z } = monitor.position;
    const keyboardZ = z + 0.20;
    box(station, "keyboard", black, x - 0.05, 0.963, keyboardZ, 0.36, 0.022, 0.135);
    for (let row = 0; row < 4; row++) {
      box(station, "keyboard-row", steel, x - 0.06, 0.977, keyboardZ - 0.043 + row * 0.025, 0.295, 0.003, 0.009);
    }
    const mouse = part(station, "mouse", new THREE.SphereGeometry(1, 10, 7), black,
      x + 0.19, 0.973, keyboardZ + 0.006);
    mouse.scale.set(0.031, 0.021, 0.050);
    const seat = i === 0 ? chair : chair.clone();
    seat.position.set(Math.max(x, rackEndX - station.position.x + 0.31), 0, z + 0.76);
    seat.rotation.y = Math.PI + (i === 0 ? 0.18 : -0.10);
    station.add(seat);
  }
}

export function finishStartrackModel(model, geometry) {
  model.traverse(part => {
    if (part.name === "curved-bench-seat") {
      part.material.color.set("#79a16b");
      part.material.roughness = 0.43;
    } else if (part.name === "stair-tread") {
      part.material.color.set("#b9b8ae");
    } else if (part.name === "guard-post" || part.name === "guard-handrail") {
      part.material.color.set("#bfc3b8");
      part.material.metalness = 0.39;
      part.material.roughness = 0.45;
    }
  });
  const stage = model.getObjectByName("startrack-presentation");
  addStageProps(stage, geometry.facilityWalk.find(facility => facility.id === "screen-plinth"));
  addRearFrame(model.getObjectByName("startrack-seating"), geometry.handrails);
  const rack = model.getObjectByName("bleacher-av-rack");
  const rackBounds = geometry.facilityWalk.find(facility => facility.id === "bleacher-av-rack");
  const rackEndX = rack.position.x + (rackBounds.maxX - rackBounds.minX) / 2;
  finishDesk(model.getObjectByName("startrack-monitor-station"), rackEndX);
}
