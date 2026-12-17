import {
  coworkLounge, coworkPantryBounds, entrancePortals, focusDeskDividers, focusDeskPoint, focusDesks, focusDivider, focusWindowBar,
  galleryPlanting, libraryLounge, pairingBooths, planPoint,
  publicPartitions, restroomEntrances, restroomShift, restroomVestibule, restroomWallBounds, restroomWalls, restroomY, rooms, structuralColumns
} from "./floorPlan";

import { galaxyMeetingObstacles } from "./galaxyMeetingRoom";

const wallHalfWidth = 0.10;

function planRect(left, top, right, bottom, point = planPoint) {
  const start = point(left, top);
  const end = point(right, bottom);
  return { minX: start.x, maxX: end.x, minZ: start.z, maxZ: end.z };
}

function planWall(left, top, right, bottom) {
  const rect = planRect(left, top, right, bottom);
  return {
    minX: rect.minX - wallHalfWidth,
    maxX: rect.maxX + wallHalfWidth,
    minZ: rect.minZ - wallHalfWidth,
    maxZ: rect.maxZ + wallHalfWidth
  };
}

const { back, rearWallEnd, front, dividers, dividerWidth } = pairingBooths;
const { z: loungeZ, innerRadius, outerRadius, halves: loungeHalves } = coworkLounge;

const restroomObstacles = [
  ...restroomWalls.map(([left, top, right, bottom]) => planWall(left, top, right, bottom)),
  planRect(1803, restroomY(447), 1964, restroomY(501))
];

// Only the shared boundaries of the adjoining rooms move. Match the published rectangles
// by position so the event yard and unrelated fixtures keep their own bounds and order.
const movedBounds = [rooms.mechanical, rooms.galaxy, ...restroomObstacles].map(bounds => ({
  bounds,
  previousMinZ: bounds.minZ - (bounds === rooms.mechanical ? 0 : restroomShift),
  previousMaxZ: bounds.maxZ - (bounds === rooms.galaxy ? 0 : restroomShift)
}));
const alignedFacilities = new WeakMap();

export function alignRestroomBounds(areas) {
  if (alignedFacilities.has(areas)) return alignedFacilities.get(areas);
  const aligned = areas.map(area => {
    if (area.level !== 1 || area.walkSurface) return area;
    const match = movedBounds.find(({ bounds, previousMinZ, previousMaxZ }) =>
      Math.abs(area.minX - bounds.minX) < 0.001 && Math.abs(area.maxX - bounds.maxX) < 0.001 &&
      Math.abs(area.minZ - previousMinZ) < 0.001 && Math.abs(area.maxZ - previousMaxZ) < 0.001);
    return match ? { ...area, ...match.bounds } : area;
  });
  alignedFacilities.set(areas, aligned);
  return aligned;
}

// The published 13F collision uses its original restroom position and treats
// the entire Galaxy room as solid. Keep the change local to those footprints.
export function eventEastWingCollision(previousAreas) {
  const previous = movedBounds.map(({ bounds, previousMinZ, previousMaxZ }) => ({
    minX: bounds.minX, maxX: bounds.maxX, minZ: previousMinZ, maxZ: previousMaxZ
  }));
  const doorLeaves = restroomEntrances.flatMap(([start, end]) => {
    const { outerLeaf, innerLeaf } = restroomVestibule(start, end);
    return [outerLeaf, innerLeaf].map(({ x, z, width, depth }) => ({
      minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2
    }));
  });
  return {
    remove: previous.map(expected => {
      const found = previousAreas.find(area => area.level === 1 && !area.walkSurface &&
        Object.keys(expected).every(key => Math.abs(area[key] - expected[key]) < 0.001));
      if (!found) throw new Error("Missing published Startrack east wing boundary");
      return found;
    }),
    add: [
      rooms.mechanical,
      ...restroomWallBounds.map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ })),
      restroomObstacles.at(-1), ...doorLeaves, ...galaxyMeetingObstacles
    ].map(area => ({ ...area, level: 1 }))
  };
}

// The public corridors wrap around the lift cores and connect through the
// middle of each glass portal. The floor opening and enclosed rooms are solid.
export const obstacles = [
  rooms.andromeda, rooms.mechanical, rooms.galaxy, rooms.studio,
  ...structuralColumns.map(([left, top, right, bottom]) => planRect(left, top, right, bottom)),
  ...publicPartitions.map(([left, top, right, bottom]) => planRect(left, top, right, bottom)),
  ...galleryPlanting.map(([left, top, right, bottom]) => planRect(left, top, right, bottom)),
  planRect(652, 472, 1038, 796),
  planRect(1185, 472, 1596, 796),
  ...entrancePortals.flatMap(({ y, hallLeft, hallRight, clearLeft, clearRight }) => [
    planRect(hallLeft, y - 3, clearLeft, y + 3),
    planRect(clearRight, y - 3, hallRight, y + 3)
  ]),
  planRect(libraryLounge.wall - 1.5, libraryLounge.start,
    libraryLounge.wall + libraryLounge.wallThickness, libraryLounge.end),
  ...restroomObstacles,
  planRect(dividers[0], back, dividers.at(-1) + dividerWidth, rearWallEnd),
  ...dividers.map(edge => planRect(edge, rearWallEnd, edge + dividerWidth, front)),
  ...loungeHalves.flatMap(({ turnX, endX }) => [
    { minZ: loungeZ - outerRadius, maxZ: loungeZ - innerRadius },
    { minZ: loungeZ + innerRadius, maxZ: loungeZ + outerRadius }
  ].map(band => ({ ...band, minX: Math.min(turnX, endX), maxX: Math.max(turnX, endX) }))),
  coworkPantryBounds,
  focusDivider,
  ...focusWindowBar.bounds
];

for (const [left, right] of focusDesks.rows) {
  obstacles.push(planRect(left, 1034, right, focusDesks.back + 4, focusDeskPoint));
  for (const fin of focusDeskDividers(left, right)) {
    obstacles.push(planRect(fin, focusDesks.back, fin + 3.1, focusDesks.front, focusDeskPoint));
  }
}
