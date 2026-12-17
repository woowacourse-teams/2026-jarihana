const planUnitsPerMetre = 22;
const originalWestFacade = 7;
export const startrackSeatingAdvance = 0.45;
export const westFacade = originalWestFacade + startrackSeatingAdvance * planUnitsPerMetre;
export const openCeilingHeight = 4.65;
export const northFacade = 105;
const atriumSouth = 346;
const andromedaWest = 1219;
const entranceNorth = 472;
export const entranceSouth = 796;
const pairingBoothFront = 848;
const focusFront = 835;
const galaxyDoorStart = 889;
const galaxyDoorEnd = 961;
const eastLiftCoreStart = 1190;
const eastLiftCoreEnd = 1596;
export const eastLiftCoreOutside = 1624;

function shortenedSpan(position, start, end, reduction) {
  return Math.max(0, Math.min(position, end) - start) / (end - start) * reduction;
}

// Take depth out of the circulation bands between the main rooms.
export function planPoint(px, py) {
  // Remove width from the aisle between the Star Track wing and the lift core.
  const pantryAisle = shortenedSpan(px, 437, 652, 112);
  const eastLiftCore = shortenedSpan(px, eastLiftCoreStart, eastLiftCoreEnd,
    (eastLiftCoreOutside - eastLiftCoreStart) / 3);
  const approach = shortenedSpan(py, atriumSouth, entranceNorth, 85);
  const core = shortenedSpan(py, entranceNorth, entranceSouth, 136);
  const aisle = shortenedSpan(py, 870, 960, 55);
  // Shorten the south side beyond the brick booths, leaving the Galaxy doorway at its full width.
  const southCorridors = shortenedSpan(py, pairingBoothFront, galaxyDoorStart, 12)
    + shortenedSpan(py, galaxyDoorEnd, 1020, 39.15);
  const southWindowAisle = shortenedSpan(py, 1122, 1253, 38.7);
  const z = (py - 656 - approach - core - aisle - southCorridors - southWindowAisle) / planUnitsPerMetre;
  return { x: (px - 990 - pantryAisle - eastLiftCore) / planUnitsPerMetre, z };
}

function rect(left, top, right, bottom) {
  const start = planPoint(left, top);
  const end = planPoint(right, bottom);
  return { minX: start.x, maxX: end.x, minZ: start.z, maxZ: end.z };
}

// Find the plan coordinate for a physical move through the compressed layout.
function moveNorth(y, metres) {
  const targetZ = planPoint(0, y).z - metres;
  let low = y - 100;
  let high = y + 100;
  for (let i = 0; i < 25; i++) {
    const middle = (low + high) / 2;
    if (planPoint(0, middle).z < targetZ) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

function entrancePortal(y, widthScale) {
  const hallLeft = 1033, hallRight = eastLiftCoreStart;
  const center = (hallLeft + hallRight) / 2;
  const scaleX = x => center + (x - center) * widthScale;
  return {
    y, widthScale, center, hallLeft, hallRight,
    frameLeft: scaleX(hallLeft), frameRight: scaleX(hallRight),
    clearLeft: scaleX(1070), clearRight: scaleX(1153)
  };
}

export const entrancePortals = [entrancePortal(entranceNorth, 1), entrancePortal(entranceSouth, 2 / 3)];
export const entranceFrameHeight = 3.18;
export const entranceFrameHead = entranceFrameHeight + 0.12;
export const entranceCeilingHeight = 3.65;

export const buildingBounds = rect(westFacade, northFacade, 1973, 1253);
export const originalWestX = planPoint(originalWestFacade, 0).x;
export const windowFrameDepth = 0.10;
export const yardBounds = { minX: -71, maxX: 71, minZ: -47, maxZ: 47 };
export const libraryLounge = {
  floorStart: 1082,
  floorEnd: atriumSouth - 6,
  wall: andromedaWest - 6,
  wallThickness: 6,
  start: northFacade,
  end: atriumSouth + 2
};
// The lounge's brick floor meets the glass at the edge of the opening.
export const atrium = rect(120, northFacade, libraryLounge.floorStart, atriumSouth);
export const libraryWindowBayEnd = planPoint(1020, northFacade).x;
export const libraryStairs = rect(905, 152, 973, atriumSouth);
export const libraryStairSteps = 22;
export const libraryElevation = -3.8;

export const pairingBooths = {
  back: entranceSouth,
  rearWallEnd: entranceSouth + 8,
  front: pairingBoothFront,
  dividers: [665, 752.5, 840, 927.5, 1015],
  dividerWidth: 4
};

const loungeLeft = planPoint(680, 1047);
const loungeRight = planPoint(982, 1047);
const loungeMid = (loungeLeft.x + loungeRight.x) / 2;
export const coworkLounge = {
  z: loungeLeft.z + 1.52,
  outerRadius: 3.415,
  innerRadius: 2.66,
  halves: [
    { turnX: loungeLeft.x, endX: loungeMid - 0.8, side: -1 },
    { turnX: loungeRight.x, endX: loungeMid + 0.8, side: 1 }
  ]
};

export const atriumEdges = [
  { x: atrium.minX, z: atrium.minZ }, { x: atrium.maxX, z: atrium.minZ },
  { x: atrium.maxX, z: atrium.maxZ }, { x: atrium.minX, z: atrium.maxZ }
];
export const galleryPlanting = [
  [181, 352, 298, 388], [306, 352, 460, 386]
];
const originalPantryStart = 812;
const originalPantryDoorCount = 7;
export const coworkPantryTallStart = 1093;
export const coworkPantryDoorCount = originalPantryDoorCount - 1;
// The left end sits in the uncompressed stretch before the aisle at y=848.
const pantryRun = planPoint(0, coworkPantryTallStart).z - planPoint(0, originalPantryStart).z;
export const coworkPantryStart = originalPantryStart + pantryRun * planUnitsPerMetre / originalPantryDoorCount;
export const coworkPantryEnd = 1129;
const focusPartitionEnd = 1156;
export const focusDesks = {
  rows: [[1219, 1461], [1543, 1784]],
  back: 1064,
  front: coworkPantryEnd,
  offsetZ: planPoint(0, focusPartitionEnd).z - planPoint(0, coworkPantryEnd).z
};

export function focusDeskPoint(px, py) {
  const { x, z } = planPoint(px, py);
  return { x, z: z + focusDesks.offsetZ };
}

export function focusDeskDividers(left, right) {
  const pitch = (right - left) / 3;
  // The east row ends against the Galaxy/Studio wall, which closes the last bay.
  const edges = [left, left + pitch, left + 2 * pitch];
  if (right !== galaxyDoor.fixed) edges.push(right - 3);
  return edges;
}

const focusArea = rect(1219, focusFront, 1784, focusPartitionEnd);
const pantryFootprint = rect(1126, coworkPantryStart, 1160, coworkPantryEnd);
export const coworkPantryOffsetZ = focusDeskPoint(0, focusDesks.front).z - pantryFootprint.maxZ;
const focusDividerX = planPoint(focusDesks.rows[0][0], 0).x;
export const focusDivider = {
  minX: focusDividerX - 0.10,
  maxX: focusDividerX + 0.10,
  minZ: pantryFootprint.minZ + coworkPantryOffsetZ,
  maxZ: pantryFootprint.maxZ + coworkPantryOffsetZ
};
export const coworkPantryOffset = focusDivider.minX - pantryFootprint.maxX;
export const coworkPantryBounds = {
  ...focusDivider,
  minX: pantryFootprint.minX + coworkPantryOffset,
  maxX: focusDivider.minX
};
export const galaxyDoor = {
  fixed: 1784, start: moveNorth(galaxyDoorStart, 0.65), end: moveNorth(galaxyDoorEnd, 0.65),
  acrossX: false, tint: "#d3cfc5"
};
// Keep the north jamb in place and make room for a second 90 cm leaf toward the restrooms.
const leafWidth = 0.90;
export const mechanicalDoor = { fixed: 1677, start: 378, width: 2 * leafWidth, tint: "#e3dfd3" };
export const restroomShift = leafWidth;
export const restroomY = y => moveNorth(y, 0.5 - restroomShift);
export const restroomCorridorCenter = (eastLiftCoreOutside + mechanicalDoor.fixed - 0.10 * planUnitsPerMetre) / 2;
export const restroomNorth = restroomY(445);
export const restroomSouth = restroomY(entranceSouth);
export const restroomEntrances = [[477, 550], [715, 764]].map(span => span.map(restroomY));
export const restroomWalls = [
  [1677, restroomNorth, 1973, restroomNorth, 1.25],
  [1677, restroomNorth, 1677, restroomEntrances[0][0], 1.65],
  [1677, restroomEntrances[0][1], 1677, restroomEntrances[1][0], 1.65],
  [1677, restroomEntrances[1][1], 1677, restroomSouth, 1.65],
  [1677, restroomSouth, 1973, restroomSouth, 1.55],
  [1677, restroomY(633), 1973, restroomY(633), 1.87, "#c7c4bb"],
  ...restroomEntrances.flat().map(edge => [1677, edge, 1747, edge, 1.79])
];
export const serviceWallHalfWidth = 0.10;
export const restroomWallBounds = restroomWalls.map(([x1, y1, x2, y2, , tint]) => {
  const a = planPoint(x1, y1), b = planPoint(x2, y2);
  const half = serviceWallHalfWidth;
  return x1 === x2
    ? { minX: a.x - half, maxX: a.x + half,
      minZ: a.z - (y1 === restroomNorth ? 0 : half), maxZ: b.z + (y2 === restroomSouth ? -half : half), tint }
    : { minX: a.x + (y1 === restroomSouth ? -half : half), maxX: b.x,
      minZ: a.z - half, maxZ: a.z + half, tint };
});

export function restroomVestibule(startY, endY) {
  const { x, z: start } = planPoint(mechanicalDoor.fixed, startY);
  const end = planPoint(mechanicalDoor.fixed, endY).z;
  return {
    x, start, end,
    outerLeaf: { x: x + 0.67, z: start + 0.13, width: 1.21, depth: 0.08 },
    innerLeaf: { x: x + 3.69, z: end - 0.09, width: 1.05, depth: 0.035 }
  };
}

export const startrackAnchor = centerOf(rect(originalWestFacade, 392, 437, 1253));
export const rooms = {
  startrack: rect(westFacade, 392, 437, 1253),
  entrance: rect(652, entranceNorth, eastLiftCoreEnd, entranceSouth),
  andromeda: rect(andromedaWest, northFacade, 1677, 365),
  mechanical: rect(1677, northFacade, 1973, restroomNorth),
  restroom: rect(1677, restroomNorth, 1973, restroomSouth),
  cowork: rect(491, 822, 1166, 1227),
  focus: { ...focusArea, minZ: focusArea.minZ + focusDesks.offsetZ },
  galaxy: rect(1784, restroomSouth, 1973, 1038),
  studio: rect(1784, 1038, 1973, 1253)
};

const focusWindowColumn = [1722, 1232, 1739, 1253];
// Columns follow the window bays and the gallery edge visible in the photos.
export const structuralColumns = [
  [westFacade, 545, 27, 565], [westFacade, 775, 29, 797], [westFacade, 1008, 28, 1030],
  ...[[232, 254], [490, 512], [740, 762], [995, 1017]].map(([left, right]) =>
    [left, northFacade, right, northFacade + 14, libraryElevation]),
  [857, 354, 880, 378],
  [242, 1230, 262, 1253], [544, 1230, 566, 1253], [864, 1230, 888, 1253],
  [1084, 1228, 1105, 1253], [1492, 1232, 1516, 1253], focusWindowColumn
];

const [[westStart, westEnd], [eastStart, eastEnd]] = focusDesks.rows;
const [columnLeft, , columnRight] = focusWindowColumn;
const barFront = 1212, barBack = 1240;
const barBackZ = buildingBounds.maxZ - windowFrameDepth / 2;
const barOffsetZ = barBackZ - planPoint(0, barBack).z;
const barRuns = [[westStart + 4, westEnd - 4], [eastStart + 4, columnLeft], [columnRight, eastEnd - 4]];
export const focusWindowBar = {
  runs: barRuns,
  front: barFront,
  back: barBack,
  offsetZ: barOffsetZ,
  bounds: barRuns.map(([left, right]) => {
    const bounds = rect(left, barFront, right, barBack);
    return { ...bounds, minZ: bounds.minZ + barOffsetZ, maxZ: barBackZ };
  })
};

// Align the north lift-core wall with the stone face beside the glass portal.
export const publicPartitions = [
  [eastLiftCoreStart, 465, eastLiftCoreEnd, entranceNorth, 2.68, "plaster"],
  [eastLiftCoreEnd, entranceNorth, eastLiftCoreOutside, entranceSouth, 2.68, "plaster"]
];

export const enclosedCeilingAreas = [
  rect(652, 465, eastLiftCoreOutside, entranceSouth),
  rect(pairingBooths.dividers[0], pairingBooths.back,
    pairingBooths.dividers.at(-1) + pairingBooths.dividerWidth, pairingBooths.front + 0.5),
  rect(eastLiftCoreEnd, restroomNorth, 1973, restroomSouth)
];

export function centerOf({ minX, maxX, minZ, maxZ }) {
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

export const floorLabels = [
  { title: "스타트랙", ...centerOf(rooms.startrack) },
  { title: "라이브러리 · 12층", ...centerOf(atrium), elevation: libraryElevation },
  { title: "출입구", ...centerOf(rooms.entrance) },
  { title: "코워킹 존", ...centerOf(rooms.cowork) },
  { title: "포커스 존", ...focusDeskPoint(1500, 965) },
  { title: "화장실", ...centerOf(rooms.restroom) },
  { title: "공조실", ...centerOf(rooms.mechanical) },
  { title: "안드로메다같은 방", ...centerOf(rooms.andromeda) },
  { title: "은하수", ...centerOf(rooms.galaxy) },
  { title: "스튜디오", ...centerOf(rooms.studio) },
  { title: "페어룸 01", ...focusDeskPoint(1340, 1110) },
  { title: "페어룸 02", ...focusDeskPoint(1663, 1110) },
  { title: "마당", x: 0, z: 37, yard: true }
];
