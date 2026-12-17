import * as THREE from "three";
import { createWallOcclusion } from "./wallOcclusion";
import { createRoomDetail } from "./roomDetail";
import { loadSimplifier } from "./loadSimplifier";
import { blueprint, templateKeys } from "../../../tests/fixtures/clubhouse-seeds.cjs";
import { createInitialRoom } from "./roomState";
import { batchRoomDetails } from "./roomStaticParts";
import { createRoomShell, disposeObject } from "./roomModels";

jest.mock("./loadSimplifier", () => ({ loadSimplifier: jest.fn() }));

const simplifyWithAttributes = jest.fn(indices => [indices.slice(0, 144), 0.01]);
let detail, scene, camera;

beforeEach(() => {
  jest.useFakeTimers();
  simplifyWithAttributes.mockClear();
  loadSimplifier.mockResolvedValue({ simplifyWithAttributes });
  detail = createRoomDetail();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
  camera.updateMatrixWorld();
});

afterEach(() => {
  detail.dispose();
  disposeObject(scene);
  jest.useRealTimers();
});

async function prepare(root) {
  scene.add(root);
  scene.updateMatrixWorld(true);
  detail.add(root);
  await Promise.resolve();
  jest.runAllTimers();
}

function furniture() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial());
  mesh.position.z = -30;
  return mesh;
}

test("new models share only the reduced index and stay full resolution for close-ups, zoom and picking", async () => {
  const first = furniture(), second = first.clone();
  const original = first.geometry;
  original.setAttribute("uv1", original.attributes.uv.clone());
  second.position.z = -3;
  await prepare(first);
  await prepare(second);
  expect(simplifyWithAttributes).toHaveBeenCalledTimes(1);
  detail.apply(camera, 1000);
  const reduced = first.geometry;
  expect(reduced.index.count).toBeLessThan(original.index.count);
  for (const key of ["position", "normal", "uv", "uv1"]) expect(reduced.attributes[key]).toBe(original.attributes[key]);
  expect(second.geometry).toBe(original);
  detail.restore();
  expect(first.geometry).toBe(original);
  detail.apply(camera, 9000);
  expect(first.geometry).toBe(original);
  detail.restore();

  const ortho = new THREE.OrthographicCamera(-20, 20, 20, -20);
  detail.apply(ortho, 1000);
  expect(second.geometry).toBe(reduced);
  detail.restore();
  ortho.zoom = 2;
  ortho.updateProjectionMatrix();
  detail.apply(ortho, 1000);
  expect(second.geometry).toBe(original);
  detail.restore();

  const disposed = jest.fn();
  reduced.addEventListener("dispose", disposed);
  scene.remove(first);
  expect(disposed).not.toHaveBeenCalled();
  scene.remove(second);
  expect(disposed).toHaveBeenCalledTimes(1);
});

test("a dedicated LOD, exhibited people, transparent or moving surfaces and partial draws keep control", async () => {
  const root = new THREE.Group();
  const crew = new THREE.Group();
  crew.name = "startrack-crew-figures";
  crew.add(furniture());
  const lod = new THREE.LOD();
  lod.addLevel(furniture(), 0);
  const glass = furniture(), partial = furniture(), animated = furniture();
  glass.material.transparent = true;
  partial.geometry.setDrawRange(0, 120);
  animated.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  root.add(crew, lod, glass, partial, animated);
  await prepare(root);
  expect(simplifyWithAttributes).not.toHaveBeenCalled();
});

test("pending jobs do not outlive a template switch or require WebAssembly", async () => {
  const model = furniture();
  scene.add(model);
  detail.add(model);
  scene.remove(model);
  await Promise.resolve();
  jest.runAllTimers();
  expect(simplifyWithAttributes).not.toHaveBeenCalled();
  detail.dispose();
  loadSimplifier.mockResolvedValueOnce(undefined);
  detail = createRoomDetail();
  const original = model.geometry;
  await prepare(model);
  detail.apply(camera, 1000);
  expect(model.geometry).toBe(original);
  expect(jest.getTimerCount()).toBe(0);
});

test("a repeated asset keeps edge instances and painted colors, and restores the complete batch after each draw", async () => {
  const batch = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), new THREE.MeshStandardMaterial(), 128);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < batch.count; i++) {
    batch.setMatrixAt(i, matrix.makeTranslation(i < 64 ? -80 : 10.5, 0, -10));
    batch.setColorAt(i, new THREE.Color(i / 128, 0, 0));
  }
  await prepare(batch);
  detail.apply(camera, 1000);
  const subset = scene.children[1];
  expect(batch.visible).toBe(false);
  expect(subset.count).toBe(64);
  expect(subset.instanceColor.getX(0)).toBe(0.5);
  subset.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(10.5);
  detail.restore();
  expect(scene.children).toEqual([batch]);
  expect(batch.visible).toBe(true);
  expect(batch.count).toBe(128);
  batch.setColorAt(64, new THREE.Color(0, 1, 0));
  batch.instanceColor.needsUpdate = true;
  detail.apply(camera, 1000);
  expect(subset.instanceColor.getY(0)).toBe(1);
  detail.restore();
  camera.position.x = -80;
  camera.updateMatrixWorld();
  detail.apply(camera, 1000);
  subset.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(-80);
  detail.restore();
  batch.instanceMatrix.needsUpdate = true;
  detail.apply(camera, 1000);
  expect(scene.children).toEqual([batch]);
  expect(batch.visible).toBe(true);
});

test.each(templateKeys)("%s produces eligible static parts after batching without a per-map rule", async template => {
  const room = createInitialRoom(template, { blueprint: blueprint(template) });
  const model = createRoomShell(room);
  batchRoomDetails(model);
  model.position.z = -100;
  await prepare(model);
  const originals = new Map();
  model.traverse(mesh => { if (mesh.isMesh) originals.set(mesh, mesh.geometry); });
  detail.apply(camera, 1000);
  expect([...originals].some(([mesh, geometry]) => mesh.geometry !== geometry)).toBe(true);
  detail.restore();
  expect([...originals].every(([mesh, geometry]) => mesh.geometry === geometry)).toBe(true);
});

test("opaque Lambert scenery follows the same pixel budget and restores its full geometry", async () => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshLambertMaterial());
  const original = mesh.geometry;
  mesh.position.z = -30;
  await prepare(mesh);
  detail.apply(camera, 1000);
  expect(mesh.geometry.index.count).toBeLessThan(original.index.count);
  detail.restore();
  expect(mesh.geometry).toBe(original);
  camera.position.z = -28;
  camera.updateMatrixWorld();
  detail.apply(camera, 1000);
  expect(mesh.geometry).toBe(original);
});

test("an instanced row drops only fully blocked chairs in floor space and follows moves and wall changes", async () => {
  const floor = new THREE.Group();
  floor.position.x = 10;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 5, 0.2), new THREE.MeshStandardMaterial());
  wall.userData.roomSurface = "wall";
  wall.position.z = -4;
  floor.add(wall);
  scene.add(floor);
  const chairs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 20, 12), new THREE.MeshStandardMaterial(), 10);
  chairs.position.x = 10;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < chairs.count; i++) {
    chairs.setMatrixAt(i, matrix.makeTranslation(i < 5 ? 0 : 4, 0, -8));
    chairs.setColorAt(i, new THREE.Color(i / 10, 0, 0));
  }
  camera.position.x = 10;
  camera.updateMatrixWorld();
  await prepare(chairs);
  const occlusion = createWallOcclusion(floor);
  function draw() {
    occlusion.update(camera);
    detail.apply(camera, 1000, occlusion);
    const shown = scene.children.filter(m => m.isInstancedMesh && m.visible);
    const result = shown.map(m => [m.count, m.instanceColor.getX(0)]);
    detail.restore();
    expect(chairs.count).toBe(10);
    expect(chairs.visible).toBe(true);
    return result;
  }
  expect(draw()).toEqual([[5, 0.5]]);
  wall.visible = false;
  expect(draw()).toEqual([[10, 0]]);
  wall.visible = true;
  chairs.position.z = 5;
  scene.updateMatrixWorld();
  expect(draw()).toEqual([[5, 0]]);
  chairs.position.z = 0;
  scene.updateMatrixWorld();
  expect(draw()).toEqual([[5, 0.5]]);
});

test("repeated scenery omits only the tiny distant blocks and restores the source batch after zoom", async () => {
  const floor = new THREE.Group();
  const batch = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 20, 12), new THREE.MeshStandardMaterial(), 12);
  for (let i = 0; i < batch.count; i++) {
    batch.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * .2, 0, i < 7 ? -40 : -10));
  }
  await prepare(batch);
  const occlusion = createWallOcclusion(floor, batch);
  function draw(size) {
    const target = { width: size, height: size, samples: 0, viewport: new THREE.Vector4(0, 0, size, size) };
    occlusion.update(camera);
    occlusion.hideParts(camera, target);
    detail.apply(camera, size, occlusion);
    const shown = scene.children.filter(m => m.isInstancedMesh && m.visible).map(m => m.count);
    detail.restore();
    occlusion.restore();
    expect(batch.visible).toBe(true);
    expect(batch.count).toBe(12);
    return shown;
  }
  expect(draw(1000)).toEqual([5]);
  expect(draw(3400)).toEqual([12]);
  expect(draw(1000)).toEqual([5]);
});

test("unrelated scenery shares the far cut and switches back on zoom, material change or removal", async () => {
  const model = furniture();
  const original = new THREE.SphereGeometry(1, 32, 24);
  model.geometry = original;
  model.position.z = -21;
  const twin = model.clone();
  const simplifySloppy = jest.fn((indices, _positions, _stride, _lock, target) => [indices.slice(0, target), .04]);
  simplifyWithAttributes.mockImplementationOnce(indices => [indices.slice(0, 1800), .01]);
  loadSimplifier.mockResolvedValueOnce({ simplifyWithAttributes, simplifySloppy });
  await prepare(model);
  await prepare(twin);
  function draw(height) {
    detail.apply(camera, height);
    const shown = model.geometry;
    expect(twin.geometry).toBe(shown);
    detail.restore();
    expect(model.geometry).toBe(original);
    return shown;
  }
  const tiny = draw(1000);
  expect(tiny.index.count).toBe(4 * 3);
  const far = draw(2800);
  expect(far.index.count).toBe(40 * 3);
  expect(far.attributes.position).toBe(original.attributes.position);
  expect(draw(3400)).toBe(far);
  expect(draw(3600).index.count).toBe(1800);
  expect(draw(5600)).toBe(original);
  camera.position.z = -18;
  camera.updateMatrixWorld();
  expect(draw(1000)).toBe(original);
  camera.position.z = 0;
  camera.updateMatrixWorld();
  expect(draw(2800)).toBe(far);
  model.material.map = new THREE.Texture();
  expect(draw(1000).index.count).toBe(1800);
  expect(simplifySloppy).toHaveBeenCalledTimes(2);
  const disposed = jest.fn();
  far.addEventListener("dispose", disposed);
  scene.remove(model);
  expect(disposed).not.toHaveBeenCalled();
  scene.remove(twin);
  expect(disposed).toHaveBeenCalledTimes(1);
});

test("a high measured error postpones clustering even for a small projected object", async () => {
  const model = furniture();
  const original = model.geometry;
  simplifyWithAttributes.mockImplementationOnce(indices => [indices, 0]);
  const simplifySloppy = jest.fn(indices => [indices.slice(0, 120), .15]);
  loadSimplifier.mockResolvedValueOnce({ simplifyWithAttributes, simplifySloppy });
  await prepare(model);
  detail.apply(camera, 1800);
  expect(model.geometry).toBe(original);
  detail.restore();
  detail.apply(camera, 400);
  expect(model.geometry.index.count).toBe(120);
});

test("fixed greeters retain their seams and skip stale poses while live instances are left alone", async () => {
  const group = new THREE.Group();
  group.name = "yard-greeters";
  const shape = new THREE.SphereGeometry(1, 32, 24);
  const guest = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial(), 1);
  guest.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  guest.position.z = -40;
  guest.userData.avatarMaterial = "sweater";
  const live = guest.clone();
  group.add(guest);
  const simplifySloppy = jest.fn();
  loadSimplifier.mockResolvedValueOnce({ simplifyWithAttributes, simplifySloppy });
  simplifyWithAttributes.mockImplementationOnce(indices => [indices.slice(0, 1800), .01]);
  await prepare(group);
  await prepare(live);
  detail.apply(camera, 1000);
  expect(guest.geometry.index.count).toBe(144);
  expect(live.geometry).toBe(shape);
  expect(simplifySloppy).not.toHaveBeenCalled();
  detail.restore();
  guest.instanceMatrix.needsUpdate = true;
  detail.apply(camera, 1000);
  expect(guest.geometry).toBe(shape);
});

test("plain non-indexed assets use temporary indices only for the far draw", async () => {
  const mesh = furniture();
  const original = mesh.geometry.toNonIndexed();
  mesh.geometry = original;
  const painted = new THREE.InstancedMesh(original, new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), 16);
  painted.position.z = -30;
  const simplifySloppy = jest.fn(indices => [indices.slice(0, 150), .03]);
  loadSimplifier.mockResolvedValueOnce({ simplifyWithAttributes, simplifySloppy });
  await prepare(painted);
  await prepare(mesh);
  detail.apply(camera, 1000);
  expect(mesh.geometry.index.count).toBe(150);
  expect(mesh.geometry.attributes.position).toBe(original.attributes.position);
  expect(painted.geometry).toBe(original);
  expect(simplifyWithAttributes).not.toHaveBeenCalled();
  detail.restore();
  expect(mesh.geometry).toBe(original);
  expect(original.index).toBeNull();
  camera.position.z = -26;
  camera.updateMatrixWorld();
  detail.apply(camera, 1000);
  expect(mesh.geometry).toBe(original);
});
