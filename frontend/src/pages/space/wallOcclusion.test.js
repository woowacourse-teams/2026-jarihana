import * as THREE from "three";
import { buildThemeWall } from "./themeArchitecture";
import { createWallOcclusion } from "./wallOcclusion";

function sceneWithWall(options = {}) {
  const floor = new THREE.Group();
  floor.position.x = 10;
  const wall = new THREE.InstancedMesh(
    new THREE.BoxGeometry(8, 4, 0.2), new THREE.MeshStandardMaterial(options), 1);
  wall.userData.wallBoxes = true;
  wall.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 2, -4));
  const stage = new THREE.Group();
  stage.name = "startrack-v18";
  const step = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  step.position.set(0, 1, -8);
  stage.add(step);
  floor.add(wall, stage);
  floor.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera();
  const occlusion = createWallOcclusion(floor);
  function view(x, z, angle = 0) {
    camera.position.set(x + floor.position.x, 1.45, z);
    camera.rotation.y = angle;
    camera.updateMatrixWorld();
    occlusion.update(camera);
  }
  view(0, 0);
  return { occlusion, view, step, wall };
}

function tree(x, z, height = 3) {
  const bounds = new THREE.Box3(new THREE.Vector3(x - 1, 0, z - 1), new THREE.Vector3(x + 1, height, z + 1));
  return { bounds };
}

test("masks props outside the room hierarchy only while their original bounds are behind a wall", () => {
  const { wall } = sceneWithWall();
  const props = new THREE.Group();
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5));
  lid.position.set(10, 1, -8);
  props.add(lid);
  props.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(10, 1.45, 0);
  camera.updateMatrixWorld();
  const occlusion = createWallOcclusion(wall.parent, new THREE.Group(), props);
  occlusion.update(camera);
  occlusion.hideParts();
  expect(lid.visible).toBe(false);
  occlusion.restore();
  expect(lid.visible).toBe(true);
  lid.rotation.x = -1.2;
  props.updateMatrixWorld();
  occlusion.hideParts();
  expect(lid.visible).toBe(true);
});

test("only hides complete bounds behind the wall, retaining tops, edges and near-clipped views", () => {
  const { occlusion, view } = sceneWithWall();
  const pine = tree(0, -8);
  expect(occlusion.hidden(pine)).toBe(true);
  expect(occlusion.hidden(tree(0, -8, 7))).toBe(false);
  expect(occlusion.hidden(tree(6, -8))).toBe(false);
  expect(occlusion.hidden(tree(0, -4))).toBe(false);
  expect(occlusion.hidden(tree(0, 8))).toBe(false);
  view(0, 0, Math.PI / 3);
  expect(occlusion.hidden(pine)).toBe(true);
  view(10, 0);
  expect(occlusion.hidden(pine)).toBe(false);
  view(0, -3.8);
  expect(occlusion.hidden(pine)).toBe(false);
  view(0, -12, Math.PI);
  expect(occlusion.hidden(tree(0, 2))).toBe(true);
});

test.each([{ transparent: true }, { depthWrite: false }, { alphaTest: 0.4 }, { wireframe: true }, { alphaHash: true }])(
  "never occludes trees or the stage with incomplete coverage %p", options => {
    const { occlusion, step } = sceneWithWall(options);
    expect(occlusion.hidden(tree(0, -8))).toBe(false);
    occlusion.hideParts();
    expect(step.visible).toBe(true);
  });

test("restores stage visibility after drawing without unhiding parts hidden independently", () => {
  const { occlusion, view, step } = sceneWithWall();
  occlusion.hideParts();
  expect(step.visible).toBe(false);
  occlusion.restore();
  expect(step.visible).toBe(true);
  view(11, 0);
  occlusion.hideParts();
  expect(step.visible).toBe(true);
  occlusion.restore();
  view(0, 0);
  step.visible = false;
  occlusion.hideParts();
  occlusion.restore();
  expect(step.visible).toBe(false);
});

test("a rotated theme wall hides furniture behind the pier but preserves the window and its edges", () => {
  const floor = new THREE.Group();
  const furniture = new THREE.Group();
  floor.position.x = 10;
  buildThemeWall(floor, { x: -4, z: 0, width: 0.2, depth: 12 }, {
    building: { minX: -4, maxX: 4, minZ: -6, maxZ: 6, height: 4 },
    openings: { left: [{ x: 0, width: 2, sill: 0.5, top: 3 }] }
  }, "study", "#ffffff");
  const [throughWindow, edge, pier] = [0, 2, 5].map(z => {
    const item = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    item.position.set(2, 1, z);
    furniture.add(item);
    return item;
  });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(10, 1.45, 0);
  camera.updateMatrixWorld();
  floor.updateMatrixWorld();
  furniture.updateMatrixWorld();
  const occlusion = createWallOcclusion(floor, furniture);
  function draw() {
    occlusion.update(camera);
    occlusion.hideParts();
  }
  draw();
  expect([throughWindow.visible, edge.visible, pier.visible]).toEqual([true, true, false]);
  occlusion.restore();
  expect(pier.visible).toBe(true);
  pier.position.z = 0;
  furniture.updateMatrixWorld();
  draw();
  expect(pier.visible).toBe(true);
  occlusion.restore();
  pier.position.z = 5;
  furniture.updateMatrixWorld();
  floor.children[0].visible = false;
  draw();
  expect(pier.visible).toBe(true);
  occlusion.restore();
  floor.children[0].visible = true;
  draw();
  expect(pier.visible).toBe(false);
  occlusion.restore();
});

test("diagonal walls and unmarked scenery cannot hide objects using a larger enclosing box", () => {
  const floor = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.2));
  wall.position.set(0, 2, -4);
  floor.add(wall);
  const camera = new THREE.PerspectiveCamera();
  for (const angle of [0, Math.PI / 4]) {
    wall.rotation.y = angle;
    if (angle) wall.userData.roomSurface = "wall";
    floor.updateMatrixWorld();
    const occlusion = createWallOcclusion(floor);
    occlusion.update(camera);
    expect(occlusion.hidden(tree(0, -8))).toBe(false);
  }
});

test("a cutaway or a different room index invalidates a stationary camera's previous tree result", () => {
  const { occlusion, view, wall } = sceneWithWall();
  const pine = tree(0, -8);
  expect(occlusion.hidden(pine)).toBe(true);
  wall.layers.disableAll();
  view(0, 0);
  expect(occlusion.hidden(pine)).toBe(false);
  wall.layers.enable(0);
  view(0, 0);
  expect(occlusion.hidden(pine)).toBe(true);
  expect(sceneWithWall({ transparent: true }).occlusion.hidden(pine)).toBe(false);
});
