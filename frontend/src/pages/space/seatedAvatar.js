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

export function usableSeatCount(kind) {
  return Math.min(capabilitiesFor(kind).seatCount ?? 0, seatModelAnchors[kind]?.seats?.length ?? 0);
}

export function seatedAvatarPlacement(item, slot, room) {
  if (!item || slot >= usableSeatCount(item.kind)) return null;
  const model = seatModelAnchors[item.kind];
  const seat = model?.seats?.[slot];
  if (!seat) return null;
  const { seatFit } = model;
  const { x, y, z } = assetScale(item);
  const scale = Math.min(1, x, y, z) * seatFit.maxScale;
  const [localX, localZ] = capabilitiesFor(item.kind).seatPositions?.[slot] ?? [seat.x, seat.z];
  const type = furnitureType(item.kind);
  const profile = type.curveRise && curveProfile(type.width, type.depth, type.curveRise, type.curveCenterX);
  const front = profile ? curveCenterAt(profile, localX) + profile.halfStrip : seatFit.front;
  const forward = seatFit.radial ? localZ * z : Math.max(localZ * z, front * z - 0.4 * scale);
  const hipBack = (forward - 0.14 * scale) / z;
  const height = seatHeight(item.kind, seat, hipBack);
  const position = { ...localToWorld(item, localX, forward / z),
    y: placedItemElevation(item, room) + height * y + seat.avatarOffsetY * scale + 0.005 };
  const yaw = seat.yaw - item.rotation * Math.PI / 2;
  const focalPoint = seatFit.lookAt && getRoomLayout(room).facilityWalk?.find(area => area.id === seatFit.lookAt);
  const viewYaw = focalPoint ? Math.atan2((focalPoint.minX + focalPoint.maxX) / 2 - position.x,
    position.z - (focalPoint.minZ + focalPoint.maxZ) / 2) : yaw;
  return {
    position, scale, slot, localX, localZ, radial: seatFit.radial, pitch: seatFit.pitch, yaw, viewYaw
  };
}

export function fitSeatedAvatar(room, seat) {
  const furniture = room?.items.find((asset) => asset.id === seat.assetId);
  return seatedAvatarPlacement(furniture, seat.slot, room);
}
