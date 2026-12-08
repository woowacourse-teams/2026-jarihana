import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  buildingBounds, centerOf, coworkLounge, coworkPantryDoorCount, coworkPantryEnd,
  coworkPantryOffset, coworkPantryOffsetZ, coworkPantryStart, coworkPantryTallStart,
  focusDeskDividers, focusDeskPoint, focusDesks, focusDivider, focusWindowBar,
  openCeilingHeight, pairingBooths, rooms
} from "./floorPlan";

const oak = "#cfaa75", oakEdge = "#ae885b", stone = "#c6c5bd";
const steel = "#a5afae", darkSteel = "#55615e", black = "#363c3b";
const brick = "#ad624a", joint = "#91533f", green = "#737f54";

export function addWorkspaces({ root, interiors, color, p, box, block, partition, skin, round, material, beanbag, addSeat }) {
  const seatGeometry = new RoundedBoxGeometry(0.56, 0.085, 0.53, 3, 0.035);
  const chairBackGeometry = new RoundedBoxGeometry(0.53, 0.27, 0.065, 3, 0.030);
  const stoolBackGeometry = new RoundedBoxGeometry(0.53, 0.37, 0.065, 3, 0.030);
  const cushionGeometry = new RoundedBoxGeometry(0.84, 0.17, 1.66, 3, 0.045);
  const upholsteredBackGeometry = new RoundedBoxGeometry(0.20, 0.63, 1.66, 3, 0.045);
  function finishedPart(name, geometry, tint, x, y, z, yaw = 0) {
    const mesh = new THREE.Mesh(geometry, material(tint));
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Seating orientation is the direction of the chair back in plan.
  function chair(x, z, yaw, tint, high = false) {
    const seatHeight = high ? 0.76 : 0.44;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const at = (dx, dz) => [x + dx * cos + dz * sin, z - dx * sin + dz * cos];
    for (const dx of [-0.22, 0.22]) {
      for (const dz of [-0.21, 0.21]) {
        box(high ? black : steel, ...at(dx, dz), 0.047, 0.047, seatHeight, 0, yaw);
        box("#444944", ...at(dx, dz), 0.048, 0.048, 0.022, 0, yaw);
      }
    }
    finishedPart("workspace-chair-seat", seatGeometry, tint, x, seatHeight + 0.0425, z, yaw);
    addSeat(x, z, seatHeight + 0.085, -yaw);
    for (const dx of [-0.20, 0.20]) box(steel, ...at(dx, 0.23), 0.043, 0.045, 0.37, seatHeight, yaw);
    const [backX, backZ] = at(0, 0.246);
    finishedPart("workspace-chair-back", high ? stoolBackGeometry : chairBackGeometry, tint,
      backX, seatHeight + 0.17 + (high ? 0.185 : 0.135), backZ, yaw);
    for (const dx of [-0.195, 0.195]) {
      box(high ? black : steel, ...at(dx, 0.273), 0.063, 0.012, 0.115, seatHeight + 0.22, yaw);
      box("#d3d9d6", ...at(dx, 0.281), 0.013, 0.004, 0.013, seatHeight + 0.29, yaw);
    }
    if (high) box(black, ...at(0, -0.195), 0.45, 0.042, 0.042, 0.26, yaw);
  }

  function cafeTable(x, z, diameter = 1.42) {
    for (const yaw of [0, Math.PI / 3, 2 * Math.PI / 3]) {
      box(steel, x, z, 0.69, 0.07, 0.055, 0.025, yaw);
    }
    round(steel, x, z, 0.15, 0.15, 0.76, 0.045);
    round(darkSteel, x, z, diameter, diameter, 0.047, 0.788);
    round("#f3f1e8", x, z, diameter, diameter, 0.063, 0.835);
  }

  function monitor(x, z, facesNorth, desktop) {
    const direction = facesNorth ? -1 : 1;
    box(steel, x, z, 0.48, 0.31, 0.045, desktop);
    box(darkSteel, x, z, 0.075, 0.09, 0.42, desktop + 0.045);
    box(black, x, z, 0.92, 0.07, 0.54, desktop + 0.28);
    box("#526565", x, z + direction * 0.042, 0.84, 0.018, 0.45, desktop + 0.32);
    box(darkSteel, x, z + direction * 0.42, 0.64, 0.23, 0.035, desktop);
  }

  function brickLiftCore() {
    const { minX: wallX, minZ, maxZ } = rooms.entrance;
    const boothX = p(pairingBooths.dividers[0], 0).x;
    const cutaway = 1.30, course = 0.135, length = 0.43;
    const finish = [brick, "#a95d45", "#b1684e"];
    const cabinet = { z: minZ + 3.12, width: 0.66, bottom: 0.45, top: 1.52 };
    const door = { z: maxZ - 1.80, width: 1.02, bottom: 0, top: 2.20 };
    const upper = new Map();
    const geometry = new THREE.BoxGeometry();
    const pose = new THREE.Object3D();

    function part(tint, x, z, width, depth, bottom, top) {
      const lowTop = Math.min(top, cutaway);
      if (bottom < lowTop) box(tint, x, z, width, depth, lowTop - bottom, bottom);
      if (top <= cutaway) return;
      const highBottom = Math.max(bottom, cutaway - 0.003);
      pose.position.set(x, (highBottom + top) / 2, z);
      pose.scale.set(width, top - highBottom, depth);
      pose.updateMatrix();
      if (!upper.has(tint)) upper.set(tint, []);
      upper.get(tint).push(pose.matrix.clone());
    }

    function cladding(start, end, place, openings) {
      for (let row = 0, bottom = 0; bottom < openCeilingHeight; row++, bottom = row * course) {
        const top = Math.min(bottom + course, openCeilingHeight);
        const cuts = [bottom, top, ...openings.flatMap(opening => [opening.bottom, opening.top])
          .filter(y => y > bottom && y < top)].sort((a, b) => a - b);
        for (let band = 1; band < cuts.length; band++) {
          const low = cuts[band - 1], high = cuts[band];
          const edges = [start, ...openings.filter(opening => opening.bottom < high && opening.top > low)
            .flatMap(opening => [opening.z - opening.width / 2, opening.z + opening.width / 2]), end];
          for (let span = 0; span < edges.length; span += 2) {
            const left = edges[span], right = edges[span + 1];
            place(joint, left, right, low, high, 0.040);
            const brickTop = Math.min(high, top - 0.007);
            const offset = start - (row % 2) * length / 2;
            for (let i = Math.floor((left - offset) / length); offset + i * length < right; i++) {
              const a = Math.max(left, offset + i * length + 0.0035);
              const b = Math.min(right, offset + (i + 1) * length - 0.0035);
              if (b > a && brickTop > low) place(finish[(row + i * 2) % finish.length], a, b, low, brickTop, 0.052);
            }
          }
        }
      }
    }

    const west = (tint, start, end, bottom, top, depth) =>
      part(tint, wallX - depth / 2, (start + end) / 2, depth, end - start, bottom, top);
    cladding(minZ, maxZ, west, [cabinet, door]);
    cladding(wallX - 0.052, boothX, (tint, start, end, bottom, top, depth) =>
      part(tint, (start + end) / 2, maxZ + depth / 2, end - start, depth, bottom, top), []);

    // Fit the frames in the cladding openings and leave the white faces recessed.
    for (const opening of [cabinet, door]) {
      const { z, width, bottom, top } = opening;
      const frame = opening === door ? "#b8aea0" : "#a5a29a";
      west(frame, z - width / 2, z + width / 2, bottom, top, 0.048);
      west("#615d55", z - width / 2 + 0.035, z + width / 2 - 0.035, bottom + 0.023, top - 0.035, 0.049);
      west("#e4dfd2", z - width / 2 + 0.044, z + width / 2 - 0.044, bottom + 0.035, top - 0.045, 0.050);
    }
    const doorHardware = (tint, offset, width, bottom, top, depth) =>
      west(tint, door.z + offset - width / 2, door.z + offset + width / 2, bottom, top, depth);
    doorHardware(steel, 0.36, 0.055, 0.92, 1.04, 0.056);
    doorHardware("#b3b6b1", 0.31, 0.16, 0.982, 1.008, 0.088);
    doorHardware("#f3eee2", 0, 0.37, 1.42, 1.69, 0.053);
    doorHardware("#357494", 0, 0.35, 1.62, 1.675, 0.055);
    for (const [i, tint] of ["#c68a48", "#d4b24c", "#76a4b7"].entries())
      doorHardware(tint, -0.13 + i * 0.074, 0.055, 1.46, 1.59, 0.055);

    const alarm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.018, 16), material("#b72b29"));
    alarm.name = "fire-hose-cabinet-alarm";
    alarm.rotation.z = Math.PI / 2;
    alarm.position.set(wallX - 0.057, 1.40, cabinet.z - 0.11);
    interiors.add(alarm);
    west("#b14f43", cabinet.z - 0.20, cabinet.z + 0.09, 1.23, 1.25, 0.053);
    west(steel, cabinet.z + 0.21, cabinet.z + 0.235, 0.81, 0.91, 0.067);
    for (const [tint, matrices] of upper) {
      const mesh = new THREE.InstancedMesh(geometry, material(tint), matrices.length);
      mesh.name = "lift-core-brick-facade";
      mesh.receiveShadow = true;
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      interiors.add(mesh);
    }
  }

  function brickBooths() {
    const { back, rearWallEnd, front, dividers, dividerWidth } = pairingBooths;
    const firstEdge = dividers[0], lastEdge = dividers.at(-1) + dividerWidth;
    const ceilingHeight = openCeilingHeight;
    const soffitBottom = 3.08, panelThickness = 0.055;
    const panelGeometry = new THREE.BoxGeometry();
    const downlightGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
    const tableProfile = new THREE.Shape();
    tableProfile.moveTo(-0.578, 0.46);
    tableProfile.quadraticCurveTo(-0.578, 0.523, -0.515, 0.523);
    tableProfile.lineTo(0.515, 0.523);
    tableProfile.quadraticCurveTo(0.578, 0.523, 0.578, 0.46);
    tableProfile.lineTo(0.578, -0.12);
    tableProfile.bezierCurveTo(0.578, -0.66, -0.578, -0.66, -0.578, -0.12);
    tableProfile.closePath();
    const boothTable = new THREE.ExtrudeGeometry(tableProfile, {
      depth: 0.081, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 16
    }).rotateX(-Math.PI / 2);
    const fascia = material(brick), mortar = material(joint);
    const stainless = new THREE.MeshStandardMaterial({ color: "#939b9c", roughness: 0.38, metalness: 0.80 });
    const stainlessEdge = new THREE.MeshStandardMaterial({ color: "#c0c7c7", roughness: 0.30, metalness: 0.75 });
    const diffuser = new THREE.MeshStandardMaterial({
      color: "#fff6e6", emissive: "#fff1da", emissiveIntensity: 1.4
    });
    function ceilingPart(name, finish, left, right, start, end, bottom, height) {
      const a = p(left, start), b = p(right, end);
      const mesh = new THREE.Mesh(panelGeometry, finish);
      mesh.name = name;
      mesh.scale.set(b.x - a.x, height, b.z - a.z);
      mesh.position.set((a.x + b.x) / 2, bottom + height / 2, (a.z + b.z) / 2);
      mesh.receiveShadow = true;
      interiors.add(mesh);
    }

    partition(brick, firstEdge, lastEdge, back, rearWallEnd, ceilingHeight);
    for (const edge of dividers) {
      partition(brick, edge, edge + dividerWidth, rearWallEnd, front, ceilingHeight);
    }
    const rearA = p(firstEdge, rearWallEnd), rearB = p(lastEdge, rearWallEnd);
    const sideEnd = p(firstEdge, front - 1);
    const brickCourse = 0.135, brickLength = 0.43;
    for (let i = 1; i * brickCourse < ceilingHeight - 0.04; i++) {
      const h = i * brickCourse;
      box(joint, (rearA.x + rearB.x) / 2, rearA.z + 0.009, rearB.x - rearA.x, 0.012, 0.007, h);
      for (let x = rearA.x + (i % 2 ? brickLength / 2 : brickLength); x < rearB.x; x += brickLength) {
        box(joint, x, rearA.z + 0.009, 0.007, 0.012, brickCourse - 0.007, h - brickCourse + 0.007);
      }
      for (const edge of dividers) {
        const sideLeft = p(edge, rearWallEnd).x, sideRight = p(edge + dividerWidth, rearWallEnd).x;
        for (const x of [sideLeft - 0.006, sideRight + 0.006]) {
          box(joint, x, (rearA.z + sideEnd.z) / 2, 0.012, sideEnd.z - rearA.z, 0.007, h);
          for (let z = rearA.z + (i % 2 ? brickLength / 2 : brickLength); z < sideEnd.z; z += brickLength) {
            box(joint, x, z, 0.012, 0.007, brickCourse - 0.007, h - brickCourse + 0.007);
          }
        }
        box(joint, (sideLeft + sideRight) / 2, p(edge, front).z + 0.003,
          sideRight - sideLeft, 0.006, 0.007, h);
      }
    }
    const seatDepth = 1.66, seatCenter = (rearWallEnd + front) / 2;
    for (let i = 0; i < dividers.length - 1; i++) {
      const left = dividers[i] + dividerWidth, right = dividers[i + 1];
      const { x, z } = p((left + right) / 2, seatCenter);
      const outer = p(right, seatCenter).x - x;
      for (const sign of [-1, 1]) {
        const cx = x + sign * (outer - 0.43);
        box(oakEdge, cx, z, 0.84, seatDepth, 0.35);
        finishedPart("booth-seat-cushion", cushionGeometry, green, cx, 0.435, z);
        finishedPart("booth-back-cushion", upholsteredBackGeometry, green,
          x + sign * (outer - 0.10), 0.745, z);
        box("#68754b", cx, z, 0.78, 0.007, 0.008, 0.515);
        for (const offset of [-0.38, 0.38]) addSeat(cx, z + offset, 0.52, -sign * Math.PI / 2);
      }
      finishedPart("booth-tabletop", boothTable, "#666e6e", x, 0.782, z);
      round(steel, x, z + 0.25, 0.082, 0.082, 0.77);
      box(darkSteel, x, z - 0.33, 0.10, 0.10, 0.77);
      const fasciaBottom = soffitBottom + panelThickness;
      ceilingPart("booth-brick-fascia", fascia, left, right, front - 9, front, fasciaBottom, ceilingHeight - fasciaBottom);
      for (let y = fasciaBottom + 0.135; y < ceilingHeight - 0.04; y += 0.135) {
        ceilingPart("booth-fascia-joint", mortar, left, right, front, front + 0.12, y, 0.007);
        const course = Math.round((y - fasciaBottom) / brickCourse);
        const a = p(left, front), b = p(right, front);
        for (let x = a.x + (course % 2 ? brickLength / 2 : brickLength); x < b.x; x += brickLength) {
          const seam = new THREE.Mesh(panelGeometry, mortar);
          seam.name = "booth-fascia-vertical-joint";
          seam.scale.set(0.007, brickCourse - 0.007, 0.006);
          seam.position.set(x, y - (brickCourse - 0.007) / 2, a.z + 0.003);
          interiors.add(seam);
        }
      }
      ceilingPart("booth-stainless-ceiling", stainless, left, right, rearWallEnd, front, soffitBottom, panelThickness);
      ceilingPart("booth-stainless-edge", stainlessEdge, left, right, front - 0.8, front + 0.5, soffitBottom, panelThickness);
      for (const offset of [-0.27, 0, 0.27]) {
        const housing = new THREE.Mesh(downlightGeometry, stainlessEdge);
        housing.name = "booth-downlight-trim";
        housing.scale.set(0.15, 0.019, 0.15);
        housing.position.set(x, soffitBottom - 0.003, z + offset);
        interiors.add(housing);

        const lens = new THREE.Mesh(downlightGeometry, diffuser);
        lens.name = "booth-downlight-lens";
        lens.scale.set(0.113, 0.007, 0.113);
        lens.position.set(x, soffitBottom - 0.011, z + offset);
        interiors.add(lens);
      }
      interiors.userData.lightPoints.push(new THREE.Vector3(x, soffitBottom - 0.085, z));
    }
  }

  function curvedLounge() {
    const { z, halves, outerRadius, innerRadius } = coworkLounge;
    function curvedBand(outer, inner, bottom, height, tint) {
      const band = new THREE.Shape();
      band.absarc(0, 0, outer, -Math.PI / 2, Math.PI / 2, false);
      band.absarc(0, 0, inner, Math.PI / 2, -Math.PI / 2, true);
      band.closePath();
      const geom = new THREE.ExtrudeGeometry(band, { depth: height, bevelEnabled: false, curveSegments: 22 });
      geom.rotateX(-Math.PI / 2);
      for (const { turnX, endX, side } of halves) {
        const mesh = new THREE.Mesh(geom, material(tint));
        mesh.position.set(turnX, bottom, z);
        mesh.rotation.y = side < 0 ? Math.PI : 0;
        mesh.name = "cowork-curved-bench";
        mesh.castShadow = mesh.receiveShadow = true;
        root.add(mesh);
        for (const offset of [-1, 1]) {
          box(tint, (turnX + endX) / 2, z + offset * (outer + inner) / 2,
            Math.abs(turnX - endX), outer - inner, height, bottom);
        }
      }
    }
    curvedBand(outerRadius - 0.065, outerRadius - 0.235, 0.02, 0.86, steel);
    curvedBand(outerRadius, outerRadius - 0.375, 0.88, 0.11, oak);
    curvedBand(outerRadius - 0.225, innerRadius + 0.035, 0.04, 0.37, oakEdge);
    curvedBand(outerRadius - 0.205, innerRadius, 0.41, 0.12, oak);
    const seatRadius = (outerRadius - 0.205 + innerRadius) / 2;
    for (const { turnX, endX, side } of halves) {
      const straightSeats = Math.max(1, Math.floor(Math.abs(turnX - endX) / 0.94));
      for (let index = 0; index < straightSeats; index++) {
        const x = turnX + (endX - turnX) * (index + 0.5) / straightSeats;
        addSeat(x, z - seatRadius, 0.53, Math.PI);
        addSeat(x, z + seatRadius, 0.53, 0);
      }
      const arcSeats = Math.max(1, Math.floor(Math.PI * seatRadius / 0.94));
      for (let index = 0; index < arcSeats; index++) {
        const angle = ((index + 0.5) / arcSeats - 0.5) * Math.PI;
        const dx = side * Math.cos(angle), dz = Math.sin(angle);
        addSeat(turnX + seatRadius * dx, z + seatRadius * dz, 0.53, Math.atan2(-dx, dz));
      }
    }
    for (const [px, offset, yaw] of [[655,-0.48,-0.5],[713,0.48,-0.72],[774,-0.30,0.45],
      [890,0.48,0.50],[949,-0.33,-0.68],[1007,0.40,0.75]]) {
      const { x } = p(px, 1047);
      cafeTable(x, z + offset);
      chair(x + Math.sin(yaw) * 0.96, z + offset + Math.cos(yaw) * 0.96, yaw, oak);
    }
    for (const [x, yaw] of [[635,-0.03],[745,0.37],[918,-0.65],[1010,0.24]]) {
      beanbag(p(x, 0).x, buildingBounds.maxZ - 1.02, yaw, 1.54);
    }
  }

  function pantry() {
    function pantryPoint(px, py) {
      const { x, z } = p(px, py);
      return { x: x + coworkPantryOffset, z: z + coworkPantryOffsetZ };
    }

    function cabinet(tint, left, right, top, bottom, height, elevation = 0) {
      const a = pantryPoint(left, top), b = pantryPoint(right, bottom);
      box(tint, (a.x + b.x) / 2, (a.z + b.z) / 2,
        b.x - a.x, b.z - a.z, height, elevation);
    }

    const tallCabinetStart = coworkPantryTallStart;
    const baseFront = 1129, upperFront = 1146;
    cabinet("#7c847d", baseFront, 1160, coworkPantryStart, tallCabinetStart, 0.96);
    cabinet("#454e49", 1128.8, baseFront + 0.2, coworkPantryStart, tallCabinetStart, 0.065);
    cabinet("#d4d8cb", 1157, 1160, coworkPantryStart, tallCabinetStart, 0.675, 1.045);
    cabinet("#838a7e", upperFront, 1160, coworkPantryStart, tallCabinetStart, 0.65, 1.72);

    // Lay out the doors in metres so the compressed plan does not squeeze the left bays.
    const { x: baseX, z: startZ } = pantryPoint(baseFront, coworkPantryStart);
    const { x: upperX, z: endZ } = pantryPoint(upperFront, tallCabinetStart);
    const doorPitch = (endZ - startZ) / coworkPantryDoorCount;
    const doorWidth = doorPitch - 0.021;
    for (let i = 0; i < coworkPantryDoorCount; i++) {
      const z = startZ + (i + 0.5) * doorPitch;
      box("#808780", baseX - 0.013, z, 0.043, doorWidth, 0.83, 0.09);
      box("#969d91", upperX - 0.013, z, 0.043, doorWidth, 0.62, 1.73);
      box(steel, baseX - 0.04, z, 0.023, 0.15, 0.028, 0.82);
    }

    const sink = { left: 1130, right: 1152, start: 963, end: 1003 };
    const worktop = "#edede1", basin = "#768782";
    cabinet(worktop, 1126, 1160, coworkPantryStart, sink.start, 0.085, 0.96);
    cabinet(worktop, 1126, 1160, sink.end, tallCabinetStart, 0.085, 0.96);
    cabinet(worktop, 1126, sink.left, sink.start, sink.end, 0.085, 0.96);
    cabinet(worktop, sink.right, 1160, sink.start, sink.end, 0.085, 0.96);
    cabinet("#576d69", sink.left, sink.right, sink.start, sink.end, 0.02, 0.963);
    for (const [left, right] of [[sink.left - 0.4, sink.left + 1.2], [sink.right - 1.2, sink.right + 0.4]]) {
      cabinet(basin, left, right, sink.start + 2.1, sink.end - 2.1, 0.076, 0.982);
    }
    for (const [start, end] of [[sink.start - 0.5, sink.start + 2.1], [sink.end - 2.1, sink.end + 0.5]]) {
      cabinet(basin, sink.left - 0.4, sink.right + 0.4, start, end, 0.076, 0.982);
    }
    const tap = pantryPoint(1153, 983);
    box(steel, tap.x, tap.z, 0.075, 0.10, 0.47, 1.045);
    box(steel, tap.x - 0.15, tap.z, 0.38, 0.10, 0.081, 1.45);
    const microwaveEnd = tallCabinetStart - 4;
    cabinet("#262929", 1132, 1155, microwaveEnd - 30, microwaveEnd, 0.48, 1.045);
    cabinet("#121918", 1131.4, 1132.7, microwaveEnd - 27, microwaveEnd - 7, 0.31, 1.11);
    cabinet("#545a58", 1131.2, 1131.8, microwaveEnd - 9, microwaveEnd - 8, 0.19, 1.16);
    cabinet("#60736e", 1131.2, 1131.8, microwaveEnd - 5.4, microwaveEnd - 2.3, 0.037, 1.38);
    cabinet("#7c8580", 1128, 1160, tallCabinetStart, coworkPantryEnd, 2.35);
    cabinet("#404e49", 1126.9, 1128.6, 1101, 1119, 0.43, 0.88);
  }

  function focusZone() {
    function deskBlock(tint, left, right, near, far, height, bottom = 0) {
      block(tint, left, right, near, far, height, bottom, focusDesks.offsetZ);
    }

    skin(rooms.focus, stone, 0.003);
    const divider = centerOf(focusDivider);
    box(color.concrete, divider.x, divider.z, focusDivider.maxX - focusDivider.minX,
      focusDivider.maxZ - focusDivider.minZ, 1.13);
    const { rows, back, front } = focusDesks;
    const { runs, front: barFront, back: barBack, offsetZ } = focusWindowBar;
    // The countertop returns to the window frame and is cut around the column.
    for (const [left, right] of runs) {
      block(oak, left, right, barFront, barBack, 0.15, 1.02, offsetZ);
      block(oakEdge, left, right, barBack - 4, barBack, 0.26, 1.16, offsetZ);
    }
    for (const [left, right] of rows) {
      const bay = (right - left) / 3;
      deskBlock(brick, left + 4, right - 4, 1034, back, 0.67);
      deskBlock("#575748", left + 6, right - 6, 1035, back - 3, 0.055, 0.68);
      deskBlock(oak, left + 4, right - 4, 1020, 1035, 0.16, 0.42);
      for (let x = left + 25; x < right - 15; x += 35) {
        const seat = focusDeskPoint(x, 1027.5);
        addSeat(seat.x, seat.z, 0.58, 0);
      }
      for (let y = 0.12; y < 0.65; y += 0.16) {
        deskBlock(joint, left + 5, right - 5, 1033.8, 1034.2, 0.016, y);
      }
      // A planted bench runs behind the desks, on the team-table side.
      for (let x = left + 16; x < right - 10; x += 22) {
        const pt = focusDeskPoint(x, 1048);
        for (const [angle, tint] of [[-0.45,"#728b70"],[0.38,"#597b64"]]) {
          round(tint, pt.x + Math.sin(angle) * 0.28, pt.z, 0.65, 0.71, 0.35, 0.71);
          round("#829876", pt.x + Math.sin(angle) * 0.39, pt.z + Math.cos(angle) * 0.15, 0.43, 0.44, 0.31, 0.93);
        }
      }
      deskBlock("#babbb4", left, right, back, back + 4.0, 1.12);
      for (const fin of focusDeskDividers(left, right)) {
        deskBlock("#c4c5bf", fin, fin + 3.1, back, front, 2.43);
        deskBlock("#a5a79d", fin, fin + 3.1, front - 1.1, front, 2.43);
      }
      for (let i = 0; i < 3; i++) {
        const x = left + (i + 0.5) * bay, c = focusDeskPoint(x, 1108);
        deskBlock(oakEdge, x-bay/2+4, x+bay/2-2, 1069, 1096, 0.09, 0.77);
        deskBlock(oak, x-bay/2+4, x+bay/2-2, 1069, 1096, 0.055, 0.86);
        deskBlock("#efede1", x - 13, x - 7, 1068.3, 1069.3, 0.135, 0.973);
        for (const socket of [x - 11.5, x - 8.5]) {
          deskBlock("#c4c5bb", socket - 0.72, socket + 0.72, 1069.3, 1069.45, 0.057, 1.013);
          for (const pin of [-0.28, 0.28]) {
            deskBlock("#59635e", socket + pin - 0.075, socket + pin + 0.075,
              1069.45, 1069.55, 0.012, 1.038);
          }
        }
        chair(c.x - 0.47, c.z, 0, i % 2 ? oak : color.white);
        chair(c.x + 0.54, c.z + 0.23, i === 1 ? 0.2 : -0.12, i % 2 ? color.white : oak);
        if (i === 1) {
          const desk = focusDeskPoint(x + 15, 1080);
          monitor(desk.x, desk.z, false, 0.916);
        }
      }
      for (let i = 0; i < 3; i++) {
        const start = left + i * (right - left) / 3 + 3;
        const end = left + (i + 1) * (right - left) / 3 - 3;
        const drop = [0.43, 0.77, 1.08][i];
        block(steel, start, end, 1247, 1249, 0.08, 2.84);
        block("#e8e7db", start + 1, end - 1, 1247.5, 1248.5, drop, 2.84 - drop);
      }
      for (let x = left + 20; x < right - 7; x += 38) {
        const c = p(x, 1198);
        chair(c.x, c.z + offsetZ, Math.PI, black, true);
      }
      for (let i = 0; i < 3; i++) {
        const x = left + (right - left) * (i + 0.5) / 3;
        block(steel, x, x + 1.8, 1217, 1236, 1.02, 0, offsetZ);
        if (i === 1 || (i === 0 && left < 1500)) {
          const pc = p(x + 8, 1227);
          monitor(pc.x, pc.z + offsetZ, true, 1.17);
        }
      }
      for (const x of [left + 63, right - 61]) {
        const planterEdge = focusDeskPoint(x, 1020);
        const tableZ = planterEdge.z - 1.77;
        box(oak, planterEdge.x, tableZ, 2.15, 1.15, 0.12, 0.78);
        for (const dx of [-0.87,0.87]) for (const dz of [-0.40,0.40]) {
          box(steel, planterEdge.x + dx, tableZ + dz, 0.075, 0.075, 0.78);
        }
        for (const dx of [-0.57,0.57]) {
          chair(planterEdge.x + dx, tableZ - 0.93, Math.PI, oak);
          chair(planterEdge.x + dx, tableZ + 0.93, 0, oak);
        }
      }
    }
  }

  skin(rooms.cowork, "#c9c5ba", 0.003);
  brickLiftCore();
  brickBooths();
  curvedLounge();
  pantry();
  focusZone();
}
