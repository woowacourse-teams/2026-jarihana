import * as THREE from "three";
import { createCrewRows } from "./crewRows";

function exhibit() {
  const scene = new THREE.Scene();
  const bench = new THREE.Group();
  const group = new THREE.Group();
  const lamp = new THREE.PointLight();
  scene.add(bench, lamp);
  bench.position.set(12, 0, 7);
  bench.rotation.y = Math.PI / 2;
  bench.add(group);
  const rows = createCrewRows(group);
  const geometry = new THREE.BoxGeometry(0.3, 0.6, 0.4);
  const material = new THREE.MeshLambertMaterial();
  function addRow(x, thickness = 1) {
    const parts = [x, x + 0.4].map(pos => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.x = pos;
      mesh.scale.z = thickness;
      group.add(mesh);
      return mesh;
    });
    group.updateWorldMatrix(true, true);
    rows.add(parts);
    return parts[0].parent;
  }

  const camera = new THREE.PerspectiveCamera(55, 2, 0.1, 100);
  camera.position.set(20, 0, 7);
  camera.lookAt(bench.position);
  const screen = {};
  const renderer = {
    domElement: { height: 700 }, shadowMap: { needsUpdate: true }, autoClear: true,
    getRenderTarget: () => screen, setRenderTarget: jest.fn(), render: jest.fn()
  };
  const budget = { scene, renderer, remainingPixels: 1024 ** 2, lighting: 0 };
  const draw = () => {
    budget.captured = false;
    rows.update(camera, budget);
  };
  const dispose = () => { rows.dispose(); material.dispose(); geometry.dispose(); };
  return { scene, bench, group, lamp, rows, camera, renderer, budget, screen, draw, addRow, dispose };
}

test("captures one visible row per frame in bench coordinates, reuses turns and falls back to 3D on approach", () => {
  const { scene, group, lamp, camera, budget, renderer, draw, addRow, dispose } = exhibit();
  const left = addRow(-1), right = addRow(0.5);
  renderer.render.mockImplementation((stage, capture) => {
    expect(stage.children).toContain(lamp);
    expect(lamp.parent).toBe(scene);
    const batch = stage.children[0];
    expect(batch.parent).toBe(group);
    for (const part of batch.children) {
      const point = part.getWorldPosition(new THREE.Vector3()).project(capture);
      expect(Math.max(...point.toArray().map(Math.abs))).toBeLessThan(1);
    }
    expect(renderer.shadowMap.needsUpdate).toBe(false);
  });
  try {
    draw();
    expect([left.visible, right.visible]).toEqual([false, true]);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    draw();
    expect([left.visible, right.visible]).toEqual([false, false]);
    const views = group.getObjectsByProperty("name", "crew-row-view");
    expect(views).toHaveLength(2);
    expect(views.every(view => view.visible && view.material.uniforms.depths.value.isDepthTexture)).toBe(true);
    camera.rotateY(0.1);
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    camera.position.z += 1.5;
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(3);
    expect([left, right].filter(row => row.visible)).toHaveLength(1);
    expect(views.filter(view => view.visible)).toHaveLength(1);
    camera.position.x = 14;
    draw();
    expect(left.visible && right.visible).toBe(true);
    expect(views.some(view => view.visible)).toBe(false);
    expect(budget.remainingPixels).toBeLessThan(1024 ** 2);
  } finally {
    dispose();
  }
  expect(budget.remainingPixels).toBe(1024 ** 2);
});

test("reuses a centred row on approach while the same lateral movement needs new pixels", () => {
  const { camera, renderer, draw, addRow, dispose } = exhibit();
  const row = addRow(-0.2);
  try {
    draw();
    camera.position.x -= 0.8;
    draw();
    expect(row.visible).toBe(false);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    camera.position.z -= 0.8;
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});

test("keeps the meshes when the budget is full, lighting changes, or the visitor leaves", () => {
  const { camera, rows, group, budget, renderer, draw, addRow, dispose } = exhibit();
  const batch = addRow(0);
  try {
    budget.remainingPixels = 0;
    draw();
    expect(batch.visible).toBe(true);
    expect(renderer.render).not.toHaveBeenCalled();
    budget.remainingPixels = 1024 ** 2;
    draw();
    const target = renderer.setRenderTarget.mock.calls[0][0];
    const release = jest.spyOn(target, "dispose");
    budget.lighting++;
    budget.captured = true;
    rows.update(camera, budget);
    expect(batch.visible).toBe(true);
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    rows.update(camera);
    expect(batch.visible).toBe(true);
    expect(group.getObjectByName("crew-row-view")).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(1);
    expect(budget.remainingPixels).toBe(1024 ** 2);
  } finally {
    dispose();
  }
});

test("restores the room output and shadow state even if the offscreen draw fails", () => {
  const { renderer, screen, draw, addRow, dispose } = exhibit();
  const batch = addRow(0);
  renderer.render.mockImplementation(() => { throw new Error("interrupted"); });
  try {
    expect(draw).toThrow("interrupted");
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(screen);
    expect(renderer.shadowMap.needsUpdate).toBe(true);
    expect(batch.visible).toBe(true);
  } finally {
    dispose();
  }
});

test("a rear view uses the same target, reverses the projection and never shows the old front", () => {
  const { bench, group, camera, renderer, budget, rows, draw, addRow, dispose } = exhibit();
  const row = addRow(0.9);
  try {
    draw();
    const view = group.getObjectByName("crew-row-view");
    const pixels = budget.remainingPixels;
    const target = renderer.setRenderTarget.mock.calls[0][0];
    camera.position.set(3, 0.3, 8);
    camera.lookAt(bench.position);
    budget.captured = true;
    rows.update(camera, budget);
    expect(row.visible).toBe(true);
    expect(view.visible).toBe(false);
    draw();
    expect(view.visible).toBe(true);
    expect(row.visible).toBe(false);
    expect(renderer.setRenderTarget.mock.calls[2][0]).toBe(target);
    expect(budget.remainingPixels).toBe(pixels);
    const capture = renderer.render.mock.calls.at(-1)[1];
    const projected = row.children.map(part => part.getWorldPosition(new THREE.Vector3()).project(capture));
    expect(projected[0].x).toBeGreaterThan(projected[1].x);
    for (const point of projected) expect(Math.max(...point.toArray().map(Math.abs))).toBeLessThan(1);
    const eye = view.localToWorld(view.material.uniforms.eye.value.clone());
    expect(eye.distanceTo(camera.position)).toBeLessThan(1e-6);
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    camera.position.x = 10;
    draw();
    expect(row.visible).toBe(true);
    expect(view.visible).toBe(false);
    camera.position.set(20, 0, 7);
    camera.lookAt(bench.position);
    draw();
    expect(view.rotation.y).toBe(0);
    expect(renderer.render).toHaveBeenCalledTimes(3);
  } finally { dispose(); }
});

test("skips offscreen rows and propagates a bench move without updating fixed poses every frame", () => {
  const { bench, scene, renderer, budget, draw, addRow, dispose } = exhibit();
  const row = addRow(0);
  const part = row.children[0];
  const update = jest.spyOn(part, "updateMatrixWorld");
  try {
    budget.outside = [];
    scene.updateMatrixWorld();
    const first = part.matrixWorld.clone();
    update.mockClear();
    scene.updateMatrixWorld();
    expect(update).not.toHaveBeenCalled();
    bench.position.z += 80;
    scene.updateMatrixWorld();
    expect(part.matrixWorld.elements[14] - first.elements[14]).toBeCloseTo(80);
    draw();
    expect(budget.outside).toEqual([row]);
    expect(renderer.render).not.toHaveBeenCalled();
    budget.outside.length = 0;
    bench.position.z -= 80;
    draw();
    expect(budget.outside).toHaveLength(0);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(part.matrixWorld.equals(first)).toBe(true);
  } finally { dispose(); }
});

test("when two rows expire, renew the one that tolerates a longer sideways step and draw the other in 3D", () => {
  const { camera, renderer, draw, addRow, dispose } = exhibit();
  const thick = addRow(-1), thin = addRow(0.5, 0.5);
  try {
    draw();
    draw();
    camera.position.z += 1.5;
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(3);
    expect(thick.visible).toBe(true);
    expect(thin.visible).toBe(false);
    draw();
    expect(thick.visible).toBe(false);
  } finally { dispose(); }
});

test("a fully occluded exhibit does not capture a row, and reveals the same figures again", () => {
  const { budget, addRow, draw, renderer, dispose, group } = exhibit();
  const row = addRow(0);
  const figures = row.children.slice();
  budget.outside = [];
  const occludes = jest.fn().mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(true);
  budget.occlusion = { occludes };
  try {
    draw();
    expect(budget.outside).toEqual([row]);
    expect(occludes).toHaveBeenCalledWith(expect.any(THREE.Box3), group.matrixWorld);
    expect(renderer.render).not.toHaveBeenCalled();
    budget.outside.length = 0;
    draw();
    expect(renderer.render).toHaveBeenCalledTimes(1);
    const view = group.getObjectByName("crew-row-view");
    expect(view.visible).toBe(true);
    draw();
    expect(view.visible).toBe(false);
    expect(budget.outside).toEqual([row]);
    expect(row.children).toEqual(figures);
  } finally {
    dispose();
  }
});

test("a tiny distant row skips both the capture and the view, then restores every figure on zoom and approach", () => {
  const { group, camera, renderer, budget, draw, addRow, dispose } = exhibit();
  const row = addRow(0);
  const figures = row.children.slice();
  budget.outside = [];
  renderer.shadowMap.needsUpdate = false;
  renderer.domElement.width = 1400;
  camera.far = 480;
  camera.updateProjectionMatrix();
  try {
    camera.position.x = 412;
    draw();
    expect(budget.outside).toEqual([row]);
    expect(renderer.render).not.toHaveBeenCalled();
    budget.outside.length = 0;
    camera.zoom = 3;
    camera.updateProjectionMatrix();
    draw();
    expect(budget.outside).toEqual([]);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    const view = group.getObjectByName("crew-row-view");
    expect(view.visible).toBe(true);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    draw();
    expect(view.visible).toBe(false);
    expect(budget.outside).toEqual([row]);
    budget.outside.length = 0;
    camera.position.x = 14;
    draw();
    expect(budget.outside).toEqual([]);
    expect(row.visible).toBe(true);
    expect(row.children).toEqual(figures);
  } finally { dispose(); }
});

test("a single uncached exhibit keeps its parent and previously hidden parts on return", () => {
  const { group, camera, renderer, budget, rows, draw, dispose } = exhibit();
  const figure = new THREE.Mesh(new THREE.BoxGeometry(.3, .5, .3));
  const hidden = figure.clone();
  hidden.visible = false;
  group.add(figure, hidden);
  rows.add([figure, hidden], 1, false);
  budget.outside = [];
  renderer.shadowMap.needsUpdate = false;
  renderer.domElement.width = 1400;
  camera.far = 480;
  camera.updateProjectionMatrix();
  try {
    camera.position.x = 412;
    draw();
    expect(budget.outside).toEqual([figure]);
    budget.outside.length = 0;
    camera.position.x = 19;
    draw();
    expect(group.children).toEqual([figure, hidden]);
    expect(hidden.visible).toBe(false);
    expect(budget.outside).toEqual([]);
    expect(renderer.render).not.toHaveBeenCalled();
  } finally { figure.geometry.dispose(); figure.material.dispose(); dispose(); }
});

test("omits wide offscreen batches within a visible row without clipping bending parts or captures", () => {
  const { rows, camera, budget, renderer, draw, dispose } = exhibit();
  const material = new THREE.MeshLambertMaterial();
  const part = (y, bend = false) => {
    const geometry = new THREE.SphereGeometry(0.08, 40, 32);
    if (bend) geometry.setAttribute("limbBend", new THREE.InstancedBufferAttribute(new Float32Array(2), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, 2);
    mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-1, y, 0));
    mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(1, y, 0));
    return mesh;
  };
  const hands = part(-0.8), sleeves = part(-0.8, true), heads = part(0);
  const parts = [hands, sleeves, heads];
  rows.add(parts, 2);
  budget.outside = [];
  renderer.shadowMap.needsUpdate = false;
  try {
    camera.position.x = 13;
    draw();
    expect(budget.outside).toEqual([hands]);
    expect(hands.visible).toBe(true);
    budget.outside.length = 0;
    camera.position.x = 16;
    draw();
    expect(budget.outside).toEqual([]);
  } finally {
    dispose();
    for (const mesh of parts) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    material.dispose();
  }
});

test("clips solid instances at the screen edge without reordering painted faces or bent limbs", () => {
  const { rows, group, camera, budget, renderer, draw, dispose } = exhibit();
  const parts = ["skin", "complexion", "sleeve"].map(name => {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 24, 18), new THREE.MeshBasicMaterial(), 8);
    mesh.userData.avatarMaterial = name;
    for (let i = 0; i < 8; i++) {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i % 2 ? 3 : 0, 0, 0));
      mesh.setColorAt(i, new THREE.Color(i / 8, 0, 0));
    }
    return mesh;
  });
  const [hands, faces, sleeves] = parts;
  faces.material.userData.exhibitFaces = true;
  sleeves.geometry.setAttribute("limbBend", new THREE.Float32BufferAttribute([0], 1));
  try {
    rows.add(parts, 2);
    group.updateWorldMatrix(true, true);
    budget.partial = [];
    budget.outside = [];
    camera.position.x = 13;
    draw();
    expect(budget.partial).toHaveLength(0);
    renderer.shadowMap.needsUpdate = false;
    draw();
    expect(budget.partial).toHaveLength(1);
    const [{ mesh, visibility }] = budget.partial;
    expect(mesh).toBe(hands);
    visibility.apply(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const subset = mesh.parent.children.find(child => !parts.includes(child));
    expect(subset.count).toBe(4);
    expect(subset.geometry).toBe(hands.geometry);
    expect(hands.visible).toBe(false);
    for (let i = 0; i < 4; i++) expect(subset.instanceColor.getX(i)).toBe(i / 4);
    visibility.restore();
    expect(hands.visible).toBe(true);
    expect(subset.parent).toBe(null);
  } finally {
    dispose();
    for (const mesh of parts) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
});
