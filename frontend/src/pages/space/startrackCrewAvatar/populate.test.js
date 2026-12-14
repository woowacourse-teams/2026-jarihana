import * as THREE from "three";
import { createStaticStudioCharacter } from "../../../../public/sparring-arena/src/walking-characters.js";
import { disposeObject } from "../roomModels";
import { populateStartrackCrew } from "./populate";
import presets from "./presets.json";

function instances(group) {
  const parts = [];
  let calls = 0;
  group.traverseVisible(mesh => {
    if (!mesh.isInstancedMesh) return;
    calls++;
    const transform = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, transform);
      mesh.getColorAt(index, color);
      parts.push(JSON.stringify([mesh.geometry.attributes.position.count, mesh.geometry.index?.count,
        mesh.geometry.attributes.limbBend?.getX(index), transform.elements, color.toArray()]));
    }
  });
  return { calls, parts: parts.sort() };
}

beforeEach(() => {
  jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function () {
    return new Proxy({ canvas: this, measureText: () => ({ width: 1 }) }, {
      get: (target, key) => target[key] ?? (() => {})
    });
  });
});
afterEach(() => jest.restoreAllMocks());

test("builds at most one figure per frame and releases shared shapes if the visitor exits mid-batch", async () => {
  const frames = [];
  jest.spyOn(window, "requestAnimationFrame").mockImplementation(callback => frames.push(callback));
  async function advanceFrame() {
    for (const callback of frames.splice(0)) callback(performance.now());
    await Promise.resolve();
  }
  const crew = new THREE.Group();
  crew.name = "startrack-crew-figures";
  const render = jest.fn();
  const figures = ["A02", "B01", "A01"].map((id, x) => ({ id, x, y: 0, z: 0, scale: 0.3 }));
  const loading = populateStartrackCrew(crew, figures, 1, render);
  await advanceFrame();
  expect(crew.children).toHaveLength(0);
  await advanceFrame();
  expect(crew.children).toHaveLength(1);
  await advanceFrame();
  expect(crew.children).toHaveLength(2);
  const [first, second] = crew.children.map(avatar =>
    avatar.children.find(mesh => mesh.userData.avatarMaterial === "studioTop"));
  expect(first.geometry).toBe(second.geometry);
  expect(first.material).not.toBe(second.material);
  const released = jest.fn();
  first.geometry.addEventListener("dispose", released);
  disposeObject(crew);
  await advanceFrame();
  await loading;
  expect(released).toHaveBeenCalledTimes(1);
  expect(crew.children).toHaveLength(0);
  expect(render).not.toHaveBeenCalled();
});

test("reuses identical hair and painted clothing within a bench but keeps faces and prints independent", async () => {
  const crew = new THREE.Group();
  const figures = ["A02", "C01", "B01"].map((id, x) => ({ id, x, y: 0, z: 0, scale: 0.3 }));
  await populateStartrackCrew(crew, figures, 1, jest.fn());
  const [first, second, striped] = crew.children;
  const part = (avatar, name) => avatar.children.find(mesh => mesh.userData.avatarMaterial === name);
  const artwork = (avatar, name) => {
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
    part(avatar, name).material.onBeforeCompile(shader);
    return shader.uniforms.studioArt.value;
  };
  const released = jest.fn();
  try {
    const hair = part(first, "hairCrown").geometry;
    const plain = artwork(first, "studioTop");
    hair.addEventListener("dispose", released);
    plain.addEventListener("dispose", released);
    expect(part(second, "hairCrown").geometry).toBe(hair);
    expect(artwork(second, "studioTop")).toBe(plain);
    expect(artwork(striped, "studioTop")).not.toBe(plain);
    expect(artwork(first, "complexion")).not.toBe(artwork(second, "complexion"));
  } finally {
    disposeObject(crew);
  }
  expect(released).toHaveBeenCalledTimes(2);
});

test("keeps distant faces and hairlines intact and restores the full model on approach", async () => {
  const bench = new THREE.Group();
  const crew = new THREE.Group();
  bench.position.set(-12, 1, 4);
  bench.rotation.y = Math.PI / 2;
  bench.add(crew);
  const figures = ["B05", "C08", "B07"].map((id, x) => ({ id, x, y: 0, z: 0, scale: 0.3 }));
  await populateStartrackCrew(crew, figures, 1, jest.fn());
  const camera = new THREE.PerspectiveCamera(50, 2, 0.1, 100);
  const meshes = [];
  crew.traverseVisible(mesh => { if (mesh.isInstancedMesh) meshes.push(mesh); });
  const triangles = () => meshes.reduce((sum, mesh) => sum + mesh.count * mesh.geometry.index.count / 3, 0);
  const full = triangles();
  const original = meshes.map(mesh => mesh.geometry);
  const released = jest.fn();
  try {
    const faces = meshes.filter(mesh => mesh.userData.avatarMaterial === "complexion");
    expect(faces).toHaveLength(3);
    expect(faces[0].geometry).toBe(faces[1].geometry);
    expect(faces[0].material).not.toBe(faces[1].material);
    expect(crew.children.find(avatar => avatar.userData.characterId === "C08").children
      .filter(mesh => mesh.userData.avatarMaterial?.startsWith("hair")).length).toBeGreaterThan(1);
    camera.position.set(8, 1, 4);
    bench.userData.updateCrewDetail(camera, 800);
    expect(triangles()).toBeLessThan(full * 0.55);
    const distant = meshes.map(mesh => mesh.geometry);
    const hair = original.findIndex(geometry => geometry.userData.fringeGrid);
    expect(hair).toBeGreaterThanOrEqual(0);
    const { columns, edgeRow } = original[hair].userData.fringeGrid;
    const vertices = new Set(distant[hair].index.array);
    expect(distant[hair].index.count).toBeLessThan(original[hair].index.count);
    for (let i = 0; i <= columns; i++) expect(vertices.has(edgeRow * (columns + 1) + i)).toBe(true);
    expect(distant[hair].attributes.uv).toBe(original[hair].attributes.uv);
    expect(crew.getObjectsByProperty("name", "startrack-crew-avatar")).toHaveLength(figures.length);
    meshes.forEach((mesh, i) => {
      if (mesh.userData.avatarMaterial === "complexion") expect(mesh.geometry).toBe(original[i]);
      expect(mesh.geometry.attributes.position).toBe(original[i].attributes.position);
      expect(mesh.geometry.attributes.normal).toBe(original[i].attributes.normal);
      expect(mesh.geometry.attributes.limbBend).toBe(original[i].attributes.limbBend);
    });
    distant.find((geometry, i) => geometry !== original[i]).addEventListener("dispose", released);
    camera.rotateY(Math.PI);
    bench.userData.updateCrewDetail(camera, 800);
    meshes.forEach((mesh, i) => expect(mesh.geometry).toBe(distant[i]));
    bench.userData.updateCrewDetail(camera, 4000);
    expect(meshes[hair].geometry).toBe(original[hair]);
    camera.position.copy(bench.position);
    bench.userData.updateCrewDetail(camera, 800);
    meshes.forEach((mesh, i) => expect(mesh.geometry).toBe(original[i]));
    camera.position.set(8, 1, 4);
    bench.userData.updateCrewDetail(camera, 800);
    meshes.forEach((mesh, i) => expect(mesh.geometry).toBe(distant[i]));
  } finally {
    disposeObject(bench);
  }
  expect(released).toHaveBeenCalledTimes(1);
  expect(bench.userData.updateCrewDetail).toBeUndefined();
});

test("batches static figures without losing a part, changing its pose or sharing its color", async () => {
  const originals = new THREE.Group();
  const crew = new THREE.Group();
  const figures = ["A02", "B01", "B05", "B06"].map((id, x) => ({ id, x, y: 0, z: 0, scale: 0.3 }));
  const releases = [];
  try {
    for (const { id, x, scale } of figures) {
      releases.push(createStaticStudioCharacter(originals, presets[id], new THREE.Vector3(x, 0, 0), scale, {}, 1));
    }
    await populateStartrackCrew(crew, figures, 1, jest.fn());
    const before = instances(originals);
    const after = instances(crew);
    expect(after.calls).toBeLessThan(before.calls);
    expect(after.parts).toEqual(before.parts);
    const limbs = [];
    crew.traverse(mesh => {
      if (mesh.geometry?.hasAttribute("limbBend")) limbs.push(mesh);
    });
    expect(limbs.length).toBeLessThan(4 * figures.length);
    expect(limbs.reduce((count, mesh) => count + mesh.count, 0)).toBe(4 * figures.length);
    for (const limb of limbs) {
      expect(limb.frustumCulled).toBe(true);
      const sphere = limb.geometry.boundingSphere;
      expect(sphere.center.y).toBeCloseTo(limb.userData.avatarMaterial.endsWith("Leg") ? -0.31 : -0.24);
      expect(sphere.center.z).toBe(0);
    }
  } finally {
    releases.forEach(release => release());
    disposeObject(crew);
  }
});
