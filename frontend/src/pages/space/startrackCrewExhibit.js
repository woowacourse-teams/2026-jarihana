import * as THREE from "three";
import { curveCenterAt, curveProfile } from "../../features/group-space/curveProfile";
import figures from "./startrackCrewFigures.json";

export const STARTRACK_CREW_BENCH = "startrackCrewBench";

const BENCH_X = 0.47;
const BENCH_Z = 0.31;
const ROWS = {
  A: { z: -2.30, height: 1.77 },
  B: { z: -1.59, height: 1.31 },
  C: { z: -0.31, height: 0.87 },
  D: { z: 0.97, height: 0.43 },
  E: { z: 2.10, height: 0.03 },
};

const PLANK_ROWS = [ROWS.A, ROWS.B, ROWS.C, ROWS.D];
const Z_OFFSETS = { A05: -0.63, A06: -0.43, B02: 0.25, C10: 0.24, D15: 0.63, E02: -0.06, E03: 0.65 };

export function startrackCrewPositions(definition) {
  const profile = curveProfile(definition.width, definition.depth, definition.curveRise, definition.curveCenterX);
  const halfSpan = definition.width * BENCH_X / 2 - 0.30;
  return figures.map(([id, row, center]) => {
    const x = (center / 800 - 1) * halfSpan;
    const { z, height } = ROWS[row];
    const curve = curveCenterAt(profile, x / BENCH_X) * BENCH_Z;
    return {
      id, x,
      y: id === "D15" ? 0.02 : height,
      z: z + curve + (Z_OFFSETS[id] ?? 0.12),
      scale: id === "A05" ? 0.24 : 0.30,
    };
  });
}

export function addStartrackCrewPlanks(group, definition, createPlank) {
  for (const { height, z } of PLANK_ROWS) {
    const yScale = height / definition.walkableHeight;
    const plank = createPlank(yScale);
    plank.scale.set(BENCH_X, yScale, BENCH_Z);
    plank.position.z = z;
    group.add(plank);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(9.024, 0.048, 0.055),
    new THREE.MeshStandardMaterial({ color: "#aeb7a7", metalness: 0.3, roughness: 0.5 }));
  rail.name = "startrack-crew-top-rail";
  rail.position.set(0, 2.51, -2.53);
  group.add(rail);
  for (const x of [-4.31, 4.31]) {
    const support = new THREE.Mesh(new THREE.BoxGeometry(0.044, 2.51, 0.044), rail.material);
    support.position.set(x, 1.255, rail.position.z);
    group.add(support);
  }
}

export function addStartrackCrewLights(group) {
  // Light the faces from above and in front across the width of the exhibit.
  for (const x of [-3.15, 0, 3.15]) {
    const light = new THREE.PointLight("#ffe5c9", 0, 8, 2);
    light.position.set(x, 3.5, 3.25);
    light.userData.roomLamp = true;
    light.userData.roomLampColor = "#ffe5c9";
    light.userData.roomLampStrength = 22;
    light.userData.roomLampNightOnly = true;
    group.add(light);
  }
}
