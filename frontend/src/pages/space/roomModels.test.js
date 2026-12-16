import * as THREE from "three";
import { climbingPanelBacking, createFurniture, createRoomShell, disposeObject } from "./roomModels";
import { populateStartrackCrew } from "./startrackCrewAvatar/populate";
import seatModelAnchors from "./seatModelAnchors.json";
import { blueprint, compactStageSeats, templateKeys } from "../../../tests/fixtures/clubhouse-seeds.cjs";
import { curveCenterAt } from "../../features/group-space/curveProfile";
import { furnitureFootprint } from "./curvedFootprint";
import { boundsForBox, contains, getRoomLayout } from "./roomLayout";
import { addConcreteFloor, createInteriorEnvelope } from "./startrackFloor/buildingDetails";
import { createStartrackFloor } from "./startrackFloor/scene";
import { createStartrackModel } from "./startrackFloor/startrackModel";
import { createProjectorSurface } from "./projectorSurface";
import { itemInteraction, nearestSeat } from "./walkInteractions";
import { buildingBounds, mechanicalDoor, planPoint, publicPartitions, restroomEntrances, rooms } from "./startrackFloor/floorPlan";
import * as surfaceMaps from "./startrackFloor/surfaceMaps";
import { CATALOG, assetType, canPlace, createInitialRoom, footprint, validateRoom, placedItemElevation } from "./roomState";

jest.mock("./startrackCrewAvatar/populate", () => ({ populateStartrackCrew: jest.fn() }));

test.each([true, false])("loads all 77 figures once with the bench (compact %s)", async compact => {
  const render = jest.fn();
  const bench = createFurniture("startrackCrewBench", { render, compact });
  try {
    const crew = bench.getObjectByName("startrack-crew-figures");
    expect(bench.children.filter(child => child.isPointLight)).toHaveLength(3);
    await new Promise(resolve => setTimeout(resolve, 0));
    const calls = populateStartrackCrew.mock.calls.filter(([child]) => child === crew);
    expect(calls).toHaveLength(1);
    const [[, positions, textureScale, redraw]] = calls;
    expect(positions).toHaveLength(77);
    expect(new Set(positions.map(({ id }) => id)).size).toBe(77);
    expect(textureScale).toBe(compact ? 0.5 : 1);
    expect(redraw).toBe(render);
  } finally {
    disposeObject(bench);
  }
});

test.each([[undefined, "generic"], ["study", "study"]])("a new blueprint renders its own geometry with architecture style %s", (architectureStyle, expectedStyle) => {
  const source = blueprint("study");
  const plan = {
    ...source,
    blueprintRef: { templateKey: "atrium", version: 1 },
    geometry: { ...source.geometry, architectureStyle },
    defaultRoom: { ...source.defaultRoom, template: "atrium" }
  };
  const shell = createRoomShell(createInitialRoom("atrium", { blueprint: plan }));
  try {
    expect(shell.getObjectByName(`${expectedStyle}-building`)).toBeDefined();
    const floor = shell.getObjectByName("floor-slab");
    expect(floor.geometry.parameters.width).toBeCloseTo(plan.geometry.building.maxX - plan.geometry.building.minX);
    expect(shell.getObjectByName("rail-baluster")).toBeDefined();
    expect(Boolean(shell.getObjectByName("study-glass-balustrade"))).toBe(architectureStyle === "study");
  } finally { disposeObject(shell); }
});

test("band ceiling absorbers use their own editable model and survive a room round trip", () => {
  const room = createInitialRoom("band");
  const cloud = room.items.find(item => item.kind === "acousticCloud");
  const catalog = CATALOG.find(item => item.kind === cloud.kind);
  const model = createFurniture(cloud.kind, { color: cloud.color });
  try {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(catalog.mount).toBe("ceiling");
    expect(size.toArray()).toEqual([catalog.width, catalog.height, catalog.depth].map(value => expect.closeTo(value)));
    expect(model.children.filter(child => child.name === "ceiling-fabric-absorber")).toHaveLength(4);
    const edited = { ...cloud, scaleX: 0.9, color: "#665e78" };
    const items = room.items.map(item => item.id === edited.id ? edited : item);
    expect(canPlace(edited, items, room)).toBe(true);
    expect(validateRoom(JSON.parse(JSON.stringify({ ...room, items }))).items).toContainEqual(edited);
  } finally { disposeObject(model); }
});

test("the music console fits its placement footprint and every template has an accessible saved console", () => {
  const model = createFurniture("musicConsole");
  const catalog = CATALOG.find((item) => item.kind === "musicConsole");
  try {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    expect(size.x).toBeLessThanOrEqual(catalog.width + 0.001);
    expect(size.z).toBeLessThanOrEqual(catalog.depth);
    expect(model.getObjectByName("music-console-vinyl")).toBeDefined();
    for (const id of templateKeys) {
      const room = createInitialRoom(id, { blueprint: blueprint(id) });
      const consoles = room.items.filter((item) => item.kind === "musicConsole");
      expect(consoles).toHaveLength(1);
      const [console] = consoles;
      expect(contains(getRoomLayout(room).building, boundsForBox({ ...console, ...footprint(console) }))).toBe(true);
      expect({ template: id, valid: canPlace(console, room.items, room) }).toEqual({ template: id, valid: true });
      expect(validateRoom(room).items).toEqual(expect.arrayContaining([console]));
    }
  } finally { disposeObject(model); }
});

test.each([
  [11, "startrackBench", 0.45, [0.5, 1.1, 1.7], 2.4],
  [12, "startrackCurvedBench", 2.4, [0.5, 1.34, 2.18], 2.81]
])("Star Track v%i keeps its published seat curvature, heights and orientation toward the screen", (version, kind, sweep, heights, railTop) => {
  const plan = blueprint("startrack", version);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const shell = createRoomShell(room);
  const bench = createFurniture(kind);
  try {
    shell.updateMatrixWorld(true);
    const screen = shell.getObjectByName("presentation-screen");
    const screenNormal = screen.getWorldDirection(new THREE.Vector3());
    const display = screen.getWorldPosition(new THREE.Vector3());
    const plinth = new THREE.Box3().setFromObject(shell.getObjectByName("screen-plinth"));
    const screenFootprint = plan.geometry.facilityWalk.find(area => area.id === "screen-plinth");
    expect(contains(screenFootprint, {
      minX: plinth.min.x, maxX: plinth.max.x, minZ: plinth.min.z, maxZ: plinth.max.z
    })).toBe(true);
    expect(screen.geometry.parameters.width / screen.geometry.parameters.height).toBeCloseTo(16 / 9);
    const frame = new THREE.Box3().setFromObject(shell.getObjectByName("display-frame"));
    expect(frame.max.x - frame.min.x).toBeCloseTo(8.6);
    expect(frame.max.y - frame.min.y).toBeCloseTo(screen.geometry.parameters.height + 0.08);
    expect(frame.max.z).toBeLessThan(plinth.min.z);
    expect(frame.max.y).toBeLessThan(new THREE.Box3().setFromObject(shell.getObjectByName("header-flange")).min.y);
    expect(frame.min.y).toBeCloseTo(0.29);
    expect(shell.getObjectByName("roller-blind")).toBeDefined();
    expect(shell.getObjectByName("building-entrance")).toBeUndefined();
    expect(shell.getObjectByName("clubhouse-mezzanine")).toBeUndefined();
    const rail = shell.getObjectByName("bleacher-back-rail");
    expect(new THREE.Box3().setFromObject(rail).max.y).toBeCloseTo(railTop + 0.0275);
    const glazing = shell.getObjectByName("bleacher-window-band");
    expect(glazing.userData.walkthroughOnly).toBe(true);
    expect(glazing.getObjectByName("bleacher-panoramic-glass").material.transparent).toBe(true);
    const windowBounds = new THREE.Box3().setFromObject(glazing);
    const reserved = plan.geometry.facilityWalk.find(area => area.id === "rear-planter");
    expect(windowBounds.min.x).toBeCloseTo(reserved.minX);
    expect(windowBounds.max.x).toBeCloseTo(reserved.maxX);
    expect(windowBounds.min.z).toBeGreaterThanOrEqual(reserved.minZ);
    expect(windowBounds.max.z).toBeLessThanOrEqual(reserved.maxZ);
    const approaches = new THREE.Box3().setFromObject(shell.getObjectByName("campus-entry-clerestories"));
    expect(approaches.min.y).toBeGreaterThan(2.4);
    expect(approaches.min.x).toBeLessThan(windowBounds.min.x);
    expect(approaches.max.x).toBeGreaterThan(windowBounds.max.x);
    const offices = shell.getObjectByName("pangyo-campus-offices");
    expect(offices.userData.walkthroughOnly).toBe(true);
    const walkable = plan.geometry.island.walkable;
    const blocks = offices.getObjectByName("campus-curtain-walls");
    blocks.geometry.computeBoundingBox();
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < blocks.count; i++) {
      blocks.getMatrixAt(i, matrix);
      const bounds = blocks.geometry.boundingBox.clone().applyMatrix4(matrix);
      expect(bounds.max.x < walkable.minX || bounds.min.x > walkable.maxX || bounds.min.z > walkable.maxZ).toBe(true);
    }
    expect(plan.geometry.walls.every(wall => wall.z === plan.geometry.building.minZ)).toBe(true);
    expect(seatModelAnchors[kind].seats).toHaveLength(10);
    expect(shell.getObjectByName("ventilation-duct").parent.userData.walkthroughOnly).toBe(true);

    const rows = room.items.filter(item => item.kind === bench.name);
    expect(rows).toHaveLength(3);
    const ray = new THREE.Raycaster();
    const seat = bench.getObjectByName("curved-bench-seat");
    const seatSize = new THREE.Box3().setFromObject(seat).getSize(new THREE.Vector3());
    expect(seatSize.x).toBeCloseTo(19.2);
    expect(seatSize.z).toBeCloseTo(sweep + 0.70);
    for (const x of [-9.58, -4.8, 0, 4.8, 9.58]) {
      const center = sweep * ((x / 9.6) ** 2 - 0.5);
      for (const side of [-1, 1]) {
        ray.set(new THREE.Vector3(x, 1, center + side * 0.33), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(seat)[0]?.point.y).toBeCloseTo(0.5);
        ray.ray.origin.z = center + side * 0.37;
        expect(ray.intersectObject(seat)).toHaveLength(0);
      }
    }
    const seatHeights = [];
    for (const row of rows) {
      bench.position.set(row.x, placedItemElevation(row, room), row.z);
      bench.rotation.y = row.rotation * Math.PI / 2;
      bench.scale.y = row.scaleY ?? 1;
      bench.updateMatrixWorld(true);
      expect(bench.getWorldDirection(new THREE.Vector3()).dot(screenNormal)).toBeCloseTo(-1);
      expect(screenNormal.dot(bench.position.clone().sub(display))).toBeGreaterThan(0);
      for (const anchor of seatModelAnchors[kind].seats) {
        const top = bench.localToWorld(new THREE.Vector3(anchor.x, anchor.y, anchor.z));
        ray.set(top.clone().add(new THREE.Vector3(0, 0.2, 0)), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(seat)[0]?.point.y).toBeCloseTo(top.y);
      }
      seatHeights.push(new THREE.Box3().setFromObject(seat).max.y);
    }
    expect(seatHeights).toEqual(heights.map(value => expect.closeTo(value)));
  } finally {
    disposeObject(bench);
    disposeObject(shell);
  }
});

test("the service door clears both the north partition and the restroom entrance", () => {
  const { fixed, start, width } = mechanicalDoor;
  const left = planPoint(fixed, start).z, right = left + width;
  expect(left).toBeGreaterThan(rooms.andromeda.maxZ + 0.10);
  expect(right).toBeLessThan(planPoint(fixed, restroomEntrances[0][0]).z - 0.10);
  expect(right - left).toBeCloseTo(1.80);
});

test("restroom downlights follow the midpoint between the finished corridor walls", () => {
  const envelope = createInteriorEnvelope(buildingBounds, { concrete: "#c3c3b9", plaster: "#e4e0d4" });
  try {
    const liftFace = planPoint(publicPartitions[1][2], 0).x;
    const restroomFace = rooms.restroom.minX - 0.10;
    const row = envelope.userData.lightPoints.filter(({ x, y, z }) => x > liftFace && x < restroomFace &&
      z > rooms.restroom.minZ && z < rooms.restroom.maxZ && y < 2.75);
    expect(row).toHaveLength(7);
    for (const light of row) expect(light.x - liftFace).toBeCloseTo(restroomFace - light.x, 4);
  } finally { disposeObject(envelope); }
});

test("the rotated presentation deck and adjacent floor share a continuous tile grid", () => {
  const tiles = jest.spyOn(surfaceMaps, "tileMap").mockReturnValue(new THREE.Texture());
  const group = new THREE.Group();
  const rim = new THREE.MeshStandardMaterial();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3, 0.22, 2), [null, rim]);
  deck.position.set(-4, 0.11, 2);
  deck.rotation.y = -Math.PI / 2;
  group.add(deck);
  group.updateMatrixWorld();
  try {
    addConcreteFloor(group, [{ minX: -3, maxX: 2, minZ: 0, maxZ: 5, top: 0 }], deck);
    const floor = group.children[1];
    expect(deck.material[0]).toBe(floor.material);
    expect(deck.material[1]).toBe(rim);
    for (const mesh of [deck, floor]) {
      const { position, uv } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        expect(uv.getX(i) * 1.2).toBeCloseTo(point.x);
        expect(uv.getY(i) * 1.2).toBeCloseTo(point.z);
      }
    }
  } finally { tiles.mockRestore(); disposeObject(group); }
});

test("the wide Star Track plinth supports the freestanding screen in front of the wall", () => {
  const plan = blueprint("startrack", 17);
  const shell = createRoomShell(createInitialRoom("startrack", { blueprint: plan }));
  try {
    shell.updateMatrixWorld(true);
    const frame = new THREE.Box3().setFromObject(shell.getObjectByName("display-frame"));
    const platform = shell.getObjectByName("screen-plinth");
    const plinth = new THREE.Box3().setFromObject(platform);
    const feet = shell.getObjectsByProperty("name", "display-foot");
    expect(feet).toHaveLength(2);
    expect(frame.max.x - frame.min.x).toBeCloseTo(8.6);
    expect(plinth.min.x).toBeLessThan(frame.min.x);
    expect(plinth.max.x).toBeGreaterThan(frame.max.x);
    expect(frame.min.z - plan.geometry.building.minZ).toBeGreaterThan(1);
    expect(frame.min.z).toBeGreaterThan(plinth.min.z);
    expect(frame.max.z).toBeLessThan(plinth.max.z);
    for (const name of ["ventilation-duct", "supply-air-trunk", "ceiling-grid-runner"]) {
      for (const mesh of shell.getObjectsByProperty("name", name)) {
        expect(frame.intersectsBox(new THREE.Box3().setFromObject(mesh))).toBe(false);
      }
    }
    for (const foot of feet) {
      const support = new THREE.Box3().setFromObject(foot);
      const center = support.getCenter(new THREE.Vector3());
      const ray = new THREE.Raycaster(center, new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(platform)[0].point.y).toBeCloseTo(support.min.y);
      expect(support.max.y).toBeCloseTo(frame.min.y);
    }
  } finally { disposeObject(shell); }
});

test("a 16:9 share fills the 13th-floor Star Track screen below the ceiling fixtures", () => {
  const model = createStartrackModel();
  const surface = createProjectorSurface(jest.fn());
  const video = document.createElement("video");
  Object.defineProperties(video, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
  video.requestVideoFrameCallback = jest.fn().mockReturnValue(1);
  video.cancelVideoFrameCallback = jest.fn();
  try {
    const frame = model.getObjectByName("display-frame");
    const screen = frame.getObjectByName("presentation-screen");
    const frameBounds = new THREE.Box3().setFromObject(frame);
    const screenSize = new THREE.Box3().setFromObject(screen).getSize(new THREE.Vector3());
    expect(screenSize.x / screenSize.y).toBeCloseTo(16 / 9);
    expect(frameBounds.max.y).toBeCloseTo(3.55);
    for (const foot of model.getObjectsByProperty("name", "display-foot")) {
      const support = new THREE.Box3().setFromObject(foot);
      expect(support.min.x).toBeGreaterThan(frameBounds.min.x);
      expect(support.max.x).toBeLessThan(frameBounds.max.x);
      expect(support.max.y).toBeCloseTo(frameBounds.min.y);
    }

    surface.set(model, video);
    const [backing] = screen.children;
    const [image] = backing.children;
    expect(image.material.map.image).toBe(video);
    expect(image.scale.x).toBeCloseTo(1, 10);
    expect(image.scale.y).toBeCloseTo(1, 10);
  } finally {
    surface.detach();
    disposeObject(model);
  }
});

test("the resized 13th-floor stage fits a wider 16:9 screen without feet", () => {
  const canvas = jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, ellipse() {}, stroke() {}, fillRect() {}, clearRect() {}, fillText() {},
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {}, measureText: () => ({ width: 0 }), createLinearGradient: () => ({ addColorStop() {} })
  });
  let root;
  try {
    const floor = createStartrackFloor(true, false, true);
    root = floor.root;
    const { geometry } = floor;
    const previous = blueprint("startrack", 19).geometry;
    const previousSeats = new Map(previous.fixedItems.map(item => [item.id, item]));
    for (const item of geometry.fixedItems) {
      expect({ ...previousSeats.get(item.id), ...compactStageSeats.positions[item.id] }).toEqual(item);
      const publishedAnchor = compactStageSeats.anchors[item.id] ?? previous.seatAnchors[item.id];
      for (const [key, value] of Object.entries(publishedAnchor)) {
        expect(geometry.seatAnchors[item.id][key]).toBeCloseTo(value, 10);
      }
    }
    const room = createInitialRoom("startrack", { blueprint: {
      blueprintRef: { templateKey: "startrack", version: 20 }, geometry, spawn: floor.spawn, defaultRoom: floor.defaultRoom
    } });
    const chair = room.items.find(item => item.id === "floor-seat-182");
    const target = itemInteraction(chair, 0, false, room);
    const oldChair = previousSeats.get(chair.id);
    expect(nearestSeat(target, { x: oldChair.x, y: 0.22, z: oldChair.z }, room)).toBeNull();
    expect(nearestSeat(target, { x: chair.x - 0.5, y: 0, z: chair.z }, room)).not.toBeNull();
    const bounds = (model, name) => new THREE.Box3().setFromObject(model.getObjectByName(name), true);
    const frame = bounds(root, "display-frame");
    const deck = bounds(root, "screen-plinth");
    const kitchen = bounds(root, "startrack-pantry-cabinets");
    const screen = bounds(root, "presentation-screen").getSize(new THREE.Vector3());
    const ceiling = root.getObjectByName("interior-walls-and-ceiling");
    expect(root.getObjectsByProperty("name", "display-foot")).toHaveLength(0);
    expect(root.getObjectsByProperty("name", "stage-side-display")).toHaveLength(0);
    expect(frame.min.y).toBeCloseTo(deck.max.y);
    const x = frame.getCenter(new THREE.Vector3()).x;
    for (const z of [frame.min.z, (frame.min.z + frame.max.z) / 2, frame.max.z]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, frame.max.y, z), new THREE.Vector3(0, 1, 0));
      expect(ray.intersectObject(ceiling)[0].distance).toBeGreaterThan(0.3);
    }
    expect(geometry.building.height).toBeCloseTo(6.65);
    expect(geometry.compactStage).toBe(true);
    const stageStrips = geometry.facilityWalk.map(area => area.walkSurface)
      .filter(surface => surface && Math.abs(surface.height - 0.22) < 0.0001);
    expect(stageStrips.every(surface => surface.maxZ - surface.minZ > 0.001)).toBe(true);
    expect(screen.z / screen.y).toBeCloseTo(16 / 9);
    expect(frame.max.z - frame.min.z).toBeCloseTo(9.75);
    expect(deck.max.z - deck.min.z).toBeCloseTo(10.5);
    expect(frame.min.x - deck.min.x).toBeCloseTo(2.45, 1);
    expect(frame.min.z - deck.min.z).toBeGreaterThan(0.3);
    expect(deck.max.z - frame.max.z).toBeGreaterThan(0.3);
    expect(frame.min.z).toBeLessThan(kitchen.min.z);
    expect(frame.max.z).toBeGreaterThan(kitchen.max.z);
    expect(kitchen.max.z - kitchen.min.z).toBeCloseTo(9.438);
    const island = bounds(root, "capsule-island-steel-top");
    expect(island.min.x - kitchen.max.x).toBeGreaterThan(2);
  } finally {
    if (root) disposeObject(root);
    canvas.mockRestore();
  }
});

test("the Star Track counter front meets the front of the lowest riser at full desk height", () => {
  const plan = blueprint("startrack", 18);
  const shell = createRoomShell(createInitialRoom("startrack", { blueprint: plan }));
  const firstTread = plan.geometry.fixedItems.find(item => item.id === "step-right-1");
  const right = createFurniture(firstTread.kind, { plankScaleY: firstTread.scaleY, color: firstTread.color });
  right.position.set(firstTread.x, 0, firstTread.z);
  right.rotation.y = firstTread.rotation * Math.PI / 2;
  right.scale.y = firstTread.scaleY;
  const left = createFurniture("startrackLeftStairTread");
  try {
    const desk = shell.getObjectByName("av-counter");
    const riser = right.getObjectByName("stair-riser");
    const finish = riser.material;
    shell.updateMatrixWorld(true);
    right.updateMatrixWorld(true);
    const [stairX, , stairZ] = plan.geometry.handrails.find(rail => rail.id === "right-stair-rail").points[0];
    const riserBounds = new THREE.Box3().setFromObject(riser, true);
    const deskVertices = desk.geometry.attributes.position;
    const vertex = new THREE.Vector3();
    let tipDistance = Infinity;
    const riserCorner = new THREE.Vector3(stairX, 0.95, stairZ);
    for (let i = 0; i < deskVertices.count; i++) {
      vertex.fromBufferAttribute(deskVertices, i).applyMatrix4(desk.matrixWorld);
      tipDistance = Math.min(tipDistance, vertex.distanceTo(riserCorner));
    }
    expect(stairX).toBeCloseTo(riserBounds.max.x, 4);
    expect(stairZ).toBeCloseTo(riserBounds.min.z, 4);
    expect(tipDistance).toBeLessThan(0.001);
    const faceAt = (model, x) => new THREE.Raycaster(
      new THREE.Vector3(x, 0.1, stairZ - 4), new THREE.Vector3(0, 0, 1)
    ).intersectObject(model)[0].point.z;
    const stairCurve = [-1.2, -0.8, -0.4].map(dx => faceAt(riser, stairX + dx));
    const deskCurve = [0.4, 0.8, 1.2, 1.6, 2].map(dx => faceAt(desk, stairX + dx));
    const step = stairCurve[2] - stairCurve[1];
    const curvature = stairCurve[2] - 2 * stairCurve[1] + stairCurve[0];
    for (let i = 0; i < deskCurve.length; i++) {
      const n = i + 2;
      expect(deskCurve[i]).toBeCloseTo(stairCurve[2] + n * step + n * (n + 1) / 2 * curvature, 2);
    }

    const fascia = shell.getObjectByName("counter-raised-front");
    expect(new THREE.Box3().setFromObject(fascia).max.y).toBeCloseTo(1.08);
    expect(right.getObjectByName("stair-tread").material.color.getHexString()).toBe(firstTread.color.slice(1));
    expect(finish.color.getHex()).toBe(desk.material.color.getHex());
    expect(finish.roughness).toBe(desk.material.roughness);
    expect(left.getObjectByName("stair-riser").material.color.getHex()).not.toBe(finish.color.getHex());
  } finally {
    [shell, right, left].forEach(disposeObject);
  }
});

test("published surface and obstacle dimensions position the plinth and screen independently", () => {
  const plan = blueprint("startrack", 17);
  const geometry = { ...plan.geometry, facilityWalk: plan.geometry.facilityWalk.map(area => area.id !== "screen-plinth" ? area : {
    ...area, walkSurface: { ...area.walkSurface, x: 0.6, minZ: -10, arcStartZ: -9.5, halfWidth: 3.5, radiusZ: 1.5, height: 0.32 },
    obstacle: { x: 0.85, z: -9.7, width: 5, depth: 0.2 }
  }) };
  const shell = createRoomShell(createInitialRoom("startrack", { blueprint: { ...plan, geometry } }));
  try {
    shell.updateMatrixWorld(true);
    const plinth = new THREE.Box3().setFromObject(shell.getObjectByName("screen-plinth"));
    expect(plinth.min.toArray()).toEqual([-2.9, 0, -10].map(value => expect.closeTo(value)));
    expect(plinth.max.toArray()).toEqual([4.1, 0.32, -8].map(value => expect.closeTo(value)));
    const frame = shell.getObjectByName("display-frame");
    const position = frame.getWorldPosition(new THREE.Vector3());
    expect(position.x).toBeCloseTo(0.85);
    expect(position.z).toBeCloseTo(-9.7);
    expect(frame.geometry.parameters).toMatchObject({ width: 5, depth: 0.2 });
  } finally { disposeObject(shell); }
});

test("the curved bench has an uninterrupted sitting surface between adjacent seat pairs", () => {
  const bench = createFurniture("startrackCurvedBench");
  try {
    bench.updateMatrixWorld(true);
    const seat = bench.getObjectByName("curved-bench-seat");
    const ray = new THREE.Raycaster();
    for (const x of [-5.76, -1.92, 1.92, 5.76]) {
      const center = 2.4 * ((x / 9.6) ** 2 - 0.5);
      for (const inset of [-0.24, 0, 0.24]) {
        ray.set(new THREE.Vector3(x, 1, center + inset), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(seat)[0]?.point.y).toBeCloseTo(0.5);
      }
    }
  } finally { disposeObject(bench); }
});

test("the two Star Track stair flights connect the swept terraces to the upper landing beside the AV station", () => {
  const plan = blueprint("startrack", 12);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const shell = createRoomShell(room);
  const surfaces = [];
  try {
    function placedModel(item) {
      const model = createFurniture(item.kind);
      surfaces.push(model);
      model.position.set(item.x, placedItemElevation(item, room), item.z);
      model.scale.set(item.scaleX || 1, item.scaleY || 1, item.scaleZ || 1);
      model.rotation.y = item.rotation * Math.PI / 2;
      model.updateMatrixWorld(true);
      return model;
    }
    const ray = new THREE.Raycaster();
    function surfaceAt(mesh, x, z) {
      ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
      return ray.intersectObject(mesh)[0]?.point.y;
    }
    const tiers = room.items.filter(item => item.kind === "startrackCurvedTier")
      .map(item => placedModel(item).getObjectByName("tier-deck"));
    expect(tiers).toHaveLength(2);
    for (const x of [-9.58, -6, 0, 6, 9.58]) {
      const joint = 2.88 - 2.4 * (x / 9.6) ** 2;
      expect(surfaceAt(tiers[0], x, joint - 0.02)).toBeCloseTo(0.84);
      expect(surfaceAt(tiers[1], x, joint - 0.02)).toBeUndefined();
      expect(surfaceAt(tiers[1], x, joint + 0.02)).toBeCloseTo(1.68);
      expect(surfaceAt(tiers[0], x, joint + 0.02)).toBeUndefined();
    }
    const extension = placedModel(room.items.find(item => item.kind === "startrackDeckExtension")).getObjectByName("upper-landing");
    for (const side of [-1, 1]) {
      const steps = room.items.filter(item => item.kind === "startrackStep" && Math.sign(item.x) === side)
        .map(item => placedModel(item).getObjectByName("stair-tread"));
      expect(steps).toHaveLength(8);
      for (const [i, step] of steps.entries()) {
        const pos = step.getWorldPosition(new THREE.Vector3());
        expect(surfaceAt(step, pos.x, pos.z)).toBeCloseTo(0.21 * (i + 1));
        if (i > 0) {
          const join = new THREE.Box3().setFromObject(step).min.z;
          expect(surfaceAt(steps[i - 1], pos.x, join - 0.02)).toBeCloseTo(0.21 * i);
          expect(surfaceAt(step, pos.x, join + 0.02)).toBeCloseTo(0.21 * (i + 1));
        }
      }
      for (const [tier, landing, height, z] of [[tiers[0], steps[3], 0.84, -0.99], [tiers[1], steps[7], 1.68, 1.25]]) {
        for (const along of [z - 0.30, z, z + 0.30]) {
          expect(surfaceAt(tier, side * 9.58, along)).toBeCloseTo(height);
          expect(surfaceAt(landing, side * 9.62, along)).toBeCloseTo(height);
        }
      }
      if (side > 0) for (const x of [9.76, 10.4, 11.04]) {
        expect(surfaceAt(steps[7], x, 2.31)).toBeCloseTo(1.68);
        expect(surfaceAt(extension, x, 2.35)).toBeCloseTo(1.68);
      }
    }
    for (const name of ["left-stair-rail", "right-stair-rail", "bleacher-av-rack"])
      expect(shell.getObjectByName(name)).toBeDefined();
    const counter = shell.getObjectByName("startrack-monitor-station");
    expect(counter.position.x).toBeGreaterThan(0);
    expect(counter.children.filter(child => child.name === "monitor-back")).toHaveLength(2);
    const station = new THREE.Box3().setFromObject(counter);
    const rack = new THREE.Box3().setFromObject(shell.getObjectByName("bleacher-av-rack"));
    expect(station.min.y).toBeCloseTo(0);
    expect(rack.min.y).toBeCloseTo(0);
    expect(station.min.x).toBeCloseTo(11.2, 1);
    expect(Math.abs(station.max.z - rack.min.z)).toBeLessThan(0.025);
    expect(Math.abs(rack.max.z - new THREE.Box3().setFromObject(shell.getObjectByName("right-stair-rail")).min.z)).toBeLessThan(0.04);
    const landingBounds = new THREE.Box3().setFromObject(extension);
    const sideRail = new THREE.Box3().setFromObject(shell.getObjectByName("upper-deck-side-rail"));
    expect(sideRail.min.y).toBeCloseTo(landingBounds.max.y);
    expect(Math.abs(sideRail.min.x - landingBounds.max.x)).toBeLessThan(0.025);
    const planter = shell.getObjectByName("bleacher-window-planter");
    expect(planter.getObjectByName("curved-leaf").isInstancedMesh).toBe(true);
    expect(planter.getObjectByName("gallery-concrete-pier").material.bumpMap).toBeDefined();
    expect(shell.getObjectByName("ceiling-air-diffuser").count).toBeGreaterThan(1);
    expect(shell.getObjectByName("ventilation-duct").material.metalness).toBeGreaterThan(0.4);
    const rearFrame = shell.getObjectByName("screen-wall-service-frame");
    expect(rearFrame.parent).toBe(shell);
    expect(rearFrame.getObjectByName("galvanized-elbow")).toBeDefined();
    expect(rearFrame.getObjectByName("header-round-duct")).toBeDefined();
    expect(rearFrame.getObjectByName("return-air-trunk")).toBeDefined();
    const frameBounds = new THREE.Box3().setFromObject(rearFrame);
    expect(frameBounds.max.x - frameBounds.min.x).toBeGreaterThan(29);
    expect(frameBounds.max.z).toBeLessThan(plan.geometry.building.minZ + 2.1);
    expect(frameBounds.min.y).toBeGreaterThan(4.4);
    expect(shell.getObjectByName("concrete-column").getObjectByName("concrete-formwork-joints")).toBeDefined();
  } finally {
    surfaces.forEach(disposeObject);
    disposeObject(shell);
  }
});

test("the V13 upper row follows one continuous curve across the top stair and behind the AV station", () => {
  const plan = blueprint("startrack", 13);
  const room = createInitialRoom("startrack", { blueprint: plan });
  const shell = createRoomShell(room);
  const models = new Map();
  function place(id) {
    const item = room.items.find(entry => entry.id === id);
    const model = createFurniture(item.kind, { color: item.color });
    models.set(id, model);
    model.position.set(item.x, placedItemElevation(item, room), item.z);
    model.rotation.y = item.rotation * Math.PI / 2;
    model.scale.set(item.scaleX ?? 1, item.scaleY ?? 1, item.scaleZ ?? 1);
    model.updateMatrixWorld(true);
    return model;
  }
  const ray = new THREE.Raycaster();
  function topAt(mesh, x, z) {
    ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(mesh)[0]?.point.y;
  }
  try {
    const upper = place("bench-back").getObjectByName("curved-bench-seat");
    const stairSeat = place("landing-bench").getObjectByName("curved-bench-seat");
    const wingSeat = place("wing-bench").getObjectByName("curved-bench-seat");
    const tier = place("tier-back").getObjectByName("tier-deck");
    const tread = place("step-right-8").getObjectByName("stair-tread");
    const wingDeck = place("wing-deck").getObjectByName("tier-deck");
    // Sample both sides of each seam and the blade tips at the outer guard.
    for (const [x, seat, support] of [[9.58, upper, tier], [9.62, stairSeat, tread],
      [10.4, stairSeat, tread], [11.18, stairSeat, tread], [11.22, wingSeat, wingDeck],
      [12.0, wingSeat, wingDeck], [12.8, wingSeat, wingDeck], [13.6, wingSeat, wingDeck], [14.38, wingSeat, wingDeck]]) {
      const bow = 2.4 * (x / 9.6) ** 2, seatCenter = 4.15 - bow, deckCenter = 3.805 - bow;
      for (const side of [-1, 1]) {
        expect(topAt(seat, x, seatCenter + side * 0.32)).toBeCloseTo(2.18);
        expect(topAt(seat, x, seatCenter + side * 0.38)).toBeUndefined();
      }
      expect(topAt(support, x, seatCenter)).toBeCloseTo(1.68);
      if (support !== tread) {
        for (const side of [-1, 1]) {
          expect(topAt(support, x, deckCenter + side * 0.90)).toBeCloseTo(1.68);
          expect(topAt(support, x, deckCenter + side * 0.95)).toBeUndefined();
        }
      }
    }
    for (const [id, count] of [["landing-bench", 1], ["wing-bench", 2]]) {
      const model = models.get(id), face = model.getObjectByName("curved-bench-seat");
      const anchors = seatModelAnchors[model.name].seats;
      expect(anchors).toHaveLength(count);
      for (const anchor of anchors) {
        const world = model.localToWorld(new THREE.Vector3(anchor.x, anchor.y, anchor.z));
        expect(topAt(face, world.x, world.z)).toBeCloseTo(world.y);
      }
    }
    shell.updateMatrixWorld(true);
    for (const id of ["right-stair-rail", "upper-deck-side-rail"]) {
      const expected = plan.geometry.facilityWalk.find(area => area.id === id);
      const actual = new THREE.Box3().setFromObject(shell.getObjectByName(id));
      for (const [coordinate, value] of [["minX", actual.min.x], ["maxX", actual.max.x],
        ["minZ", actual.min.z], ["maxZ", actual.max.z]]) {
        expect(Math.abs(value - expected[coordinate])).toBeLessThan(0.025);
      }
    }
    const rightGuard = new THREE.Box3().setFromObject(shell.getObjectByName("right-stair-rail"));
    expect(rightGuard.max.z).toBeLessThan(-0.77);
    const nearLanding = new THREE.Box3().setFromObject(tread).min.z;
    expect(nearLanding).toBeCloseTo(-0.26);
    for (const x of [10.4, 11.0, 11.18]) {
      expect(topAt(tread, x, 0.22)).toBeCloseTo(1.68);
      expect(topAt(stairSeat, x, 0.22)).toBeUndefined();
    }
    const outerGuard = new THREE.Box3().setFromObject(shell.getObjectByName("upper-deck-side-rail"));
    expect(outerGuard.min.y).toBeCloseTo(1.68);
    expect(outerGuard.min.x).toBeCloseTo(14.4, 1);
    const rack = new THREE.Box3().setFromObject(shell.getObjectByName("bleacher-av-rack"));
    expect(wingSeat.getWorldPosition(new THREE.Vector3()).x).toBeGreaterThan(rack.max.x);
    expect(new THREE.Box3().setFromObject(wingDeck).min.y).toBeGreaterThan(rack.max.y);
    const plinth = new THREE.Box3().setFromObject(shell.getObjectByName("screen-plinth"));
    expect(plinth.max.z).toBeLessThan(-8.85);
    expect(new THREE.Box3().setFromObject(shell.getObjectByName("screen-wall-service-frame")).max.z).toBeLessThan(-9.9);
  } finally {
    models.forEach(disposeObject);
    disposeObject(shell);
  }
});

test("the three lime rows and rack landing are open underneath and share their walkable seat tops", () => {
  const { geometry } = blueprint("startrack", 15);
  const boards = geometry.fixedItems.filter(item => assetType(item).interaction?.seatCount);
  const stairs = geometry.fixedItems.filter(item => item.kind === "startrackStep");
  expect(boards.map(item => item.id)).toEqual(["bench-front", "bench-middle", "bench-back", "landing-bench", "wing-bench"]);
  expect(stairs).toHaveLength(16);
  expect(geometry.fixedItems.length).toBe(boards.length + stairs.length);
  const ray = new THREE.Raycaster();
  for (const [index, item] of boards.entries()) {
    const type = assetType(item);
    const model = createFurniture(item.kind, { plankScaleY: item.scaleY });
    try {
      model.position.set(item.x, 0, item.z);
      model.scale.y = item.scaleY;
      model.rotation.y = item.rotation * Math.PI / 2;
      model.updateMatrixWorld(true);
      const face = model.getObjectByName("curved-bench-seat");
      const posts = model.getObjectByName("bench-post");
      expect(model.children).toEqual([face, posts]);
      expect(face.material.color.getHexString()).toBe("b2d749");
      const bounds = new THREE.Box3().setFromObject(face);
      expect(bounds.max.y - bounds.min.y).toBeCloseTo(0.105);
      expect(new THREE.Box3().setFromObject(posts).min.y).toBeCloseTo(0);
      for (const [x, z] of type.interaction.seatPositions) {
        const origin = model.localToWorld(new THREE.Vector3(x, 4, z));
        ray.set(origin, new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(face)[0].point.y).toBeCloseTo([0.42, 1.05, 1.68, 1.68, 1.68][index]);
      }
    } finally { disposeObject(model); }
  }
  for (const step of stairs) expect(step.color).toBe("#b2d749");
});

test.each([-1, 1])("the twelve curved stair heights meet all three seat tops on side %s", side => {
  const items = blueprint("startrack", 16).geometry.fixedItems;
  const models = [];
  const faceOf = item => {
    const model = createFurniture(item.kind, { plankScaleY: item.scaleY, color: item.color });
    models.push(model);
    model.position.set(item.x, 0, item.z);
    model.rotation.y = item.rotation * Math.PI / 2;
    model.scale.y = item.scaleY;
    model.updateMatrixWorld(true);
    return model.getObjectByName("stair-tread") ?? model.getObjectByName("curved-bench-seat");
  };
  const ray = new THREE.Raycaster();
  const topAt = (face, x, z) => {
    ray.set(new THREE.Vector3(x, 4, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(face)[0]?.point.y;
  };
  try {
    const steps = items.filter(item => item.x === side * 10.4).sort((a, b) => a.z - b.z);
    // The two narrow pieces of the front landing are level with one another.
    expect(steps.map(item => Math.round(assetType(item).walkableHeight * item.scaleY / .21)))
      .toEqual([1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    let previous;
    for (const step of steps) {
      const shape = furnitureFootprint(step, footprint(step));
      const face = faceOf(step);
      const height = assetType(step).walkableHeight * step.scaleY;
      for (const x of [step.x - .65, step.x, step.x + .65]) {
        const front = curveCenterAt(shape, x) - shape.halfStrip;
        expect(topAt(face, x, front + .02)).toBeCloseTo(height);
        if (previous) expect(topAt(previous.face, x, front - .02)).toBeCloseTo(previous.height);
      }
      previous = { height, face };
      const row = { "0.42": "bench-front", "1.47": "bench-middle", "2.52": "bench-back" }[height.toFixed(2)];
      if (!row) continue;
      const seat = faceOf(items.find(item => item.id === row));
      const seam = side * 9.6, center = curveCenterAt(shape, seam);
      for (const offset of [-.10, 0, .10]) {
        expect(topAt(face, seam + side * .025, center + offset)).toBeCloseTo(height);
        expect(topAt(seat, seam - side * .025, center + offset)).toBeCloseTo(height);
      }
    }
  } finally { models.forEach(disposeObject); }
});

test("the right stair rail turns around the rack and joins the back rail without crossing the landing", () => {
  const plan = blueprint("startrack", 16);
  const shell = createRoomShell(createInitialRoom("startrack", { blueprint: plan }));
  try {
    const ends = {};
    for (const { id, points } of plan.geometry.handrails) {
      const bars = shell.getObjectByName(id).getObjectByName("guard-handrail");
      expect(bars.count).toBe((points.length - 1) * 2);
      const matrix = new THREE.Matrix4();
      for (let i = 1; i < points.length; i++) {
        for (const [bar, height] of [.51, 1.02].entries()) {
          bars.getMatrixAt((i - 1) * 2 + bar, matrix);
          for (const [index, end] of [-.5, .5].entries()) {
            const [x, floor, z] = points[i - 1 + index];
            const actual = new THREE.Vector3(0, 0, end).applyMatrix4(matrix);
            expect(actual.distanceTo(new THREE.Vector3(x, floor + height, z))).toBeLessThan(.0001);
          }
        }
      }
      ends[id] = [points[0], points.at(-1)];
    }
    expect(ends["right-stair-rail"][1]).toEqual(ends["rack-front-rail"][0]);
    expect(ends["rack-front-rail"][1]).toEqual(ends["upper-deck-side-rail"][0]);
    expect(ends["upper-deck-side-rail"][1]).toEqual(ends["bleacher-back-rail"][1]);
    expect(shell.getObjectByName("rack-front-rail").getObjectByName("guard-mounting-arm")).toBeDefined();
    expect(shell.getObjectByName("av-rack-head")).toBeDefined();
  } finally { disposeObject(shell); }
});

test("the stainless planter wraps six usable seats around an open soil bed and a three-dimensional tree", () => {
  const kind = "startrackPlanterBench";
  const model = createFurniture(kind);
  const asset = CATALOG.find(entry => entry.kind === kind);
  try {
    model.updateMatrixWorld(true);
    const seat = model.getObjectByName("rolled-stainless-seat");
    const anchors = seatModelAnchors[kind].seats;
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    expect(anchors).toHaveLength(6);
    for (const anchor of anchors) {
      ray.set(new THREE.Vector3(anchor.x, 1, anchor.z), down);
      expect(ray.intersectObject(seat)[0]?.point.y).toBeCloseTo(anchor.y);
    }
    ray.set(new THREE.Vector3(0, 1, 0), down);
    expect(ray.intersectObject(seat)).toHaveLength(0);
    expect(ray.intersectObject(model.getObjectByName("planting-soil"))[0].point.y).toBeLessThan(0.49);
    const foliage = model.getObjectByName("ornamental-tree-leaves");
    expect(model.getObjectByName("ornamental-tree-branches").count).toBeGreaterThan(1);
    expect(model.getObjectByName("planter-grasses").isInstancedMesh).toBe(true);
    const crown = new THREE.Box3().setFromObject(foliage).getSize(new THREE.Vector3());
    expect(Math.min(crown.x, crown.y, crown.z)).toBeGreaterThan(1);
    const bounds = new THREE.Box3().setFromObject(model);
    expect(bounds.max.y).toBeLessThanOrEqual(asset.height + 0.01);
  } finally { disposeObject(model); }
});

test("the taller hall is enclosed above the lower side-room roofs, including above doorways", () => {
  const shell = createRoomShell({ floorColor: "#cda17b", wallColor: "#eee3d3" });
  shell.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const { building } = getRoomLayout("lounge");
  const height = (building.height + building.wingHeight) / 2;
  try {
    for (const z of [-6.75, -4.5, -1.25, 2, 4]) {
      ray.set(new THREE.Vector3(1, height, z), new THREE.Vector3(1, 0, 0));
      ray.far = 5;
      const hit = ray.intersectObject(shell, true)[0];
      expect(hit).toBeDefined();
      expect(hit.point.x).toBeCloseTo(3.9);
    }
  } finally {
    disposeObject(shell);
  }
});

test("the default shell matches the widened walkable gallery and stair plan", () => {
  const room = createInitialRoom("lounge", { loungeLoft: true });
  const { building, mezzanine, stairs } = getRoomLayout(room);
  const shell = createRoomShell(room);
  shell.updateMatrixWorld(true);
  try {
    expect([building.maxX - building.minX, building.maxZ - building.minZ]).toEqual([25, 13]);
    const entry = new THREE.Box3().setFromObject(shell.getObjectByName("entry-deck"));
    expect(entry.min.x).toBeCloseTo(building.minX);
    expect(entry.max.x).toBeCloseTo(building.maxX);
    const deck = new THREE.Box3().setFromObject(shell.getObjectByName("lounge-gallery-deck"));
    expect(deck.min.x).toBeCloseTo(mezzanine.minX);
    expect(deck.max.z).toBeCloseTo(mezzanine.maxZ);
    expect(deck.max.y).toBeCloseTo(mezzanine.height);
    const treads = shell.getObjectByName("lounge-staircase").children.filter((piece) => piece.name === "stair-tread");
    expect(treads).toHaveLength(stairs.steps);
    expect(new THREE.Box3().setFromObject(treads.at(-1)).max.y).toBeCloseTo(mezzanine.height);
  } finally {
    disposeObject(shell);
  }
});

const CLIMBING = getRoomLayout("climbing");
function climbingShell() {
  const shell = createRoomShell({ template: "climbing", floorColor: "#b9b3ac", wallColor: "#e9dfd0", matColor: "#7d8b9d" });
  const room = createInitialRoom("climbing");
  for (const item of room.items) {
    const model = createFurniture(item.kind);
    model.position.set(item.x, placedItemElevation(item, room), item.z);
    model.scale.multiply(new THREE.Vector3(item.scaleX ?? 1, item.scaleY ?? 1, item.scaleZ ?? 1));
    model.userData.itemId = item.id;
    model.rotation.y = item.rotation * Math.PI / 2;
    shell.add(model);
  }
  shell.updateMatrixWorld(true);
  return shell;
}

test("climbing uses a tall open hall with a mezzanine instead of the shared side-room partitions", () => {
  const shell = climbingShell();
  try {
    const roof = shell.getObjectByName("interior-ceiling");
    expect(new THREE.Box3().setFromObject(roof).min.y).toBeCloseTo(CLIMBING.building.height);
    const panels = [];
    shell.traverse((object) => { if (object.name === "climbing-panel") panels.push(object); });
    expect(panels.length).toBeGreaterThan(3);
    expect(panels.every((panel) => {
      const top = new THREE.Box3().setFromObject(panel).max.y;
      return top > CLIMBING.building.height - 1.5 && top < CLIMBING.building.height;
    })).toBe(true);
    const hallRay = new THREE.Raycaster(new THREE.Vector3(2, 1.45, 1.8), new THREE.Vector3(1, 0, 0), 0, 3);
    expect(hallRay.intersectObject(shell, true)).toHaveLength(0);
    expect(shell.getObjectByName("hall-upper-wall")).toBeUndefined();
    expect(shell.getObjectByName("clubhouse-mezzanine").userData.mezzanine).toBe(true);
  } finally { disposeObject(shell); }
});

test("the climbing preset joins the shell behind each panel without shifting its climbing face", () => {
  const room = createInitialRoom("climbing");
  const layout = getRoomLayout(room);
  const shell = createRoomShell({ template: room.template, version: room.version });
  shell.updateMatrixWorld(true);
  try {
    for (const item of room.items.filter((entry) => entry.kind.startsWith("climbingWall"))) {
      const left = item.rotation === 1;
      const wall = shell.getObjectByName(left ? "climbing-left-wall-construction" : "climbing-back-wall-construction");
      const surface = wall.children.find((child) => child.name === (left ? "solid-wall" : "window-pier"));
      const axis = left ? "x" : "z";
      const face = new THREE.Box3().setFromObject(surface).max[axis];
      const depth = climbingPanelBacking(item, room, layout);
      expect(depth).toBeGreaterThan(0);

      const model = createFurniture(item.kind, { panelBacking: depth });
      try {
        model.position.set(item.x, 0, item.z);
        model.rotation.y = item.rotation * Math.PI / 2;
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model.getObjectByName("climbing-wall-backing"));
        expect(bounds.min[axis]).toBeCloseTo(face - 0.01);
        expect(model.getObjectByName("climbing-panel").position.z).toBe(-0.98);
      } finally { disposeObject(model); }

      const moved = left ? { ...item, x: item.x + 1 } : { ...item, z: item.z + 1 };
      expect(climbingPanelBacking(moved, room, layout)).toBe(0);
      expect(climbingPanelBacking({ ...item, rotation: 2 }, room, layout)).toBe(0);
      expect(climbingPanelBacking(item, { ...room, version: 10 }, layout)).toBe(0);
    }
    const rearPanel = room.items.find((item) => item.id === "back-wall-2");
    expect(climbingPanelBacking({ ...rearPanel, x: 6.8 }, room, layout)).toBe(0);
  } finally { disposeObject(shell); }
});

test("the mezzanine and staircase treads use the same height and footprint as walking", () => {
  const shell = climbingShell();
  try {
    const deck = shell.getObjectByName("clubhouse-mezzanine").children.find(object => object.name === "floor-slab");
    const deckBounds = new THREE.Box3().setFromObject(deck);
    expect(deckBounds.max.y).toBeCloseTo(CLIMBING.mezzanine.height);
    expect(deckBounds.min.x).toBeCloseTo(CLIMBING.mezzanine.minX);
    expect(deckBounds.max.z).toBeCloseTo(CLIMBING.mezzanine.maxZ);
    const stairs = shell.getObjectByName("clubhouse-mezzanine");
    const treads = stairs.children.filter((object) => object.name === "stair-tread");
    expect(treads).toHaveLength(CLIMBING.stairs.steps);
    treads.forEach((tread, index) => {
      expect(new THREE.Box3().setFromObject(tread).max.y).toBeCloseTo(CLIMBING.stairs.height * (index + 1) / CLIMBING.stairs.steps);
    });
    expect(Math.max(...treads.map(tread => new THREE.Box3().setFromObject(tread).max.z))).toBeLessThan(CLIMBING.building.maxZ - 0.8);
    const down = new THREE.Raycaster(new THREE.Vector3(5, 7, -7), new THREE.Vector3(0, -1, 0));
    expect(down.intersectObject(deck)[0].point.y).toBeCloseTo(CLIMBING.mezzanine.height);
  } finally { disposeObject(shell); }
});

test("landing mats and thin warm-up mats have the intended heights and the ceiling can be removed for editing", () => {
  const shell = climbingShell();
  try {
    const landingMats = shell.children.filter(object => object.userData.itemId?.startsWith("mat-") && object.getObjectByName("crash-mat"));
    expect(landingMats).toHaveLength(9);
    landingMats.forEach((mat) => {
      const bounds = new THREE.Box3().setFromObject(mat);
      expect(bounds.min.y).toBeCloseTo(0);
      expect(bounds.max.y).toBeCloseTo(0.385);
    });
    const stretchMat = shell.children.find(object => object.userData.itemId === "warmup-stretch-mat");
    expect(new THREE.Box3().setFromObject(stretchMat).max.y).toBeCloseTo(0.0875);
    expect(shell.getObjectByName("building-entrance").userData.exteriorDetail).toBe(true);
    expect(shell.getObjectByName("interior-ceiling").userData.walkthroughOnly).toBe(true);
    for (const kind of ["trackLight", "ceilingBeam", "hangingLamp"]) {
      const pieces = shell.children.filter(object => object.name === kind);
      expect(pieces.length).toBeGreaterThan(1);
      expect(pieces.every(object => object.userData.itemId)).toBe(true);
    }
  } finally { disposeObject(shell); }
});

test("instanced climbing holds release their instance buffers when a shell is replaced", () => {
  const shell = climbingShell();
  const holds = [];
  shell.traverse((object) => { if (object.isInstancedMesh) holds.push(object); });
  const disposed = jest.fn();
  holds.forEach((hold) => hold.addEventListener("dispose", disposed));
  disposeObject(shell);
  expect(holds.length).toBeGreaterThan(0);
  expect(disposed).toHaveBeenCalledTimes(holds.length);
});

test("editable overhead assets can be removed without losing the structural shell", () => {
  const shell = createRoomShell({template: "climbing"});
  try {
    expect(shell.getObjectByName("interior-ceiling").userData.walkthroughOnly).toBe(true);
    for (const kind of ["ceilingBeam", "trackLight", "hangingLamp"])
      expect(shell.getObjectByName(kind)).toBeUndefined();
    expect(shell.getObjectByName("wall-coping")).toBeDefined();
  } finally { disposeObject(shell); }
});


test("boardgame shell and editable game assets are available through the shared model factories", () => {
  const shell = createRoomShell({ template: "boardgame" });
  const furniture = ["gameTable", "gameShelf", "gameChair", "floorLamp", "roundChair", "clubSofa", "gameCredenza", "loungeRug"].map((kind) => createFurniture(kind));
  try {
    expect(shell.getObjectByName("clubhouse-mezzanine")).toBeDefined();
    expect(shell.getObjectByName("boardgame-boxes")).toBeUndefined();
    expect(shell.getObjectByName("building-entrance")).toBeDefined();
    furniture.forEach((object) => expect(new THREE.Box3().setFromObject(object).isEmpty()).toBe(false));
    expect(furniture[0].getObjectByName("game-die")).toBeUndefined();
    expect(createInitialRoom("boardgame").items.some(item => item.kind === "propGameBoard" && item.parentId)).toBe(true);
  } finally {
    disposeObject(shell);
    furniture.forEach(disposeObject);
  }
});


test("climbing routes, equipment and mezzanine glazing follow the independent preset", () => {
  const shell = climbingShell();
  try {
    const room = createInitialRoom("climbing");
    expect(room.items.filter(item => item.kind.startsWith("climbingWall"))).toHaveLength(8);
    expect(room.items.filter(item => ["crashMat", "crashMatWide"].includes(item.kind))).toHaveLength(11);
    for (const kind of ["climbingShoeShelf", "climbingHelmetShelf", "climbingGearShelf", "ropeRack"])
      expect(shell.children.some(object => object.userData.itemId === room.items.find(item => item.kind === kind).id)).toBe(true);
    const backWall = shell.getObjectByName("climbing-back-wall-construction");
    const mullions = backWall.children.filter(object => object.name === "window-mullion");
    const [opening] = CLIMBING.openings.back;
    expect(mullions).toHaveLength(opening.divisions - 1);
    const bounds = new THREE.Box3().setFromObject(mullions[0]);
    expect(bounds.min.y).toBeCloseTo(opening.sill);
    expect(bounds.max.y).toBeCloseTo(opening.top);
    expect(shell.getObjectByName("higher-together-sign")).toBeDefined();
  } finally { disposeObject(shell); }
});


test("all room templates retain open entrances on a finite grassy floating island", () => {
  for (const template of ["climbing", "boardgame", "lounge", "band", "dining", "study", "photo"]) {
    const shell = createRoomShell({ template });
    shell.updateMatrixWorld(true);
    try {
      expect(shell.getObjectByName("outdoor")).toBeUndefined();
      const context = shell.getObjectByName("building-context");
      const entrance = shell.getObjectByName("building-entrance");
      expect(context.userData.entrance).toBe(true);
      expect(context.userData.outdoor).toBeUndefined();
      expect(entrance).toBeDefined();
      const terrace = shell.getObjectByName("clubhouse-terrace");
      const corridor = terrace || shell.getObjectByName("entrance-path");
      const corridorBounds = new THREE.Box3().setFromObject(corridor);
      expect(corridorBounds.min.z).toBeLessThanOrEqual(5.2);
      expect(corridorBounds.max.z).toBeGreaterThan(8.2);
      if (!terrace) expect(corridorBounds.max.y).toBeLessThanOrEqual(0.03);
      const doors = entrance.children.filter((child) => child.name === "open-glass-entry-door");
      expect(doors).toHaveLength(2);
      doors.forEach((door) => {
        const bounds = new THREE.Box3().setFromObject(door);
        expect(bounds.max.x < -3.5 || bounds.min.x > -0.5).toBe(true);
      });
      for (const x of [-3.45, -2, -0.55]) for (const y of [0.2, 1.45, 2.15]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 8.1), new THREE.Vector3(0, 0, -1), 0, 3.3);
        expect(ray.intersectObject(shell, true)).toHaveLength(0);
      }
      const floorRay = new THREE.Raycaster(new THREE.Vector3(-2, 1.45, 6.8), new THREE.Vector3(0, -1, 0));
      expect(floorRay.intersectObject(corridor, true)[0].point.y).toBeLessThanOrEqual(0.03);
      expect(shell.getObjectByName("rear-neighbor-wall")).toBeUndefined();
      expect(shell.getObjectByName("surrounding-building-floor")).toBeUndefined();
      const surrounding = new THREE.Box3().setFromObject(shell.getObjectByName("island-lawn"));
      expect(surrounding.getSize(new THREE.Vector3()).x).toBeGreaterThanOrEqual(corridorBounds.getSize(new THREE.Vector3()).x + 9.5);
    } finally { disposeObject(shell); }
  }
});

test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s exterior preserves an unobstructed door and a flush terrace", (template) => {
  const shell = createRoomShell({ template });
  const { terrace } = getRoomLayout(template);
  shell.updateMatrixWorld(true);
  try {
    const deck = shell.getObjectByName("clubhouse-terrace");
    expect(shell.getObjectByName("clubhouse-exterior-facade").userData.exteriorDetail).toBe(true);
    expect(shell.getObjectByName("clubhouse-exterior-roof").userData.exteriorOnly).toBe(true);
    expect(shell.getObjectByName("entrance-corridor")).toBeUndefined();
    const fixtures = deck.children.filter((child) => child.name === "terrace-integrated-planter-bench");
    expect(fixtures).toHaveLength(terrace.fixtures.length);
    for (const [index, fixture] of terrace.fixtures.entries()) {
      const bounds = new THREE.Box3().setFromObject(fixtures[index]);
      expect(bounds.min.x).toBeGreaterThanOrEqual(fixture.x - fixture.width / 2 - 0.001);
      expect(bounds.max.x).toBeLessThanOrEqual(fixture.x + fixture.width / 2 + 0.001);
      expect(bounds.min.z).toBeGreaterThanOrEqual(fixture.z - fixture.depth / 2 - 0.001);
      expect(bounds.max.z).toBeLessThanOrEqual(fixture.z + fixture.depth / 2 + 0.001);
    }
    const route = new THREE.Raycaster(new THREE.Vector3(-2, 1.45, terrace.maxZ - 0.4), new THREE.Vector3(0, 0, -1), 0, 5.7);
    expect(route.intersectObject(shell, true)).toHaveLength(0);
    const paving = deck.children.find((child) => child.name === "terrace-stone-paver");
    expect(new THREE.Box3().setFromObject(paving).max.y).toBeCloseTo(0);
  } finally { disposeObject(shell); }
});

test("walkthrough front walls leave the facade glazing clear below 2.5m while retaining upper and side walls", () => {
  for (const template of ["lounge", "band", "dining", "climbing", "boardgame"]) {
    const shell = createRoomShell({ template });
    shell.updateMatrixWorld(true);
    try {
      const frontWalls = [];
      const sideWalls = [];
      shell.traverse((object) => {
        if (!["building-wall", "climbing-exterior-wall", "boardgame-wall", "clubhouse-wall"].includes(object.name)) return;
        const bounds = new THREE.Box3().setFromObject(object);
        const size = bounds.getSize(new THREE.Vector3());
        if (Math.abs(bounds.getCenter(new THREE.Vector3()).z - 5) < 0.2 && size.x > size.z) frontWalls.push(object);
        else if (size.z > size.x) sideWalls.push(object);
      });
      expect(frontWalls.length).toBeGreaterThanOrEqual(2);
      for (const wall of frontWalls) {
        const bounds = new THREE.Box3().setFromObject(wall);
        const x = bounds.getCenter(new THREE.Vector3()).x;
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.45, 4.5), new THREE.Vector3(0, 0, 1), 0, 1);
        expect(ray.intersectObject(wall, true)).toHaveLength(0);
        expect(bounds.min.y).toBeCloseTo(2.5);
        ray.set(new THREE.Vector3(x, 2.75, 4.5), new THREE.Vector3(0, 0, 1));
        expect(ray.intersectObject(wall, true).length).toBeGreaterThan(0);
      }
      expect(sideWalls.length).toBeGreaterThanOrEqual(2);
      for (const wall of sideWalls) {
        const bounds = new THREE.Box3().setFromObject(wall);
        expect(bounds.min.y).toBeCloseTo(0);
        const center = bounds.getCenter(new THREE.Vector3());
        const direction = center.x < 0 ? -1 : 1;
        const ray = new THREE.Raycaster(new THREE.Vector3(center.x - direction, 1.45, center.z), new THREE.Vector3(direction, 0, 0), 0, 2);
        expect(ray.intersectObject(wall, true).length).toBeGreaterThan(0);
      }
    } finally { disposeObject(shell); }
  }
});


test("every catalog model declares enough vertical clearance for its geometry", () => {
  for (const asset of CATALOG) {
    const model = createFurniture(asset.kind);
    try {
      expect(asset.height).toBeGreaterThan(0);
      expect({ kind: asset.kind, fits: new THREE.Box3().setFromObject(model).max.y <= asset.height + 0.01 })
        .toEqual({ kind: asset.kind, fits: true });
    } finally { disposeObject(model); }
  }
});


test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s front mezzanine windows have a clear opening on both sides", (template) => {
  const shell = createRoomShell({ template, version: 11 });
  const { building } = getRoomLayout(template);
  shell.updateMatrixWorld(true);
  try {
    const windows = shell.getObjectsByProperty("name", "clerestory-glass");
    expect(windows.length).toBeGreaterThan(0);
    for (const pane of windows) {
      expect(pane.material).toMatchObject({ transparent: true, depthWrite: false });
      expect(pane.material.opacity).toBeLessThanOrEqual(0.08);
      expect(pane.castShadow).toBe(false);
      const { x, y } = pane.getWorldPosition(new THREE.Vector3());
      const { width, height } = pane.geometry.parameters;
      for (const direction of [-1, 1]) {
        const ray = new THREE.Raycaster(
          new THREE.Vector3(x + width / 4, y + height / 4, building.maxZ - direction * 0.8),
          new THREE.Vector3(0, 0, direction), 0, 1.6
        );
        const hits = ray.intersectObject(shell, true);
        expect(hits.map(({ object }) => object.name)).toEqual(["clerestory-glass"]);
      }
    }
    const wall = shell.getObjectByName("upper-front-cladding");
    const ray = new THREE.Raycaster(
      new THREE.Vector3(0, 3.5, building.maxZ + 0.8), new THREE.Vector3(0, 0, -1), 0, 1.6
    );
    expect(ray.intersectObject(wall)).toHaveLength(1);
  } finally { disposeObject(shell); }
});

test("revised climbing glazing admits daylight and remains a two-sided walking boundary", () => {
  const shell = createRoomShell({ template: "climbing", version: 11 });
  const { building, openings } = getRoomLayout("climbing", 11);
  const opening = openings.back[0];
  const x = opening.x - opening.width / 2 + 0.5;
  const y = opening.sill + 0.7;
  shell.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, building.minZ - 0.5), new THREE.Vector3(0, 0, 1), 0, 1);
  try {
    const hits = ray.intersectObject(shell, true);
    expect(hits.some(({ object }) => object.userData.roomWindow)).toBe(true);
    expect(hits.some(({ object }) => object.castShadow)).toBe(false);
    ray.set(new THREE.Vector3(x, y, building.minZ + 0.5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(shell, true).some(({ object }) => object.userData.roomWindow)).toBe(true);
    ray.set(new THREE.Vector3(x, opening.sill - 0.5, building.minZ - 0.5), new THREE.Vector3(0, 0, 1));
    expect(ray.intersectObject(shell, true).some(({ object }) => object.castShadow)).toBe(true);
  } finally { disposeObject(shell); }
});


test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s paving has no overlapping lawn or garden stones at the flush terrace", (template) => {
  const shell = createRoomShell({ template, version: 11 });
  const { terrace } = getRoomLayout(template);
  shell.updateMatrixWorld(true);
  const lawn = shell.getObjectByName("island-lawn");
  const gardenPath = shell.getObjectByName("entrance-path");
  try {
    for (const x of [terrace.minX + 0.5, -2, 0, terrace.maxX - 0.5]) {
      for (const z of [terrace.minZ + 0.25, terrace.maxZ - 0.25]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 0.5, z), new THREE.Vector3(0, -1, 0), 0, 1);
        expect(ray.intersectObject(lawn)).toHaveLength(0);
        expect(ray.intersectObject(gardenPath, true)).toHaveLength(0);
      }
    }
    const ray = new THREE.Raycaster(new THREE.Vector3(terrace.maxX + 1, 0.5, terrace.minZ + 1), new THREE.Vector3(0, -1, 0), 0, 1);
    expect(ray.intersectObject(lawn).length).toBeGreaterThan(0);
  } finally { disposeObject(shell); }
});
