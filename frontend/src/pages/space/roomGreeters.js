import * as THREE from "three";
import { createWalkingCharacters } from "../../../public/sparring-arena/src/walking-characters.js";
import { drawClubhouseAvatar } from "./clubhouseAvatar";
import { getDioramaBounds } from "./islandLayout";
import { getRoomLayout, roomSpawn } from "./roomLayout";
import { createMascot } from "./roomModels";
import { isGrandstandBench, seatedAvatarPlacement, usableSeatCount } from "./seatedAvatar";
import { isWalkablePosition } from "./roomNavigation";

const GREETING_COLORS = ["#5369dc", "#c87689", "#368e77", "#ce8c36", "#8e64b6", "#458cae"];
const PATH_HALF_WIDTH = 1.325;
const CHARACTER_RADIUS = 0.66;

function defaultOutfit(memberId) {
  return GREETING_COLORS[memberId % GREETING_COLORS.length];
}

export function placeYardGreeters(room, memberIds) {
  if (!memberIds.length) return [];
  const { building, island, entrance } = getRoomLayout(room);
  const spawn = roomSpawn(room);
  const yard = island?.entrance ?? entrance;
  const display = getDioramaBounds(building);
  let positions = [];
  for (let scale = 1; scale >= 0.24; scale *= 0.75) {
    const radius = CHARACTER_RADIUS * scale;
    const spacing = 1.65 * scale;
    const visible = [];
    const overflow = [];
    for (let z = yard.minZ + 2.38; z <= yard.maxZ - radius; z += spacing) {
      const firstOffset = PATH_HALF_WIDTH + radius + 0.12;
      for (let offset = firstOffset; offset <= yard.maxX - yard.minX; offset += spacing) {
        for (const side of [1, -1]) {
          const x = spawn.x + side * offset;
          if (x < yard.minX + radius || x > yard.maxX - radius || !isWalkablePosition({ x, y: spawn.y ?? 0, z }, room, radius)) continue;
          const inDiorama = x >= display.minX + radius && x <= display.maxX - radius && z <= display.maxZ - radius;
          (inDiorama ? visible : overflow).push({ x, y: spawn.y ?? 0, z, scale, inDiorama });
        }
      }
    }
    positions = [...visible, ...overflow];
    if (positions.length >= memberIds.length) break;
  }
  return positions.slice(0, memberIds.length).map((position, index) => ({ ...position, memberId: memberIds[index] }));
}

function placeGrandstandMembers(room, memberIds) {
  const seats = room.items.filter(isGrandstandBench).flatMap(item =>
    Array.from({ length: usableSeatCount(item.kind) }, (_, slot) => seatedAvatarPlacement(item, slot, room)));
  // Fill the center of the three rows first so even a small roster is in frame.
  seats.sort((a, b) => Math.abs(a.position.x) - Math.abs(b.position.x) || a.surfaceY - b.surfaceY);
  return seats.slice(0, memberIds.length).map((fit, index) => ({
    ...fit.position, rotation: Math.PI - fit.yaw, scale: fit.scale, memberId: memberIds[index], inDiorama: true
  }));
}

export function createRoomGreeters(room, members, seated = false, prepareMaterial) {
  const appearances = new Map(members.map(({ memberId, avatarAppearance }) => [memberId, avatarAppearance]));
  const memberIds = [...appearances.keys()];
  const avatarBatches = [];
  const layer = new THREE.Group();
  layer.name = "yard-greeters";
  const positions = seated ? placeGrandstandMembers(room, memberIds) : placeYardGreeters(room, memberIds);
  layer.userData.disposeAvatars = () => avatarBatches.forEach((batch) => batch.dispose());
  let mascot;

  for (const inDiorama of [true, false]) {
    const group = new THREE.Group();
    group.name = inDiorama ? "diorama-greeters" : "yard-greeters-overflow";
    layer.add(group);
    const placedMembers = positions.filter((entry) => entry.inDiorama === inDiorama);
    group.userData.memberIds = placedMembers.map(({ memberId }) => memberId);
    const customized = placedMembers.filter(({ memberId }) => appearances.get(memberId));
    if (customized.length) {
      const avatars = createWalkingCharacters(group, customized.length, { lightweight: true, fixedPose: true, prepareMaterial });
      avatarBatches.push(avatars);
      const position = new THREE.Vector3();
      customized.forEach(({ memberId, x, y = 0, z, scale, rotation = 0 }, index) => {
        drawClubhouseAvatar(avatars, index, appearances.get(memberId), position.set(x, y, z), scale, rotation, {
          seated, stride: 0, greeting: !seated, time: 0
        });
      });
    }

    const entries = placedMembers.filter(({ memberId }) => !appearances.get(memberId));
    if (!entries.length) continue;

    if (!mascot) {
      mascot = createMascot({ color: "#ffffff", pose: seated ? "seated" : "greeting" });
      mascot.updateMatrixWorld(true);
    }
    const transform = new THREE.Object3D();
    const matrices = entries.map(({ x, y = 0, z, scale, rotation = 0 }) => {
      transform.position.set(x, y, z);
      transform.rotation.y = rotation;
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      return transform.matrix.clone();
    });
    const outfits = entries.map(({ memberId }) => new THREE.Color(defaultOutfit(memberId)));
    const instance = new THREE.Matrix4();
    mascot.traverse((part) => {
      if (!part.isMesh) return;
      const batch = new THREE.InstancedMesh(part.geometry, part.material, entries.length);
      batch.name = part.name;
      batch.castShadow = part.castShadow;
      batch.receiveShadow = part.receiveShadow;
      const outfit = part.material.color.getHex() === 0xffffff;
      matrices.forEach((matrix, index) => {
        batch.setMatrixAt(index, instance.multiplyMatrices(matrix, part.matrixWorld));
        if (outfit) batch.setColorAt(index, outfits[index]);
      });
      group.add(batch);
    });
  }
  return layer;
}
