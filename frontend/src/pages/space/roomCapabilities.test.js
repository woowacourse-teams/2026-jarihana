import { Ray, Vector3 } from "three";
import { availableSeat, sharedInteractionTarget, usableSurfaceAnchor } from "./roomCapabilities";
import { aimedInteraction, itemInteraction, nearbyInteraction, nearbySeats, nearestSeat } from "./walkInteractions";
import { createInitialRoom, placedItemElevation } from "./roomState";
import { bindRoomBlueprint } from "./roomLayout";
import { isWalkablePosition, moveWalker, walkFloorHeight } from "./roomNavigation";
import { CATALOG, installFurnitureCatalog, installSpaceCatalog } from "../../features/group-space/furnitureCatalog.js";
import { seatedAvatarPlacement, usableSeatCount } from "./seatedAvatar.js";

const room = createInitialRoom("dining");
const item = { id: "table", kind: "feastTable", x: 0, z: 0, rotation: 0 };
const target = itemInteraction(item, 0, false, room);
const state = { selfId: "1", participants: [{ memberId: "1", heldItemId: null }], items: [], assets: {} };

test("projectors retain their group information action for solo and guest visits", () => {
  const study = createInitialRoom("study");
  const screen = study.items.find(entry => entry.kind === "projectScreen");
  const solo = itemInteraction(screen, 0, false, study);
  expect(solo).toMatchObject({ feature: "info", label: "모임 정보 보기" });
  expect(sharedInteractionTarget(solo, state)).toMatchObject({ label: "모임 정보 보기" });
  const member = itemInteraction(screen, 0, false, study, true);
  expect(sharedInteractionTarget(member, state)).toMatchObject({ label: "발표 스크린 열기", action: "space_projector_open" });
  expect(sharedInteractionTarget(member, { ...state, selfId: "1", screenShare: { assetId: screen.id, presenterMemberId: "1" } }))
    .toMatchObject({ label: "발표 종료", action: "space_screen_share_stop" });
});

test("every advertised seat slot has an avatar placement", () => {
  const { furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  for (const { kind, interaction } of furnitureCatalog.filter(asset => asset.interaction?.seatCount)) {
    expect(usableSeatCount(kind)).toBe(interaction.seatCount);
  }
});

test("a fixed floor seat uses its measured pose and can only be picked from the same floor", () => {
  const currentCatalog = CATALOG;
  installFurnitureCatalog([...currentCatalog, {
    kind: "startrackFloorSeat", name: "좌석", width: 0.72, depth: 0.72, height: 0.5, underlay: true,
    interaction: { capabilities: ["seatable"], seatCount: 1, seatPositions: [[0, 0]] }
  }]);
  try {
    const seat = { id: "library-chair", kind: "startrackFloorSeat", x: 2, z: 1, rotation: 0 };
    const library = bindRoomBlueprint({ ...room, items: [seat] }, {
      blueprintRef: { templateKey: "startrack", version: 19 },
      geometry: {
        walls: [],
        groundWalkAreas: [{ minX: 0, maxX: 4, minZ: 0, maxZ: 4 }],
        mezzanine: { minX: -5, maxX: 5, minZ: -5, maxZ: 5, height: 3.8 },
        stairs: { minX: 3, maxX: 4, minZ: -3, maxZ: 1, height: 3.8 },
        pillars: [], stairRails: [], railings: [],
        seatAnchors: { [seat.id]: { floor: 0, surfaceY: 0.45, yaw: 0.73 } }
      }
    });
    expect(seatedAvatarPlacement(seat, 0, library)).toMatchObject({
      position: { x: 2, y: expect.closeTo(0.115), z: 1 }, scale: 1, viewYaw: 0.73
    });
    const target = itemInteraction(seat, 0, false, library);
    const approach = { x: 2, y: 0, z: 2 };
    expect(nearbySeats([target], approach, library)[0]).toMatchObject({ id: seat.id, aimedSeat: { slot: 0 } });
    expect(nearbySeats([target], { ...approach, y: 3.8 }, library)).toEqual([]);
    expect(nearbySeats([{ ...target, occupiedSlots: new Set([0]) }], approach, library)).toEqual([]);
  } finally {
    installFurnitureCatalog(currentCatalog);
  }
});

test.each([156, 166, 176])("Startrack bench seat %i is available from its row and one row below", number => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 19) });
  const seat = plaza.items.find(item => item.id === `floor-seat-${number}`);
  const target = itemInteraction(seat, placedItemElevation(seat, plaza), false, plaza);
  const front = { x: seat.x + 1.3, y: 0, z: seat.z };
  front.y = walkFloorHeight(front, plaza);
  expect(target.floor - front.y).toBeCloseTo(0.84);

  for (const position of [front, { ...front, x: seat.x, y: target.floor }]) {
    expect(isWalkablePosition(position, plaza)).toBe(true);
    expect(nearbySeats([target], position, plaza)[0]?.id).toBe(seat.id);
    const eye = new Vector3(position.x, position.y + 1.45, position.z);
    const ray = new Ray(eye, new Vector3(seat.x, target.maxY - 0.05, seat.z).sub(eye).normalize());
    const aimed = aimedInteraction([target], position, ray, plaza);
    expect(aimed?.id).toBe(seat.id);
    expect(nearestSeat(aimed, position, plaza)?.approach).toEqual(position);
    expect(availableSeat(aimed, position, state, plaza)).toBe(0);
  }

  expect(nearbySeats([target], { ...front, y: front.y - 0.84 }, plaza)).toEqual([]);
  expect(nearbySeats([target], { ...front, y: target.floor + 0.84 }, plaza)).toEqual([]);
});

test("all 33 plank seats keep the avatar full-size at their curved front edge", () => {
  const { blueprint, furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 15) });
  const heights = { "bench-front": .42, "bench-middle": 1.05, "bench-back": 1.68, "landing-bench": 1.68, "wing-bench": 1.68 };
  let count = 0;
  for (const [id, surfaceY] of Object.entries(heights)) {
    const plank = plaza.items.find(entry => entry.id === id);
    const type = furnitureCatalog.find(entry => entry.kind === plank.kind);
    for (const [slot, [localX, localZ]] of type.interaction.seatPositions.entries()) {
      const pose = seatedAvatarPlacement(plank, slot, plaza);
      expect(pose.scale).toBe(1);
      expect(pose.surfaceY).toBeCloseTo(surfaceY);
      expect(pose.position.y).toBeCloseTo(surfaceY - .34 + .005);
      expect(pose.position.x).toBeCloseTo(plank.x - localX);
      expect(pose.position.z).toBeCloseTo(plank.z - localZ);
      expect(pose.yaw).toBeCloseTo(-Math.atan(2 * 2.4 * pose.position.x / 9.6 ** 2));
      count++;
    }
  }
  expect(count).toBe(33);
});

test("the nearest available seat is selected from the advertised slots", () => {
  const sofa = { id: "sofa", kind: "sofa", x: 0, z: 0, rotation: 1 };
  const sofaTarget = itemInteraction(sofa, 0, false, room);
  const position = { x: 0.5, z: -1 };
  const participants = [{ memberId: "2", seat: { assetId: "sofa", slot: 2 } }];
  expect(availableSeat(sofaTarget, position, state, room)).toBe(2);
  expect(availableSeat(sofaTarget, position, { ...state, participants }, room)).toBe(1);
  const direct = { ...sofaTarget, aimedSeat: sofaTarget.modelSeats[0] };
  expect(availableSeat(direct, position, state, room)).toBe(0);
  expect(availableSeat(direct, position, { ...state, participants: [{ seat: { assetId: sofa.id, slot: 0 } }] }, room)).toBeUndefined();
  const { position: anchor, surfaceY } = seatedAvatarPlacement(sofa, 1, room);
  expect(sofaTarget.modelSeats[1]).toMatchObject({ x: anchor.x, y: surfaceY, z: anchor.z, slot: 1 });
});

test.each([
  [11, "startrackBench", 0.6],
  [12, "startrackCurvedBench", 0.84],
  [13, "startrackCurvedBench", 0.84],
  [14, "startrackCurvedBench", 0.84]
])("every seat in the pinned v%s grandstand is reachable from its own aisle", (revision, kind, riser) => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", revision) });
  const benches = plaza.items.filter(item => item.kind === kind).sort((a, b) => a.z - b.z);
  expect(benches.map(bench => bench.id)).toEqual(["bench-front", "bench-middle", "bench-back"]);
  const targets = benches.map(bench => itemInteraction(bench, placedItemElevation(bench, plaza), false, plaza));
  for (const [row, target] of targets.entries()) {
    expect(target.floor).toBeCloseTo(row * riser);
    expect(target.seatCount).toBe(10);
    let previous;
    for (let slot = 0; slot < 10; slot++) {
      const x = 8.1 - slot * 1.8;
      const center = target.z - 2.4 * ((x / 9.6) ** 2 - 0.5);
      const aisle = { x, y: row * riser, z: revision >= 12 ? center - 0.97 : target.z - 0.955 };
      expect(isWalkablePosition(aisle, plaza)).toBe(true);
      if (previous) {
        const reached = moveWalker(previous, { x: x - previous.x, z: aisle.z - previous.z }, plaza);
        expect(reached).toEqual({ x: expect.closeTo(x), y: expect.closeTo(aisle.y), z: expect.closeTo(aisle.z) });
      }
      previous = aisle;
      const anchor = seatedAvatarPlacement(target.item, slot, plaza);
      if (revision >= 12) {
        expect(anchor.position.x).toBeCloseTo(x);
        expect(anchor.position.z).toBeCloseTo(center - 0.14);
      }
      const eye = new Vector3(x, aisle.y + 1.45, aisle.z);
      const chair = new Vector3(anchor.position.x, target.maxY - 0.05, anchor.position.z);
      expect(aimedInteraction(targets, aisle, new Ray(eye, chair.sub(eye).normalize()), plaza)?.id).toBe(target.id);
      const selected = nearestSeat(target, aisle, plaza);
      expect(selected).toMatchObject({ slot, approach: { x: expect.closeTo(x), y: expect.closeTo(aisle.y) } });
      expect(isWalkablePosition(selected.approach, plaza)).toBe(true);
      expect(selected.approach.z).toBeLessThan(anchor.position.z);
      expect(availableSeat(target, aisle, state, plaza)).toBe(slot);
      expect(availableSeat(target, { ...aisle, y: aisle.y + riser }, state, plaza)).toBeUndefined();
    }
  }
});

test.each([["landing-bench", 0, 10.4], ["wing-bench", 1, 12], ["wing-bench", 0, 13.6]])(
  "the upper aisle reaches %s slot %i at x=%s", (id, slot, x) => {
    const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
    const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 14) });
    const item = plaza.items.find(entry => entry.id === id);
    const target = itemInteraction(item, placedItemElevation(item, plaza), false, plaza);
    const aisle = { x, y: 1.68, z: 4.15 - 2.4 * (x / 9.6) ** 2 - .97 };
    const anchor = seatedAvatarPlacement(item, slot, plaza);
    expect(anchor.position.x).toBeCloseTo(x);
    expect(isWalkablePosition(aisle, plaza)).toBe(true);
    const seat = nearestSeat(target, aisle, plaza);
    expect(seat?.slot).toBe(slot);
    expect(isWalkablePosition(seat.approach, plaza)).toBe(true);
    expect(availableSeat(target, aisle, state, plaza)).toBe(slot);
    expect(availableSeat(target, { ...aisle, y: 0 }, state, plaza)).toBeUndefined();
  }
);

test("all 33 green plank seats can be targeted and occupied independently from their walking surface", () => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 15) });
  const targets = plaza.items.filter(item => item.kind.endsWith("Plank"))
    .map(item => itemInteraction(item, placedItemElevation(item, plaza), false, plaza));
  const participants = [];
  for (const target of targets) {
    for (const anchor of target.seatAnchors) {
      const position = { x: anchor.x, y: target.floor, z: anchor.z + 0.15 };
      expect(isWalkablePosition(position, plaza)).toBe(true);
      const eye = new Vector3(position.x, position.y + 1.45, position.z);
      const ray = new Ray(eye, new Vector3(anchor.x, anchor.y, anchor.z).sub(eye).normalize());
      const shared = { ...state, participants };
      const interactive = targets.map(target => sharedInteractionTarget(target, shared));
      expect(nearbySeats(interactive, position, plaza)[0]).toMatchObject({ id: target.id, aimedSeat: { slot: anchor.slot } });
      const aimed = aimedInteraction(interactive, position, ray, plaza);
      expect(aimed).toMatchObject({ id: target.id, aimedSeat: { slot: anchor.slot } });
      expect(nearestSeat(aimed, position, plaza)?.approach).toEqual(position);
      expect(availableSeat(aimed, position, shared, plaza)).toBe(anchor.slot);
      participants.push({ memberId: String(participants.length + 2), seat: { assetId: target.id, slot: anchor.slot } });
      expect(availableSeat(aimed, position, shared, plaza)).toBeUndefined();
    }
  }
  expect(participants).toHaveLength(33);
});

test("nearby seat prompts respect walls, reach, level and occupied slots", () => {
  const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 15);
  const plaza = createInitialRoom("startrack", { blueprint: plan });
  const bench = plaza.items.find(item => item.id === "bench-front");
  const target = itemInteraction(bench, placedItemElevation(bench, plaza), false, plaza);
  const anchor = target.seatAnchors[4];
  const position = { x: anchor.x, y: 0, z: anchor.z - 1.2 };
  expect(nearbySeats([target], position, plaza)[0]?.aimedSeat.slot).toBe(4);
  const occupied = { ...target, occupiedSlots: new Set([3, 4, 5]) };
  expect(nearbySeats([occupied], position, plaza)).toEqual([]);
  expect(nearbySeats([target], { ...position, z: anchor.z - 3 }, plaza)).toEqual([]);
  expect(nearbySeats([target], { ...position, y: 1.68 }, plaza)).toEqual([]);
  const wall = { x: anchor.x, z: position.z + 0.6, width: 7, depth: 0.1, height: 3 };
  const divided = bindRoomBlueprint(plaza, { ...plan, geometry: { ...plan.geometry, walls: [...plan.geometry.walls, wall] } });
  expect(isWalkablePosition(position, divided)).toBe(true);
  expect(nearbySeats([target], position, divided)).toEqual([]);
});

test("the empty space inside the grandstand curve cannot be aimed at as a seat", () => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 18) });
  const bench = plaza.items.find(item => item.id === "bench-front");
  const target = itemInteraction(bench, 0, false, plaza);
  const position = { x: 0, y: 0, z: bench.z - 0.9 };
  const ray = new Ray(new Vector3(position.x, 1.45, position.z), new Vector3(0, -1, 0));
  expect(aimedInteraction([target], position, ray, plaza)).toBeNull();
});

test("aiming at either neighbor from the same position selects that exact slot in local and shared rooms", () => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 14) });
  const bench = plaza.items.find(item => item.id === "bench-front");
  const target = itemInteraction(bench, 0, false, plaza);
  const position = { x: 0.2, y: 0, z: bench.z + 1.2 - 0.97 };
  const eye = new Vector3(position.x, 1.45, position.z);
  for (const slot of [4, 5]) {
    const anchor = seatedAvatarPlacement(bench, slot, plaza).position;
    const ray = new Ray(eye, new Vector3(anchor.x, target.maxY, anchor.z).sub(eye).normalize());
    const aimed = aimedInteraction([target], position, ray, plaza);
    expect(aimed).toMatchObject({ aimedSeat: { slot }, label: `${slot + 1}번 자리에 앉기` });
    expect(nearestSeat(aimed, position, plaza)?.slot).toBe(slot);
    expect(availableSeat(aimed, position, state, plaza)).toBe(slot);
    const occupied = { ...state, participants: [{ seat: { assetId: target.id, slot } }] };
    expect(availableSeat(aimed, position, occupied, plaza)).toBeUndefined();
    const next = aimedInteraction([sharedInteractionTarget(target, occupied)], position, ray, plaza);
    expect(next.aimedSeat.slot).toBe(slot === 4 ? 5 : 4);
  }
});

test("two visitors between neighboring outer seats can sit together, and a distant vacancy is unreachable", () => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 14) });
  const bench = plaza.items.find(item => item.id === "bench-back");
  const target = itemInteraction(bench, placedItemElevation(bench, plaza), false, plaza);
  const x = 7.65;
  const approach = { x, y: target.floor, z: bench.z - 2.4 * ((x / 9.6) ** 2 - 0.5) - 0.97 };
  expect(isWalkablePosition(approach, plaza)).toBe(true);
  const visitors = slots => ({ ...state, participants: slots.map(slot => ({ memberId: String(slot + 2), seat: { assetId: target.id, slot } })) });
  expect(availableSeat(target, approach, visitors([]), plaza)).toBe(0);
  expect(availableSeat(target, approach, visitors([0]), plaza)).toBe(1);
  expect(availableSeat(target, approach, visitors([0, 1]), plaza)).toBeUndefined();
  expect(nearestSeat(target, approach, plaza, new Set([0, 1]))).toBeNull();
});

test.each([0, 1])("all six planter seats face away from the tree after %s quarter turns", rotation => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const plaza = createInitialRoom("startrack", { blueprint: blueprint("startrack", 18) });
  const ring = { ...plaza.items.find(item => item.kind === "startrackPlanterBench"), rotation };
  const room = { ...plaza, items: plaza.items.map(item => item.id === ring.id ? ring : item) };
  const target = itemInteraction(ring, placedItemElevation(ring, room), false, room);
  expect(target.seatCount).toBe(6);
  for (let slot = 0; slot < target.seatCount; slot++) {
    const seat = seatedAvatarPlacement(ring, slot, room);
    const x = seat.position.x - ring.x, z = seat.position.z - ring.z;
    expect(Math.hypot(x, z)).toBeCloseTo(1.36);
    expect(Math.sin(seat.yaw)).toBeCloseTo(x / 1.36);
    expect(-Math.cos(seat.yaw)).toBeCloseTo(z / 1.36);
    expect(seat.viewYaw).toBe(seat.yaw);
    const outside = (target.width / 2 + .38) / Math.max(Math.abs(x), Math.abs(z));
    const approach = { x: ring.x + x * outside, z: ring.z + z * outside, y: target.floor };
    expect(nearestSeat(target, approach, room)).toMatchObject({ slot });
    expect(availableSeat(target, approach, state, room)).toBe(slot);
  }
});

test("touch assistance skips a full bench without losing the next action", () => {
  const bench = itemInteraction({ id: "bench", kind: "bench", x: 0, z: -1, rotation: 0 }, 0, false, room);
  const lamp = { id: "lamp", x: 0, z: -1.5, width: 0.4, depth: 0.4, floor: 0, minY: 0, maxY: 1 };
  const participants = bench.modelSeats.map(({ slot }) => ({ seat: { assetId: bench.id, slot } }));
  const closest = () => nearbyInteraction([sharedInteractionTarget(bench, { ...state, participants }), lamp].filter(Boolean),
    { x: 0, y: 0, z: 0 }, { x: 0, z: -1 }, room);
  expect(closest()?.id).toBe(lamp.id);
  participants.pop();
  expect(closest()?.id).toBe(bench.id);
});

test("bench seat counts can change within the model but never expose a slot without an anchor", () => {
  const { furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const bench = { id: "bench", kind: "bench", x: 3, z: -2, rotation: 1, scaleX: 1.2 };
  const secondSeat = seatedAvatarPlacement(bench, 1, room);
  const configure = (seatCount) => installFurnitureCatalog(furnitureCatalog.map(type => type.kind === "bench"
    ? { ...type, interaction: { ...type.interaction, seatCount } } : type));
  const occupied = [0, 1].map(slot => ({ memberId: String(slot + 2), seat: { assetId: bench.id, slot } }));
  try {
    expect(secondSeat).not.toBeNull();
    configure(1);
    expect(itemInteraction(bench, 0, false, room).seatCount).toBe(1);
    expect(seatedAvatarPlacement(bench, 1, room)).toBeNull();
    configure(2);
    expect(itemInteraction(bench, 0, false, room).seatCount).toBe(2);
    expect(seatedAvatarPlacement(bench, 1, room)).toEqual(secondSeat);
    configure(3);
    const target = itemInteraction(bench, 0, false, room);
    expect(target.seatCount).toBe(2);
    expect(availableSeat(target, { x: 3, z: -1 }, { ...state, participants: occupied }, room)).toBeUndefined();
    expect(seatedAvatarPlacement(bench, 2, room)).toBeNull();
  } finally {
    installFurnitureCatalog(furnitureCatalog);
  }
});

test("an empty surface offers no snack menu or empty use prompt", () => {
  expect(target.label).not.toBe("간식 고르기");
  expect(sharedInteractionTarget(target, state)).toBeNull();
});

test("solo vending only offers configured drinks and snacks", () => {
  const { furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  installFurnitureCatalog(furnitureCatalog.map(type => type.kind === "cafeCabinet" ? { ...type,
    interaction: { ...type.interaction, storage: { kinds: ["tea"], capacity: 2 }, producer: { kinds: ["coffee"] } }
  } : type));
  try {
    const cabinet = { ...item, kind: "cafeCabinet" };
    expect(itemInteraction(cabinet, 0, false, room).choices.map(choice => choice.id)).toEqual(["coffee", "tea"]);
    expect(itemInteraction({ ...item, kind: "kitchenCounter" }, 0, false, room).choices.map(choice => choice.id)).toEqual(["cookie"]);
  } finally {
    installFurnitureCatalog(furnitureCatalog);
  }
});

test("disabling a portable kind removes it from storage, production and solo options", () => {
  const { spaceCatalog, portableItems } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const cabinet = { ...item, kind: "cafeCabinet" };
  const open = { ...state, assets: { [cabinet.id]: { open: true } } };
  const heldCup = { id: "cup", kind: "cup", location: "HELD", holderId: "1" };
  const usingCup = { ...open, participants: [{ memberId: "1", heldItemId: heldCup.id }], items: [heldCup] };
  installSpaceCatalog({ ...spaceCatalog, portableItems: { ...portableItems,
    tea: { ...portableItems.tea, portable: false }, coffee: { ...portableItems.coffee, portable: false } } });
  try {
    const target = itemInteraction(cabinet, 0, false, room);
    expect(target.choices.map(({ id }) => id)).toEqual(["latte", "cookie"]);
    const storage = sharedInteractionTarget(target, open).choices.filter(({ command }) => command.action === "TAKE");
    expect(storage.map(({ command }) => command.kind)).toEqual(["cup", "cookie"]);
    const production = sharedInteractionTarget(target, usingCup).choices.filter(({ command }) => command.action === "PRODUCE");
    expect(production.map(({ command }) => command.kind)).toEqual(["latte"]);
  } finally {
    installSpaceCatalog(spaceCatalog);
  }
});

test.each([
  ["cafeFridge", ["tea", "cookie"]], ["kitchenFridge", ["tea", "cookie"]],
  ["kitchenCounter", ["cup", "cookie"]], ["cafeCabinet", ["cup", "tea", "cookie"]],
  ["studyCabinet", ["book"]]
])("%s offers a door shortcut and numbers for the contents once open", (kind, contents) => {
  const storage = itemInteraction({ ...item, kind }, 0, false, room);
  const closed = sharedInteractionTarget(storage, state);
  expect(closed).toMatchObject({
    label: "문 열기", action: "space_storage_toggle", primaryChoice: { command: { action: "OPEN", assetId: storage.id } }, choices: []
  });
  const opened = sharedInteractionTarget(storage, { ...state, assets: { [storage.id]: { open: true } } });
  expect(opened).toMatchObject({ label: "문 닫기", primaryChoice: { command: { action: "CLOSE", assetId: storage.id } } });
  expect(opened.choices.map(({ command }) => [command.action, command.kind])).toEqual(contents.map(kind => ["TAKE", kind]));
});

test("tables offer placing a held item and picking up a placed item", () => {
  const cookie = { id: "cookie", kind: "cookie", location: "HELD", holderId: "1" };
  const holding = { ...state, participants: [{ memberId: "1", heldItemId: cookie.id }], items: [cookie] };
  const place = sharedInteractionTarget(target, holding);
  expect(place.choices.every((choice) => choice.command.action === "PLACE")).toBe(true);
  expect(place.choices.length).toBeGreaterThan(0);
  expect(place.choices.some((choice) => choice.label.includes("선반"))).toBe(false);
  const pickup = sharedInteractionTarget(target, { ...state, items: [{ ...cookie, location: "SURFACE", assetId: item.id, slot: 0 }] });
  expect(pickup.choices).toHaveLength(1);
  expect(pickup.choices[0].command.action).toBe("PICKUP");
  expect(pickup.choices[0].label).toContain("쿠키 집기");
});

test("table placement options never exceed the available model surface anchors", () => {
  const { furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const cookie = { id: "cookie", kind: "cookie", location: "HELD", holderId: "1" };
  const holding = { ...state, participants: [{ memberId: "1", heldItemId: cookie.id }], items: [cookie] };
  installFurnitureCatalog(furnitureCatalog.map(type => type.kind === item.kind
    ? { ...type, interaction: { ...type.interaction, surface: { slots: 2 } } } : type));
  try {
    expect(sharedInteractionTarget(target, holding).choices.map(({ command }) => command.slot)).toEqual([0]);
  } finally {
    installFurnitureCatalog(furnitureCatalog);
  }
});

test("inherited object properties do not count as model anchors", () => {
  const { furnitureCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  installFurnitureCatalog([...furnitureCatalog, { kind: "constructor",
    interaction: { capabilities: ["seatable", "surface"], seatCount: 1, surface: { slots: 1 } } }]);
  try {
    expect(usableSeatCount("constructor")).toBe(0);
    expect(usableSurfaceAnchor("constructor", 0)).toBeNull();
  } finally {
    installFurnitureCatalog(furnitureCatalog);
  }
});

test("a stored book does not occupy the same-numbered shelf surface", () => {
  const shelf = itemInteraction({ ...item, id: "shelf", kind: "bookshelf" }, 0, false, room);
  const held = { id: "held", kind: "book", location: "HELD", holderId: "1" };
  const stored = { id: "stored", kind: "book", location: "STORAGE", assetId: "shelf", slot: 0 };
  const occupied = { id: "placed", kind: "book", location: "SURFACE", assetId: "shelf", slot: 1 };
  const interaction = sharedInteractionTarget(shelf, { ...state, participants: [{ memberId: "1", heldItemId: held.id }],
    items: [held, stored, occupied] });

  expect(interaction.choices.filter(({ command }) => command.action === "PLACE").map(({ command }) => command.slot))
    .toEqual([0, 2, 3]);
  expect(interaction.choices.some(({ command }) => command.action === "RETURN")).toBe(true);
});
