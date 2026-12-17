import * as THREE from "three";
import { createProjectorSurface } from "./projectorSurface";
import { createVisitBatches } from "./roomVisitBatches";
import { pickRoomItem } from "./roomPicking";

function setup() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 1, 0.1, 50);
  camera.position.z = 6;
  camera.updateMatrixWorld();
  const shell = new THREE.Group(), furniture = new THREE.Group();
  furniture.userData.itemId = "chair";
  scene.add(shell, furniture);
  const box = new THREE.BoxGeometry();
  const left = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  const right = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x00ff00 }));
  shell.add(left);
  shell.position.x = -2;
  furniture.add(right);
  function build() {
    scene.updateMatrixWorld(true);
    return createVisitBatches(scene, shell, furniture);
  }
  return { scene, camera, shell, furniture, left, right, box, build };
}

test("shares one draw across parents, baking coordinates and linear colors without replacing pick targets", () => {
  const { scene, camera, shell, furniture, left, right, box, build } = setup();
  const batches = build();
  batches.show(camera);
  const [batch] = scene.children.at(-1).children;
  expect(batch.geometry.groups).toEqual([{ start: 0, count: 72, materialIndex: 0 }]);
  expect(batch.geometry.attributes.position.getX(0)).toBe(box.attributes.position.getX(0) - 2);
  const colors = batch.geometry.attributes.color;
  expect(colors.getX(0)).toBe(1);
  expect(colors.getY(box.attributes.position.count)).toBe(1);
  expect(box.hasAttribute("color")).toBe(false);
  expect(left.visible || right.visible).toBe(false);
  batches.restore();
  batches.restore();
  expect(scene.children).toEqual([shell, furniture]);
  expect(left.visible && right.visible).toBe(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(), camera);
  expect(pickRoomItem(ray.intersectObject(furniture, true), true)).toBe("chair");
  const release = jest.spyOn(batch.geometry, "dispose"), keep = jest.spyOn(box, "dispose");
  batches.dispose();
  expect(release).toHaveBeenCalledTimes(1);
  expect(keep).not.toHaveBeenCalled();
});

test("preserves painted surface colors and draws an opening door at its current angle", () => {
  const { scene, camera, shell, furniture, left, right, box, build } = setup();
  const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
  const keep = jest.spyOn(paint, "dispose");
  left.material = right.material = paint;
  box.deleteAttribute("uv");
  const colors = new Float32Array(box.attributes.position.count * 3).fill(0.25);
  box.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const batches = build();
  batches.show(camera);
  const batch = scene.children.at(-1).children[0];
  expect(batch.geometry.attributes.color.getX(0)).toBe(0.25);
  expect(batch.material[0]).toBe(paint);
  batches.restore();
  furniture.rotation.y = Math.PI / 4;
  scene.updateMatrixWorld();
  batches.show(camera);
  expect(right.visible).toBe(true);
  expect(batch.geometry.groups).toEqual([{ start: 0, count: 36, materialIndex: 0 }]);
  expect(shell.children[0]).toBe(left);
  batches.dispose();
  expect(keep).not.toHaveBeenCalled();
});

test("honors still-frame layer masks and keeps shared baked textures attached to their original UVs", () => {
  const { scene, camera, left, right, box, build } = setup();
  const atlas = new THREE.Texture();
  const release = jest.spyOn(atlas, "dispose");
  left.material.aoMap = atlas;
  right.material = left.material;
  box.setAttribute("uv1", box.attributes.uv.clone());
  const batches = build();
  left.layers.disableAll();
  batches.show(camera);
  const batch = scene.children.at(-1).children[0];
  expect(batch.material[0].aoMap).toBe(atlas);
  expect(batch.geometry.attributes.uv1.count).toBe(2 * box.attributes.uv1.count);
  expect(batch.geometry.groups).toEqual([{ start: 36, count: 36, materialIndex: 0 }]);
  batches.restore();
  left.layers.enable(0);
  right.removeFromParent();
  batches.show(camera);
  expect(batch.geometry.groups).toEqual([{ start: 0, count: 36, materialIndex: 0 }]);
  batches.dispose();
  expect(release).not.toHaveBeenCalled();
});

test("retains occlusion, camera culling and parent visibility, falling back for changed originals", () => {
  const { scene, camera, shell, right, left, build } = setup();
  const batches = build();
  function draw(count) {
    batches.show(camera);
    const batch = scene.children.at(-1).children[0];
    expect(batch.visible).toBe(count > 0);
    expect(batch.geometry.groups.reduce((sum, range) => sum + range.count, 0)).toBe(count * 36);
    batches.restore();
    return batch.geometry.index.version;
  }
  const initial = draw(2);
  expect(draw(2)).toBe(initial);
  left.visible = false;
  expect(draw(1)).toBe(initial);
  expect(left.visible).toBe(false);
  left.visible = true;
  shell.visible = false;
  draw(1);
  shell.visible = true;
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  draw(0);
  camera.rotation.y = 0;
  camera.updateMatrixWorld();
  right.position.y = 1;
  scene.updateMatrixWorld();
  draw(1);
  left.material.color.set(0x123456);
  draw(0);
  expect(left.visible && right.visible).toBe(true);
});

test("leaves incompatible vertex layouts and partial draw ranges on their original meshes", () => {
  const { camera, left, right, box, build } = setup();
  right.geometry = box.clone();
  right.geometry.attributes.uv.normalized = true;
  const partial = left.clone();
  partial.geometry = box.clone();
  partial.geometry.setDrawRange(0, 6);
  left.parent.add(partial);
  const batches = build();
  batches.show(camera);
  expect(left.visible && right.visible && partial.visible).toBe(true);
  batches.dispose();
});

test("includes small static instance groups and leaves lights, transparent and animated parts independent", () => {
  const { scene, camera, shell, box, left, build } = setup();
  const seats = new THREE.InstancedMesh(box, left.material, 2);
  seats.setMatrixAt(1, new THREE.Matrix4().makeTranslation(1, 0, 0));
  const light = left.clone(), animated = left.clone(), glass = left.clone();
  light.userData.roomBulb = true;
  animated.onBeforeRender = () => {};
  glass.material = new THREE.MeshStandardMaterial({ transparent: true });
  shell.add(seats, light, animated, glass);
  const batches = build();
  batches.show(camera);
  const batch = scene.children.at(-1).children[0];
  expect(batch.geometry.groups).toEqual([{ start: 0, count: 144, materialIndex: 0 }]);
  expect(seats.visible).toBe(false);
  expect(light.visible && animated.visible && glass.visible).toBe(true);
  batches.restore();
  seats.instanceMatrix.needsUpdate = true;
  batches.show(camera);
  expect(batch.geometry.groups).toEqual([
    { start: 0, count: 36, materialIndex: 0 }, { start: 108, count: 36, materialIndex: 0 }
  ]);
  expect(seats.visible).toBe(true);
  batches.dispose();
  expect(left.visible).toBe(true);
});

test("keeps a projected video visible when sharing starts after scenery was batched", () => {
  const { scene, camera, shell, left: screen, right: scenery, build } = setup();
  screen.name = "presentation-screen";
  const batches = build();
  batches.show(camera);
  expect(screen.visible).toBe(false);
  batches.restore();

  const surface = createProjectorSurface(jest.fn());
  const video = document.createElement("video");
  surface.set(shell, video);
  scene.updateMatrixWorld(true);
  batches.show(camera);
  expect(screen.visible).toBe(true);
  expect(screen.children[0].children[0].material.map.image).toBe(video);
  expect(scenery.visible).toBe(false);

  batches.restore();
  surface.detach();
  batches.show(camera);
  expect(screen.visible).toBe(false);
  batches.dispose();
});
