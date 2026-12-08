import { blueprint, templateKeys } from "../../../tests/fixtures/clubhouse-seeds.cjs";
import { Color, Matrix4, Vector3 } from "three";
import { AVATAR_BASIC_APPEARANCE, AVATAR_PALETTE } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { getRoomLayout, roomSpawn } from "./roomLayout";
import { createRoomGreeters, placeYardGreeters } from "./roomGreeters";
import { isWalkablePosition } from "./roomNavigation";
import { createInitialRoom } from "./roomState";

it.each(templateKeys)("puts a small %s roster on the diorama yard and leaves the entry clear", (template) => {
  const room = createInitialRoom(template, { blueprint: blueprint(template) });
  const { building } = getRoomLayout(room);
  const greeters = placeYardGreeters(room, [7, 8, 9]);
  expect(greeters.map(({ memberId }) => memberId)).toEqual([7, 8, 9]);
  for (const { x, y, z, inDiorama } of greeters) {
    expect(inDiorama).toBe(true);
    expect(z).toBeGreaterThan(building.maxZ);
    expect(Math.abs(x - roomSpawn(room).x)).toBeGreaterThan(2);
    expect(isWalkablePosition({ x, y, z }, room, 0.66)).toBe(true);
  }
});

it("places a larger roster throughout the yard with one raised hand per person", () => {
  const room = createInitialRoom("boardgame");
  const memberIds = Array.from({ length: 130 }, (_, index) => index + 1);
  const layer = createRoomGreeters(room, memberIds.map((memberId) => ({ memberId })));
  const [diorama, overflow] = layer.children;
  expect(overflow.userData.memberIds.length).toBeGreaterThan(0);
  expect([...diorama.userData.memberIds, ...overflow.userData.memberIds]).toEqual(memberIds);
  for (const group of layer.children) {
    const hand = group.getObjectByName("greeting-hand");
    expect(hand.count).toBe(group.userData.memberIds.length);
    const matrix = new Matrix4();
    const position = new Vector3();
    const scale = new Vector3();
    hand.getMatrixAt(0, matrix);
    position.setFromMatrixPosition(matrix);
    scale.setFromMatrixScale(matrix);
    expect(position.y / (scale.y / 0.124)).toBeGreaterThan(1.2);
  }
});

it("seats each preview member on a different bench slot up to the saved layout's capacity", () => {
  const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 18) });
  const ids = Array.from({ length: 45 }, (_, i) => i + 1);
  const [members] = createRoomGreeters(room, ids.map((memberId) => ({ memberId })), true).children;
  expect(members.userData.memberIds).toEqual(ids.slice(0, 36));
  const legs = members.getObjectByName("seated-thigh");
  const positions = new Set();
  for (let i = 0; i < legs.count; i++) {
    const matrix = new Matrix4();
    legs.getMatrixAt(i, matrix);
    const position = new Vector3().setFromMatrixPosition(matrix);
    positions.add(position.toArray().join(","));
  }
  expect(positions.size).toBe(36);
});

it("renders saved appearances at their roster slots and only uses a mascot for the uncustomized member", () => {
  const room = createInitialRoom("boardgame");
  const appearance = { ...AVATAR_BASIC_APPEARANCE, outfit: "coral" };
  const layer = createRoomGreeters(room, [{ memberId: 7, avatarAppearance: appearance }, { memberId: 8 }]);
  const [yard] = layer.children;
  expect(yard.userData.memberIds).toEqual([7, 8]);
  expect(yard.getObjectByName("greeting-hand").count).toBe(1);
  const shirtColor = new Color(AVATAR_PALETTE.outfit.coral);
  const color = new Color();
  const customMesh = yard.children.find((mesh) => {
    if (!mesh.userData.avatarMaterial || !mesh.instanceColor || !mesh.count) return false;
    mesh.getColorAt(0, color);
    return color.getHex() === shirtColor.getHex();
  });
  expect(customMesh).toBeDefined();
  layer.userData.disposeAvatars();
  expect(customMesh.parent).toBeNull();
});
