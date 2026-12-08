import { capabilitiesFor, furnitureType } from "../../features/group-space/furnitureCatalog.js";
import { curveProfile, curveCenterAt } from "../../features/group-space/curveProfile";
import { assetScale, localToWorld } from "./assetCustomization.js";
import { getRoomLayout } from "./roomLayout.js";
import { placedItemElevation } from "./roomState.js";
import seatModelAnchors from "./seatModelAnchors.json";

function curvedHeight(z, y, radiusY, centerZ, radiusZ) {
  return y + radiusY * Math.sqrt(Math.max(0, 1 - ((z - centerZ) / radiusZ) ** 2));
}

function seatHeight(kind, seat, hipBack) {
  if (kind === "beanbag") return Math.max(
    curvedHeight(hipBack, 0.33, 0.32, 0, 0.6),
    curvedHeight(hipBack, 0.56, 0.07, 0.1, 0.32)
  );
  if (kind === "roundChair") return Math.max(
    curvedHeight(hipBack, 0.3, 0.22, 0, 0.64),
    curvedHeight(hipBack, 0.49, 0.13, 0.06, 0.48)
  );
  return seat.y;
}

const benchKinds = new Set(["startrackBench", "startrackCurvedBench", "startrackLandingBench", "startrackWingBench",
  "startrackPlank", "startrackLandingPlank", "startrackWingPlank", "startrackLeftStairLanding", "startrackRightStairLanding"]);

export const isGrandstandBench = item => benchKinds.has(item.kind);

export function grandstandSeatCount(items) {
  return items.reduce((count, item) => count + (isGrandstandBench(item) ? usableSeatCount(item.kind) : 0), 0);
}

export function usableSeatCount(kind) {
  const { seatCount, seatPositions } = capabilitiesFor(kind);
  if (!seatCount) return 0;
  const anchors = kind === "startrackFloorSeat" || furnitureType(kind)?.walkableHeight
    ? seatPositions : seatModelAnchors[kind]?.seats;
  return Math.min(seatCount, anchors?.length ?? 0);
}

export function floorSeatAnchor(item, room) {
  return item.kind === "startrackFloorSeat" ? getRoomLayout(room).seatAnchors?.[item.id] : undefined;
}

export function seatedAvatarPlacement(item, slot, room) {
  if (!item || !Number.isInteger(slot) || slot < 0 || slot >= usableSeatCount(item.kind)) return null;
  if (item.kind === "startrackFloorSeat") {
    const anchor = floorSeatAnchor(item, room);
    if (!anchor) return null;
    const { surfaceY, yaw } = anchor;
    return {
      position: { x: item.x, y: surfaceY - 0.335, z: item.z }, surfaceY, scale: 1,
      slot, localX: 0, localZ: 0, yaw, viewYaw: yaw
    };
  }
  const model = seatModelAnchors[item.kind];
  const seat = model?.seats?.[slot];
  const type = furnitureType(item.kind);
  const plank = Boolean(type.walkableHeight);
  const seatFit = plank ? { maxScale: 1, pitch: 0, lookAt: "screen-plinth" } : model.seatFit;
  const [localX, localZ] = type.interaction.seatPositions?.[slot] ?? [seat.x, seat.z];
  const { x, y, z } = assetScale(item);
  // On a plank, vertical scaling adjusts the support legs while the seat stays full size.
  const scale = Math.min(1, x, plank ? 1 : y, z) * seatFit.maxScale;
  const profile = type.curveRise && curveProfile(type.width, type.depth, type.curveRise, type.curveCenterX);
  const front = profile ? curveCenterAt(profile, localX) + profile.halfStrip : seatFit.front;
  const forward = plank || seatFit.radial ? localZ * z : Math.max(localZ * z, front * z - 0.4 * scale);
  const hipBack = (forward - 0.14 * scale) / z;
  const height = plank ? type.walkableHeight : seatHeight(item.kind, seat, hipBack);
  const surfaceY = placedItemElevation(item, room) + height * y;
  const avatarOffsetY = plank ? -0.34 : seat.avatarOffsetY;
  const position = { ...localToWorld(item, localX, forward / z),
    y: surfaceY + avatarOffsetY * scale + 0.005 };
  const slope = profile ? 2 * profile.coefficient * (localX - profile.mid) * z / x : 0;
  const yaw = (plank ? Math.PI + Math.atan(slope) : seat.yaw) - item.rotation * Math.PI / 2;
  const focalPoint = seatFit.lookAt && getRoomLayout(room).facilityWalk?.find(area => area.id === seatFit.lookAt);
  const viewYaw = focalPoint ? Math.atan2((focalPoint.minX + focalPoint.maxX) / 2 - position.x,
    position.z - (focalPoint.minZ + focalPoint.maxZ) / 2) : yaw;
  return {
    position, surfaceY, scale, slot, localX, localZ, radial: seatFit.radial, pitch: seatFit.pitch, yaw, viewYaw
  };
}

export function fitSeatedAvatar(room, seat) {
  const furniture = room?.items.find((asset) => asset.id === seat.assetId);
  return seatedAvatarPlacement(furniture, seat.slot, room);
}
