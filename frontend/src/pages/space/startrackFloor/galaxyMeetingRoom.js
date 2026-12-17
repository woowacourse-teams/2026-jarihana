import { centerOf, galaxyDoor, planPoint, rooms, serviceWallHalfWidth } from "./floorPlan";

const { minX, maxX, minZ, maxZ } = rooms.galaxy;
const center = centerOf(rooms.galaxy);
const top = 0.76;
const table = { x: center.x + 0.20, z: center.z + 0.10, width: 1.10, depth: 2.80 };
const chairs = [-1, 1].flatMap(side => [-0.92, 0, 0.92].map(offset => ({
  x: table.x + side * 0.91, z: table.z + offset,
  width: 0.53, depth: 0.53, yaw: side * Math.PI / 2
})));
const bench = { x: center.x, z: minZ + 0.33, width: 2.60, depth: 0.44 };
const startZ = planPoint(galaxyDoor.fixed, galaxyDoor.start).z;
const endZ = planPoint(galaxyDoor.fixed, galaxyDoor.end).z;
const frameWidth = 0.07;
const doorWidth = endZ - startZ - frameWidth * 2;
const openLeaf = {
  x: minX + doorWidth / 2, z: startZ + frameWidth,
  width: doorWidth, depth: 0.055
};

function footprint({ x, z, width, depth }) {
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

export const galaxyMeetingObstacles = [
  ...[[minZ, startZ + frameWidth], [endZ - frameWidth, maxZ]].map(([from, to]) => ({
    minX: minX - serviceWallHalfWidth, maxX: minX + serviceWallHalfWidth, minZ: from, maxZ: to
  })),
  { minX, maxX, minZ: maxZ - serviceWallHalfWidth, maxZ: maxZ + serviceWallHalfWidth },
  footprint(openLeaf), footprint(table), footprint(bench), ...chairs.map(footprint)
];

export function addGalaxyMeetingRoom({ box, chair, color }) {
  box(color.wood, table.x, table.z, table.width, table.depth, 0.075, top - 0.075);
  for (const offset of [-0.98, 0.98]) {
    box(color.charcoal, table.x, table.z + offset, 0.73, 0.10, top - 0.075);
  }
  for (const { x, z, yaw } of chairs) {
    chair(x, z, yaw, color.wood, false, false);
    const backX = x + Math.sin(yaw) * 0.23;
    for (const offset of [-0.17, 0.17]) {
      box(color.charcoal, backX, z + offset, 0.038, 0.038, 0.20, 0.50);
    }
  }

  box(color.wood, bench.x, bench.z, bench.width, bench.depth, 0.08, 0.37);
  for (const offset of [-1.06, 1.06]) {
    box(color.woodDark, bench.x + offset, bench.z, 0.10, 0.36, 0.37);
  }

  const screenZ = maxZ - serviceWallHalfWidth;
  box(color.charcoal, center.x, screenZ - 0.043, 2.08, 0.086, 1.18, 1.02);
  box("#273136", center.x, screenZ - 0.088, 2.01, 0.008, 1.11, 1.055);
}

export function addOpenGalaxyDoor(box, { frame, plaster, ceilingHeight }) {
  box(plaster, minX, (startZ + endZ) / 2, 0.20, endZ - startZ, ceilingHeight - 2.35, 2.35);
  box(frame, minX, (startZ + endZ) / 2, 0.20, endZ - startZ, 0.10, 2.25);
  for (const z of [startZ + frameWidth / 2, endZ - frameWidth / 2]) {
    box(frame, minX, z, 0.20, frameWidth, 2.25, 0);
  }
  const { x, z, width, depth } = openLeaf;
  box(galaxyDoor.tint, x, z, width, depth, 2.20, 0.025);
  for (const side of [-1, 1]) box(frame, x + width / 2 - 0.12, z + side * 0.055, 0.15, 0.06, 0.045, 1.02);
}
