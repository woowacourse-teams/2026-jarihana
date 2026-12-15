/** @jest-environment node */
import { apiRequest, createApiClient } from "../../shared/api/index.js";
import { fetchDefaultSpaceBlueprint, fetchFurnitureCatalog, fetchGroupSpace, fetchSpaceTemplates, MAX_SPACE_BYTES, saveGroupSpace } from "./api.js";

jest.mock("../../shared/api/index.js", () => ({
  ...jest.requireActual("../../shared/api/index.js"), apiRequest: jest.fn()
}));

const seeded = require("../../../tests/fixtures/clubhouse-seeds.cjs").blueprint;
const emptySpace = { ...seeded("lounge", 11), room: null, revision: 0, canEdit: true, updatedAt: null };
const reply = (data, status = 200, code) => new Response(JSON.stringify({
  success: !code, data: code ? null : data, error: code ? { code, message: "server detail" } : null
}), { status, headers: { "content-type": "application/json" } });
let wire;
beforeEach(() => {
  wire = jest.fn().mockImplementation(() => Promise.resolve(reply(emptySpace)));
  const client = createApiClient({ baseUrl: "https://app.test/api/", fetch: wire,
    cookieSource: () => "XSRF-TOKEN=space%2Btoken" });
  apiRequest.mockImplementation((path, options) => client.request(path, options));
});

test("GET reads the selected group's space with the authenticated cookie transport", async () => {
  expect(await fetchGroupSpace(41)).toEqual(emptySpace);
  expect(wire).toHaveBeenCalledTimes(1);
  const request = wire.mock.calls[0][0];
  expect(request.url).toBe("https://app.test/api/groups/41/space");
  expect(request.method).toBe("GET");
  expect(request.credentials).toBe("include");
});

test("PUT sends room and expectedRevision with CSRF and validates the saved response", async () => {
  const room = { version: 8, name: "우리 아지트" };
  const saved = { room, revision: 3, canEdit: true, updatedAt: "2026-11-09T14:30:00" };
  let sentBody;
  wire.mockImplementationOnce(async (request) => { sentBody = await request.clone().json(); return reply(saved); });
  expect(await saveGroupSpace(42, { room, expectedRevision: 2 })).toEqual(saved);
  const request = wire.mock.calls[0][0];
  expect(request.url).toBe("https://app.test/api/groups/42/space");
  expect(request.method).toBe("PUT");
  expect(request.credentials).toBe("include");
  expect(request.headers.get("X-XSRF-TOKEN")).toBe("space+token");
  expect(sentBody).toEqual({ room, expectedRevision: 2 });
});

test("the theme list accepts published keys and optional card images without loading geometry", async () => {
  const catalog = { templates: [{ id: "new-map", name: "새 도면", description: "", facility: "", imageUrl: null }] };
  wire.mockResolvedValueOnce(reply(catalog));
  expect(await fetchSpaceTemplates()).toEqual(catalog);
  expect(wire.mock.calls[0][0].url).toBe("https://app.test/api/group-spaces/blueprints");
});

test("default geometry is read separately and PUT sends only its reference", async () => {
  const bounds = { minX: -10, maxX: 10, minZ: -8, maxZ: 5 };
  const geometry = { building: { ...bounds, height: 7 }, entrance: bounds, walls: [], clearPaths: [] };
  const blueprintRef = { templateKey: "lounge", version: 13 };
  const release = { ...seeded("lounge"), blueprintRef, geometry };
  wire.mockResolvedValueOnce(reply(release));
  expect(await fetchDefaultSpaceBlueprint("lounge")).toEqual(release);
  expect(wire.mock.calls[0][0].url).toBe("https://app.test/api/group-spaces/blueprints/lounge/default");
  const room = { template: "lounge", version: 11 };
  let body;
  wire.mockImplementationOnce(async request => {
    body = await request.clone().json();
    return reply({ ...emptySpace, room, revision: 1, geometry, blueprintRef });
  });
  const saved = await saveGroupSpace(42, { room, expectedRevision: 0, blueprintRef });
  expect(saved.geometry).toEqual(geometry);
  expect(body).toEqual({ room, expectedRevision: 0, blueprintRef });
  wire.mockImplementationOnce(async request => { body = await request.clone().json(); return reply(saved); });
  await saveGroupSpace(42, { room, expectedRevision: 1, blueprintRef, replaceLayout: true });
  expect(body).toEqual({ room, expectedRevision: 1, blueprintRef, replaceLayout: true });
});

test("a Startrack blueprint keeps its lower library, freestanding platforms and seat poses", async () => {
  const area = { minX: -2, maxX: 2, minZ: -4, maxZ: -1 };
  const walkSurface = { ...area, shape: "rect", height: 0.28 };
  const seat = { floor: 0, surfaceY: 0.5, yaw: Math.PI / 2 };
  const geometry = {
    ...emptySpace.geometry,
    mezzanine: { ...area, height: 3.8 }, stairs: { ...area, height: 3.8, steps: 20, ascendingToward: "maxZ" },
    mezzaninePaths: [], pillars: [], railings: [], stairRails: [], groundWalkAreas: [area], groundObstacles: [],
    facilityWalk: [area, { level: 1, walkSurface }], seatAnchors: { "library-seat": seat },
    grandstandCamera: { x: 0, z: 1, targetX: 3, targetZ: 1 },
    floorLabels: [{ title: "라이브러리 · 12층", x: 0, z: -2, elevation: 0 }]
  };
  const release = { ...emptySpace, defaultRoom: { ...emptySpace.defaultRoom, template: "startrack" },
    blueprintRef: { templateKey: "startrack", version: 19 }, spawn: { x: 0, y: 3.8, z: 1 }, geometry };
  wire.mockResolvedValueOnce(reply(release));
  expect(await fetchGroupSpace(41)).toMatchObject({ geometry, spawn: release.spawn });

  for (const patch of [
    { facilityWalk: [{ walkSurface: { ...walkSurface, minX: walkSurface.maxX } }] },
    { facilityWalk: [{ level: 2, walkSurface }] },
    { groundWalkAreas: [{ ...area, minX: area.maxX }] },
    { stairs: { ...geometry.stairs, ascendingToward: "east" } },
    { seatAnchors: { "library-seat": { ...seat, surfaceY: seat.floor - 0.01 } } }
  ]) {
    wire.mockResolvedValueOnce(reply({ ...release, geometry: { ...geometry, ...patch } }));
    await expect(fetchGroupSpace(41)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
});

test.each([[409, "GROUP_SPACE_CONFLICT"], [403, "GROUP_SPACE_FORBIDDEN"]])(
  "HTTP %s preserves its code and status without retrying a write", async (status, code) => {
    wire.mockImplementation(() => Promise.resolve(reply(null, status, code)));
    await expect(saveGroupSpace(41, { room: { version: 8 }, expectedRevision: 0 })).rejects.toMatchObject({ status, code });
    expect(wire).toHaveBeenCalledTimes(1);
  }
);

test.each([{ ...emptySpace, spawn: null }, { ...emptySpace, revision: -1 }, { ...emptySpace, room: [] },
  { ...emptySpace, canEdit: "true" }, { ...emptySpace, revision: 2 }])(
  "invalid server state cannot become an editable fallback", async (data) => {
    wire.mockImplementationOnce(() => Promise.resolve(reply(data)));
    await expect(fetchGroupSpace(41)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
);

test("UTF-8 room payload exceeding the server limit is rejected before sending", () => {
  const room = { text: "가".repeat(Math.ceil(MAX_SPACE_BYTES / 3)) };
  expect(() => saveGroupSpace(41, { room, expectedRevision: 0 })).toThrow("2MB");
  expect(wire).not.toHaveBeenCalled();
});

test("fixed Star Track seats are sent alongside a full room without consuming its byte allowance", async () => {
  const seat = { id: "map-seat", kind: "startrackFloorSeat", x: -2, z: 3, rotation: 0 };
  const room = { text: "x".repeat(MAX_SPACE_BYTES - 27), items: [seat] };
  const request = { room, expectedRevision: 3 };
  expect(() => saveGroupSpace(41, request)).toThrow("2MB");
  let sentBody;
  wire.mockImplementationOnce(async (request) => {
    sentBody = await request.clone().json();
    return reply({ room: sentBody.room, revision: 4, canEdit: true, updatedAt: "2026-11-09T14:30:00" });
  });
  await saveGroupSpace(41, { ...request, fixedItemIds: new Set([seat.id]) });
  expect(sentBody).toEqual({ room, expectedRevision: 3 });
});

test("memory links use ASCII host and encoded path on the wire without changing the draft", async () => {
  const memory = Object.freeze({ id: "photo", kind: "memory", link: "https://한글.example/기록" });
  const room = Object.freeze({ version: 8, items: Object.freeze([memory]) });
  let sentBody;
  wire.mockImplementationOnce(async (request) => {
    sentBody = await request.clone().json();
    return reply({ room: sentBody.room, revision: 1, canEdit: true, updatedAt: "2026-11-09T14:30:00" });
  });
  await saveGroupSpace(41, { room, expectedRevision: 0 });
  expect(sentBody.room.items[0].link).toBe("https://xn--bj0bj06e.example/%EA%B8%B0%EB%A1%9D");
  expect(room.items[0]).toBe(memory);
  expect(memory.link).toBe("https://한글.example/기록");
});

test.each(["javascript:alert(1)", "https://user:secret@example.com/private", "not a url"])(
  "link serialization does not repair an invalid link %s into an accepted one", async (link) => {
    const room = { version: 8, items: [{ kind: "memory", link }] };
    let sentBody;
    wire.mockImplementationOnce(async (request) => {
      sentBody = await request.clone().json();
      return reply(null, 400, "INVALID_GROUP_SPACE");
    });
    await expect(saveGroupSpace(41, { room, expectedRevision: 0 })).rejects.toMatchObject({ status: 400 });
    expect(sentBody.room.items[0].link).toBe(link);
  }
);

test("the public catalog includes retired kinds and rejects duplicate or malformed definitions", async () => {
  const { furnitureCatalog, spaceCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const retired = { ...furnitureCatalog.find(item => item.kind === "bookshelf"), placeable: false };
  const sofa = furnitureCatalog.find(item => item.kind === "sofa");
  const planter = furnitureCatalog.find(item => item.kind === "startrackPlanterBench");
  const inert = furnitureCatalog.find(item => !item.interaction);
  wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items: [retired, sofa, inert, planter] }));
  const { interactionCatalogVersion, items } = await fetchFurnitureCatalog();
  expect(interactionCatalogVersion).toBe(1);
  expect(items[0]).toMatchObject({ kind: retired.kind, placeable: false, interaction: { surface: { slots: 4 }, storage: { capacity: 8 } } });
  expect(items[1].interaction).toEqual({ capabilities: ["seatable"], seatCount: 3, topHeight: .675 });
  expect(items[2]).not.toHaveProperty("interaction");
  expect(items[3].interaction.seatPositions).toEqual(planter.interaction.seatPositions);
  expect(items[3].interaction.seatPositions).toHaveLength(6);
  expect(items[3].interaction).toMatchObject({ topHeight: .49, roundTop: true });
  expect(wire.mock.calls[0][0].url).toBe("https://app.test/api/group-spaces/furniture-catalog");
  expect(wire.mock.calls[0][0].cache).toBe("no-cache");
  const curved = { ...retired, curveRise: -retired.depth / 2 };
  wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items: [curved] }));
  expect((await fetchFurnitureCatalog()).items[0].curveRise).toBe(curved.curveRise);
  const wing = { ...retired, width: 3.2, depth: 2.833333333333, curveRise: 1 / 15, curveCenterX: 12.8 };
  wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items: [wing] }));
  expect((await fetchFurnitureCatalog()).items[0]).toMatchObject({ curveCenterX: 12.8, curveRise: 1 / 15 });
  const limited = { ...planter, walkableHeight: 0.75, interaction: { ...planter.interaction, seatCount: 2, maxStepHeight: 0.75 } };
  wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items: [limited] }));
  expect((await fetchFurnitureCatalog()).items[0].interaction).toEqual(limited.interaction);
  for (const items of [[], [retired, retired], [{ ...retired, surfaces: null }], [{ ...retired, curveRise: -retired.depth }],
    [{ ...wing, depth: 2 }], [{ ...retired, curveCenterX: 3 }],
    [{ ...limited, walkableHeight: undefined }], [{ ...limited, interaction: { ...limited.interaction, maxStepHeight: -1 } }],
    [{ ...planter, interaction: { ...planter.interaction, seatPositions: [[0, 1]] } }],
    [{ ...planter, interaction: { ...planter.interaction, topHeight: 0 } }],
    [{ ...sofa, interaction: { ...sofa.interaction, seatCount: 65 } }]]) {
    wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items }));
    await expect(fetchFurnitureCatalog()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
  wire.mockResolvedValueOnce(reply({ ...spaceCatalog, items: [inert], interactionCatalogVersion: undefined }));
  await expect(fetchFurnitureCatalog()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

test("the same catalog request reads versioned portable rules including disabled items and empty kinds", async () => {
  const { spaceCatalog } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const camera = { ...spaceCatalog.portableItems.camera, portable: false, camera: false };
  const portableItems = { ...spaceCatalog.portableItems, camera };
  const payload = { ...spaceCatalog, portableItems };
  wire.mockResolvedValueOnce(reply(payload));
  const catalog = await fetchFurnitureCatalog();
  expect(catalog.portableItems).toEqual(portableItems);
  expect(catalog.portableItems.coffee).toMatchObject({ portable: true, throwable: true, consumable: true, emptyKind: "cup" });
  expect(wire).toHaveBeenCalledTimes(1);
  expect(wire.mock.calls[0][0].url).toBe("https://app.test/api/group-spaces/furniture-catalog");
  for (const invalid of [{ portableCatalogVersion: undefined }, { portableCatalogVersion: 2 }, { portableItems: undefined },
    { portableItems: { camera: { ...camera, portable: "false" } } }, { portableItems: { camera: { ...camera, emptyKind: "" } } }]) {
    wire.mockResolvedValueOnce(reply({ ...payload, ...invalid }));
    await expect(fetchFurnitureCatalog()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
});

test("resaving a stored memory preserves its exact link string", async () => {
  const memory = { id: "memory", kind: "memory", link: "https://Example.com" };
  const room = { items: [memory] };
  let sent;
  wire.mockImplementationOnce(async request => {
    sent = await request.json();
    return reply({ ...emptySpace, room, revision: 2 });
  });
  await saveGroupSpace(41, { room, expectedRevision: 1 }, room);
  expect(sent.room.items).toEqual([memory]);
});
