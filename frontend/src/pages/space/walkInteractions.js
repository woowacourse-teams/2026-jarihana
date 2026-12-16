import { Box3, Ray, Vector3 } from "three";
import { featureForRoomItem, ROOM_LIGHT_SWITCH_ID, ROOM_LIGHT_TOGGLE_ACTION } from "./clubhouseInteractions";
import { boundsForBox, getRoomLayout, itemElevation, PLAYER } from "./roomLayout";
import { isWalkablePosition, moveWalker } from "./roomNavigation";
import { furnitureFootprint, curvedSections } from "./curvedFootprint";
import { footprint } from "./roomState";
import { capabilitiesFor, portableDefinition } from "../../features/group-space/furnitureCatalog.js";
import { curveCenterAt, curveProfile } from "../../features/group-space/curveProfile.js";
import { assetScale, localToWorld } from "./assetCustomization.js";
import { floorSeatAnchor, seatedAvatarPlacement, usableSeatCount } from "./seatedAvatar.js";

const SEAT_REACH = 2.2;
// The Startrack grandstand rises 0.84 per row. Allow sitting from the row below.
const WALK_SURFACE_SEAT_REACH_BELOW = 0.85;
const INTERACTION_REACH = 1.7;
const FEATURE_LABELS = { dashboard: "공지 읽기", activities: "활동 기록 보기", info: "모임 정보 보기", music: "음악 열기" };
export const WATER = { id: "water", label: "물 주기", action: "space_plant_water", command: { action: "WATER" } };
export const CAPTURE = { id: "capture", label: "사진 찍기", action: "space_camera_capture", command: { action: "CAPTURE" } };
const FLOWER_CHOICES = [
  { id: "flowerPink", label: "분홍색", color: "#f58aaa" },
  { id: "flowerYellow", label: "노란색", color: "#ffd872" },
  { id: "flowerPurple", label: "보라색", color: "#b495f0" }
].map((choice) => ({ ...choice, action: "space_flower_color_change" }));
const DRINKS = [
  { id: "coffee", label: "아메리카노", action: "space_pick_coffee" },
  { id: "latte", label: "라테", action: "space_pick_latte" }
];
const SNACK_CHOICES = [
  { id: "tea", label: "차", action: "space_pick_tea" },
  { id: "cookie", label: "쿠키", action: "space_pick_cookie" }
];
export const SEATED_CHOICES = [
  { id: "cup", label: "컵 들기", action: "space_seat_hold_cup" },
  { id: "book", label: "책 읽기", action: "space_seat_read" },
  { id: "empty", label: "편히 앉기", action: "space_seat_relax" }
];
export const GARDEN_CHOICES = [WATER, ...FLOWER_CHOICES];

export function itemInteraction(item, elevation, occupied, room, canShareScreen = false) {
  const definition = capabilitiesFor(item.kind);
  const anchor = floorSeatAnchor(item, room);
  if (item.kind === "startrackFloorSeat" && !anchor) return null;
  const seatCount = usableSeatCount(item.kind);
  const feature = featureForRoomItem(item);
  const projector = canShareScreen && definition.capabilities.includes("screenShare");
  const plant = definition.capabilities.includes("careable");
  const camera = definition.capabilities.includes("camera");
  const plantChoices = plant ? (item.kind === "plant" ? GARDEN_CHOICES : [WATER]) : null;
  let primaryChoice;
  if (!feature && definition.capabilities.length === 1) {
    if (plantChoices?.length === 1) primaryChoice = WATER;
    if (camera) primaryChoice = CAPTURE;
  }
  const drinks = DRINKS.filter(({ id }) => definition.producer?.kinds.includes(id) && portableDefinition(id));
  const snacks = SNACK_CHOICES.filter(({ id }) => definition.storage?.kinds.includes(id) && portableDefinition(id));
  const carry = drinks.length > 0 || snacks.length > 0;
  if (occupied && seatCount && !feature && definition.capabilities.every((capability) => capability === "seatable")) return null;
  if (!seatCount && !feature && definition.capabilities.every((capability) => capability === "seatable")) return null;
  const size = footprint(item, room.version);
  const { width, depth, height, name } = size;
  const turned = item.rotation % 2 === 1;
  const curve = size.curveRise && curveProfile(turned ? depth : width, turned ? width : depth,
    size.curveRise * (item.scaleZ ?? 1), (size.curveCenterX ?? 0) * (item.scaleX ?? 1));
  const scaleY = item.scaleY ?? 1;
  const platformHeight = (size.walkableHeight ?? 0) * scaleY;
  const seatAnchors = definition.seatPositions?.slice(0, seatCount).map(([x, z], slot) => ({
    ...localToWorld(item, x, z), y: seatedAvatarPlacement(item, slot, room).surfaceY, slot
  }));
  // Ordinary chairs and sofas use the model's seat positions, not numbered floor anchors.
  const modelSeats = seatCount && !seatAnchors ? Array.from({ length: seatCount }, (_, slot) => {
    const { position, surfaceY } = seatedAvatarPlacement(item, slot, room);
    return { x: position.x, y: surfaceY, z: position.z, slot };
  }) : null;
  return {
    ...(modelSeats && { modelSeats }),
    ...(seatAnchors?.length && { seatAnchors }),
    ...(platformHeight && { platformHeight }),
    ...(anchor && anchor.floor === anchor.surfaceY && { seatOnWalkSurface: true }),
    id: item.id, item, name, x: item.x, z: item.z, width, depth,
    floor: anchor?.floor ?? (seatCount ? elevation + platformHeight : itemElevation(item, room)),
    ...(curve && { hitAreas: curvedSections(furnitureFootprint(item, size)), curve }),
    minY: anchor ? anchor.surfaceY - 0.22 : platformHeight ? elevation + platformHeight - 0.105 : elevation,
    maxY: seatAnchors?.length ? Math.max(...seatAnchors.map(anchor => anchor.y)) : elevation + height * scaleY,
    label: seatCount ? "앉기" : primaryChoice?.label ??
      (feature ? FEATURE_LABELS[feature] : plant ? "화분 돌보기" : drinks.length ? "커피 내리기" : snacks.length ? "간식 고르기" : "사용하기"),
    action: seatCount ? "space_seat_sit" : primaryChoice?.action,
    sharedOnly: !seatCount && !feature && !plant && !carry && !primaryChoice,
    feature, seatCount, carry, projector, primaryChoice,
    choices: primaryChoice ? [] : plantChoices ?? [...drinks, ...snacks]
  };
}

export function lightInteraction(position) {
  return {
    id: ROOM_LIGHT_SWITCH_ID, ...position, floor: 0, width: 0.23, depth: 0.09,
    minY: position.y - 0.195, maxY: position.y + 0.195,
    label: "전체 조명 전환", action: ROOM_LIGHT_TOGGLE_ACTION, feature: "light"
  };
}

const wallBounds = new WeakMap();
const targetBounds = new Box3();
const hit = new Vector3();
const aimPoint = new Vector3();

function withinInteractionHeight(target, y) {
  const heightDifference = target.floor - y;
  if (Math.abs(heightDifference) <= (target.seatCount ? 0.4 : 1.2)) return true;
  if (target.seatOnWalkSurface && heightDifference > 0 && heightDifference <= WALK_SURFACE_SEAT_REACH_BELOW) return true;
  return target.platformHeight > 0 && target.platformHeight <= 0.5 &&
    Math.abs(target.floor - target.platformHeight - y) <= 0.01;
}

export function wallBlocks(room, sight, distanceSquared) {
  // Use the room plan for occlusion so walking never has to raycast the furnished scene.
  if (!wallBounds.has(room)) {
    wallBounds.set(room, getRoomLayout(room).walls.map((wall) => {
      const { minX, maxX, minZ, maxZ } = boundsForBox(wall);
      return new Box3(new Vector3(minX, 0, minZ), new Vector3(maxX, wall.height ?? Infinity, maxZ));
    }));
  }
  return wallBounds.get(room).some(wall => sight.intersectBox(wall, hit) && sight.origin.distanceToSquared(hit) < distanceSquared);
}

function seatTarget(target, aimedSeat) {
  return { ...target, aimedSeat, label: `${aimedSeat.slot + 1}번 자리에 앉기` };
}

const seatSight = new Ray();
const seatPoint = new Vector3();

function inFurnitureReach(target, position) {
  const dx = Math.max(0, Math.abs(target.x - position.x) - target.width / 2);
  const dz = Math.max(0, Math.abs(target.z - position.z) - target.depth / 2);
  return Math.hypot(dx, dz) <= INTERACTION_REACH;
}

// Ordinary furniture is reached by its footprint. Grandstand seats have individual reach limits.
export function nearbySeats(targets, position, room, shared = false) {
  const seats = [];
  seatSight.origin.set(position.x, (position.y ?? 0) + PLAYER.eyeHeight, position.z);
  for (const target of targets) {
    const anchors = target.seatAnchors ?? target.modelSeats;
    if (!anchors || !withinInteractionHeight(target, position.y ?? 0)) continue;
    if (target.modelSeats && !inFurnitureReach(target, position)) continue;
    for (const anchor of anchors) {
      if (target.occupiedSlots?.has(anchor.slot)) continue;
      if (target.seatAnchors && Math.hypot(anchor.x - position.x, anchor.z - position.z) > SEAT_REACH) continue;
      seatPoint.set(anchor.x, anchor.y, anchor.z);
      seatSight.direction.subVectors(seatPoint, seatSight.origin).normalize();
      if (wallBlocks(room, seatSight, seatSight.origin.distanceToSquared(seatPoint))) continue;
      const choice = target.seatAnchors ? seatTarget(target, anchor) : { ...target, aimedSeat: anchor };
      if ((shared && target.modelSeats) || nearestSeat(choice, position, room)) seats.push(choice);
    }
  }
  const distance = ({ aimedSeat }) => (aimedSeat.x - position.x) ** 2 + (aimedSeat.z - position.z) ** 2;
  return seats.sort((a, b) => distance(a) - distance(b));
}

export function aimedInteraction(targets, position, sight, room) {
  let nearest = null, nearestDistance = Infinity;
  for (const target of targets) {
    if (!withinInteractionHeight(target, position.y ?? 0)) continue;
    if (!inFurnitureReach(target, position)) continue;
    for (const { minX, maxX, minZ, maxZ } of target.hitAreas ?? [boundsForBox(target)]) {
      targetBounds.min.set(minX, target.minY, minZ);
      targetBounds.max.set(maxX, target.maxY, maxZ);
      if (!sight.intersectBox(targetBounds, hit)) continue;
      const hitDistance = targetBounds.containsPoint(sight.origin) ? 0 : sight.origin.distanceToSquared(hit);
      if (hitDistance < nearestDistance) {
        nearest = target;
        nearestDistance = hitDistance;
        aimPoint.copy(hit);
      }
    }
  }
  if (!nearest) return null;

  if (wallBlocks(room, sight, nearestDistance)) return null;
  if (!nearest.seatAnchors) return nearest;
  const distanceToAim = seat => (seat.x - aimPoint.x) ** 2 + (seat.z - aimPoint.z) ** 2;
  const byAim = nearest.seatAnchors.slice().sort((a, b) => distanceToAim(a) - distanceToAim(b));
  const withinReach = anchor => Math.hypot(anchor.x - position.x, anchor.z - position.z) <= SEAT_REACH;
  if (!withinReach(byAim[0])) return null;
  const aimedSeat = byAim.find(anchor => withinReach(anchor) && !nearest.occupiedSlots?.has(anchor.slot));
  return aimedSeat ? seatTarget(nearest, aimedSeat) : null;
}

const proximitySight = new Ray();
const proximityPoint = new Vector3();

export function nearbyInteraction(targets, position, direction, room) {
  const floor = position.y ?? 0;
  proximitySight.origin.set(position.x, floor + PLAYER.eyeHeight, position.z);
  const horizontal = Math.hypot(direction.x, direction.z);
  let nearest = null;
  let nearestDistance = INTERACTION_REACH;
  for (const target of targets) {
    if (target.seatAnchors || !withinInteractionHeight(target, floor)) continue;
    for (const { minX, maxX, minZ, maxZ } of target.hitAreas ?? [boundsForBox(target)]) {
      const x = Math.max(minX, Math.min(maxX, position.x));
      const z = Math.max(minZ, Math.min(maxZ, position.z));
      const dx = x - position.x, dz = z - position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > nearestDistance || dx * direction.x + dz * direction.z < 0.5 * horizontal * distance) continue;
      proximityPoint.set(x, Math.max(target.minY, Math.min(target.maxY, proximitySight.origin.y)), z);
      proximitySight.direction.subVectors(proximityPoint, proximitySight.origin).normalize();
      if (wallBlocks(room, proximitySight, proximitySight.origin.distanceToSquared(proximityPoint))) continue;
      nearest = target;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function nearestSeat(target, position, room, occupiedSlots = new Set()) {
  const { item, floor, seatCount } = target;
  const { x: sx, z: sz } = assetScale(item);
  const depth = (item.rotation % 2 ? target.width : target.depth) / 2;
  const width = (item.rotation % 2 ? target.depth : target.width) / 2;
  const point = (x, z) => ({ ...localToWorld(item, x / sx, z / sz), y: floor });
  const distance = (point) => Math.hypot(point.x - position.x, point.z - position.z);
  const clearance = PLAYER.radius + 0.08;
  const slotPositions = capabilitiesFor(item.kind).seatPositions;
  if (!withinInteractionHeight(target, position.y ?? 0)) return null;
  const slots = target.aimedSeat ? [target.aimedSeat.slot] : Array.from({ length: seatCount }, (_, slot) => slot);
  const seats = slots.map(slot => occupiedSlots.has(slot) ? null : seatedAvatarPlacement(item, slot, room))
    .filter(Boolean).sort((a, b) => distance(a.position) - distance(b.position));
  for (const { localX, localZ, slot, viewYaw, pitch, radial } of seats) {
    const x = localX * sx, z = localZ * sz;
    const anchor = slotPositions && point(x, z);
    const inReach = candidate => !anchor || Math.hypot(candidate.x - anchor.x, candidate.z - anchor.z) <= SEAT_REACH;
    if (!inReach(position)) continue;
    let candidates;
    if (target.platformHeight || item.kind === "startrackFloorSeat") {
      candidates = [position];
    } else if (radial) {
      // Walk up to the outside edge in front of this seat, along its radius from the tree.
      const factor = Math.min((width + clearance) / Math.abs(x), (depth + clearance) / Math.abs(z));
      candidates = [point(x * factor, z * factor)];
    } else if (target.curve) {
      // Clear the curved lip across the avatar's full width at this seat.
      const { mid, halfStrip } = target.curve;
      const left = Math.max(-width, x - PLAYER.radius), right = Math.min(width, x + PLAYER.radius);
      const heights = [left, right, Math.max(left, Math.min(mid, right))].map(u => curveCenterAt(target.curve, u));
      candidates = [point(x, Math.max(...heights) + halfStrip + clearance),
        point(x, Math.min(...heights) - halfStrip - clearance)];
    } else {
      candidates = [point(x, depth + clearance), point(-width - clearance, 0),
        point(width + clearance, 0), point(x, -depth - clearance)];
    }
    const approach = candidates.filter(candidate => inReach(candidate) && isWalkablePosition(candidate, room))
      .sort((a, b) => distance(a) - distance(b))
      .find((candidate) => {
        const delta = { x: candidate.x - position.x, z: candidate.z - position.z };
        if (Math.hypot(delta.x, delta.z) > SEAT_REACH) return false;
        const reached = moveWalker(position, delta, room);
        return Math.hypot(reached.x - candidate.x, reached.z - candidate.z) < 0.04;
      });
    if (approach) return { approach, assetId: item.id, slot, viewYaw, pitch };
  }
  return null;
}
