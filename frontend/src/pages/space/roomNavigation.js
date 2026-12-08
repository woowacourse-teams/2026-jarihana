import { PLAYER, boundsForBox, contains, facilityBounds, geometryVersion, getRoomLayout, overlaps } from "./roomLayout";
import { CATALOG, assetType, footprint, isMounted, isUnderlay, placedItemElevation } from "./roomState";

import { legacyScreenFacility } from "./startrackScreenPlinth";
import { touchesHandrail } from "./roomHandrails";
import { furnitureFootprint, footprintContains, footprintsOverlap } from "./curvedFootprint";

const pointBounds = ({ x, z }) => ({ minX: x, maxX: x, minZ: z, maxZ: z });
const stairHeight = (stairs, z) => (stairs.maxZ - z) / (stairs.maxZ - stairs.minZ) * stairs.height;
const collisionContexts = new WeakMap();
export const WALK_STEP_HEIGHT = 0.4;

function collisionContext(room) {
  // Room edits replace the room snapshot, so all steps in one snapshot can reuse its geometry.
  const cached = collisionContexts.get(room);
  if (cached?.catalog === CATALOG) return cached;

  const platforms = [], obstacles = [];
  for (const item of room.items) {
    const type = assetType(item);
    const bounds = furnitureFootprint(item, footprint(item));
    if (type?.walkableHeight) platforms.push({ bounds, level: item.level || 0, height: type.walkableHeight * (item.scaleY || 1),
      maxStepHeight: type.interaction?.maxStepHeight ?? 0 });
    if (!isUnderlay(item) && !isMounted(item)) {
      const bottom = placedItemElevation(item, room);
      obstacles.push({ bounds, bottom, top: bottom + (type?.height || 1.7) * (item.scaleY || 1) });
    }
  }
  const surfaces = [], facilities = [];
  for (let area of facilityBounds(room)) {
    if (!area.walkSurface && room.template === "startrack" && geometryVersion(room) === 17 && area.id === "screen-plinth") {
      area = legacyScreenFacility(area);
    }
    if (area.walkSurface?.shape === "roundFront" || area.walkSurface?.shape === "rect") {
      surfaces.push(area.walkSurface);
      if (area.obstacle) facilities.push(boundsForBox(area.obstacle));
    } else {
      facilities.push(area);
    }
  }
  const context = { layout: getRoomLayout(room), platforms, obstacles, facilities, surfaces, catalog: CATALOG };
  collisionContexts.set(room, context);
  return context;
}

function floorHeight(position, { layout, platforms, surfaces }) {
  if (layout.atrium) {
    const { stairs, elevation } = layout.atrium;
    if (contains(stairs, pointBounds(position))) {
      return elevation * (stairs.maxZ - position.z) / (stairs.maxZ - stairs.minZ);
    }
    if (position.y < 0 && contains(layout.atrium, pointBounds(position))) return elevation;
  }
  if (layout.stairs && contains(layout.stairs, pointBounds(position))) return stairHeight(layout.stairs, position.z);
  const upper = layout.mezzanine && (position.y || 0) >= layout.mezzanine.height - 0.2 &&
    contains(layout.mezzanine, pointBounds(position));
  const base = upper ? layout.mezzanine.height : 0;
  let deckHeight = 0;
  if (!upper) {
    for (const surface of surfaces) {
      if (surface.shape === "rect") {
        if (contains(surface, pointBounds(position))) deckHeight = Math.max(deckHeight, surface.height);
        continue;
      }
      if (position.z < surface.minZ) continue;
      const dx = (position.x - surface.x) / surface.halfWidth;
      const dz = Math.max(0, position.z - surface.arcStartZ) / surface.radiusZ;
      if (dx * dx + dz * dz <= 1) deckHeight = Math.max(deckHeight, surface.height);
    }
  }
  const platformHeight = platforms.reduce((height, platform) => platform.level === (upper ? 1 : 0) &&
    footprintContains(platform.bounds, pointBounds(position)) ? Math.max(height, platform.height) : height, deckHeight);
  return base + platformHeight;
}

export function isWalkablePosition(position, room, radius = PLAYER.radius) {
  if (![position.x, position.z, position.y ?? 0, radius].every(Number.isFinite) || radius < 0) return false;
  return walkablePosition(position, collisionContext(room), radius);
}

export function walkFloorHeight(position, room) { return floorHeight(position, collisionContext(room)); }

function walkablePosition(position, context, radius = PLAYER.radius) {
  const { layout, obstacles, facilities } = context;
  const y = position.y ?? 0;
  const bounds = boundsForBox({ ...position, width: radius * 2, depth: radius * 2 });
  const blockedByFurniture = () => obstacles.some(obstacle =>
    obstacle.bottom < y + PLAYER.height && obstacle.top > y + 0.05 && footprintsOverlap(bounds, obstacle.bounds));
  let areas = [layout.building, ...(layout.exterior || [layout.terrace || layout.entrance])];
  const elevated = Boolean(layout.mezzanine && (contains(layout.stairs, pointBounds(position)) || y >= layout.mezzanine.height - 0.2));
  if (Math.abs(floorHeight(position, context) - y) > 0.01) return false;
  if (layout.atrium) {
    const { stairs, lowerObstacles } = layout.atrium;
    const stairLane = bounds.minX >= stairs.minX && bounds.maxX <= stairs.maxX;
    if (contains(stairs, pointBounds(position))) return stairLane && !blockedByFurniture();
    if (y < 0) {
      return contains(layout.atrium, bounds) && (stairLane || !overlaps(bounds, stairs)) &&
        !(lowerObstacles ?? []).some(area => overlaps(bounds, area)) &&
        !blockedByFurniture();
    }
    if (overlaps(bounds, layout.atrium) && !(stairLane && position.z >= stairs.maxZ)) return false;
  }
  if (layout.mezzanine) {
    if (elevated) areas = [layout.mezzanine, { ...layout.stairs, maxZ: layout.stairs.maxZ + radius }];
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
  if ((!elevated || y < 2.5) && facilities.some((area) => overlaps(bounds, area))) return false;
  if (layout.handrails && touchesHandrail(layout, { ...position, y }, radius, PLAYER.height)) return false;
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
    candidate.y = floorHeight(candidate, context);
    const rise = candidate.y - next.y;
    if (Math.abs(rise) > WALK_STEP_HEIGHT) {
      if (rise > 0 && !(airborneY >= candidate.y)) return;
      if (rise < 0 && airborneY - candidate.y > 1.2) return;
      const higher = rise > 0 ? candidate : next;
      if (!context.platforms.some(p => p.maxStepHeight + 1e-6 >= Math.abs(rise) &&
        Math.abs(p.height + (p.level ? context.layout.mezzanine?.height ?? 0 : 0) - higher.y) <= 1e-6 &&
        footprintContains(p.bounds, pointBounds(higher)))) return;
    }
    if (walkablePosition(candidate, context)) Object.assign(next, candidate);
  }
  for (let index = 0; index < steps; index += 1) {
    const before = { ...next };
    tryStep(next.x + dx, next.z);
    tryStep(next.x, next.z + dz);
    if (path && (next.x !== before.x || next.z !== before.z)) path.push({ ...next });
  }
  return next;
}
