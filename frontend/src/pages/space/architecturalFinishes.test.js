import * as THREE from "three";
import { createSurfaceMaterial } from "./architecturalMaterials";
import { finishArchitecture } from "./architecturalFinishes";
import { createFurniture, createRoomShell, disposeObject } from "./roomModels";
import { getRoomLayout, PLAYER } from "./roomLayout";
import { createInitialRoom, canPlace } from "./roomState";
import { resolveSurface, TEMPLATE_SURFACES, resolveFloorProfile } from "./surfaceCatalog";
import { setSurfaceColor } from "./woodSurfaceMaps";

test.each(["climbing", "boardgame", "dining", "band", "study", "photo"])("%s has standing headroom on both floors and human-sized stair risers", (template) => {
  const { building, mezzanine, stairs } = getRoomLayout(template);
  expect(mezzanine.height - 0.5).toBeGreaterThan(PLAYER.height + 1.7);
  expect(building.height - mezzanine.height - 0.7).toBeGreaterThan(PLAYER.height + 1.7);
  expect(stairs.height).toBe(mezzanine.height);
  expect(stairs.height / stairs.steps).toBeLessThanOrEqual(0.18);
  expect((stairs.maxZ - stairs.minZ) / stairs.steps).toBeGreaterThanOrEqual(0.23);
});

test("themes resolve their own surfaces and explicit choices override either surface independently", () => {
  expect(new Set(Object.values(TEMPLATE_SURFACES).map(({ floor, wall }) => `${floor}/${wall}`)).size).toBe(Object.keys(TEMPLATE_SURFACES).length);
  expect(resolveSurface("startrack", "floor")).toBe("concrete");
  expect(resolveSurface("startrack", "wall")).toBe("plaster");
  expect(resolveSurface("climbing", "floor")).toBe("stone");
  expect(resolveSurface("boardgame", "floor")).toBe("walnut");
  expect(resolveSurface("boardgame", "wall", "brick")).toBe("brick");
  expect(resolveSurface("boardgame", "floor")).toBe("walnut");
});

function surfaces(atmosphere) {
  const root = new THREE.Group();
  for (const [name, dimensions] of [["floor", [8, 0.2, 12]], ["wall", [8, 5, 0.2]]]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), new THREE.MeshStandardMaterial({ color: "#c8b29d" }));
    mesh.userData.roomSurface = name; mesh.name = name; root.add(mesh);
  }
  return finishArchitecture(root, "lounge", getRoomLayout("lounge"), atmosphere);
}

test("wall and floor have metre-scaled independent patterns and independently owned textures", () => {
  const a = surfaces({ wallMaterial: "brick", floorMaterial: "checker", wallPatternScale: 0.5, floorPatternScale: 2 });
  const b = surfaces({ wallMaterial: "brick", floorMaterial: "checker", wallPatternScale: 1, floorPatternScale: 1 });
  try {
    const wall = a.getObjectByName("wall"), floor = a.getObjectByName("floor");
    expect(wall.material.name).toBe("pbr-brick");
    expect(floor.material.name).toBe("pbr-checker");
    expect(wall.material.map.repeat.toArray()).toEqual([4, 2.5]);
    expect(floor.material.map.repeat.toArray()).toEqual([1, 1.5]);
    expect(floor.material.roughnessMap.repeat.toArray()).toEqual([1, 1.5]);
    expect(wall.material.map).not.toBe(b.getObjectByName("wall").material.map);
    const disposeOther = jest.spyOn(b.getObjectByName("wall").material.map, "dispose");
    disposeObject(a);
    expect(disposeOther).not.toHaveBeenCalled();
  } finally { disposeObject(b); }
});

test("the plaza concrete keeps its relief and scale when the concrete texture is ready", () => {
  let loaded;
  const loader = jest.spyOn(THREE.ImageLoader.prototype, "load").mockImplementation((_url, callback) => { loaded = callback; });
  const ready = jest.fn(), root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.24, 12), new THREE.MeshStandardMaterial());
  floor.userData.roomSurface = "floor";
  root.add(floor);
  try {
    finishArchitecture(root, "startrack", {}, { floorMaterial: "concrete", floorPatternScale: 2 }, ready);
    const { map, roughnessMap, bumpMap } = floor.material;
    const disposeFallback = jest.spyOn(map, "dispose");
    loaded({ width: 768, height: 768 });
    expect(floor.material.map.repeat.toArray()).toEqual([2, 1.5]);
    expect(floor.material.map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(floor.material).toMatchObject({ roughnessMap, bumpMap });
    expect(disposeFallback).toHaveBeenCalledTimes(1);
    expect(ready).toHaveBeenCalledTimes(1);
    disposeObject(root);
    loaded({ width: 768, height: 768 });
    expect(ready).toHaveBeenCalledTimes(1);
  } finally { loader.mockRestore(); }
});

test("the curved grandstand keeps its satin finish when a member chooses another color", () => {
  const models = [createFurniture("startrackBench"), createFurniture("startrackCurvedBench"),
    createFurniture("startrackCurvedBench", { color: "#935b6b" }),
    createFurniture("startrackLandingBench"), createFurniture("startrackWingBench")];
  try {
    const [legacy, current, custom, landing, wing] = models.map(model => model.getObjectByName("curved-bench-seat").material);
    expect(legacy.color.getHexString()).toBe("6fa32a");
    expect(current.color.r).toBeGreaterThan(legacy.color.r);
    expect(current.color.g).toBeGreaterThan(legacy.color.g);
    expect(custom.color.getHexString()).toBe("935b6b");
    expect([landing, wing].map(finish => finish.color.getHex())).toEqual([current.color.getHex(), current.color.getHex()]);
    for (const finish of [current, custom, landing, wing]) {
      expect(finish.clearcoat).toBeGreaterThan(0);
      expect(finish.clearcoatRoughness).toBeGreaterThan(0.2);
      expect(finish.userData.receivesWindowLight).toBe(true);
    }
  } finally { models.forEach(disposeObject); }
});

test("planting stretches below and above the top row while keeping the panoramic glass clear", () => {
  const { blueprint } = require("../../../tests/fixtures/clubhouse-seeds.cjs");
  const room = createInitialRoom("startrack", { blueprint: blueprint("startrack", 18) });
  const shell = createRoomShell(room);
  try {
    const planter = shell.getObjectByName("bleacher-window-planter");
    const leaves = planter.getObjectByName("curved-leaf");
    expect(leaves.isInstancedMesh && planter.getObjectByName("plant-stems").isInstancedMesh).toBe(true);
    const low = new Set(), high = new Set(), matrix = new THREE.Matrix4(), origin = new THREE.Vector3();
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix);
      origin.setFromMatrixPosition(matrix);
      const section = Math.floor((origin.x + 9.6) / 1.92);
      if (origin.y < 1.2) low.add(section);
      if (origin.y > 2.45) high.add(section);
    }
    expect(low.size).toBe(10);
    expect(high.size).toBeGreaterThanOrEqual(7);
    leaves.computeBoundingBox();
    expect(leaves.boundingBox.max.y).toBeGreaterThan(2.8);
    expect(leaves.boundingBox.max.y).toBeLessThan(3.35);
    const pane = shell.getObjectByName("bleacher-panoramic-glass").material;
    expect(pane.transparent && !pane.depthWrite).toBe(true);
    expect(pane.opacity).toBeLessThan(0.25);
  } finally { disposeObject(shell); }
});

test("identical surfaces share GPU sources with independent scale and packed relief and roughness", () => {
  const wall = createSurfaceMaterial("brick", "#ffffff", 6, 3);
  const panel = createSurfaceMaterial("brick", "#aaaaaa", 2, 1);
  const other = createSurfaceMaterial("stone", "#ffffff", 6, 3);
  for (const channel of ["map", "bumpMap", "roughnessMap"]) {
    expect(wall[channel]).not.toBe(panel[channel]);
    expect(wall[channel].source).toBe(panel[channel].source);
    expect(wall[channel].source).not.toBe(other[channel].source);
    expect(wall[channel].repeat.equals(panel[channel].repeat)).toBe(false);
  }
  expect(wall.bumpMap).toBe(wall.roughnessMap);
  expect(wall.bumpMap.format).toBe(THREE.RGFormat);
  expect(wall.bumpMap.image.data.length).toBe(wall.map.image.data.length / 2);
  for (const material of [wall, panel, other]) {
    material.map.dispose();
    material.bumpMap.dispose();
    material.dispose();
  }
});

test("exposed concrete carries form joints and recessed ties at the formwork's physical spacing", () => {
  const concrete = createSurfaceMaterial("castConcrete", "#85827d", 24, 12);
  try {
    const { map, bumpMap, roughnessMap } = concrete;
    for (const channel of [map, bumpMap, roughnessMap]) expect(channel.repeat.toArray()).toEqual([5, 5]);
    const sample = (channel, u, v) => {
      const { width, height, data } = channel.image;
      const channels = channel.format === THREE.RGFormat ? 2 : 4;
      return data[channels * (Math.floor(v * height) * width + Math.floor(u * width))];
    };
    for (const channel of [map, bumpMap]) {
      const panel = sample(channel, 0.25, 0.125);
      expect(sample(channel, 0.125, 0.125)).toBeLessThan(panel - 24); // recessed form tie
      expect(sample(channel, 0, 0.125)).toBeLessThan(panel - 24); // form joint
    }
    expect(new Set(roughnessMap.image.data.filter((_, i) => i % 2 === 1)).size).toBeGreaterThan(10);
  } finally {
    for (const value of Object.values(concrete)) if (value?.isTexture) value.dispose();
    concrete.dispose();
  }
});

test("tall wall assets cannot cross a loft ceiling even when their footprint is free", () => {
  const room = createInitialRoom("boardgame");
  const asset = { id: "tall", kind: "galleryWall", x: 0, z: -10, rotation: 0 };
  expect(canPlace(asset, [], room.template)).toBe(false);
  expect(canPlace({ ...asset, z: 0 }, [], room.template)).toBe(true);
});

test("neutral wood maps retain the selected tint exactly through repeated lighting updates", () => {
  const material = createSurfaceMaterial("walnut", "#784538");
  setSurfaceColor(material, "#784538");
  expect(material.color.getHexString()).toBe("784538");
  setSurfaceColor(material, "#295da7");
  setSurfaceColor(material, "#295da7");
  expect(material.color.getHexString()).toBe("295da7");
  material.dispose();
});

test("theme floors use distinct physical plank dimensions and explicit material choices override them", () => {
  const maps = ["dining", "boardgame", "band", "photo"].map(template => {
    const material = createSurfaceMaterial(resolveSurface(template, "floor"), "#ffffff", 24, 24, 1, undefined, resolveFloorProfile(template));
    const signature = [...material.map.repeat.toArray(), material.map.rotation].join(",");
    for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
    material.dispose();
    return signature;
  });
  expect(new Set(maps).size).toBe(4);
  expect(resolveFloorProfile("dining", "walnut")).toEqual({});
  expect(resolveFloorProfile("climbing").tileSize).toBe(1.2);
  expect(resolveFloorProfile("study").tileSize).toBe(0.9);
});



test("band wallpaper changes independently of movable acoustic panels", () => {
  const original = createRoomShell({ template: "band" });
  const custom = createRoomShell({ template: "band", atmosphere: { wallMaterial: "brick" } });
  try {
    expect(original.getObjectByName("acoustic-timber-slat")).toBeUndefined();
    expect(createInitialRoom("band").items.some(item => item.kind === "acousticTile")).toBe(true);
    expect(custom.getObjectByName("acoustic-timber-slat")).toBeUndefined();
    expect(custom.getObjectByName("studio-acoustic-bays")).toBeUndefined();
    const walls = [];
    custom.traverse((object) => { if (object.userData.surfaceMaterial === "brick") walls.push(object); });
    expect(walls.length).toBeGreaterThan(1);
    expect(custom.getObjectByName("floor-slab")).toBeDefined();
  } finally { disposeObject(original); disposeObject(custom); }
});

test("rotated boards preserve metre dimensions on a rectangular room", () => {
  const profile = resolveFloorProfile("photo");
  const material = createSurfaceMaterial("oak", "#baa68a", 24, 22, 1, undefined, profile);
  const map = material.map;
  map.updateMatrix();
  const origin = new THREE.Vector2(0, 0).applyMatrix3(map.matrix);
  const across = new THREE.Vector2(profile.plankWidth / 24, 0).applyMatrix3(map.matrix);
  const along = new THREE.Vector2(0, profile.plankLength / 22).applyMatrix3(map.matrix);
  expect(Math.abs(across.y - origin.y)).toBeCloseTo(1 / 16);
  expect(Math.abs(along.x - origin.x)).toBeCloseTo(1 / 2);
  for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
  material.dispose();
});
