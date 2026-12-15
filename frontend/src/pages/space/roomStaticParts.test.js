import * as THREE from "three";
import { createRoomBox } from "./roomBoxGeometry";
import { pickRoomItem } from "./roomPicking";
import { batchRoomDetails } from "./roomStaticParts";

test.each([THREE.BoxGeometry, THREE.CylinderGeometry])("batches matching %p parts without changing edited vertices", (Geometry) => {
  const parent = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial();
  const add = geometry => {
    const part = new THREE.Mesh(geometry, paint);
    parent.add(part);
    return part;
  };
  add(new Geometry()).position.x = 1;
  add(new Geometry()).position.x = 2;
  const adjusted = add(new Geometry().translate(0, 0.1, 0));
  batchRoomDetails(parent);
  expect(parent.children).toHaveLength(2);
  expect(adjusted.parent).toBe(parent);
  expect(parent.children.find(part => part.isInstancedMesh)?.count).toBe(2);
});

test("draws fixed siblings together without combining interactions, baked lighting or different parents", () => {
  const group = new THREE.Group();
  group.userData.itemId = "seat";
  const material = new THREE.MeshStandardMaterial();
  const add = (x, parent = group) => {
    const mesh = new THREE.Mesh(createRoomBox(1, 1, 1, 2, 0.05), material);
    mesh.position.x = x;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const nested = new THREE.Group();
  group.add(nested);
  const left = add(-2);
  const right = add(2);
  right.rotation.y = 0.3;
  const named = add(4);
  named.name = "plant-petal";
  add(5).userData.roomBulb = true;
  const baked = add(6);
  baked.geometry.setAttribute("uv1", baked.geometry.attributes.uv.clone());
  add(7).visible = false;
  add(8).material = new THREE.MeshStandardMaterial({ transparent: true });
  add(9, nested);
  group.updateMatrixWorld(true);
  batchRoomDetails(group);
  expect(group.children).toHaveLength(7);
  expect(nested.children).toHaveLength(1);
  expect(group.getObjectByName("plant-petal")).toBe(named);
  expect(baked.parent).toBe(group);
  const batch = group.children.find(part => part.isInstancedMesh);
  expect(batch).toMatchObject({ count: 2, castShadow: true, receiveShadow: true });
  const matrix = new THREE.Matrix4();
  [left, right].forEach((part, index) => {
    batch.getMatrixAt(index, matrix);
    expect(matrix.elements).toEqual(part.matrix.elements.map(Math.fround));
  });
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(-2, 0, 2), new THREE.Vector3(0, 0, -1));
  expect(pickRoomItem(ray.intersectObject(group), true)).toBe("seat");
});
