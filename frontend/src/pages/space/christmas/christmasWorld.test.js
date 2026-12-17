import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createChristmasWorld } from "./christmasWorld";
import { createTreeDecorations } from "./tree/tree-ornaments";
import { selectProximityHighlight } from "../proximityHighlights.js";
import { CHRISTMAS_FIREWORK_ASCENT_MS, CHRISTMAS_GIFT_IGNITION_MS } from "../roomPlayTiming.js";

jest.mock("three/addons/loaders/GLTFLoader.js", () => ({
  GLTFLoader: jest.fn(() => ({ loadAsync: () => new Promise(() => {}) }))
}));
jest.mock("./tree/tree-ornaments", () => ({ makeSlots: jest.fn(), createTreeDecorations: jest.fn() }));

const wantedSnowman = { id: "snowman-wanted", x: 2, y: 0, z: 0, body: "round", hat: "earmuffs",
  hatColor: "#e33d50", scarf: "#3f92e7", prop: "star", wantedPoster: { clues: ["빨간 귀마개", "파란 목도리", "손에 든 금빛 별"] } };
const configuration = {
  tree: { x: 0, y: 0, z: 4, rotation: 1.2 },
  gifts: [{ id: "gift-1", x: 1, y: 0, z: 2 }, { id: "gift-2", x: 3, y: 0, z: 2 }],
  snowmen: [wantedSnowman],
  wantedSnowmen: [wantedSnowman]
};
let runtime;
let context;
beforeEach(() => {
  context = {
    fillRect: jest.fn(), fillText: jest.fn(), strokeRect: jest.fn(), createRadialGradient: () => ({ addColorStop() {} }),
    beginPath: jest.fn(), moveTo: jest.fn(), bezierCurveTo: jest.fn(), stroke: jest.fn(), arc: jest.fn(), fill: jest.fn()
  };
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
});
afterEach(() => { runtime?.dispose(); runtime = undefined; jest.restoreAllMocks(); });

test("the room's discoveries open boxes while only the viewer's discoveries remove their interaction targets", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  expect(scene.getObjectByName("christmas-tree").rotation.y).toBe(1.2);
  expect(runtime.targets().map(target => target.christmasKind)).toEqual(["tree", "snowman"]);
  runtime.setState({ myGiftIds: [], ornaments: [], giftRanking: [{ count: 1, giftIds: ["gift-1"] }] });
  expect(runtime.targets().map(target => target.christmasKind)).toEqual(["tree", "gift", "gift", "snowman"]);
  const firstGift = scene.getObjectByName("gift-1");
  expect(firstGift.getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  runtime.setState({ myGiftIds: ["gift-1"], ornaments: [] });
  expect(firstGift.visible).toBe(true);
  expect(firstGift.getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  expect(scene.getObjectByName("gift-2").getObjectByName("gift-lid").rotation.x).toBe(0);
  expect(runtime.targets().filter(target => target.christmasKind === "gift").map(target => target.christmasId)).toEqual(["gift-2"]);
  runtime.setState({ myGiftIds: [], ornaments: [] });
  expect(firstGift.getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  expect(runtime.targets().filter(target => target.christmasKind === "gift")).toHaveLength(2);
});

test("the tree sign and wrapped presents are visible without adding hunt targets", async () => {
  const scene = new THREE.Scene();
  GLTFLoader.mockImplementationOnce(() => ({
    loadAsync: async () => ({
      scene: new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial())
    })
  }));
  createTreeDecorations.mockImplementationOnce(() => ({ setDecorations: () => new Map(), dispose: jest.fn() }));
  const ready = Promise.withResolvers();
  runtime = createChristmasWorld(scene, {
    ...configuration,
    treeSign: { x: -3.6, y: 0, z: 19.1, rotation: .52 },
    treeGifts: [{ x: -9.2, y: 0, z: 17.1, rotation: .42, height: 1.02 }]
  }, ready.resolve);
  runtime.setState({ myGiftIds: [], ornaments: [] });
  await ready.promise;

  expect(context.fillText).toHaveBeenCalledWith("트리 꾸미기", 512, 238, 896);
  expect(context.fillText).toHaveBeenCalledWith("편지를 써서 걸 수도 있어요", 512, 388, 896);
  const sign = scene.getObjectByName("christmas-tree-sign");
  expect(sign.position.toArray()).toEqual([-3.6, 0, 19.1]);
  scene.updateMatrixWorld(true);
  const rayOrigin = sign.localToWorld(new THREE.Vector3(1.29, 1.65, 2));
  const rayDirection = sign.localToWorld(new THREE.Vector3(1.29, 1.65, 0)).sub(rayOrigin).normalize();
  const [signHit] = new THREE.Raycaster(rayOrigin, rayDirection).intersectObject(sign, true);
  expect(signHit.object.name).toBe("christmas-tree-sign-face");
  const present = scene.getObjectByName("christmas-tree-present");
  const bounds = new THREE.Box3().setFromObject(present);
  expect(bounds.min.y).toBeCloseTo(0);
  expect(bounds.max.y).toBeCloseTo(1.02);
  expect(runtime.targets().filter(({ christmasKind }) => christmasKind === "gift").map(({ christmasId }) => christmasId))
    .toEqual(["gift-1", "gift-2"]);

  runtime.setState(undefined, true);
  expect(context.fillText).toHaveBeenCalledWith("편지를 써서 거는 트리예요", 512, 388, 896);
  expect(runtime.targets().map(target => target.christmasKind)).toEqual(["tree", "gift", "gift", "snowman"]);
});

test("shares five draws per gift while keeping all twelve boxes and independent lid pivots", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  const parts = id => {
    const meshes = [];
    scene.getObjectByName(id).traverse(node => { if (node.isMesh) meshes.push(node); });
    return meshes;
  };
  const first = parts("gift-1");
  const second = parts("gift-2");
  expect(first).toHaveLength(5);
  expect(first.reduce((count, mesh) => count + mesh.geometry.index.count, 0)).toBe(12 * 36);
  first.forEach((mesh, index) => expect(mesh.geometry).toBe(second[index].geometry));
  const box = new THREE.Box3().setFromObject(scene.getObjectByName("gift-1"));
  expect(box.min.x).toBeCloseTo(1 - .285);
  expect(box.max.z).toBeCloseTo(2 + .285);
  expect(box.max.y).toBeCloseTo(.498);
});

function aimAt(position, x, y, z) {
  const eye = new THREE.Vector3(position.x, position.y + 1.6, position.z);
  const raycaster = new THREE.Raycaster(eye, new THREE.Vector3(x, y, z).sub(eye).normalize());
  return selectProximityHighlight(position, { raycaster, isBlocked: () => false }, runtime.nearbyHighlights(position));
}

test("legacy layouts require a reticle hit within range on the same floor", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, { ...configuration, noticeBoard: { x: 8, y: 0, z: 8 } }, jest.fn());
  const position = { x: 8, y: 0, z: 9 };
  expect(selectProximityHighlight(position, undefined, runtime.nearbyHighlights(position))).toBeUndefined();
  expect(aimAt(position, 8, 2, 8).object.name).toBe("christmas-notice-board");
  expect(aimAt({ x: 0, y: 0, z: 12.39 }, 0, 2, 4).object.name).toBe("christmas-tree");
  expect(aimAt({ x: 0, y: 0, z: 12.41 }, 0, 2, 4)).toBeUndefined();
  expect(aimAt({ x: 2, y: 2, z: 1 }, 2, 1, 0)).toBeUndefined();

  const player = { x: 1, y: 0, z: 0 };
  const gift = () => aimAt(player, 1, 0.25, 2);
  expect(gift()?.object).not.toBe(scene.getObjectByName("gift-1"));
  runtime.setState({ myGiftIds: [], ornaments: [] });
  expect(gift().object).toBe(scene.getObjectByName("gift-1"));
  runtime.setState({ myGiftIds: ["gift-1"], ornaments: [] });
  expect(gift()?.object).not.toBe(scene.getObjectByName("gift-1"));
  runtime.setState({}, true);
  expect(aimAt(position, 8, 2, 8).object.name).toBe("christmas-notice-board");
});

test("a ray highlights the first nearby snowman it hits with the same result for a decoy and a wanted snowman", () => {
  const decoy = { ...wantedSnowman, id: "snowman-1", x: 0 };
  delete decoy.wantedPoster;
  const behindDecoy = { ...decoy, id: "snowman-2", z: -0.6 };
  runtime = createChristmasWorld(new THREE.Scene(), {
    ...configuration, snowmen: [behindDecoy, wantedSnowman, decoy],
    proximityHighlights: { "christmas:snowman": 4.2 }
  }, jest.fn());
  const position = { x: 0, y: 0, z: 3 };
  const origin = new THREE.Vector3(0, 1.04, position.z);
  const direction = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const isBlocked = jest.fn(() => false);
  const target = new THREE.Vector3();
  function pick(x, z) {
    raycaster.set(origin, direction.subVectors(target.set(x, origin.y, z), origin).normalize());
    return selectProximityHighlight(position, { raycaster, isBlocked }, runtime.nearbyHighlights(position));
  }
  expect(pick(0, 0)).toMatchObject({ id: "christmas:snowman:snowman-1" });
  expect(pick(2, 0)).toMatchObject({ id: "christmas:snowman:snowman-wanted" });
  expect(pick(-3, 0)).toBeUndefined();
  isBlocked.mockReturnValue(true);
  expect(pick(2, 0)).toBeUndefined();

  isBlocked.mockReturnValue(false);
  position.z = origin.z = 4;
  expect(pick(2, 0)).toBeUndefined();
});

test("explicit proximity settings opt in only the configured assets", () => {
  runtime = createChristmasWorld(new THREE.Scene(), {
    ...configuration, proximityHighlights: { "christmas:snowman": 1 }
  }, jest.fn());
  runtime.setState({ myGiftIds: [], ornaments: [] });
  const near = position => aimAt(position, 2, 1, 0);
  expect(near({ x: 2, y: 0, z: 1 }).id).toBe("christmas:snowman:snowman-wanted");
  expect(near({ x: 2, y: 0, z: 1.01 })).toBeUndefined();
  expect(near({ x: 0, y: 0, z: 4 })).toBeUndefined();
  expect(near({ x: 1, y: 0, z: 2 })).toBeUndefined();
});

test("a late visitor still sees previously opened boxes when new ones are added", () => {
  const scene = new THREE.Scene();
  const lastOldGift = { id: "gift-20", x: 5, y: 0, z: 2 };
  const newGift = { id: "gift-40", x: 7, y: 0, z: 2 };
  runtime = createChristmasWorld(scene, { ...configuration, gifts: [...configuration.gifts, lastOldGift, newGift] }, jest.fn());
  runtime.setState(undefined, true, ["gift-1", lastOldGift.id]);
  expect(scene.getObjectByName("gift-1").getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  expect(scene.getObjectByName(lastOldGift.id).getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  expect(scene.getObjectByName(newGift.id).getObjectByName("gift-lid").rotation.x).toBe(0);
  expect(runtime.targets().map(target => target.christmasKind)).toEqual(["tree", "gift", "gift", "gift", "gift", "snowman"]);
  expect(runtime.effectsActive()).toBe(false);
});

test("gift glow plays at the newly opened box and does not replay on state refresh", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  const state = { myGiftIds: ["gift-1"], ornaments: [] };
  runtime.setState(state);
  expect(runtime.giftGlowActive()).toBe(false);

  runtime.playGiftGlow("gift-1");
  const glow = scene.getObjectByName("christmas-gift-glow");
  expect(glow.parent.name).toBe("gift-1");
  expect(runtime.giftGlowActive()).toBe(true);
  const camera = new THREE.PerspectiveCamera();
  const building = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, height: 4 };
  runtime.animate(1000, camera, building);
  runtime.animate(1300, camera, building);
  expect(runtime.giftGlowActive()).toBe(true);
  runtime.animate(2700, camera, building);
  runtime.setState({ ...state });
  expect(runtime.giftGlowActive()).toBe(false);
  expect(glow.parent.getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
});

test("visitors see fireworks rise from the gift and wanted snowman and expire", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  runtime.setState(undefined, true);
  runtime.playFirework("missing");
  expect(runtime.effectsActive()).toBe(false);
  runtime.playFirework("gift-1");
  runtime.playFirework("snowman-wanted");
  const [gift, snowman] = scene.getObjectsByProperty("name", "christmas-firework");
  expect(gift.position.toArray()).toEqual([1, .6, 2]);
  expect(snowman.position.toArray()).toEqual([2, .6, 0]);
  const camera = new THREE.PerspectiveCamera();
  const building = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, height: 4 };
  const lid = scene.getObjectByName("gift-1").getObjectByName("gift-lid");
  const rocket = gift.getObjectByName("christmas-firework-rocket");
  runtime.animate(1000, camera, building);
  expect(lid.rotation.x).toBe(0);
  expect(gift.geometry.drawRange.count).toBe(0);
  expect(rocket.visible).toBe(false);
  expect(snowman.geometry.drawRange.count).toBe(1);
  runtime.animate(1000 + CHRISTMAS_GIFT_IGNITION_MS - 1, camera, building);
  expect(lid.rotation.x).toBeLessThan(-Math.PI / 2);
  expect(gift.geometry.drawRange.count).toBe(0);
  runtime.animate(1000 + CHRISTMAS_GIFT_IGNITION_MS, camera, building);
  expect(gift.geometry.drawRange.count).toBe(1);
  expect(rocket.visible).toBe(true);
  expect(lid.rotation.x).toBeLessThan(-Math.PI / 2);
  runtime.animate(1000 + CHRISTMAS_GIFT_IGNITION_MS + 750, camera, building);
  expect(rocket.position.y).toBeGreaterThan(20);
  expect(gift.geometry.attributes.position.getX(0)).toBeGreaterThan(0);
  expect(runtime.fireworkTarget("gift-1").toArray()).toEqual(rocket.position.clone().add(gift.position).toArray());
  expect(gift.geometry.attributes.position.getY(22)).toBeLessThan(gift.geometry.attributes.position.getY(0));
  runtime.setState(undefined, true);
  expect(lid.rotation.x).toBeLessThan(-Math.PI / 2);
  runtime.animate(1000 + CHRISTMAS_GIFT_IGNITION_MS + CHRISTMAS_FIREWORK_ASCENT_MS + 250, camera, building);
  expect(gift.geometry.drawRange.count).toBeGreaterThan(300);
  expect(rocket.visible).toBe(false);
  expect(runtime.fireworkTarget("gift-1").toArray()).toEqual([4.5, 65.6, -4]);
  runtime.animate(1000 + CHRISTMAS_GIFT_IGNITION_MS + CHRISTMAS_FIREWORK_ASCENT_MS + 1100, camera, building);
  expect(runtime.fireworkTarget("gift-1")).toBeUndefined();
  runtime.animate(8000, camera, building);
  expect(runtime.effectsActive()).toBe(false);
  expect(scene.getObjectByName("christmas-firework")).toBeUndefined();
});

test("the rotated notice board uses the whole model and shows live hunt progress", () => {
  const scene = new THREE.Scene();
  const noticeBoard = { x: 5, y: 0, z: 3, rotation: Math.PI / 2 };
  runtime = createChristmasWorld(scene, { ...configuration, noticeBoard }, jest.fn());

  const target = runtime.targets().find(({ christmasId }) => christmasId === "notice-board");
  expect(target).toMatchObject({ x: 5, z: 3, floor: 0, action: "christmas_progress_open" });
  expect(target.depth).toBeCloseTo(3.74);
  expect(target.width).toBeCloseTo(0.46);

  const position = { x: 7.5, y: 0, z: 3 };
  const highlight = aimAt(position, 5, 2, 3);
  expect(highlight.id).toBe(target.id);
  expect(highlight.object).toBe(scene.getObjectByName("christmas-notice-board"));
  const modelBounds = new THREE.Box3().setFromObject(highlight.object);
  expect(target.maxY).toBeGreaterThanOrEqual(modelBounds.max.y);

  runtime.setState({ myGiftIds: ["gift-1"], snowmanWinner: { nickname: "모카" } });
  expect(context.fillText).toHaveBeenCalledWith("내 기록 1 / 2", expect.any(Number), expect.any(Number), expect.any(Number));
  expect(context.fillText).toHaveBeenCalledWith("최초 발견 · 모카", expect.any(Number), expect.any(Number), expect.any(Number));
  context.fillText.mockClear();
  runtime.setState({ myGiftIds: ["gift-1"] }, true);
  expect(runtime.targets()).toContain(target);
  expect(aimAt(position, 5, 2, 3).id).toBe(target.id);
  expect(scene.getObjectByName("christmas-tree")).toBeDefined();
  expect(scene.getObjectByName("gift-1").getObjectByName("gift-lid").rotation.x).toBeLessThan(-Math.PI / 2);
  expect(context.fillText).toHaveBeenCalledWith("– / 2", expect.any(Number), 463, 370);
  expect(context.fillText).not.toHaveBeenCalledWith(expect.stringContaining("모카"), expect.any(Number), expect.any(Number), expect.any(Number));
  runtime.setState({ myGiftIds: [] });
  expect(runtime.targets().map(({ christmasKind }) => christmasKind)).toContain("gift");
});

test("aiming from the yard selects the visible letter mesh and highlights just the letter", async () => {
  const scene = new THREE.Scene();
  const foliage = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  const assets = [];
  GLTFLoader.mockImplementationOnce(() => ({
    loadAsync: async () => {
      const model = new THREE.Group();
      assets.push(model);
      return { scene: model };
    }
  }));
  const letter = new THREE.Mesh(new THREE.PlaneGeometry(.4, .65), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  letter.position.set(0, 0, 1.1);
  const ornament = { model: letter, letter, hasLetter: true };
  const setLetterRim = jest.fn();
  createTreeDecorations.mockImplementationOnce((model) => {
    model.add(letter);
    return {
      setDecorations: (records) => new Map(records.map(({ slot }) => [slot, ornament])),
      setLetterRim, dispose: jest.fn()
    };
  });
  const ready = Promise.withResolvers();
  runtime = createChristmasWorld(scene, { ...configuration, tree: { x: 0, y: 0, z: 0, height: 2 } }, ready.resolve);
  assets[0].add(foliage);
  runtime.setState({ ornaments: [{ slot: "r1-01", author: "하나", type: "letter", message: "메리 크리스마스!" }] });
  await ready.promise;
  scene.updateMatrixWorld(true);
  const ray = (x, z) => new THREE.Ray(new THREE.Vector3(x, 0, z), new THREE.Vector3(0, 0, -Math.sign(z)));
  const visible = runtime.letterAt(ray(0, 12));
  expect(visible?.target).toMatchObject({ christmasKind: "letter", christmasId: "r1-01", label: "하나 님의 편지 읽기" });
  expect(runtime.letterAt(ray(0, -12))).toBeNull();
  expect(runtime.letterAt(ray(0.5, 12))).toBeNull();
  expect(runtime.letterAt(ray(0, 30))).toBeNull();
  runtime.setTarget(visible.target);
  expect(setLetterRim).toHaveBeenLastCalledWith(ornament, true, true);
  runtime.setTarget(null);
  expect(setLetterRim).toHaveBeenLastCalledWith(ornament, true, false);
  runtime.setState({ ornaments: [{ slot: "r1-01", author: "하나", type: "letter", message: "메리 크리스마스!" }] }, true);
  expect(runtime.letterAt(ray(0, 12))).toBeNull();
});

test("desktop snowman batches keep their geometry and color while allowing offscreen patches to be culled", () => {
  const scene = new THREE.Scene();
  const snowmen = Array.from({ length: 300 }, (_, index) => ({
    ...wantedSnowman, id: `snowman-${index}`, x: index * 2
  }));
  runtime = createChristmasWorld(scene, { ...configuration, snowmen }, jest.fn());
  scene.updateMatrixWorld(true);
  const patches = scene.getObjectByName("christmas-snowmen").children;
  expect(patches).toHaveLength(15);
  expect(patches.every(patch => !patch.isLOD && patch.children.length <= 5)).toBe(true);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(20, 1.6, 30);
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  );
  expect(patches[0].children.some(mesh => frustum.intersectsObject(mesh))).toBe(true);
  expect(patches.at(-1).children.every(mesh => !frustum.intersectsObject(mesh))).toBe(true);

  const sphere = patches[0].children.find(mesh => mesh.geometry.type === "SphereGeometry");
  expect(sphere.geometry.parameters).toMatchObject({ widthSegments: 10, heightSegments: 8 });
  const color = new THREE.Color();
  const expectedColor = new THREE.Color(wantedSnowman.hatColor).getHex();
  const colors = Array.from({ length: sphere.count }, (_, index) => {
    sphere.getColorAt(index, color);
    return color.getHex();
  });
  expect(colors).toContain(expectedColor);
  expect(runtime.targets().filter(target => target.christmasKind === "snowman")).toHaveLength(300);
});

test("walking sideways passes nearby snow and recycles flakes at the edge", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  const snow = scene.getObjectByName("christmas-snow");
  const positions = snow.geometry.getAttribute("position");
  const building = { minX: -40, maxX: 40, minZ: -20, maxZ: 10, height: 4.65 };
  const camera = new THREE.PerspectiveCamera();
  const worldX = (i) => snow.localToWorld(new THREE.Vector3().fromBufferAttribute(positions, i)).x;
  const indexOf = (matches) =>
    Array.from({ length: positions.count }, (_, i) => i).find((i) => matches(worldX(i)));

  runtime.animate(1000, camera, building);
  const nearby = indexOf((x) => Math.abs(x) < 1);
  const edge = indexOf((x) => x < -23);
  const nearbyX = worldX(nearby);
  const edgeX = worldX(edge);

  camera.position.x = 2;
  runtime.animate(1050, camera, building);
  expect(worldX(nearby)).toBeCloseTo(nearbyX);
  expect(worldX(edge)).toBeCloseTo(edgeX + 48);

  camera.position.x = -2;
  runtime.animate(1100, camera, building);
  expect(worldX(nearby)).toBeCloseTo(nearbyX);
  expect(worldX(edge)).toBeCloseTo(edgeX);
});

test("mobile snowmen switch detail by camera distance and keep their hunt targets", () => {
  const scene = new THREE.Scene();
  const second = { ...wantedSnowman, id: "other-region", x: 82 };
  runtime = createChristmasWorld(scene, { ...configuration, snowmen: [wantedSnowman, second] }, jest.fn(), { compact: true });
  const patches = scene.getObjectByName("christmas-snowmen").children;
  const camera = new THREE.PerspectiveCamera();
  const triangles = (level) => level.children.reduce((sum, mesh) => sum + mesh.geometry.index.count * mesh.count / 3, 0);
  const update = (x) => {
    camera.position.set(x, 1.6, 1);
    camera.updateMatrixWorld();
    for (const patch of patches) patch.update(camera);
    return patches.map((patch) => patch.getCurrentLevel());
  };
  scene.updateMatrixWorld(true);
  expect(update(2)).toEqual([0, 1]);
  expect(update(82)).toEqual([1, 0]);
  const [near, far] = patches[0].levels.map(({ object }) => object);
  expect(triangles(far)).toBeLessThan(triangles(near) * .4);
  const expectedColor = new THREE.Color(wantedSnowman.hatColor).getHex();
  const instanceColor = new THREE.Color();
  const colors = new Set();
  for (const mesh of near.children.filter(({ instanceColor }) => instanceColor)) {
    for (let index = 0; index < mesh.count; index++) {
      mesh.getColorAt(index, instanceColor);
      colors.add(instanceColor.getHex());
    }
  }
  expect(colors.has(expectedColor)).toBe(true);
  expect(runtime.targets().filter(target => target.christmasKind === "snowman").map(target => target.christmasId))
    .toEqual([wantedSnowman.id, second.id]);
});

test("snow falls in the yard and wraps above the roof even as the camera crosses inside", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  const positions = scene.getObjectByName("christmas-snow").geometry.getAttribute("position");
  const building = { minX: -40, maxX: 40, minZ: -20, maxZ: 10, height: 4.65 };
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 35);
  runtime.animate(1000, camera, building);
  const initialY = positions.getY(0);
  runtime.animate(1050, camera, building);
  expect(initialY - positions.getY(0)).toBeCloseTo(.05 * .42);

  camera.position.z = 8;
  runtime.animate(1100, camera, building);
  let flakesOverRoof = 0;
  let flakesBelowRoofOutside = 0;
  for (let i = 0; i < positions.count; i += 1) {
    const z = positions.getZ(i);
    if (z >= building.minZ && z <= building.maxZ) {
      expect(positions.getY(i)).toBeGreaterThan(building.height);
      flakesOverRoof += 1;
    } else if (positions.getY(i) < building.height) flakesBelowRoofOutside += 1;
  }
  expect(flakesOverRoof).toBeGreaterThan(0);
  expect(flakesBelowRoofOutside).toBeGreaterThan(0);
});

test("disposing an event removes its objects", () => {
  const scene = new THREE.Scene();
  runtime = createChristmasWorld(scene, configuration, jest.fn());
  runtime.dispose(); runtime = undefined;
  expect(scene.children).toHaveLength(0);
});

test.each([true, false])("walking combines visible snowman patches without losing colors or distance levels (compact %s)", compact => {
  const scene = new THREE.Scene();
  const snowmen = [2, 42, 82].map((x, i) => ({
    ...wantedSnowman, id: String(i), x, hatColor: ["#ff0000", "#00ff00", "#0000ff"][i]
  }));
  runtime = createChristmasWorld(scene, { ...configuration, snowmen }, jest.fn(), { compact });
  scene.updateMatrixWorld(true);
  const patches = scene.getObjectByName("christmas-snowmen");
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 200);
  const frame = (x, z) => {
    camera.position.set(x, 1.6, z);
    camera.updateMatrixWorld();
    runtime.updateSnowmen(camera);
    expect(patches.visible).toBe(false);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const expected = [], actual = [];
    function collect(mesh, target) {
      if (!mesh.isInstancedMesh || !mesh.count) return;
      for (let i = 0; i < mesh.count; i++) {
        target.push(JSON.stringify([mesh.geometry.id, mesh.material.id,
          mesh.instanceMatrix.array.slice(16 * i, 16 * i + 16), mesh.instanceColor?.array.slice(3 * i, 3 * i + 3)]));
      }
    }
    for (const patch of patches.children) {
      if (patch.isLOD) patch.update(camera);
      patch.traverseVisible(mesh => {
        if (mesh.isInstancedMesh && frustum.intersectsObject(mesh)) collect(mesh, expected);
      });
    }
    runtime.group.traverseVisible(mesh => collect(mesh, actual));
    expect(actual.sort()).toEqual(expected.sort());
    return actual.length;
  };
  const all = frame(42, 100);
  expect(all).toBeGreaterThan(0);
  expect(frame(2, 6)).toBeGreaterThan(0);
  expect(frame(82, 6)).toBeGreaterThan(0);
  expect(frame(42, -10)).toBe(0);
  expect(frame(42, 100)).toBe(all);
  runtime.updateSnowmen();
  expect(patches.visible).toBe(true);
  expect(runtime.targets().filter(target => target.christmasKind === "snowman")).toHaveLength(3);
});

test("snowman sources re-evaluate their distant bounds on resize without losing interaction targets", () => {
  const scene = new THREE.Scene();
  const snowmen = [2, 42].map((x, i) => ({ ...wantedSnowman, id: String(i), x, y: 0, z: 0 }));
  runtime = createChristmasWorld(scene, { ...configuration, snowmen }, jest.fn(), { compact: true });
  scene.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(90, 1, .1, 480);
  camera.position.set(22, 1, 300);
  camera.updateMatrixWorld();
  const batches = scene.getObjectByName("christmas-snowmen").parent.children
    .find(child => child.children.some(mesh => mesh.isInstancedMesh && !mesh.frustumCulled));
  const draw = size => {
    runtime.updateSnowmen(camera, { width: size, height: size, samples: 0,
      viewport: new THREE.Vector4(0, 0, size, size) });
    return batches.children.reduce((sum, mesh) => sum + mesh.count, 0);
  };
  const full = draw(4000);
  expect(full).toBeGreaterThan(0);
  expect(draw(300)).toBeLessThan(full);
  expect(draw(4000)).toBe(full);
  expect(runtime.targets().filter(target => target.christmasKind === "snowman")).toHaveLength(2);
});
