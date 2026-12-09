import * as THREE from "three";
import {
  entranceCeilingHeight, entranceFrameHeight, entranceFrameHead, entrancePortals, restroomEntrances, restroomNorth, restroomSouth,
  restroomWalls, restroomY, rooms
} from "./floorPlan";

// Dimensions of the enclosing rooms follow the 13F plan. Door and fixture
// widths are in metres so the two photo references retain a human scale.
export function addServiceAreas({ color, p, box, block, wall, skin, round, root }) {
  const stone = "#c7c4bb", joint = "#aaa9a1", steel = "#a0a5a4";
  const cutStone = "#b9b8b0", charcoal = "#4c5352", porcelain = "#edece6";
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: "#bfd6d1", transparent: true, opacity: 0.24, roughness: 0.16,
    metalness: 0.10, depthWrite: false, side: THREE.DoubleSide
  });
  const mirrorMaterial = new THREE.MeshStandardMaterial({
    color: "#a7b8b8", roughness: 0.19, metalness: 0.4
  });
  const sheet = new THREE.BoxGeometry(1, 1, 1);
  const detailSphere = new THREE.SphereGeometry(0.5, 16, 8);
  const etchedGlass = new THREE.MeshStandardMaterial({ color: "#cfdfda", roughness: 0.74 });
  const polishedSteel = new THREE.MeshStandardMaterial({ color: "#b8c0be", roughness: 0.26, metalness: 0.78 });
  const fixtures = new THREE.Group();
  fixtures.name = "entrance-and-restroom-fittings";
  root.add(fixtures);

  function glazing(name, material, x, z, w, d, h, bottom) {
    const pane = new THREE.Mesh(sheet, material);
    pane.name = name;
    pane.position.set(x, bottom + h / 2, z);
    pane.scale.set(w, h, d);
    fixtures.add(pane);
  }

  function tileFloor(x1, y1, x2, y2, tint, step, top) {
    block(tint, x1, x2, y1, y2, 0.018, top - 0.018);
    const a = p(x1, y1), b = p(x2, y2);
    for (let x = a.x + step; x < b.x; x += step)
      box(joint, x, (a.z + b.z) / 2, 0.012, b.z - a.z, 0.003, top);
    for (let z = a.z + step; z < b.z; z += step)
      box(joint, (a.x + b.x) / 2, z, b.x - a.x, 0.012, 0.003, top);
  }

  function tactile(x, z, alongZ = true) {
    const w = alongZ ? 0.48 : 0.88, d = alongZ ? 0.88 : 0.48;
    box("#ddab45", x, z, w, d, 0.018, 0.028);
    for (let u = -0.155; u < 0.2; u += 0.103)
      for (let v = -0.34; v < 0.39; v += 0.113)
        round("#e5b651", x + (alongZ ? u : v), z + (alongZ ? v : u), 0.046, 0.046, 0.008, 0.046);
  }

  function hallPortal({ y, widthScale, center, hallLeft, hallRight, frameLeft, frameRight }) {
    const at = p(center, y);
    const span = p(frameRight, y).x - p(frameLeft, y).x;
    const height = entranceFrameHeight;
    const jambWidth = 0.11 * widthScale;
    const panelWidth = 1.51 * widthScale;
    if (widthScale < 1) {
      for (const [left, right] of [[hallLeft - 1, frameLeft], [frameRight, hallRight + 2]]) {
        const start = p(left, y).x, end = p(right, y).x;
        box(color.plaster, (start + end) / 2, at.z, end - start, 0.22, entranceCeilingHeight);
      }
    }
    box(steel, at.x, at.z, span, 0.20, entranceFrameHead - height, height);
    box(steel, at.x, at.z, span, 0.18, 0.012, 0.038);
    box(charcoal, at.x, at.z + 0.106, span - 0.06, 0.008, 0.012, height + 0.018);
    for (const z of [-0.06, 0.06]) box("#757f7d", at.x, at.z + z, span - 0.08, 0.012, 0.003, 0.050);
    for (const facing of [-1, 1]) {
      const outerX = at.x + facing * (span - jambWidth) / 2;
      const panelX = outerX - facing * 0.79 * widthScale;
      box(steel, outerX, at.z, jambWidth, 0.14, height);
      glazing("fixed-entrance-glass", glassMaterial, panelX, at.z, panelWidth, 0.036, height - 0.09, 0.07);
      glazing("open-sliding-leaf", glassMaterial,
        panelX - facing * 0.13 * widthScale, at.z + 0.065, panelWidth, 0.03, height - 0.09, 0.07);
      // The reference glazing carries diagonal oval marks and a trail of dots.
      for (let i = 0; i < 5; i++) {
        const mark = new THREE.Mesh(detailSphere, etchedGlass);
        mark.name = "entrance-glass-visibility-mark";
        mark.position.set(panelX + (i - 2) * 0.17 * widthScale, 1.55 - i * 0.075, at.z + 0.023);
        mark.scale.set(i === 0 ? 0.24 : 0.11, 0.105, 0.007);
        mark.rotation.z = -0.55;
        fixtures.add(mark);
      }
      box(steel, panelX - facing * 0.76 * widthScale, at.z + 0.065, 0.036 * widthScale, 0.05, height - 0.12, 0.07);
      box(charcoal, outerX - facing * 0.12, at.z + 0.055, 0.052, 0.036, 0.19, 0.95);
    }
    const signZ = at.z + (widthScale < 1 ? 0.15 : -0.15);
    box("#578a78", at.x, signZ, 0.40, 0.11, 0.17, height + 0.13);
    box("#eef2e7", at.x, signZ, 0.20, 0.113, 0.035, height + 0.20);
    for (const slope of [-1, 1]) {
      const arrow = new THREE.Mesh(sheet, etchedGlass);
      arrow.name = "exit-arrow";
      arrow.scale.set(0.095, 0.025, 0.114);
      arrow.position.set(at.x + 0.075, height + 0.217 + slope * 0.024, signZ);
      arrow.rotation.z = -slope * Math.PI / 4;
      fixtures.add(arrow);
    }
  }

  function liftBank(px, facing) {
    const start = p(px, 474), end = p(px, 794);
    const run = end.z - start.z, middle = (end.z + start.z) / 2;
    box(stone, start.x, middle, 0.22, run, entranceCeilingHeight);
    const veneerX = start.x + facing * 0.118;
    for (let z = start.z + 0.95; z < end.z; z += 1.02)
      box(joint, veneerX, z, 0.018, 0.015, entranceCeilingHeight);
    for (let h = 0.90; h < entranceCeilingHeight - 0.15; h += 0.90)
      box(joint, veneerX, middle, 0.018, run, 0.012, h);
    const doorWidth = 1.82;
    const doorScale = doorWidth / 1.98;
    for (const zPx of [538, 635, 732]) {
      const { x, z } = p(px, zPx);
      box(charcoal, x + facing * 0.15, z, 0.13, doorWidth, 2.27);
      for (const side of [-1, 1]) {
        box("#868e8c", x + facing * 0.226, z + side * 0.937 * doorScale, 0.090, 0.067 * doorScale, 2.20, 0.025);
        box(steel, x + facing * 0.229, z + side * 0.448 * doorScale, 0.048, 0.881 * doorScale, 2.107, 0.037);
      }
      box("#697472", x + facing * 0.25, z, 0.064, 1.89 * doorScale, 0.048, 2.154);
      box("#525b59", x + facing * 0.257, z, 0.006, 0.014, 2.08, 0.044);
      box("#b9c0be", x + facing * 0.20, z, 0.31, doorWidth, 0.018, 0.023);
      for (const groove of [0.11, 0.20, 0.28])
        box("#66716d", x + facing * groove, z, 0.008, doorWidth - 0.05, 0.003, 0.041);
      box("#555e5d", x + facing * 0.225, z, 0.060, 0.35, 0.125, 2.34);
      box("#c7d3ba", x + facing * 0.26, z, 0.015, 0.080, 0.035, 2.387);
      box("#7d8583", x + facing * 0.19, z + 1.075, 0.07, 0.13, 0.31, 0.91);
      for (const h of [1.00, 1.09]) {
        const button = new THREE.Mesh(detailSphere, polishedSteel);
        button.name = "lift-call-button";
        button.position.set(x + facing * 0.234, h + 0.021, z + 1.075);
        button.scale.set(0.02, 0.048, 0.048);
        fixtures.add(button);
        box("#505b55", x + facing * 0.246, z + 1.075, 0.003, 0.019, 0.004, h + 0.019);
      }
      tactile(x + facing * 0.82, z);
    }
  }

  skin(rooms.entrance, cutStone, 0.003);
  tileFloor(1033, 472, 1190, 796, "#d2cfc5", 0.93, 0.021);
  // Keep the west lift core inside the same footprint as its upper wall.
  block(color.concrete, 652, 1032, 472, 796, 1.30);
  for (const end of [472, 796]) wall(1190, end, 1596, end, stone, 1.48);
  block(cutStone, 1193, 1593, 475, 793, 1.45);
  block("#c3c3bb", 1193, 1593, 475, 793, 0.07, 1.45);
  wall(1596, 472, 1596, 796, stone, 1.48);
  liftBank(1032, 1);
  liftBank(1191, -1);
  entrancePortals.forEach(hallPortal);

  const carpet = "#9b9c98";
  block(carpet, 1599, 1676, restroomNorth, restroomSouth, 0.018, -0.014);
  for (const y of [465, 657, 777].map(restroomY)) {
    const pos = p(1630, y);
    tactile(pos.x, pos.z, false);
  }
  tileFloor(1677, restroomNorth, 1973, restroomSouth, "#c1c0b9", 0.86, 0.023);
  for (const [x1, y1, x2, y2, height, tint = color.plaster] of restroomWalls) {
    wall(x1, y1, x2, y2, tint, height);
  }

  function vestibule(y1, y2) {
    const start = p(1677, y1), end = p(1677, y2);
    const span = end.z - start.z;
    block(carpet, 1678, 1746, y1, y2, 0.028);
    // The mint outer leaf swings in against the reveal. The middle stays open.
    box("#a7c8bc", start.x + 0.67, start.z + 0.13, 1.21, 0.080, 1.99, 0.04);
    box("#ced3ca", start.x + 0.67, start.z + 0.087, 1.17, 0.008, 0.16, 0.045);
    box(steel, start.x + 1.14, start.z + 0.21, 0.047, 0.065, 0.54, 0.78);
    for (const h of [0.80, 1.28])
      box(steel, start.x + 1.14, start.z + 0.175, 0.058, 0.080, 0.025, h);
    box(steel, start.x + 0.80, start.z + 0.19, 0.27, 0.065, 0.055, 1.97);
    for (const z of [start.z, end.z])
      box(steel, start.x + 3.15, z, 0.11, 0.082, 2.09);
    box(steel, start.x + 3.15, (start.z + end.z) / 2, 0.10, span, 0.07, 2.09);
    // A second, clear leaf lies open against the return inside the tiled room.
    glazing("open-restroom-inner-glass", glassMaterial, start.x + 3.69, end.z - 0.09, 1.05, 0.035, 2.00, 0.05);
    box(steel, start.x + 4.06, end.z - 0.15, 0.043, 0.043, 0.66, 0.76);
    const plaque = p(1676, y2 + 4);
    box(charcoal, plaque.x - 0.11, plaque.z, 0.15, 0.25, 0.27, 1.58);
    box(porcelain, plaque.x - 0.20, plaque.z, 0.020, 0.080, 0.15, 1.64);
  }
  for (const [start, end] of restroomEntrances) vestibule(start, end);

  // In the photographed room the stalls run along the left wall, opposite
  // the urinals. The sink and mirror meet the approach from the vestibule.
  const restroomPoint = (px, py) => p(px, restroomY(py));
  const stallBack = restroomPoint(1803, 447), stallFront = restroomPoint(1803, 501);
  for (const px of [1804, 1844, 1884, 1924, 1964]) {
    const side = restroomPoint(px, 474);
    box("#797d78", side.x, side.z, 0.064, stallFront.z - stallBack.z, 1.77, 0.13);
    round(steel, side.x, stallFront.z - 0.09, 0.070, 0.070, 0.13);
  }
  for (const px of [1824, 1864, 1904, 1944]) {
    const door = restroomPoint(px, 501), wc = restroomPoint(px, 464);
    box("#747a75", door.x, door.z, 1.76, 0.065, 1.71, 0.18);
    box("#535b57", door.x + 0.63, door.z + 0.052, 0.12, 0.035, 0.17, 0.88);
    box(steel, door.x + 0.66, door.z + 0.078, 0.12, 0.060, 0.036, 0.95);
    round(porcelain, wc.x, wc.z, 0.47, 0.69, 0.42);
    box(porcelain, wc.x, wc.z - 0.34, 0.46, 0.17, 0.60);
  }

  const washWall = restroomPoint(1800, 633);
  for (const px of [1867, 1905, 1943]) {
    const at = restroomPoint(px, 622);
    round(porcelain, at.x, at.z, 0.52, 0.39, 0.29, 0.38);
    box(porcelain, at.x, at.z + 0.10, 0.41, 0.15, 0.57, 0.49);
    round("#c7cdca", at.x, at.z - 0.018, 0.37, 0.23, 0.015, 0.66);
    box(steel, at.x, washWall.z - 0.135, 0.095, 0.045, 0.12, 1.15);
  }
  for (const px of [1848, 1886, 1924, 1962]) {
    const at = restroomPoint(px, 621);
    box("#88897e", at.x, at.z, 0.062, 0.70, 1.13, 0.17);
    round(steel, at.x, at.z - 0.23, 0.060, 0.060, 0.17);
  }

  const wash = restroomPoint(1798, 621);
  const sinkXs = [wash.x - 0.81, wash.x + 0.81], sinkZ = wash.z - 0.025;
  const vanity = new THREE.Shape();
  vanity.moveTo(-1.73, -0.40);
  vanity.lineTo(1.73, -0.40); vanity.lineTo(1.73, 0.40);
  vanity.lineTo(-1.73, 0.40); vanity.closePath();
  for (const x of [-0.81, 0.81]) {
    const cut = new THREE.Path();
    cut.absellipse(x, 0.025, 0.34, 0.235, 0, 2 * Math.PI, true);
    vanity.holes.push(cut);
  }
  const countertop = new THREE.Mesh(new THREE.ExtrudeGeometry(vanity, { depth: 0.10, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#838983", roughness: 0.52 }));
  countertop.name = "double-sink-vanity";
  countertop.position.set(wash.x, 0.78, wash.z);
  fixtures.add(countertop);
  const bowlProfile = [[0.009, 0.009], [0.058, 0.009], [0.21, 0.034], [0.315, 0.108],
    [0.342, 0.141], [0.364, 0.148], [0.377, 0.142], [0.373, 0.134]].map(([x, y]) => new THREE.Vector2(x, y));
  const basin = new THREE.LatheGeometry(bowlProfile, 28);
  const enamel = new THREE.MeshStandardMaterial({ color: porcelain, roughness: 0.24, side: THREE.DoubleSide });
  for (const x of sinkXs) {
    const bowl = new THREE.Mesh(basin, enamel);
    bowl.position.set(x, 0.741, sinkZ);
    bowl.scale.z = 0.70;
    fixtures.add(bowl);
    round("#7c8580", x, sinkZ, 0.077, 0.077, 0.019, 0.747);
    round(steel, x, wash.z + 0.29, 0.079, 0.079, 0.20, 0.88);
    box(steel, x, wash.z + 0.195, 0.079, 0.23, 0.055, 1.047);
  }
  const mirrorZ = washWall.z - 0.145;
  box(steel, wash.x, mirrorZ, 3.47, 0.07, 1.04, 1.00);
  glazing("double-sink-mirror", mirrorMaterial, wash.x, mirrorZ - 0.047, 3.39, 0.024, 0.95, 1.055);
  box("#f0ece0", wash.x, mirrorZ - 0.055, 3.33, 0.050, 0.034, 1.018);
  const dispenser = restroomPoint(1752, 631);
  box(steel, dispenser.x, dispenser.z - 0.10, 0.41, 0.16, 0.72, 0.76);
  box(charcoal, dispenser.x, dispenser.z - 0.19, 0.30, 0.025, 0.07, 0.91);
}
