import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as optimizer from "../loadSimplifier";
import { addChristmasForest } from "./christmasForest";
import { disposeObject } from "../roomModels";

jest.mock("three/addons/loaders/GLTFLoader.js", () => ({ GLTFLoader: jest.fn() }));

test("keeps every part of edge trees and restores their original transforms and colors on return", async () => {
  const scene = new THREE.Scene();
  const shell = new THREE.Group();
  const yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  shell.position.x = 10;
  const model = new THREE.Group();
  for (const y of [1, 3]) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
    part.position.y = y;
    model.add(part);
  }
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing variant"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, [[-10, -8, 4, 0], [-7.6, -8, 4, 0], [9, -8, 4, 0]], jest.fn());
  scene.updateMatrixWorld();
  const camera = new THREE.OrthographicCamera(-2, 2, 5, -1, 0.1, 30);
  const view = (x) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    yard.userData.updateForest(camera);
    return yard.children.map(mesh => ({
      count: mesh.count, matrices: mesh.instanceMatrix.array.slice(0, mesh.count * 16),
      colors: mesh.instanceColor.array.slice(0, mesh.count * 3)
    }));
  };
  try {
    const first = view(0);
    expect(first.map(part => part.count)).toEqual([2, 2]);
    expect(first.map(part => part.matrices[13])).toEqual([1, 3]);
    const version = yard.children[0].instanceMatrix.version;
    expect(view(0.1)).toEqual(first);
    expect(yard.children[0].instanceMatrix.version).toBe(version);
    expect(view(19).map(part => part.count)).toEqual([1, 1]);
    expect(view(30).map(part => part.count)).toEqual([0, 0]);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const [hit] = ray.intersectObjects(yard.children);
    expect(hit.object).toBe(yard.children[0]);
    expect(hit.distance).toBeGreaterThan(6);
    expect(hit.distance).toBeLessThan(8);
    expect(view(0)).toEqual(first);
  } finally {
    disposeObject(yard);
  }
});

test("switches only small pines to a lighter index buffer and retains full collision geometry", async () => {
  const scene = new THREE.Scene();
  const shell = new THREE.Group();
  const yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const original = new THREE.SphereGeometry(1, 40, 30);
  const model = new THREE.Group();
  model.add(new THREE.Mesh(original, new THREE.MeshStandardMaterial()));
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing variant"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, [[0, -10, 2, 0], [0, -40, 2, 0]]);
  scene.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  camera.position.y = 1;
  camera.updateMatrixWorld();
  const counts = (height) => {
    yard.userData.updateForest(camera, height);
    return yard.children.map(mesh => mesh.count);
  };
  try {
    expect(counts(2200)).toEqual([0, 1, 0, 1]);
    const [near, middle, far, tiny] = yard.children;
    expect(tiny.geometry.index.count).toBeLessThan(far.geometry.index.count);
    expect(tiny.geometry.attributes.position).toBe(original.attributes.position);
    expect(near.geometry).toBe(original);
    expect(far.geometry.attributes.position).toBe(original.attributes.position);
    expect(far.geometry.attributes.normal).toBe(original.attributes.normal);
    expect(far.geometry.index.count).toBeLessThan(original.index.count);
    expect(middle.geometry.index.count).toBeLessThan(original.index.count);
    expect(middle.geometry.index.count).toBeGreaterThan(far.geometry.index.count);
    const first = middle.instanceMatrix.array.slice(0, 16);
    expect(counts(2100)).toEqual([0, 1, 0, 1]);
    expect(counts(1900)).toEqual([0, 0, 1, 1]);
    expect(counts(2100)).toEqual([0, 0, 1, 1]);
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObjects(yard.children);
    expect(hits[0].distance).toBeCloseTo(9);
    expect(hits.every(hit => hit.object === near)).toBe(true);
    expect(counts(2200)).toEqual([0, 1, 0, 1]);
    expect(middle.instanceMatrix.array.slice(0, 16)).toEqual(first);
    expect(counts(7200)).toEqual([1, 0, 1, 0]);
    expect(counts(9200)).toEqual([1, 1, 0, 0]);
  } finally {
    disposeObject(yard);
  }
});

test("shares identical pine transforms and restores hidden pines when leaving the walkthrough", async () => {
  const scene = new THREE.Scene();
  const shell = new THREE.Group();
  const yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const model = new THREE.Group();
  for (const name of ["Snow", "Green"]) {
    model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial({ name })));
  }
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, [[0, -8, 2, 0], [2, -8, 2, 0]]);
  scene.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera(80, 1, 0.1, 100);
  camera.position.y = 1;
  camera.updateMatrixWorld();
  const [snow, leaves] = yard.children;
  try {
    yard.userData.updateForest(camera, 800);
    expect(snow.instanceMatrix).toBe(leaves.instanceMatrix);
    expect(snow.instanceColor).toBe(leaves.instanceColor);
    const initial = snow.instanceMatrix.array.slice();
    yard.userData.updateForest(camera, 800, { hidden: tree => tree.center.x === 0 });
    expect([snow.count, leaves.count]).toEqual([1, 1]);
    expect(snow.instanceMatrix.array[12]).toBe(2);
    yard.userData.updateForest(camera, 800);
    expect([snow.count, leaves.count]).toEqual([2, 2]);
    expect(snow.instanceMatrix.array).toEqual(initial);
  } finally {
    disposeObject(yard);
  }
});

test("rotating a pine trims empty box corners without losing any part of the model", async () => {
  const scene = new THREE.Scene();
  const shell = new THREE.Group();
  const yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const model = new THREE.Group();
  const part = new THREE.Mesh(new THREE.ConeGeometry(1, 2, 16), new THREE.MeshStandardMaterial());
  part.position.set(0.1, 1, 0);
  model.add(part);
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, [[0, -8, 2, 0]]);
  scene.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 30);
  const hidden = jest.fn(() => false);
  try {
    yard.userData.updateForest(camera, 800, { hidden });
    const { bounds, matrix } = hidden.mock.calls[0][0];
    const loose = new THREE.Box3().setFromObject(model, true).applyMatrix4(matrix);
    expect(bounds.getSize(new THREE.Vector3()).x).toBeLessThan(loose.getSize(new THREE.Vector3()).x);
    const position = part.geometry.attributes.position;
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).applyMatrix4(matrix);
      expect(bounds.containsPoint(point)).toBe(true);
    }
  } finally {
    disposeObject(yard);
  }
});

test("only tiny distant pines take the third level and zoom restores the previous levels", async () => {
  const scene = new THREE.Scene(), shell = new THREE.Group(), yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const original = new THREE.SphereGeometry(1, 32, 24);
  const model = new THREE.Group();
  model.add(new THREE.Mesh(original, new THREE.MeshStandardMaterial()));
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  const simplify = jest.fn(indices => [indices.slice(0, indices.length / 2)]);
  const simplifySloppy = jest.fn((indices, _positions, _stride, _locked, target) => [indices.slice(0, target), .03]);
  const loader = jest.spyOn(optimizer, "loadSimplifier").mockResolvedValue({ simplify, simplifySloppy });
  try {
    await addChristmasForest(yard, [[0, -10, 2, 0]]);
    scene.updateMatrixWorld();
    const camera = new THREE.PerspectiveCamera(90, 1, .1, 100);
    camera.position.y = 1;
    camera.updateMatrixWorld();
    function counts(height) {
      yard.userData.updateForest(camera, height);
      return yard.children.map(mesh => mesh.count);
    }
    expect(counts(2400)).toEqual([1, 0, 0]);
    expect(counts(1600)).toEqual([0, 1, 0]);
    expect(counts(1100)).toEqual([0, 0, 1]);
    expect(counts(1400)).toEqual([0, 0, 1]);
    expect(counts(1600)).toEqual([0, 1, 0]);
    expect(counts(2400)).toEqual([1, 0, 0]);
    expect(yard.children[2].geometry.attributes.position).toBe(original.attributes.position);
    expect(simplify).toHaveBeenCalledTimes(2);
    expect(simplifySloppy).toHaveBeenCalledTimes(1);
    expect(yard.children[2].geometry.index.count).toBe(12 * 3);
  } finally {
    loader.mockRestore();
    disposeObject(yard);
  }
});

test("a blocked patch skips individual tests until a wall opens, retaining edge trees and collisions", async () => {
  const scene = new THREE.Scene(), floor = new THREE.Group(), yard = new THREE.Group();
  scene.add(floor);
  floor.add(yard);
  const model = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial());
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, Array.from({ length: 10 }, (_, i) => [i, -8, 2, 0]));
  scene.updateMatrixWorld();
  const camera = new THREE.OrthographicCamera(-2, 3.1, 2, -2, 0.1, 40);
  camera.position.y = 1;
  camera.updateMatrixWorld();
  const occlusion = { revision: {}, hidden: jest.fn(() => true) };
  const [batch] = yard.children;
  try {
    yard.userData.updateForest(camera, 800, occlusion);
    expect(occlusion.hidden).toHaveBeenCalledTimes(1);
    expect(batch.count).toBe(0);
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(batch).length).toBeGreaterThan(0);
    occlusion.revision = {};
    occlusion.hidden.mockReturnValue(false);
    yard.userData.updateForest(camera, 800, occlusion);
    expect(batch.count).toBe(4);
    expect(batch.instanceMatrix.array[3 * 16 + 12]).toBe(3);
  } finally {
    disposeObject(yard);
  }
});

test("only skips small distant trees in play, keeps their collisions and restores on approach or zoom", async () => {
  const scene = new THREE.Scene();
  const shell = new THREE.Group();
  const yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()));
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  await addChristmasForest(yard, [[0, -120, 6, 0], [15, -120, 24, 0]]);
  scene.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 480);
  const occlusion = { hidden: () => false };
  const [batch] = yard.children;
  function draw(z, zoom, playing = true) {
    camera.position.set(0, 1, z);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    yard.userData.updateForest(camera, 1000, playing ? occlusion : undefined);
    return batch.count;
  }
  try {
    expect(draw(0, 1, false)).toBe(2);
    expect(draw(0, 1)).toBe(1);
    expect(batch.instanceMatrix.array[12]).toBe(15);
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(batch).length).toBeGreaterThan(0);
    expect(draw(0, 3)).toBe(2);
    expect(draw(0, 1)).toBe(1);
    expect(draw(-36, 1)).toBe(2);
    expect(draw(0, 1)).toBe(1);
    expect(draw(0, 1, false)).toBe(2);
  } finally {
    disposeObject(yard);
  }
});

test("a plain triangle list can skip the middle level and still recover on approach", async () => {
  const scene = new THREE.Scene(), shell = new THREE.Group(), yard = new THREE.Group();
  scene.add(shell);
  shell.add(yard);
  const original = new THREE.SphereGeometry(1, 16, 12).toNonIndexed();
  const model = new THREE.Mesh(original, new THREE.MeshStandardMaterial());
  const loadAsync = jest.fn().mockResolvedValueOnce({ scene: model }).mockRejectedValueOnce(new Error("missing variant"));
  GLTFLoader.mockImplementation(() => ({ loadAsync }));
  const camera = new THREE.PerspectiveCamera(90, 1, .1, 100);
  camera.position.y = 1;
  try {
    await addChristmasForest(yard, [[0, -40, 2, 0]]);
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    yard.userData.updateForest(camera, 600);
    expect(yard.children.map(mesh => mesh.count)).toEqual([0, 1]);
    camera.position.z = -35;
    camera.updateMatrixWorld();
    yard.userData.updateForest(camera, 600);
    expect(yard.children.map(mesh => mesh.count)).toEqual([1, 0]);
    expect(original.index).toBeNull();
  } finally {
    disposeObject(yard);
  }
});
