import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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
    expect(counts(1200)).toEqual([1, 1]);
    const [near, far] = yard.children;
    expect(near.geometry).toBe(original);
    expect(far.geometry.attributes.position).toBe(original.attributes.position);
    expect(far.geometry.attributes.normal).toBe(original.attributes.normal);
    expect(far.geometry.index.count).toBeLessThan(original.index.count);
    const first = near.instanceMatrix.array.slice(0, 16);
    expect(counts(1040)).toEqual([1, 1]);
    expect(counts(900)).toEqual([0, 2]);
    expect(counts(1040)).toEqual([0, 2]);
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 0, -1));
    const hits = ray.intersectObjects(yard.children);
    expect(hits[0].distance).toBeCloseTo(9);
    expect(hits.every(hit => hit.object === near)).toBe(true);
    expect(counts(1200)).toEqual([1, 1]);
    expect(near.instanceMatrix.array.slice(0, 16)).toEqual(first);
    expect(counts(4600)).toEqual([2, 0]);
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
