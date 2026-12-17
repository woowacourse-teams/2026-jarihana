import * as THREE from "three";
import { createStaticStudioCharacter, createStaticStudioResources } from "../../../../public/sparring-arena/src/walking-characters.js";
import { disposeObject } from "../roomModels";
import { createCrewDetail } from "./crewDetail";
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
    const shirts = crew.children.filter(mesh => mesh.userData.avatarMaterial === "studioTop");
    expect(shirts).toHaveLength(1);
    expect(shirts[0].count).toBe(2);
    const plain = artwork(crew, "studioTop");
    hair.addEventListener("dispose", released);
    plain.addEventListener("dispose", released);
    expect(part(second, "hairCrown").geometry).toBe(hair);
    expect(part(first, "studioTop")).toBeUndefined();
    expect(part(second, "studioTop")).toBeUndefined();
    expect(artwork(striped, "studioTop")).not.toBe(plain);
    expect(artwork(first, "complexion")).not.toBe(artwork(second, "complexion"));
  } finally {
    disposeObject(crew);
  }
  expect(released).toHaveBeenCalledTimes(2);
});

test("retains painted faces and hairlines on lighter grids and restores the full model on approach", async () => {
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
      if (mesh.userData.avatarMaterial === "complexion") {
        expect(mesh.geometry.index.count).toBe(16 * 3);
        expect(mesh.geometry.attributes.uv).toBe(original[i].attributes.uv);
        expect(mesh.geometry.attributes.color).toBe(original[i].attributes.color);
      }
      expect(mesh.geometry.attributes.position).toBe(original[i].attributes.position);
      expect(mesh.geometry.attributes.normal).toBe(original[i].attributes.normal);
      expect(mesh.geometry.attributes.limbBend).toBe(original[i].attributes.limbBend);
    });
    distant.find((geometry, i) => geometry !== original[i]).addEventListener("dispose", released);
    camera.rotateY(Math.PI);
    bench.userData.updateCrewDetail(camera, 800);
    meshes.forEach((mesh, i) => expect(mesh.geometry).toBe(distant[i]));
    bench.userData.updateCrewDetail(camera, 2000);
    faces.forEach(mesh => expect(mesh.geometry.index.count).toBe(16 * 3));
    bench.userData.updateCrewDetail(camera, 3900);
    faces.forEach(mesh => expect(mesh.geometry.index.count).toBe(56 * 3));
    bench.userData.updateCrewDetail(camera, 5450);
    faces.forEach(mesh => expect(mesh.geometry.index.count).toBe(168 * 3));
    bench.userData.updateCrewDetail(camera, 4000);
    expect(meshes[hair].geometry).toBe(distant[hair]);
    bench.userData.updateCrewDetail(camera, 7300);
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

test("selects detail from the depth of a wide row without flickering around a boundary", () => {
  const resources = createStaticStudioResources();
  const detail = createCrewDetail(resources.shapes, new THREE.Group());
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  const sphere = resources.shapes.sphere;
  const hands = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial(), 2);
  hands.setMatrixAt(0, new THREE.Matrix4().makeScale(0.03, 0.03, 0.03).setPosition(-1.2, 0, 0));
  hands.setMatrixAt(1, new THREE.Matrix4().makeScale(0.03, 0.03, 0.03).setPosition(1.2, 0, 0));
  detail.add(hands);
  const at = z => {
    camera.position.z = z;
    detail.update(camera, 1200);
    return hands.geometry;
  };
  try {
    const mid = at(2.7);
    expect(mid).not.toBe(sphere);
    expect(at(1.79)).toBe(sphere);
    expect(at(1.83)).toBe(sphere);
    expect(at(1.96)).toBe(mid);
    expect(at(1.83)).toBe(mid);
    expect(mid.index.count).toBe(48 * 3);
    const tiny = at(6);
    expect(tiny.index.count).toBe(16 * 3);
    expect(at(2.84)).toBe(tiny);
    const small = at(2.72);
    expect(small.index.count).toBe(36 * 3);
    expect(at(2.84)).toBe(small);
    expect(at(3)).toBe(tiny);
    expect(at(0.5)).toBe(sphere);
  } finally {
    detail.dispose();
    hands.dispose();
    hands.material.dispose();
    resources.dispose();
  }
  expect(hands.geometry).toBe(sphere);
});

test("prepares each hair panel once and locks the fringe without mixing shared vertices", () => {
  const resources = createStaticStudioResources();
  const detail = createCrewDetail(resources.shapes, new THREE.Group());
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  const avatar = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const source = new THREE.SphereGeometry(0.1, 32, 24);
  const panels = [0, 1].map(side => {
    const part = new THREE.BufferGeometry();
    part.setAttribute("position", source.attributes.position);
    part.setAttribute("normal", source.attributes.normal);
    const half = source.index.count / 2;
    part.setIndex(new THREE.BufferAttribute(source.index.array.slice(half * side, half * (side + 1)), 1));
    part.userData.fringeGrid = { columns: 32, edgeRow: 12 };
    const mesh = new THREE.InstancedMesh(part, material, 1);
    mesh.userData.avatarMaterial = side ? "hairSide" : "hairCrown";
    avatar.add(mesh);
    return mesh;
  });
  const originals = panels.map(mesh => mesh.geometry);
  const simplifyWithAttributes = jest.fn((indices, ...args) => [indices.slice(0, args[6])]);
  try {
    detail.prepareHair(avatar, { simplifyWithAttributes });
    detail.prepareHair(avatar, { simplifyWithAttributes });
    panels.forEach(detail.add);
    const [args] = simplifyWithAttributes.mock.calls;
    expect(Array.from(args[6].slice(12 * 33, 13 * 33))).toEqual(Array(33).fill(1));
    expect(args[7]).toBe(40 * 3);
    expect(args[9]).toContain("LockBorder");
    camera.position.z = 4;
    detail.update(camera, 1200);
    panels.forEach((mesh, i) => expect(mesh.geometry.index.array).toEqual(originals[i].index.array.slice(0, args[7])));
    camera.position.z = 2;
    detail.update(camera, 1200);
    panels.forEach((mesh, i) => expect(mesh.geometry).toBe(originals[i]));
    expect(simplifyWithAttributes).toHaveBeenCalledTimes(2);
  } finally {
    detail.dispose();
    panels.forEach(mesh => { mesh.dispose(); mesh.geometry.dispose(); });
    material.dispose();
    source.dispose();
    resources.dispose();
  }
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

test("batches matching heads in pose order and keeps special face shaders independent", async () => {
  const crew = new THREE.Group();
  const ids = ["A01", "A03", "A02", "C03", "B01", "D13", "B05"];
  const figures = ids.map((id, x) => ({ id, x, y: 0, z: 0, scale: 0.3 }));
  await populateStartrackCrew(crew, figures, 1, jest.fn());
  try {
    const heads = [];
    crew.traverse(mesh => {
      if (mesh.userData.avatarMaterial === "complexion") heads.push(mesh);
    });
    expect(heads.reduce((count, mesh) => count + mesh.count, 0)).toBe(ids.length);
    expect(heads.filter(mesh => mesh.count === 1).map(mesh => mesh.parent.userData.characterId))
      .toEqual(["A03", "C03", "D13"]);
    const batch = heads.find(mesh => mesh.count === 4);
    const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>" };
    batch.material.onBeforeCompile(shader);
    expect(batch.material.defines.EXHIBIT_FACES).toBe(4);
    expect(shader.vertexShader).toContain("faceIndex = gl_InstanceID");
    const textures = shader.uniforms.studioArt.value;
    expect(new Set(textures).size).toBe(4);
    const matrix = new THREE.Matrix4();
    for (const [i, x] of [0, 2, 4, 6].entries()) {
      batch.getMatrixAt(i, matrix);
      expect(matrix.elements[12]).toBeCloseTo(x);
      expect(textures[i].isCanvasTexture).toBe(true);
      expect(shader.fragmentShader).toContain(`textureGrad(studioArt[${i}]`);
    }
    const release = jest.fn();
    textures.forEach(texture => texture.addEventListener("dispose", release));
    disposeObject(crew);
    expect(release).toHaveBeenCalledTimes(4);
  } finally {
    if (crew.children.length) disposeObject(crew);
  }
});

test("a close row reuses the shared pixel budget for small parts but keeps larger copies intact", () => {
  const resources = createStaticStudioResources();
  const detail = createCrewDetail(resources.shapes, new THREE.Group());
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  const sphere = resources.shapes.sphere;
  const material = new THREE.MeshLambertMaterial();
  const hands = new THREE.InstancedMesh(sphere, material, 2);
  const large = new THREE.InstancedMesh(sphere, material, 2);
  const matrix = new THREE.Matrix4();
  for (const mesh of [hands, large]) {
    mesh.setMatrixAt(0, matrix.makeScale(.02, .02, .02));
    mesh.setMatrixAt(1, matrix.makeScale(.025, mesh === hands ? .025 : .1, .025));
  }
  const simplifyWithAttributes = jest.fn(index => [index.slice(0, index.length / 2), .025]);
  const released = jest.fn();
  try {
    detail.prepareShape({ simplifyWithAttributes });
    detail.add(hands);
    detail.add(large);
    camera.position.z = 1.8;
    detail.update(camera, 1200);
    const close = hands.geometry;
    expect(close.index.count).toBe(sphere.index.count / 2);
    expect(close.attributes.position).toBe(sphere.attributes.position);
    expect(large.geometry).toBe(sphere);
    close.addEventListener("dispose", released);
    camera.position.z = .5;
    detail.update(camera, 1200);
    expect(hands.geometry).toBe(sphere);
    expect(simplifyWithAttributes).toHaveBeenCalledTimes(1);
  } finally {
    detail.dispose();
    hands.dispose();
    large.dispose();
    material.dispose();
    resources.dispose();
  }
  expect(released).toHaveBeenCalledTimes(1);
});
