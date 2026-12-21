import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bindRoomBlueprint, ENTRANCE, facilityBounds, PLAYER, getRoomLayout, roomSpawn, roomZoneAt } from "./roomLayout";
import { coworkLounge, focusDeskPoint, focusDesks, galaxyDoor, planPoint, restroomCorridorCenter, restroomEntrances, rooms } from "./startrackFloor/floorPlan";
import { eventEastWingCollision } from "./startrackFloor/walkBounds";
import { isWalkablePosition, moveWalker, walkFloorHeight } from "./roomNavigation";
import * as roomState from "./roomState";
import { furnitureType, installFurnitureCatalog } from "../../features/group-space/furnitureCatalog";
import { blueprint, furnitureCatalog } from "../../../tests/fixtures/clubhouse-seeds.cjs";

const { canPlace, createInitialRoom, placedItemElevation } = roomState;

describe("walkable clubhouse", () => {
  test("a wooded hill raises the walker gradually and returns them to yard level", () => {
    const plan = blueprint("startrack", 19);
    const hill = { shape: "mound", x: 0, z: 33, radiusX: 12, radiusZ: 12, height: 6 };
    const geometry = { ...plan.geometry, mezzanine: { minX: -50, maxX: 50, minZ: -40, maxZ: 62, height: 0 },
      facilityWalk: [{ level: 1, walkSurface: hill }] };
    const room = bindRoomBlueprint({ ...plan.defaultRoom, items: [] }, { ...plan, geometry });
    const start = { x: 0, y: 0, z: 20 };
    const peak = moveWalker(start, { x: 0, z: 13 }, room);

    expect(walkFloorHeight({ x: 0, y: 0, z: 27 }, room)).toBe(3.375);
    expect(peak.y).toBeCloseTo(6);
    expect(isWalkablePosition({ ...peak, y: 0 }, room)).toBe(false);
    expect(moveWalker(peak, { x: 0, z: 13 }, room)).toEqual({ x: 0, y: 0, z: expect.closeTo(46) });
  });

  test("generic levels separate lower obstacles, upper facilities and reversed stairs", () => {
    const plan = blueprint("startrack", 18);
    const building = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, height: 7 };
    const stairs = { minX: 2, maxX: 4, minZ: -5, maxZ: 0, height: 3.8, steps: 20, ascendingToward: "maxZ" };
    const geometry = { ...plan.geometry, building, walls: [], handrails: [],
      mezzanine: { ...building, height: 3.8 }, stairs, pillars: [], stairRails: [
        { x: 2, z: -2.5, width: .1, depth: 5 }, { x: 4, z: -2.5, width: .1, depth: 5 }
      ], railings: [{ x: -1.5, z: -4, width: 7, depth: 8 }, { x: 4.5, z: -4, width: 1, depth: 8 },
        { x: 3, z: -6.5, width: 2, depth: 3 }], mezzaninePaths: [],
      groundWalkAreas: [{ minX: -5, maxX: 5, minZ: -8, maxZ: 0 }],
      groundObstacles: [{ minX: -3, maxX: -1, minZ: -7, maxZ: -6 }],
      facilityWalk: [{ level: 1, minX: 0, maxX: 1, minZ: 2, maxZ: 3 }] };
    const room = { ...createInitialRoom("startrack", { blueprint: { ...plan, geometry } }), items: [] };
    const landing = { x: 3, y: 3.8, z: 1 };
    const library = { x: 3, y: 0, z: -6 };

    expect(moveWalker(landing, { x: 0, z: -7 }, room)).toEqual({ ...library, z: expect.closeTo(-6) });
    expect(moveWalker(library, { x: 0, z: 7 }, room)).toEqual({ ...landing, z: expect.closeTo(1) });
    expect(moveWalker({ x: 0, y: 3.8, z: 1 }, { x: 0, z: -3 }, room).z).toBeGreaterThanOrEqual(PLAYER.radius);
    expect(isWalkablePosition({ x: 0, y: 3.8, z: -6 }, room)).toBe(false);
    expect(isWalkablePosition({ x: 0, y: 0, z: -6 }, room)).toBe(true);
    expect(isWalkablePosition({ x: -2, y: 0, z: -6.5 }, room)).toBe(false);
    expect(isWalkablePosition({ x: 2.1, y: 1.9, z: -2.5 }, room)).toBe(false);
    expect(isWalkablePosition({ x: 0, y: 0, z: 6 }, room)).toBe(false);
    expect(isWalkablePosition({ x: .5, y: 3.8, z: 2.5 }, room)).toBe(false);
  });

  test("rectangular deck segments choose the highest overlapping surface", () => {
    const plan = blueprint("startrack", 18);
    const low = { shape: "rect", minX: -2, maxX: 2, minZ: 0, maxZ: 4, height: .25 };
    const high = { ...low, minZ: 2, maxZ: 3, height: .5 };
    const geometry = { ...plan.geometry, facilityWalk: [{ walkSurface: low }, { walkSurface: high }] };
    const room = { ...createInitialRoom("startrack", { blueprint: { ...plan, geometry } }), items: [] };

    expect(walkFloorHeight({ x: 0, y: 0, z: 1 }, room)).toBe(.25);
    expect(walkFloorHeight({ x: 0, y: .25, z: 2 }, room)).toBe(.5);
    expect(walkFloorHeight({ x: 2.1, y: .5, z: 2 }, room)).toBe(0);
  });

  test("upper facilities use relative surface heights and never obstruct the lower floor", () => {
    const plan = blueprint("startrack", 19);
    const area = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
    const geometry = { ...plan.geometry, walls: [], handrails: [], pillars: [], railings: [], stairRails: [],
      groundWalkAreas: [area], groundObstacles: [], stairs: { ...area, minX: 8, maxX: 10, height: 3.8, steps: 20 },
      facilityWalk: [{ level: 1, walkSurface: { ...area, shape: "rect", height: .28 },
        obstacle: { x: 1, z: 0, width: .5, depth: .5 } }] };
    const room = { ...createInitialRoom("startrack", { blueprint: { ...plan, geometry } }), items: [] };
    expect(walkFloorHeight({ x: 0, y: 0, z: 0 }, room)).toBeCloseTo(.28);
    expect(walkFloorHeight({ x: 0, y: -3.8, z: 0 }, room)).toBe(-3.8);
    expect(isWalkablePosition({ x: 1, y: -3.8, z: 0 }, room)).toBe(true);
    expect(isWalkablePosition({ x: 1, y: .28, z: 0 }, room)).toBe(false);
  });

  test("the published 13F spawn and the stairs down to the library are walkable", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const { stairs, mezzanine, groundElevation } = plan.geometry;
    const x = (stairs.minX + stairs.maxX) / 2;
    const landing = { x, y: mezzanine.height, z: stairs.maxZ + 0.7 };
    const lowerLanding = { x, y: groundElevation, z: stairs.minZ - 0.75 };

    expect(roomSpawn(room).y).toBe(0);
    expect(mezzanine.height).toBe(0);
    expect(groundElevation).toBe(-3.8);
    expect(isWalkablePosition(roomSpawn(room), room)).toBe(true);
    expect(isWalkablePosition(landing, room)).toBe(true);
    expect(moveWalker(landing, { x: 0, z: lowerLanding.z - landing.z }, room))
      .toEqual({ ...lowerLanding, z: expect.closeTo(lowerLanding.z) });
    expect(moveWalker(lowerLanding, { x: 0, z: landing.z - lowerLanding.z }, room))
      .toEqual({ ...landing, z: expect.closeTo(landing.z) });
  });

  test.each([[-9.84, 1], [2.64, -1]])("the grandstand stair at z=%s connects to all three tiers", (stairZ, towardSeats) => {
    const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 19) });
    const entrance = { x: -32.3, y: 0, z: stairZ };
    for (const [x, rowX, height] of [[-33.7, -35.05, .84], [-35.3, -36.9, 1.68], [-37.4, -38.75, 2.52]]) {
      const landing = moveWalker(entrance, { x: x - entrance.x, z: 0 }, room);
      expect(landing).toEqual({ x: expect.closeTo(x), y: expect.closeTo(height), z: stairZ });

      const junction = moveWalker(landing, { x: 0, z: .85 * towardSeats }, room);
      expect(junction).toEqual({ ...landing, y: expect.closeTo(height), z: expect.closeTo(stairZ + .85 * towardSeats) });
      const bench = moveWalker(junction, { x: rowX - x, z: 0 }, room);
      expect(bench).toEqual({ x: expect.closeTo(rowX), y: expect.closeTo(height), z: junction.z });
      const insideRow = moveWalker(bench, { x: 0, z: .55 * towardSeats }, room);
      expect(insideRow).toEqual({ ...bench, y: expect.closeTo(height), z: expect.closeTo(bench.z + .55 * towardSeats) });
      expect(moveWalker(junction, { x: 0, z: -.85 * towardSeats }, room)).toEqual({
        ...landing, y: expect.closeTo(height), z: expect.closeTo(stairZ)
      });
    }
  });

  test.each([
    [-33.144, -9.387, .42, 0, 1],
    [-34.686, -9.387, 1.344, .84, 1],
    [-38.252, -10.297, 2.52, 0, -1]
  ])("walks off an open grandstand stair edge at x=%s", (x, z, height, floor, direction) => {
    const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 19) });
    let position = { x, z, y: walkFloorHeight({ x, y: height, z }, room) };
    expect(position.y).toBeCloseTo(height);
    expect(isWalkablePosition(position, room)).toBe(true);
    for (let step = 1; step <= 14; step++) {
      position = moveWalker(position, { x: 0, z: .05 * direction }, room);
      expect(position.z).toBeCloseTo(z + step * .05 * direction);
    }
    expect(position.y).toBeCloseTo(floor);
    expect(isWalkablePosition(position, room)).toBe(true);
  });

  test("a rail at a high deck edge blocks stepping off even when the floor is below it", () => {
    const plan = blueprint("startrack", 19);
    const geometry = { ...plan.geometry, handrails: [
      { points: [[-38.8, 2.52, -10.652], [-37.7, 2.52, -10.652]] }
    ] };
    const room = createInitialRoom("startrack", { blueprint: { ...plan, geometry } });
    const start = { x: -38.252, y: 2.52, z: -10.297 };
    expect(isWalkablePosition(start, room)).toBe(true);
    expect(moveWalker(start, { x: 0, z: -.05 }, room)).toEqual({ ...start, y: expect.closeTo(start.y) });
  });

  test("jumps can reach each next grandstand tier only when the feet clear the deck", () => {
    const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 19) });
    for (const [x, y] of [[-36.7, 0], [-38.55, .84], [-40.4, 1.68]]) {
      const start = { x, y: walkFloorHeight({ x, y, z: -3.6 }, room), z: -3.6 };
      const delta = { x: -.75, z: 0 };
      const low = moveWalker(start, delta, room, undefined, start.y + .7);
      expect(low.y).toBe(start.y);
      expect(low.x).toBeGreaterThan(x + delta.x);
      expect(moveWalker(start, delta, room, undefined, start.y + 1)).toEqual({
        x: expect.closeTo(x + delta.x), y: expect.closeTo(y + .84), z: start.z
      });
    }
  });

  test("the Focus group table and chair block walking and support landing on the 13th floor only", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const { x, z: benchZ } = focusDeskPoint(focusDesks.rows[0][0] + 63, 1020);
    const tableZ = benchZ - 1.77;
    const table = { x, y: 0, z: tableZ };
    const tableStart = { ...table, x: x + 1.5 };
    const chair = { x: x + .57, y: 0, z: tableZ - .93 };

    expect(isWalkablePosition(table, room)).toBe(false);
    expect(isWalkablePosition(chair, room)).toBe(false);
    expect(moveWalker(tableStart, { x: -1.5, z: 0 }, room).x).toBeGreaterThan(x + 1.075);
    expect(moveWalker(tableStart, { x: -1.5, z: 0 }, room, undefined, 1.1)).toEqual({ ...table, y: .9, x: expect.closeTo(x) });
    expect(walkFloorHeight({ ...chair, y: .7 }, room)).toBe(.52);
    expect(walkFloorHeight({ ...table, y: -3.8 }, room)).toBe(-3.8);
  });

  test("a rounded co-working bench has a solid rim and leaves its hollow center open", () => {
    const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 19) });
    const { z, halves: [{ turnX, side }], outerRadius } = coworkLounge;
    const seat = { x: turnX + side * (outerRadius - .57), y: 0, z };
    const rim = { x: turnX + side * (outerRadius - .15), y: 0, z };
    expect(isWalkablePosition(seat, room)).toBe(false);
    expect(walkFloorHeight({ ...seat, y: 1.1 }, room)).toBe(.53);
    expect(walkFloorHeight({ ...rim, y: 1.1 }, room)).toBe(.99);
    expect(isWalkablePosition({ x: turnX + side * .3, y: 0, z: z + 1.5 }, room)).toBe(true);
  });

  test("a published Startrack window table is solid at floor level and supports a jump landing", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const table = plan.geometry.facilityWalk.find(area => area.topHeight === .767 && area.minZ > 0);
    const x = table.maxX + .4;
    const z = (table.minZ + table.maxZ) / 2;
    const start = { x, y: 0, z };
    const delta = { x: -.75, z: 0 };
    expect(moveWalker(start, delta, room).x).toBeGreaterThan(table.maxX);
    const onTop = moveWalker(start, delta, room, undefined, 1);
    expect(onTop).toEqual({ x: expect.closeTo(x + delta.x), y: table.topHeight, z });
    expect(isWalkablePosition(onTop, room)).toBe(true);
    expect(moveWalker(onTop, { x: .8, z: 0 }, room).y).toBe(0);
  });

  test.each(["pantry island", "round planter bench"])("walks off the %s without getting caught on its side", (kind) => {
    const plan = blueprint("startrack", 19);
    const room = kind === "pantry island" ? createInitialRoom("startrack", { blueprint: plan }) :
      { ...createInitialRoom("lounge"), items: [{ id: "planter", kind: "startrackPlanterBench", x: -4, z: 0, rotation: 0 }] };
    const island = plan.geometry.facilityWalk.find(area => area.topHeight === 1.11);
    const edge = kind === "pantry island"
      ? { x: (island.minX + island.maxX) / 2, y: 1.11, z: island.maxZ }
      : { x: -4, y: .49, z: 1.65 };
    let position = { ...edge, z: edge.z - .02 };
    for (let step = 1; step <= 9; step++) {
      position = moveWalker(position, { x: 0, z: .05 }, room);
      expect(position.z).toBeCloseTo(edge.z - .02 + step * .05);
      expect(position.y).toBeCloseTo(step <= 6 ? edge.y : 0);
    }
    expect(isWalkablePosition({ ...edge, y: 0 }, room)).toBe(false);
  });

  test("both shifted 13F restroom openings are clear and the adjacent walls stay solid", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const x = planPoint(restroomCorridorCenter, 0).x;
    const wallX = rooms.restroom.minX;
    for (const [start, end] of restroomEntrances) {
      const edge = planPoint(0, start).z;
      const z = (edge + planPoint(0, end).z) / 2;
      const inside = moveWalker({ x, y: 0, z }, { x: 5.5, z: 0 }, room);
      expect(inside.x).toBeCloseTo(x + 5.5);
      expect(moveWalker(inside, { x: -5.5, z: 0 }, room).x).toBeCloseTo(x);
      expect(isWalkablePosition({ x: wallX, z: edge }, room)).toBe(false);
      expect(facilityBounds(room, true).some(area => area.minX < wallX && area.maxX > wallX &&
        area.minZ < edge && area.maxZ > edge)).toBe(true);
    }
  });

  test("the event east wing uses the visible restroom and meeting-room openings", () => {
    const source = blueprint("startrack", 19);
    const migration = readFileSync(resolve(__dirname,
      "../../../../backend/src/main/resources/db/migration/V81__align_startrack_event_east_wing.sql"), "utf8");
    const patch = JSON.parse(migration.split("$east_wing$")[1]);
    expect(patch).toEqual(eventEastWingCollision(source.geometry.facilityPlacement));
    const apply = areas => [...areas.filter(area => !patch.remove.some(old =>
      area.level === 1 && !area.walkSurface && ["minX", "maxX", "minZ", "maxZ"].every(key => area[key] === old[key])
    )), ...patch.add];
    const { facilityWalk, facilityPlacement } = source.geometry;
    const event = {
      ...source, blueprintRef: { templateKey: "startrack-christmas", version: 30 },
      geometry: { ...source.geometry, facilityWalk: apply(facilityWalk),
        facilityPlacement: apply(facilityPlacement), galaxyMeetingRoom: true }
    };
    const room = bindRoomBlueprint({ ...source.defaultRoom, items: [] }, event);

    const x = planPoint(restroomCorridorCenter, 0).x;
    for (const [begin, end] of restroomEntrances) {
      const z = (planPoint(0, begin).z + planPoint(0, end).z) / 2;
      const start = { x, y: 0, z };
      const inside = moveWalker(start, { x: 4.6, z: 0 }, room);
      expect(inside.x).toBeCloseTo(x + 4.6);
      expect(moveWalker(inside, { x: -4.6, z: 0 }, room).x).toBeCloseTo(x);
      expect(isWalkablePosition({ ...start, x: rooms.restroom.minX, z: planPoint(0, begin).z }, room)).toBe(false);
    }

    const wallX = rooms.galaxy.minX;
    const startZ = planPoint(0, galaxyDoor.start).z, endZ = planPoint(0, galaxyDoor.end).z;
    const entrance = { x: wallX - 0.65, y: 0, z: (startZ + endZ) / 2 };
    const inside = moveWalker(entrance, { x: 2.25, z: 0 }, room);
    expect(inside.x).toBeCloseTo(entrance.x + 2.25);
    expect(moveWalker(inside, { x: -2.25, z: 0 }, room).x).toBeCloseTo(entrance.x);
    expect(isWalkablePosition({ x: wallX, y: 0, z: endZ + 0.40 }, room)).toBe(false);
    expect(isWalkablePosition({ x: wallX + 0.65, y: 0, z: startZ + 0.07 }, room)).toBe(false);
    expect(isWalkablePosition({ x: (rooms.galaxy.minX + rooms.galaxy.maxX) / 2, y: 0, z: 0 }, room)).toBe(false);
  });

  test("the published 13F facade allows walking both ways through the yard door only", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const { building, walls } = plan.geometry;
    const [left, right] = walls.filter(wall => wall.z === building.maxZ);
    const doorRight = right.x - right.width / 2;
    const x = (left.x + left.width / 2 + doorRight) / 2;
    const inside = { x, y: plan.geometry.mezzanine.height, z: building.maxZ - 1 };
    const outside = { x, y: plan.geometry.mezzanine.height, z: building.maxZ + 3 };

    expect(moveWalker(inside, { x: 0, z: 4 }, room))
      .toEqual({ ...outside, z: expect.closeTo(outside.z) });
    expect(moveWalker(outside, { x: 0, z: -4 }, room))
      .toEqual({ ...inside, z: expect.closeTo(inside.z) });
    expect(isWalkablePosition({ ...inside, x: left.x, z: building.maxZ }, room)).toBe(false);
  });

  test("the default Startrack notice and activity boards line up to the right of the yard door", () => {
    const plan = blueprint("startrack", 19);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const { building, walls } = plan.geometry;
    const right = walls.filter(wall => wall.z === building.maxZ).at(-1);
    const doorRight = right.x - right.width / 2;
    const notice = room.items.find(item => item.kind === "clubDashboard");
    const activity = room.items.find(item => item.kind === "activityBoard");
    const noticeHalfWidth = furnitureType(notice.kind).width / 2;
    const activityHalfWidth = furnitureType(activity.kind).width / 2;

    expect(notice.x - noticeHalfWidth).toBeGreaterThan(doorRight + PLAYER.radius);
    expect(activity.x - activityHalfWidth).toBeGreaterThan(notice.x + noticeHalfWidth);
    expect(notice.z).toBeGreaterThan(building.maxZ);
    expect(activity.z).toBe(notice.z);
    expect(activity.rotation).toBe(notice.rotation);
  });

  test("movement follows overlapping rounded surfaces and an offset obstacle with arbitrary facility names", () => {
    const plan = blueprint("startrack", 17);
    const walkSurface = { shape: "roundFront", x: 2, minZ: -7, arcStartZ: -6, halfWidth: 2, radiusZ: 1, height: 0.12 };
    const area = { id: "garden", minX: 0, maxX: 4, minZ: -7, maxZ: -5, walkSurface };
    const geometry = { ...plan.geometry, facilityWalk: [area, {
      ...area, id: "raised-garden", walkSurface: { ...walkSurface, height: 0.32 },
      obstacle: { x: 2.5, z: -6.5, width: 0.6, depth: 0.15 }
    }] };
    const room = createInitialRoom("startrack", { blueprint: { ...plan, geometry } });
    expect(isWalkablePosition({ x: 2, y: .32, z: -5.7 }, room)).toBe(true);
    expect(isWalkablePosition({ x: 2.5, y: .32, z: -6.5 }, room)).toBe(false);
    expect(isWalkablePosition({ x: .3, y: 0, z: -5.2 }, room)).toBe(true);
  });

  test("a new platform kind uses its latest catalog step height in the same room", () => {
    const ledge = { kind: "gardenLedge", width: 2, depth: 2, height: 0.8, walkableHeight: 0.8 };
    const room = { ...createInitialRoom(), items: [{ id: "ledge", kind: ledge.kind, x: -2, z: 3, rotation: 0 }] };
    const below = { x: -2, z: 4.1, y: 0 }, delta = { x: 0, z: -0.2 };
    try {
      for (const limit of [0.8, 0.6, undefined]) {
        installFurnitureCatalog([...furnitureCatalog, { ...ledge, interaction: { capabilities: [], maxStepHeight: limit } }]);
        expect(moveWalker(below, delta, room, [], 0.9).y).toBe(limit === 0.8 ? 0.8 : 0);
      }
    } finally { installFurnitureCatalog(furnitureCatalog); }
  });

  test.each([-12, 15])("Star Track's side aisle at x=%s connects the entrance to the open presentation floor", x => {
    const plan = blueprint("startrack", 18);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const spawn = roomSpawn(room);
    const aisle = moveWalker(spawn, { x: x - spawn.x, z: 0 }, room);
    expect(aisle.x).toBeCloseTo(x);
    expect(isWalkablePosition({ x: 13, y: 0, z: -4.6 }, room)).toBe(false);
    const front = moveWalker(aisle, { x: 0, z: -6 - aisle.z }, room);
    expect(front.z).toBeCloseTo(-6);
    const center = moveWalker(front, { x: -front.x, z: 0 }, room);
    expect(center.x).toBeCloseTo(0);
    expect(roomZoneAt(center.x, center.z, room)).toBe("스타트렉 발표 광장");
    const presenter = moveWalker(center, { x: 0, z: -9.25 - center.z }, room);
    expect(presenter).toEqual({ x: expect.closeTo(0), y: .22, z: expect.closeTo(-9.25) });
  });

  test("a presenter can cross the curved lip, walk across the screen and return to the plaza", () => {
    const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 17);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const corner = { x: 4.3, y: 0, z: -8.3 };
    expect(isWalkablePosition(corner, room)).toBe(true);
    const presenter = moveWalker(corner, { x: 0, z: -1.1 }, room);
    expect(presenter).toEqual({ x: 4.3, y: .22, z: expect.closeTo(-9.4) });
    const across = moveWalker(presenter, { x: -7.6, z: 0 }, room);
    expect(across).toEqual({ x: expect.closeTo(-3.3), y: .22, z: expect.closeTo(-9.4) });
    const stopped = moveWalker(across, { x: 0, z: -2 }, room);
    expect(stopped.z).toBeGreaterThanOrEqual(-9.705);
    expect(stopped.z).toBeLessThan(-9.55);
    const exit = moveWalker(stopped, { x: 0, z: -7.8 - stopped.z }, room);
    expect(exit).toEqual({ x: expect.closeTo(-3.3), y: 0, z: expect.closeTo(-7.8) });
  });

  test("the earlier wall-mounted screen keeps its reserved footprint", () => {
    const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 16);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const stop = moveWalker({ x: 0, y: 0, z: -7.5 }, { x: 0, z: -2 }, room);
    expect(stop.y).toBe(0);
    const area = plan.geometry.facilityWalk.find(entry => entry.id === "screen-plinth");
    expect(stop.z).toBeGreaterThanOrEqual(area.maxZ + PLAYER.radius);
    expect(stop.z).toBeLessThan(area.maxZ + PLAYER.radius + 0.15);
  });

  test.each([[12, -10.4], [12, 10.4], [13, -10.4], [13, 10.4]])("Star Track v%i flight at x=%s connects every deck to the plaza", (version, x) => {
    const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", version);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const rows = room.items.filter(item => item.kind === "startrackCurvedBench").sort((a, b) => a.z - b.z);
    expect(rows).toHaveLength(3);
    let landing = { x, z: -3.1, y: 0 };
    const ground = { ...landing };
    const flight = [];
    for (const [index, row] of rows.entries()) {
      const reachesWing = index === 2 && version >= 13;
      const aisleZ = atX => row.z + 1.2 - .97 - 2.4 * (Math.min(Math.abs(atX), reachesWing && atX > 0 ? 14.4 : 9.6) / 9.6) ** 2;
      landing = moveWalker(landing, { x: 0, z: aisleZ(x) - landing.z }, room, flight);
      expect(landing.z).toBeCloseTo(aisleZ(x));
      expect(landing.y).toBeCloseTo(index * .84);
      let cross = landing;
      for (let i = 1; i <= 64; i++) {
        const nextX = x * (1 - 2 * i / 64);
        const nextZ = aisleZ(nextX);
        cross = moveWalker(cross, { x: nextX - cross.x, z: nextZ - cross.z }, room);
        expect(cross).toEqual({ x: expect.closeTo(nextX), z: expect.closeTo(nextZ), y: expect.closeTo(index * .84) });
      }
    }
    expect([...new Set(flight.map(p => +p.y.toFixed(2)))]).toEqual([0, .21, .42, .63, .84, 1.05, 1.26, 1.47, 1.68]);
    if (x > 0 && version === 12) {
      const extension = moveWalker(landing, { x: 0, z: 3.6 - landing.z }, room);
      const pastRack = moveWalker(extension, { x: 3, z: 0 }, room);
      expect(pastRack).toEqual({ x: expect.closeTo(13.4), z: expect.closeTo(3.6), y: expect.closeTo(1.68) });
    }
    if (x > 0 && version === 13) {
      let walker = landing;
      const xs = Array.from({ length: 34 }, (_, i) => x + i * .1);
      for (const atX of [...xs, ...xs.reverse()]) {
        const z = 4.15 - 2.4 * (atX / 9.6) ** 2 - .97;
        walker = moveWalker(walker, { x: atX - walker.x, z: z - walker.z }, room);
        expect(walker).toEqual({ x: expect.closeTo(atX), z: expect.closeTo(z), y: expect.closeTo(1.68) });
      }
    }
    expect(moveWalker(landing, { x: 0, z: ground.z - landing.z }, room)).toEqual({
      x, z: expect.closeTo(ground.z), y: 0
    });
  });

  test.each(["left", "right"])("the %s flight reaches all three tiers without a jump", side => {
    const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 16);
    const room = createInitialRoom("startrack", { blueprint: plan });
    const x = side === "left" ? -10.4 : 10.4;
    const ground = { x, y: 0, z: -4.6 };
    let walker = ground;
    const path = [];
    for (const [row, step, height] of [["bench-front", 2, .42], ["bench-middle", 7, 1.47], ["bench-back", 12, 2.52]]) {
      const landing = room.items.find(item => item.id === (step === 12 && side === "right" ? "landing-bench" : `step-${side}-${step}`));
      const rowItem = room.items.find(item => item.id === row);
      // Leave room for the player's shoulders at the outer rail on the upper landing.
      const crossingZ = landing.z - (step === 12 && side === "left" ? .12 : 0);
      walker = moveWalker(walker, { x: 0, z: crossingZ - walker.z }, room, path);
      expect(walker.y).toBeCloseTo(height);
      let onRow = walker;
      const insideX = x > 0 ? 9.1 : -9.1;
      const insideZ = crossingZ + 2.4 * (x ** 2 - insideX ** 2) / 9.6 ** 2;
      onRow = moveWalker(onRow, { x: insideX - x, z: insideZ - onRow.z }, room);
      expect(onRow).toEqual({ x: expect.closeTo(insideX), y: expect.closeTo(height), z: expect.closeTo(insideZ) });
      expect(Math.abs(onRow.z - (rowItem.z + 1.2 - 2.4 * (onRow.x / 9.6) ** 2))).toBeLessThan(.925);
    }
    expect([...new Set(path.map(p => Math.round(p.y * 100)))]).toEqual(Array.from({ length: 13 }, (_, i) => i * 21));
    expect(moveWalker(walker, { x: 0, z: ground.z - walker.z }, room)).toEqual({ ...ground, z: expect.closeTo(ground.z) });
  });

  test("a direct crossing from a lower row stops below the next tier", () => {
    const plan = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint("startrack", 16);
    const room = createInitialRoom("startrack", { blueprint: plan });
    for (const [z, y] of [[.45, .42], [2.3, 1.47]]) {
      const end = moveWalker({ x: 0, y, z }, { x: 0, z: 1.85 }, room);
      expect(end.y).toBeCloseTo(y);
      expect(end.z).toBeLessThanOrEqual(z + .925);
    }
    const rail = plan.geometry.handrails.find(entry => entry.id === "rack-front-rail");
    const [x, y, z] = rail.points[2];
    expect(isWalkablePosition({ x, y, z: z + .1 }, room)).toBe(false);
    expect(isWalkablePosition({ x, y, z: z + .85 }, room)).toBe(true);
  });

  test("movement trace preserves turns and bounded collision-approved microsteps", () => {
    const room = { ...createInitialRoom(), items: [] };
    const path = [];
    const start = { ...PLAYER.spawn, y: 0 };
    let position = moveWalker(start, { x: 0, z: -1.7 }, room, path);
    const turn = { ...position };
    position = moveWalker(position, { x: .7, z: 0 }, room, path);
    expect(path[0]).toEqual(start);
    expect(path).toContainEqual(turn);
    expect(path.at(-1)).toEqual(position);
    for (let i = 1; i < path.length; i += 1) {
      expect(Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)).toBeLessThanOrEqual(.150001);
      expect(isWalkablePosition(path[i], room)).toBe(true);
    }
  });
  test("consecutive walking steps reuse furniture elevations until the room changes", () => {
    const bench = { id: "bench", kind: "bench", x: -2, z: 4.4, rotation: 0 };
    const room = { ...createInitialRoom(), items: [bench] };
    const elevation = jest.spyOn(roomState, "placedItemElevation");
    const delta = { x: 0, z: -0.1 };
    try {
      let position = moveWalker(PLAYER.spawn, delta, room);
      position = moveWalker(position, delta, room);
      expect(position.z).toBeCloseTo(PLAYER.spawn.z - 0.2);
      expect(elevation).toHaveBeenCalledTimes(1);

      const edited = { ...room, items: [{ ...bench, z: 5.85 }] };
      expect(isWalkablePosition(position, edited)).toBe(true);
      expect(moveWalker(position, delta, edited)).toEqual(position);
      expect(elevation).toHaveBeenCalledTimes(2);
    } finally {
      elevation.mockRestore();
    }
  });

  test("the original lounge connects entrance corridor, hall and both side rooms", () => {
    const room = createInitialRoom("lounge");
    let position = { ...PLAYER.spawn };
    expect(isWalkablePosition(position, room)).toBe(true);
    position = moveWalker(position, { x: 0, z: -4.8 }, room);
    expect(position.x).toBeCloseTo(-2);
    expect(position.z).toBeCloseTo(2);
    const frontRoom = moveWalker(position, { x: 7.3, z: 0 }, room);
    expect(frontRoom.x).toBeCloseTo(5.3);
    expect(frontRoom.z).toBeCloseTo(2);
    position = moveWalker(position, { x: 0, z: -6.1 }, room);
    expect(position.z).toBeCloseTo(-4.1);
    const backRoom = moveWalker(position, { x: 7.3, z: 0 }, room);
    expect(backRoom.x).toBeCloseTo(5.3);
    expect(backRoom.z).toBeCloseTo(-4.1);
    const outside = moveWalker(position, { x: 0, z: 10.9 }, room);
    expect(outside.z).toBeCloseTo(6.8);
  });

  test("front wall, partition and outer boundary stop large movements", () => {
    const room = { ...createInitialRoom(), items: [] };
    const front = moveWalker({ x: -6, z: 7 }, { x: 0, z: -12 }, room);
    expect(front.z).toBeGreaterThanOrEqual(5.42);
    expect(front.z).toBeLessThan(5.57);
    const partition = moveWalker({ x: 0, z: 0 }, { x: 9, z: 0 }, room);
    expect(partition.x).toBeLessThanOrEqual(3.6);
    expect(partition.x).toBeGreaterThan(3.45);
    expect(moveWalker({ x: 0, z: 7 }, { x: 100, z: 0 }, room).x).toBeLessThanOrEqual(getRoomLayout(room).island.walkable.maxX - PLAYER.radius);
  });

  test("the default staircase connects the furnished 2nd floor and lets walkers return to the hall", () => {
    const room = createInitialRoom("lounge", { loungeLoft: true });
    const { stairs, mezzanine } = getRoomLayout(room);
    const x = (stairs.minX + stairs.maxX) / 2;
    const hallEntrance = moveWalker(PLAYER.spawn, { x: 0, z: -2.4 }, room);
    const start = moveWalker(hallEntrance, { x: x - hallEntrance.x, z: 0 }, room);
    expect(start.x).toBeCloseTo(x);
    expect(start.z).toBeCloseTo(4.4);
    const landing = moveWalker(start, { x: 0, z: stairs.minZ - start.z - 0.85 }, room);
    expect(landing.y).toBeCloseTo(mezzanine.height);
    expect(landing.z).toBeLessThan(stairs.minZ - 0.7);
    const across = moveWalker(landing, { x: 14, z: 0 }, room);
    expect(across.x).toBeCloseTo(x + 14);
    const edge = moveWalker(across, { x: 0, z: 3 }, room);
    expect(edge.z).toBeLessThan(mezzanine.maxZ - PLAYER.radius);
    const backAtStairs = moveWalker(across, { x: -14, z: 0 }, room);
    const returned = moveWalker(backAtStairs, { x: 0, z: start.z - backAtStairs.z }, room);
    expect(returned.y).toBe(0);
    expect(returned.z).toBeCloseTo(start.z);
  });

  test("diagonal movement slides along a wall without cutting its corner", () => {
    const room = { ...createInitialRoom(), items: [] };
    const position = moveWalker({ x: 3.2, z: 0 }, { x: 1, z: 0.6 }, room);
    expect(position.x).toBeLessThanOrEqual(3.6);
    expect(position.z).toBeCloseTo(0.6);
    expect(isWalkablePosition(position, room)).toBe(true);
    expect(isWalkablePosition({ x: getRoomLayout(room).island.surface.maxX, z: 5.1 }, room)).toBe(false);
  });

  test("furniture blocks walking while the unobstructed crash mat is walkable", () => {
    const room = createInitialRoom("climbing");
    const sofa = room.items.find(item => item.id === 'lounge-sofa');
    expect(isWalkablePosition({x:sofa.x,z:sofa.z,y:0},room)).toBe(false);
    expect(isWalkablePosition({x:-9.5,z:-4,y:0.35},room)).toBe(false);
    expect(isWalkablePosition({x:-7.2,z:0.3,y:0.385},room)).toBe(true);
    const band = createInitialRoom('band'), drums = band.items.find(item => item.kind === 'drumKit');
    expect(isWalkablePosition({x:drums.x,z:drums.z,y:0.25},band)).toBe(false);
  });

  test("invalid input cannot introduce non-finite player coordinates", () => {
    const position = { x: -2, z: 10 };
    const room = createInitialRoom();
    expect(moveWalker(position, { x: Infinity, z: 0 }, room)).toEqual(position);
    expect(isWalkablePosition({ x: NaN, z: 1 }, room)).toBe(false);
    expect(isWalkablePosition(position, room, -1)).toBe(false);
  });
});

describe("tall independent lofts", () => {
  test.each(['climbing','boardgame','dining','band','study','photo'])('%s blocks stair sides and loft edges', template => {
    const room = {...createInitialRoom(template),items:[]};
    const {stairs:s,mezzanine:m}=getRoomLayout(template);
    const onRight = s.minX > 0;
    const x=onRight?s.minX-1:s.maxX+1;
    const side=moveWalker({x,z:(s.minZ+s.maxZ)/2,y:0},{x:onRight?2:-2,z:0},room);
    if(onRight)expect(side.x).toBeLessThan(s.minX-PLAYER.radius);
    else expect(side.x).toBeGreaterThan(s.maxX+PLAYER.radius);
    expect(side.y).toBe(0);
    const middle=(m.minX+m.maxX)/2;
    const front=moveWalker({x:middle,z:m.maxZ-1,y:m.height},{x:0,z:3},room);
    expect(front.z).toBeLessThanOrEqual(m.maxZ-PLAYER.radius);
    expect(front.y).toBeCloseTo(m.height);
    expect(isWalkablePosition({x:middle,z:2,y:m.height},room)).toBe(false);
  });
  test('ground beneath a deck stays walkable and upper furniture blocks only its own floor',()=>{
    const room={...createInitialRoom('climbing'),items:[{id:'upper',kind:'table',x:4,z:-10,rotation:0,level:1}]};
    expect(isWalkablePosition({x:4,z:-10,y:0},room)).toBe(true);
    expect(isWalkablePosition({x:4,z:-10,y:getRoomLayout('climbing').mezzanine.height},room)).toBe(false);
  });
  test('furnished boardgame central aisle reaches the library without crossing a table',()=>{
    const room=createInitialRoom('boardgame');
    const p=moveWalker({x:0,z:4.2,y:0},{x:0,z:-12.7},room);
    expect(p.z).toBeCloseTo(-8.5);expect(p.y).toBe(0);
    expect(isWalkablePosition({x:0.45,z:-9.8,y:0},room)).toBe(false);
  });
  test('scaled climbing mat lifts the walker 38.5cm then returns to floor',()=>{
    const room=createInitialRoom('climbing');
    let p=moveWalker({x:-5.8,z:0.3,y:0},{x:-1.4,z:0},room);
    expect(p.x).toBeCloseTo(-7.2);expect(p.y).toBeCloseTo(0.385);
    expect(isWalkablePosition({...p,y:0},room)).toBe(false);
    p=moveWalker(p,{x:1.4,z:0},room);expect(p.y).toBe(0);
  });
});

test("large lounge rugs allow walking across their whole surface", () => {
  const room = { ...createInitialRoom("boardgame"), items: [
    { id: "rug", kind: "loungeRug", x: 4.8, z: -2.2, rotation: 0 }
  ] };
  const position = moveWalker({ x: 4.8, z: 2 }, { x: 0, z: -7 }, room);
  expect(position.z).toBeCloseTo(-5);
  expect(position.y).toBe(0);
});


test.each(["lounge", "climbing", "boardgame", "dining", "band", "study", "photo"].flatMap(template =>
  [9, 10, 11].map(version => [template, version])))("%s v%s stops at its exterior boundary and never enters the street", (template, version) => {
  const room = { ...createInitialRoom(template), version, items: [] };
  const layout = getRoomLayout(room);
  const exterior = layout.island.walkable;
  expect(isWalkablePosition(PLAYER.spawn, room)).toBe(true);
  expect(isWalkablePosition({ x: -2, z: 10 }, room)).toBe(true);
  expect(isWalkablePosition({ x: -2, z: 14 }, room)).toBe(true);
  const end = moveWalker(PLAYER.spawn, { x: 0, z: 20 }, room);
  expect(end.z).toBeLessThanOrEqual(exterior.maxZ - PLAYER.radius);
  expect(end.z).toBeGreaterThan(exterior.maxZ - 0.5);
  const right = moveWalker(PLAYER.spawn, { x: 30, z: 0 }, room);
  expect(right.x).toBeLessThanOrEqual(exterior.maxX - PLAYER.radius);
  expect(right.x).toBeGreaterThan(exterior.maxX - 0.5);
  const left = moveWalker(PLAYER.spawn, { x: -30, z: 0 }, room);
  expect(left.x).toBeGreaterThanOrEqual(exterior.minX + PLAYER.radius);
  expect(left.x).toBeLessThan(exterior.minX + 0.5);
});

describe("current exterior terraces", () => {
  test.each(["lounge", "climbing", "boardgame", "dining", "band", "study", "photo"])("%s connects the enlarged front garden and back lawn", (template) => {
    const room = createInitialRoom(template);
    const { building, island } = getRoomLayout(room);
    const frontZ = building.maxZ + 15;
    const backZ = building.minZ - 10;
    const sideX = building.maxX + 6;
    let walker = { ...PLAYER.spawn };
    for (const target of [
      { x: walker.x, z: frontZ, zone: "앞마당 정원" },
      { x: sideX, z: frontZ, zone: "앞마당 정원" },
      { x: sideX, z: building.minZ + 2, zone: "옆마당 산책길" },
      { x: sideX, z: backZ, zone: "뒷마당" },
      { x: 0, z: backZ, zone: "뒷마당" }
    ]) {
      walker = moveWalker(walker, { x: target.x - walker.x, z: target.z - walker.z }, room);
      expect(walker.x).toBeCloseTo(target.x);
      expect(walker.z).toBeCloseTo(target.z);
      expect(roomZoneAt(walker.x, walker.z, room)).toBe(target.zone);
    }
    expect(canPlace({ id: "garden-bench", kind: "bench", x: 0, z: backZ, rotation: 0 }, room.items, room)).toBe(true);
    expect(isWalkablePosition({ x: 0, z: island.surface.minZ + 1 }, room)).toBe(false);
  });

  test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s shares the exterior plan with editable island grounds", template => {
    const room = createInitialRoom(template);
    const { building, entrance, terrace, mezzanine } = getRoomLayout(room);
    expect(entrance).toEqual({ ...ENTRANCE, minX: building.minX, maxX: building.maxX });
    expect(terrace).toEqual({
      minX: building.minX, maxX: building.maxX, minZ: building.maxZ, maxZ: building.maxZ + 5.6,
      fixtures: [building.minX + 2.1, building.maxX - 2.1].map(x => ({
        x, z: building.maxZ + 4.65, width: 3.2, depth: 1.2
      }))
    });
    expect(getRoomLayout({ ...room, version: 10 }).terrace).toBeUndefined();
    expect(getRoomLayout({ ...room, version: 12 }).terrace).toEqual(terrace);
    expect(canPlace({ id: "outside", kind: "stool", x: 0, z: 9, rotation: 0 }, [], room)).toBe(true);
    expect(isWalkablePosition({ x: -2, z: 9.5, y: mezzanine.height }, room)).toBe(false);
    expect(roomZoneAt(-2, 6.8, room)).toBe("현관 앞 마당");
    expect(roomZoneAt(-2, 9.5, room)).toBe("야외 테라스");
  });

  test("unknown and original lounge layouts do not acquire a terrace", () => {
    expect(getRoomLayout("lounge").terrace).toBeUndefined();
    expect(getRoomLayout("unknown").terrace).toBeUndefined();
  });

  test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s keeps the furnished door passage open to the terrace and back", template => {
    const room = createInitialRoom(template);
    let position = moveWalker({ x: -2, z: 4.2, y: 0 }, { x: 0, z: 5.3 }, room);
    expect(position.x).toBeCloseTo(-2);
    expect(position.z).toBeCloseTo(9.5);
    expect(position.y).toBe(0);
    position = moveWalker(position, { x: 0, z: -5.3 }, room);
    expect(position.z).toBeCloseTo(4.2);
    expect(position.y).toBe(0);
  });

  test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s blocks terrace fixtures and allows stepping onto the lawn", template => {
    const room = createInitialRoom(template);
    const { terrace } = getRoomLayout(room);
    for (const fixture of terrace.fixtures) {
      expect(isWalkablePosition({ x: fixture.x, z: fixture.z, y: 0 }, room)).toBe(false);
      const stop = moveWalker({ x: fixture.x, z: 8.4, y: 0 }, { x: 0, z: 3 }, room);
      const limit = fixture.z - fixture.depth / 2 - PLAYER.radius;
      expect(stop.z).toBeLessThanOrEqual(limit);
      expect(stop.z).toBeGreaterThan(limit - 0.16);
    }
    for (const x of [terrace.minX + PLAYER.radius / 2, terrace.maxX - PLAYER.radius / 2]) {
      expect(isWalkablePosition({ x, z: 8.6, y: 0 }, room)).toBe(true);
    }
    expect(isWalkablePosition({ x: -2, z: terrace.maxZ - PLAYER.radius / 2, y: 0 }, room)).toBe(true);
  });
});

describe("independent themed floor plans", () => {
  test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s connects its furnished entrance to the loft and back", (template) => {
    const room = createInitialRoom(template);
    const { stairs, mezzanine } = getRoomLayout(template);
    const stairX = (stairs.minX + stairs.maxX) / 2;
    const loftX = (mezzanine.minX + mezzanine.maxX) / 2;
    const landingZ = stairs.minZ - 0.65;
    let position = moveWalker(PLAYER.spawn, { x: 0, z: 4.2 - PLAYER.spawn.z }, room);
    expect(position.z).toBeCloseTo(4.2);
    position = moveWalker(position, { x: stairX - position.x, z: 0 }, room);
    expect(position.x).toBeCloseTo(stairX);
    position = moveWalker(position, { x: 0, z: landingZ - position.z }, room);
    expect(position.z).toBeCloseTo(landingZ);
    expect(position.y).toBeCloseTo(mezzanine.height);
    position = moveWalker(position, { x: loftX - position.x, z: 0 }, room);
    expect(position.x).toBeCloseTo(loftX);
    expect(position.y).toBeCloseTo(mezzanine.height);
    position = moveWalker(position, { x: stairX - position.x, z: 0 }, room);
    position = moveWalker(position, { x: 0, z: 4.2 - position.z }, room);
    expect(position.z).toBeCloseTo(4.2);
    expect(position.y).toBe(0);
    position = moveWalker(position, { x: PLAYER.spawn.x - position.x, z: 0 }, room);
    position = moveWalker(position, { x: 0, z: PLAYER.spawn.z - position.z }, room);
    expect(position.x).toBeCloseTo(PLAYER.spawn.x);
    expect(position.z).toBeCloseTo(PLAYER.spawn.z);
  });
});

describe("movable raised surfaces", () => {
  test("moving and deleting a crash mat updates height at its actual position in another theme", () => {
    const mat = { id: "portable-mat", kind: "crashMat", x: -6, z: 0, rotation: 0 };
    const room = { ...createInitialRoom("lounge"), items: [mat] };
    let position = moveWalker({ x: -3.2, z: 0, y: 0 }, { x: -2, z: 0 }, room);
    expect(position.x).toBeCloseTo(-5.2);
    expect(position.y).toBeCloseTo(0.35);
    const moved = { ...room, items: [{ ...mat, z: -3 }] };
    expect(isWalkablePosition({ ...position, y: 0 }, moved)).toBe(true);
    expect(isWalkablePosition(position, moved)).toBe(false);
    expect(isWalkablePosition({ x: -6, z: -3, y: 0.35 }, moved)).toBe(true);
    position = moveWalker(position, { x: 0.2, z: 0 }, moved);
    expect(position.y).toBe(0);
    const deleted = { ...moved, items: [] };
    expect(isWalkablePosition({ x: -6, z: -3, y: 0 }, deleted)).toBe(true);
    expect(isWalkablePosition({ x: -6, z: -3, y: 0.35 }, deleted)).toBe(false);
  });

  test("rotating a rectangular mat rotates the raised walking footprint", () => {
    const mat = { id: "mat", kind: "crashMat", x: -6, z: 0, rotation: 0 };
    const room = { ...createInitialRoom("lounge"), items: [mat] };
    expect(isWalkablePosition({ x: -4.3, z: 0, y: 0.35 }, room)).toBe(true);
    const rotated = { ...room, items: [{ ...mat, rotation: 1 }] };
    expect(isWalkablePosition({ x: -4.3, z: 0, y: 0 }, rotated)).toBe(true);
    expect(isWalkablePosition({ x: -6, z: 1.7, y: 0.35 }, rotated)).toBe(true);
  });

  test("stage supports lift instruments and keep their collision while the free stage remains walkable", () => {
    const platform = { id: "stage", kind: "rehearsalStage", x: 3, z: 0, rotation: 0 };
    const drums = { id: "drums", kind: "drumKit", x: 3, z: -0.3, rotation: 0 };
    const room = { ...createInitialRoom("study"), items: [platform, drums] };
    expect(placedItemElevation(drums, room)).toBeCloseTo(0.25);
    let position = moveWalker({ x: 3, z: 2.7, y: 0 }, { x: 0, z: -1.2 }, room);
    expect(position.z).toBeCloseTo(1.5);
    expect(position.y).toBeCloseTo(0.25);
    expect(isWalkablePosition(position, room)).toBe(true);
    expect(isWalkablePosition({ x: 3, z: -0.3, y: 0.25 }, room)).toBe(false);
    position = moveWalker(position, { x: 0, z: -1 }, room);
    expect(position.z).toBeGreaterThan(1.24);
    const cleared = { ...room, items: [platform] };
    position = moveWalker(position, { x: 0, z: -1 }, cleared);
    expect(position.z).toBeLessThan(0.5);
    expect(position.y).toBeCloseTo(0.25);
    const moved = { ...room, items: [{ ...platform, x: -6 }, drums] };
    expect(placedItemElevation(drums, moved)).toBe(0);
    expect(isWalkablePosition({ x: 3, z: 1.5, y: 0 }, moved)).toBe(true);
    expect(isWalkablePosition({ x: 3, z: -0.3, y: 0 }, moved)).toBe(false);
  });
});
