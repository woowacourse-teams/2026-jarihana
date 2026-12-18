import * as THREE from "three";
import { createWallOcclusion } from "../wallOcclusion";
import { canopySections, createForestOcclusion } from "./pineOcclusion";

function tree(x, z, height = 3) {
  return { bounds: new THREE.Box3(new THREE.Vector3(x - .4, 0, z - .4), new THREE.Vector3(x + .4, height, z + .4)) };
}

function forest(geometry) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
  group.add(mesh);
  const camera = new THREE.PerspectiveCamera();
  camera.position.y = 1.5;
  camera.updateMatrixWorld();
  const walls = createWallOcclusion(group);
  walls.update(camera);
  return { group, camera, mesh, walls };
}

test("only the closed core of a nearby crown may hide another tree", () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    2, 0, 0, 0, 0, -2, -2, 0, 0, 0, 0, 2, 0, 8, 0, 0, 0, 0
  ], 3));
  geometry.setIndex([0, 1, 4, 1, 0, 5, 1, 2, 4, 2, 1, 5, 2, 3, 4, 3, 2, 5, 3, 0, 4, 0, 3, 5]);
  const { group, camera, mesh, walls } = forest(geometry);
  const part = { geometry, material: mesh.material, local: mesh.matrix };
  const sections = canopySections(part);
  expect(sections.length).toBeGreaterThan(0);
  const near = { center: new THREE.Vector3(0, 4, -5), matrix: new THREE.Matrix4().makeTranslation(0, 0, -5),
    bounds: new THREE.Box3(new THREE.Vector3(-2, 0, -7), new THREE.Vector3(2, 8, -3)) };
  const patches = [{ trees: [near], bounds: near.bounds }];
  const update = createForestOcclusion(group, [{ mesh, geometry, matrix: mesh.matrix.clone(), sections, patches }]);
  const far = tree(0, -20);
  const view = update(camera, walls);
  expect(view.hidden(far)).toBe(true);
  expect(view.hidden(near)).toBe(false);
  expect(view.hidden(tree(5, -20))).toBe(false);
  expect(view.hidden(tree(0, -20, 15))).toBe(false);
  expect(walls.hidden(far)).toBe(false);
  mesh.material.transparent = true;
  expect(update(camera, walls).hidden(far)).toBe(false);
  expect(canopySections(part)).toEqual([]);
  mesh.material.transparent = false;
  geometry.setIndex(Array.from(geometry.index.array).slice(6));
  expect(canopySections(part)).toEqual([]);
});

test("a mound only hides complete trees below its silhouette and uses the current solid geometry", () => {
  const geometry = new THREE.BufferGeometry();
  const { group, camera, mesh, walls } = forest(geometry);
  const hill = { x: 0, z: -10, height: 6, radiusX: 6, radiusZ: 6 };
  mesh.position.z = hill.z;
  mesh.updateMatrixWorld();
  const update = createForestOcclusion(group, [{ mesh, geometry, hill, matrix: mesh.matrix.clone(), rings: 32 }]);
  const far = tree(0, -20);
  expect(update(camera, walls).hidden(far)).toBe(true);
  expect(update(camera, walls).hidden(tree(0, -20, 12))).toBe(false);
  expect(update(camera, walls).hidden(tree(12, -20))).toBe(false);
  expect(update(camera, walls).hidden(tree(0, -3))).toBe(false);
  mesh.geometry = new THREE.BufferGeometry();
  expect(update(camera, walls).hidden(far)).toBe(false);
  mesh.geometry = geometry;
  expect(update(camera, walls).hidden(far)).toBe(true);
  camera.position.z = -6;
  camera.updateMatrixWorld();
  walls.update(camera);
  expect(update(camera, walls).hidden(far)).toBe(false);
});
