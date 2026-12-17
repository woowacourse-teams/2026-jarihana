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

test("a low wall masks distant objects but retains an exposed crown and objects in front", () => {
  const floor = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 1.7, 0.2));
  wall.userData.roomSurface = "wall";
  wall.position.set(0, 0.85, -4);
  floor.add(wall);
  floor.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera();
  camera.position.y = 1.45;
  camera.updateMatrixWorld();
  const occlusion = createWallOcclusion(floor);
  occlusion.update(camera);
  expect(occlusion.hidden(tree(0, -40))).toBe(true);
  expect(occlusion.hidden(tree(0, -40, 5))).toBe(false);
  expect(occlusion.hidden(tree(0, -2, 1))).toBe(false);
  wall.visible = false;
  occlusion.update(camera);
  expect(occlusion.hidden(tree(0, -40))).toBe(false);
});

test("direction filtering preserves full wall coverage across both axes and very oblique views", () => {
  const floor = new THREE.Group();
  const camera = new THREE.PerspectiveCamera();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(48, 8, .2), new THREE.MeshStandardMaterial());
  wall.userData.roomSurface = "wall";
  floor.add(wall);
  for (const rotation of [0, Math.PI / 2]) {
    wall.rotation.y = rotation;
    floor.updateMatrixWorld();
    const occlusion = createWallOcclusion(floor);
    for (const sign of [-1, 1]) {
      camera.position.set(0, 1.5, 4 * sign).applyQuaternion(wall.quaternion);
      camera.updateMatrixWorld();
      occlusion.update(camera);
      for (let x = -56; x <= 56; x += 2) {
        const box = tree(x, -4 * sign);
        box.bounds.applyMatrix4(wall.matrixWorld);
        // The near corner of a unit-radius box is seven units from the eye.
        expect(occlusion.hidden(box)).toBe((Math.abs(x) + 1) * 4 < 23.99 * 7);
      }
    }
  }
  wall.geometry.dispose();
  wall.material.dispose();
});

test("a camera turn restores a narrow prop outside the previous view without hiding a moving lid", () => {
  const floor = new THREE.Group();
  const event = new THREE.Group();
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  const staticBatch = new THREE.InstancedMesh(lid.geometry, lid.material, 1);
  const matrix = new THREE.Matrix4().makeTranslation(0, 0, 5);
  staticBatch.setMatrixAt(0, matrix);
  const fixed = lid.clone();
  fixed.position.z = lid.position.z = 5;
  event.add(fixed, lid, staticBatch);
  event.updateMatrixWorld();
  const index = createWallOcclusion(floor, undefined, event);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  function render() {
    camera.updateMatrixWorld();
    index.update(camera);
    index.hideParts(camera);
    const visible = event.children.map(mesh => mesh.visible);
    index.restore();
    expect(event.children.every(mesh => mesh.visible)).toBe(true);
    return visible;
  }
  expect(render()).toEqual([false, false, false]);
  camera.rotation.y = Math.PI;
  expect(render()).toEqual([true, true, true]);
  camera.rotation.y = 0;
  lid.position.z = -5;
  event.updateMatrixWorld();
  staticBatch.setMatrixAt(0, matrix.makeTranslation(0, 0, -5));
  staticBatch.instanceMatrix.needsUpdate = true;
  expect(render()).toEqual([false, true, true]);
});

describe("small object culling", () => {
  function setup() {
    const floor = new THREE.Group();
    const part = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.008), new THREE.MeshStandardMaterial());
    part.position.z = -10;
    floor.add(part);
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 120);
    function prepare(width = 1000, height = 1000, samples = 0) {
      floor.updateMatrixWorld();
      const index = createWallOcclusion(floor);
      const target = { width, height, samples, viewport: new THREE.Vector4(0, 0, width, height) };
      return () => {
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        floor.updateMatrixWorld();
        index.update(camera);
        index.hideParts(camera, target);
        const visible = part.visible;
        index.restore();
        expect(part.visible).toBe(true);
        return visible;
      };
    }
    return { part, floor, camera, prepare };
  }

  test("skips a gap between pixels but keeps the same detail when centered, enlarged or approached", () => {
    const { camera, prepare } = setup();
    const draw = prepare();
    expect(draw()).toBe(false);
    camera.position.set(0.01, 0.01, 0);
    expect(draw()).toBe(true);
    camera.position.set(0, 0, -8);
    expect(draw()).toBe(true);
    camera.position.set(0, 0, 0);
    camera.zoom = 3;
    expect(draw()).toBe(true);
    camera.zoom = 1;
    expect(draw()).toBe(false);
    expect(prepare(3000, 3000)()).toBe(true);
    expect(prepare(1001, 1001)()).toBe(true);
    expect(prepare(1000, 1000, 2)()).toBe(true);
  });

  test("checks the full projected box near the edge and protects off-center samples", () => {
    const { part, camera, prepare } = setup();
    part.scale.setScalar(0.25);
    const draw = prepare(1000, 1000, 2);
    expect(draw()).toBe(false);
    camera.position.set(0.005, 0.005, 0);
    expect(draw()).toBe(true);
    camera.position.set(0, 0, 0);
    part.position.x = 9;
    part.scale.set(2, 1, 2);
    expect(prepare()()).toBe(true);
  });

  test("keeps character features, luminous and textured details, and moved geometry", () => {
    const { floor, part, prepare } = setup();
    const draw = prepare();
    part.material.emissive.set(0xff0000);
    expect(draw()).toBe(true);
    part.material.emissive.set(0);
    part.material.map = new THREE.Texture();
    expect(draw()).toBe(true);
    part.material.map = null;
    part.material.transparent = true;
    expect(draw()).toBe(true);
    part.material.transparent = false;
    expect(draw()).toBe(false);
    part.position.z = -11;
    expect(draw()).toBe(true);
    floor.name = "startrack-crew-figures";
    expect(prepare()()).toBe(true);
    floor.name = "";
    part.userData.avatarMaterial = "hair";
    expect(prepare()()).toBe(true);
  });
});

describe("draw distance", () => {
  function setup() {
    const floor = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 480);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshStandardMaterial());
    prop.position.z = -32;
    const furniture = prop.clone();
    const placed = new THREE.Group();
    placed.userData.itemId = "table";
    placed.add(furniture);
    const decor = new THREE.Group();
    decor.userData.itemId = "book";
    decor.userData.roomProp = true;
    decor.add(prop);
    const fixed = prop.clone();
    floor.add(decor, placed, fixed);
    function prepare() {
      floor.updateMatrixWorld();
      const index = createWallOcclusion(floor);
      return (z, width = 1000, cropped = false) => {
        camera.position.z = z;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        floor.updateMatrixWorld();
        index.update(camera);
        index.hideParts(camera, { width, height: width, samples: 2,
          viewport: new THREE.Vector4(0, 0, cropped ? 32 : width, width) });
        const visible = [prop.visible, furniture.visible, fixed.visible];
        index.restore();
        expect([prop.visible, furniture.visible, fixed.visible]).toEqual([true, true, true]);
        return visible;
      };
    }
    return { camera, decor, prop, furniture, fixed, prepare };
  }

  test("shares limits across props and fixed trim, retains furniture longer and restores on approach", () => {
    const { prepare, camera } = setup();
    const draw = prepare();
    expect(draw(-17)).toEqual([true, true, true]);
    expect(draw(-8)).toEqual([false, true, false]);
    expect(draw(0, 1500)).toEqual([false, false, false]);
    expect(draw(0, 4000)).toEqual([true, true, true]);
    camera.zoom = 4;
    expect(draw(0)).toEqual([true, true, true]);
    camera.zoom = 1;
    expect(draw(0, 1000, true)).toEqual([true, true, true]);
    expect(draw(-17)).toEqual([true, true, true]);
  });

  test("omits a small prop and furnishing at intermediate distance but restores them when they look larger", () => {
    const { prepare } = setup();
    const draw = prepare();
    expect(draw(0, 2500)).toEqual([false, false, false]);
    expect(draw(0, 4000)).toEqual([true, true, true]);
    expect(draw(0, 2500)).toEqual([false, false, false]);
    expect(draw(-17, 1000)).toEqual([true, true, true]);
  });

  test("keeps the previous decision within a narrow band and does not mask moved parts", () => {
    const { prepare, prop } = setup();
    const draw = prepare();
    expect(draw(-16.5)[0]).toBe(true);
    expect(draw(-15)[0]).toBe(false);
    expect(draw(-16.5)[0]).toBe(false);
    expect(draw(-17.5)[0]).toBe(true);
    prop.position.z = -50;
    expect(draw(0)[0]).toBe(true);
  });

  test("retains the full exhibit, event targets and visible light sources", () => {
    const { decor, fixed, furniture, prepare } = setup();
    decor.name = "startrack-crew-figures";
    fixed.name = "christmas-event";
    furniture.material = furniture.material.clone();
    furniture.material.emissive.set(0xffffff);
    expect(prepare()(20, 1500)).toEqual([true, true, true]);
  });
});

test("fixed greeters, event decorations, lamps, signs and bench parts share the far test and recover on resize", () => {
  const floor = new THREE.Group();
  const greeters = new THREE.Group();
  greeters.name = "yard-greeters";
  const shape = new THREE.BoxGeometry(.08, .08, .08);
  const uniform = new THREE.MeshStandardMaterial();
  const guest = new THREE.InstancedMesh(shape, uniform, 1);
  guest.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  guest.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -90));
  guest.userData.avatarMaterial = "hair";
  greeters.add(guest);
  const meshes = ["christmas-event", "startrackCrewBench", "mascot", "lamp", "sign"].map(name => {
    const part = new THREE.Mesh(shape, uniform.clone());
    part.name = name;
    part.position.z = -90;
    floor.add(part);
    return part;
  });
  meshes[3].userData.roomBulb = true;
  meshes[3].material.emissive.set(0xffffff);
  meshes[4].material.map = new THREE.Texture();
  const camera = new THREE.PerspectiveCamera(90, 1, .1, 480);
  floor.updateMatrixWorld();
  greeters.updateMatrixWorld();
  const index = createWallOcclusion(floor, greeters);
  const all = [...meshes, guest];
  const draw = (z, width) => {
    camera.position.z = z;
    camera.updateMatrixWorld();
    index.update(camera);
    index.hideParts(camera, { width, height: width, samples: 2, viewport: new THREE.Vector4(0, 0, width, width) });
    const visible = all.filter(o => o.visible);
    index.restore();
    expect(all.every(o => o.visible)).toBe(true);
    return visible;
  };
  expect(draw(0, 1000)).toEqual([]);
  expect(draw(0, 11000)).toEqual(all);
  expect(draw(-80, 1000)).toEqual(all);
  guest.instanceMatrix.needsUpdate = true;
  expect(draw(0, 1000)).toEqual([guest]);
});

test("a shared prop uses its current pose for this draw only and never revives an already hidden prop", () => {
  const floor = new THREE.Group();
  const prop = new THREE.Group();
  prop.add(new THREE.Mesh(new THREE.BoxGeometry(.2, .2, .2)));
  const index = createWallOcclusion(floor);
  const camera = new THREE.PerspectiveCamera(90, 1, .1, 480);
  const target = { width: 1000, height: 1000, samples: 0, viewport: new THREE.Vector4(0, 0, 1000, 1000) };
  function draw(z) {
    prop.position.z = z;
    prop.updateMatrixWorld();
    index.update(camera);
    index.hideParts(camera, target);
    index.hideProp(prop);
    const visible = prop.visible;
    index.restore();
    return visible;
  }
  expect(draw(-90)).toBe(false);
  expect(prop.visible).toBe(true);
  expect(draw(-3)).toBe(true);
  prop.scale.setScalar(4);
  expect(draw(-90)).toBe(true);
  prop.visible = false;
  expect(draw(-3)).toBe(false);
  expect(prop.visible).toBe(false);
});

test("omits a distant furnishing as a unit, including its screen, but keeps the shell and restores on zoom", () => {
  const floor = new THREE.Group();
  const desk = new THREE.Group();
  desk.userData.roomFurnishing = true;
  const monitor = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 0.1),
    new THREE.MeshStandardMaterial({ emissive: 0xffffff }));
  const leg = new THREE.Mesh(new THREE.BoxGeometry(.1, 1, .1), new THREE.MeshStandardMaterial());
  leg.position.set(1, -.8, 0);
  desk.add(monitor, leg);
  const frame = monitor.clone();
  floor.add(desk, frame);
  floor.updateMatrixWorld();
  const index = createWallOcclusion(floor);
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 480);
  const draw = (distance, zoom = 1, cropped = false) => {
    camera.position.z = distance;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    floor.updateMatrixWorld();
    index.update(camera);
    index.hideParts(camera, { width: 1000, height: 1000, samples: 2,
      viewport: new THREE.Vector4(0, 0, cropped ? 32 : 1000, 1000) });
    expect(frame.visible).toBe(true);
    const visible = desk.visible;
    index.restore();
    expect(desk.visible).toBe(true);
    return visible;
  };
  expect(draw(32)).toBe(true);
  expect(draw(45)).toBe(false);
  expect(draw(100)).toBe(false);
  expect(draw(100, 5)).toBe(true);
  expect(draw(100, 1, true)).toBe(true);
  expect(draw(100)).toBe(false);
  expect(draw(10)).toBe(true);
  desk.position.z = 95;
  expect(draw(100)).toBe(true);
});

test.each([0, Math.PI / 2])("a wall and a ceiling can jointly cover a tall object without closing gaps (%s)", angle => {
  const floor = new THREE.Group();
  const shell = new THREE.Group();
  shell.rotation.y = angle;
  floor.add(shell);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.2));
  wall.position.set(0, 2, -7);
  wall.userData.roomSurface = "wall";
  const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 6));
  roof.position.set(0, 4, -6);
  roof.userData.wallBoxes = true;
  shell.add(wall, roof);
  floor.updateMatrixWorld();
  const camera = new THREE.PerspectiveCamera();
  camera.position.y = 1;
  camera.updateMatrixWorld();
  const occlusion = createWallOcclusion(floor);
  const pine = tree(0, -12, 10);
  pine.bounds.applyMatrix4(shell.matrixWorld);
  occlusion.update(camera);
  expect(occlusion.hidden(pine)).toBe(true);
  const revision = occlusion.revision;
  camera.rotation.y += 0.1;
  camera.updateMatrixWorld();
  occlusion.update(camera);
  expect(occlusion.revision).toBe(revision);
  expect(occlusion.hidden(pine)).toBe(true);
  roof.material.transparent = true;
  occlusion.update(camera);
  expect(occlusion.hidden(pine)).toBe(false);
  roof.material.transparent = false;
  wall.visible = false;
  occlusion.update(camera);
  expect(occlusion.hidden(pine)).toBe(false);
  wall.visible = true;
  wall.position.z = -8;
  floor.updateMatrixWorld();
  occlusion.update(camera);
  expect(occlusion.hidden(pine)).toBe(false);
  wall.position.y = 1;
  floor.updateMatrixWorld();
  const gap = createWallOcclusion(floor);
  gap.update(camera);
  expect(gap.hidden(pine)).toBe(false);
});
