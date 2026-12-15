import { PLAYER, boundsForBox, contains, facilityBounds, geometryVersion, getRoomLayout, overlaps } from "./roomLayout";
import { CATALOG, assetType, footprint, isMounted, isUnderlay, placedItemElevation } from "./roomState";

import { createFacilityCollisionGrid } from "./facilityCollisionGrid";
import { legacyScreenFacility } from "./startrackScreenPlinth";
import { touchesHandrail } from "./roomHandrails";
import { furnitureFootprint, footprintContains, footprintsOverlap } from "./curvedFootprint";
import { moundHeightAt } from "../../features/group-space/moundSurface.js";

const pointBounds = ({ x, z }) => ({ minX: x, maxX: x, minZ: z, maxZ: z });
const stairHeight = (stairs, z) => (stairs.ascendingToward === "maxZ" ? z - stairs.minZ : stairs.maxZ - z) / (stairs.maxZ - stairs.minZ) * stairs.height;
const onUpperFloor = (position, layout) => Boolean(layout.mezzanine &&
  (position.y || 0) >= layout.mezzanine.height - 0.2 && contains(layout.mezzanine, pointBounds(position)));
const collisionContexts = new WeakMap();
export const WALK_STEP_HEIGHT = 0.4;

function overlapsTop(bounds, top) {
  if (!top.radial) return footprintsOverlap(bounds, top);
  const minX = Math.max(bounds.minX, top.minX), maxX = Math.min(bounds.maxX, top.maxX);
  const minZ = Math.max(bounds.minZ, top.minZ), maxZ = Math.min(bounds.maxZ, top.maxZ);
  if (minX > maxX || minZ > maxZ) return false;
  const { x, z, outerRadius, innerRadius = 0, radiusX = outerRadius, radiusZ = outerRadius } = top.radial;
  const nearX = Math.max(minX - x, x - maxX, 0), nearZ = Math.max(minZ - z, z - maxZ, 0);
  const farX = Math.max(Math.abs(minX - x), Math.abs(maxX - x));
  const farZ = Math.max(Math.abs(minZ - z), Math.abs(maxZ - z));
  return (nearX / radiusX) ** 2 + (nearZ / radiusZ) ** 2 <= 1 &&
    farX ** 2 + farZ ** 2 >= innerRadius ** 2;
}

const walkerBounds = (position, radius = PLAYER.radius) => boundsForBox({ ...position, width: radius * 2, depth: radius * 2 });

function collisionContext(room) {
  // Room edits replace the room snapshot, so all steps in one snapshot can reuse its geometry.
  const cached = collisionContexts.get(room);
  if (cached?.catalog === CATALOG) return cached;

  const layout = getRoomLayout(room);
  const platforms = [], obstacles = [], tabletops = [];
  for (const item of room.items) {
    const type = assetType(item);
    const bounds = furnitureFootprint(item, footprint(item));
    if (type?.interaction?.roundTop) bounds.radial = { x: item.x, z: item.z,
      radiusX: (bounds.maxX - bounds.minX) / 2, radiusZ: (bounds.maxZ - bounds.minZ) / 2 };
    if (type?.walkableHeight) platforms.push({ bounds, level: item.level || 0, height: type.walkableHeight * (item.scaleY || 1),
      maxStepHeight: type.interaction?.maxStepHeight ?? 0 });
    if (!isUnderlay(item) && !isMounted(item)) {
      const bottom = placedItemElevation(item, room);
      const scaleY = item.scaleY ?? 1;
      const topHeight = type?.category === "furniture" && !item.parentId
        ? type.interaction?.topHeight ?? (type.surfaces?.length === 1 ? type.surfaces[0] : 0) : 0;
      const tabletop = topHeight > 0;
      const top = bottom + (tabletop ? topHeight : type?.height || 1.7) * scaleY;
      const obstacle = { bounds, bottom, top, tabletop };
      obstacles.push(obstacle);
      if (tabletop) tabletops.push({ ...obstacle, level: item.level || 0 });
    }
  }
  const surfaces = [], facilities = [], deckSupports = [...platforms];
  for (let area of facilityBounds(room)) {
    if (!area.walkSurface && room.template === "startrack" && geometryVersion(room) === 17 && area.id === "screen-plinth") {
      area = legacyScreenFacility(area);
    }
    if (["roundFront", "rect", "mound"].includes(area.walkSurface?.shape)) {
      surfaces.push({ ...area.walkSurface, level: area.level ?? 0 });
      if (area.obstacle) facilities.push({ ...boundsForBox(area.obstacle), level: area.level ?? 0 });
      if (area.walkSurface.shape === "rect") {
        const { height, maxStepHeight = 0 } = area.walkSurface;
        deckSupports.push({ bounds: area.walkSurface, level: area.level ?? 0, height, maxStepHeight });
      }
    } else if (area.topHeight) {
      const level = area.level ?? 0;
      const bottom = level ? layout.mezzanine?.height ?? 0 : layout.groundElevation ?? 0;
      const tabletop = { bounds: area, bottom, top: bottom + area.topHeight, tabletop: true, level };
      tabletops.push(tabletop);
      obstacles.push(tabletop);
    } else {
      facilities.push(area);
    }
  }
  const blocksFacility = createFacilityCollisionGrid(facilities);
  const context = { layout, platforms, obstacles, tabletops, blocksFacility, surfaces,
    deckSupports, catalog: CATALOG };
  collisionContexts.set(room, context);
  return context;
}

function floorHeight(position, { layout, platforms, surfaces, tabletops }, feet = position.y ?? 0, bounds = walkerBounds(position)) {
  const ground = layout.groundElevation ?? 0;
  if (layout.stairs && contains(layout.stairs, pointBounds(position))) return ground + stairHeight(layout.stairs, position.z);
  const upper = onUpperFloor(position, layout);
  const base = upper ? layout.mezzanine.height : ground;
  let deckHeight = 0;
  for (const surface of surfaces) {
    if (surface.level !== (upper ? 1 : 0)) continue;
    if (surface.shape === "mound") {
      deckHeight = Math.max(deckHeight, moundHeightAt(position, surface));
      continue;
    }
    if (surface.shape === "rect") {
      if (contains(surface, pointBounds(position))) deckHeight = Math.max(deckHeight, surface.height);
      continue;
    }
    if (position.z < surface.minZ) continue;
    const dx = (position.x - surface.x) / surface.halfWidth;
    const dz = Math.max(0, position.z - surface.arcStartZ) / surface.radiusZ;
    if (dx * dx + dz * dz <= 1) deckHeight = Math.max(deckHeight, surface.height);
  }
  const platformHeight = platforms.reduce((height, platform) => platform.level === (upper ? 1 : 0) &&
    footprintContains(platform.bounds, pointBounds(position)) ? Math.max(height, platform.height) : height, deckHeight);
  const center = pointBounds(position);
  // Keep existing support until the body clears the edge, so falling never starts inside the side collision.
  return tabletops.reduce((height, tabletop) => {
    if (tabletop.level !== (upper ? 1 : 0) || feet < tabletop.top - 1e-6) return height;
    const standing = Math.abs((position.y ?? 0) - tabletop.top) <= 1e-6;
    const onTop = tabletop.bounds.radial ? overlapsTop(center, tabletop.bounds) : footprintContains(tabletop.bounds, center);
    return onTop || (standing && overlapsTop(bounds, tabletop.bounds)) ? Math.max(height, tabletop.top) : height;
  }, base + platformHeight);
}

export function isWalkablePosition(position, room, radius = PLAYER.radius) {
  if (![position.x, position.z, position.y ?? 0, radius].every(Number.isFinite) || radius < 0) return false;
  return walkablePosition(position, collisionContext(room), radius);
}

export function walkFloorHeight(position, room) { return floorHeight(position, collisionContext(room)); }

function walkablePosition(position, context, radius = PLAYER.radius, feet = position.y ?? 0) {
  const { layout, obstacles, blocksFacility } = context;
  const y = position.y ?? 0;
  const bounds = walkerBounds(position, radius);
  const blockedByFurniture = () => obstacles.some(obstacle => {
    const collisionY = obstacle.tabletop ? feet : y;
    return obstacle.bottom < collisionY + PLAYER.height && obstacle.top > collisionY + (obstacle.tabletop ? 1e-6 : 0.05) &&
      overlapsTop(bounds, obstacle.bounds);
  });
  let areas = layout.groundWalkAreas ?? [layout.building, ...(layout.exterior || [layout.terrace || layout.entrance])];
  const elevated = Boolean(layout.mezzanine && (contains(layout.stairs, pointBounds(position)) || y >= layout.mezzanine.height - 0.2));
  if (Math.abs(floorHeight(position, context, y, bounds) - y) > 0.01) return false;
  if (layout.mezzanine) {
    if (elevated) areas = [layout.mezzanine];
    if (elevated || layout.groundWalkAreas) {
      const { stairs } = layout;
      const descendingEnd = stairs.ascendingToward === "maxZ" ? { minZ: stairs.minZ - radius } : { maxZ: stairs.maxZ + radius };
      areas = [...areas, { ...stairs, ...descendingEnd }];
    }
    if (layout.pillars.some((pillar) => overlaps(bounds, boundsForBox(pillar)))) return false;
    if (layout.stairRails.some((rail) => overlaps(bounds, boundsForBox(rail)))) return false;
    if (y >= layout.mezzanine.height - 0.2 &&
      layout.railings.some((rail) => overlaps(bounds, boundsForBox(rail)))) return false;
  }
  for (const x of [bounds.minX, bounds.maxX]) {
    for (const z of [bounds.minZ, bounds.maxZ]) {
      if (!areas.some((area) => contains(area, { minX: x, maxX: x, minZ: z, maxZ: z }))) return false;
    }
  }
  if (!elevated && layout.terrace?.fixtures.some((fixture) => overlaps(bounds, boundsForBox(fixture)))) return false;
  if (layout.walls.some((wall) => overlaps(bounds, boundsForBox(wall)))) return false;
  if (!elevated && layout.groundObstacles?.some(area => overlaps(bounds, area))) return false;
  if (blocksFacility(bounds, area => ((area.level ?? 0) === 1 ? y >= (layout.mezzanine?.height ?? Infinity) - 0.2 : !elevated || y - (layout.groundElevation ?? 0) < 2.5) && overlaps(bounds, area))) return false;
  // A step down moves the floor immediately, while the avatar's feet are still above it.
  if (layout.handrails && touchesHandrail(layout, { ...position, y }, radius, PLAYER.height + Math.max(0, feet - y))) return false;
  return !blockedByFurniture();
}

export function moveWalker(position, delta, room, path, airborneY) {
  if (![position.x, position.z, position.y ?? 0, delta.x, delta.z].every(Number.isFinite)) return { ...position };
  const context = collisionContext(room);
  const next = { ...position };
  next.y ??= 0;
  if (path && path.length === 0) path.push({ ...next });
  const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.z) / 0.15));
  const dx = delta.x / steps;
  const dz = delta.z / steps;
  function tryStep(x, z) {
    const candidate = { ...next, x, z };
    const feet = Math.max(next.y, airborneY ?? next.y);
    candidate.y = floorHeight(candidate, context, feet);
    const rise = candidate.y - next.y;
    if (Math.abs(rise) > WALK_STEP_HEIGHT) {
      if (rise > 0 && !(airborneY >= candidate.y)) return;
      const higher = rise > 0 ? candidate : next;
      const bounds = walkerBounds(higher);
      const onTabletop = context.tabletops.some(tabletop => Math.abs(tabletop.top - higher.y) <= 1e-6 &&
        overlapsTop(bounds, tabletop.bounds));
      if (!onTabletop) {
        const { layout, deckSupports } = context;
        const upper = onUpperFloor(higher, layout);
        if (rise < 0 && upper !== onUpperFloor(candidate, layout)) return;
        const base = upper ? layout.mezzanine.height : layout.groundElevation ?? 0;
        // An open deck edge permits a drop onto the same floor. Climbing still needs an allowed jump.
        if (!deckSupports.some(deck => deck.level === Number(upper) &&
          (rise < 0 || deck.maxStepHeight + 1e-6 >= rise) &&
          Math.abs(base + deck.height - higher.y) <= 1e-6 &&
          footprintContains(deck.bounds, pointBounds(higher)))) return;
      }
    }
    if (walkablePosition(candidate, context, PLAYER.radius, Math.max(candidate.y, feet))) Object.assign(next, candidate);
  }
  for (let index = 0; index < steps; index += 1) {
    const before = { ...next };
    tryStep(next.x + dx, next.z);
    tryStep(next.x, next.z + dz);
    if (path && (next.x !== before.x || next.z !== before.z)) path.push({ ...next });
  }
  return next;
}
