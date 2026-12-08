import * as THREE from "three";
import { curveCenterAt, curveProfile } from "../../features/group-space/curveProfile";
import photos from "./startrackCrewFigures.json";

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

export function startrackCrewPlanks(definition) {
  return Object.entries(ROWS).filter(([row]) => row !== "E").map(([, { height, z }]) => ({
    xScale: BENCH_X, zScale: BENCH_Z, yScale: height / definition.walkableHeight, z,
  }));
}

export function startrackCrewPositions(definition) {
  const profile = curveProfile(definition.width, definition.depth, definition.curveRise, definition.curveCenterX);
  const halfSpan = definition.width * BENCH_X / 2 - 0.30;
  return photos.map(([id, row, center]) => {
    const x = (center / 800 - 1) * halfSpan;
    const { z, height } = ROWS[row];
    const curve = curveCenterAt(profile, x / BENCH_X) * BENCH_Z;
    return {
      id, x,
      y: id === "D15" ? 0.02 : height,
      z: z + curve + ({ A05: -0.63, A06: -0.43, B02: 0.25, C10: 0.24, D15: 0.63, E02: -0.06, E03: 0.65 }[id] ?? 0.12),
      scale: id === "A05" ? 0.24 : 0.30,
    };
  });
}

export function addStartrackCrewPlanks(group, definition, createPlank) {
  for (const { xScale, yScale, zScale, z } of startrackCrewPlanks(definition)) {
    const plank = createPlank(yScale);
    plank.scale.set(xScale, yScale, zScale);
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
