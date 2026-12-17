import * as THREE from "three";
import { moundHeightAt, moundSurfaces } from "../../../features/group-space/moundSurface.js";
import { createChristmasLandmarks } from "./christmasLandmarks.js";
import { addChristmasForest } from "./christmasForest.js";
import { createChristmasLake } from "./christmasLake.js";

const flat = color => new THREE.MeshBasicMaterial({ color });
const snow = color => new THREE.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity: .38, roughness: 1, flatShading: true
});

function mountainRidge(radius, phase, rock, cap, random) {
  const count = 100;
  const ridge = Array.from({ length: count }, (_, index) => {
    const angle = index * Math.PI * 2 / count;
    const r = radius + random() * 6;
    const rise = 10 + 32 * (.5 + .5 * Math.cos(angle * 8 + phase)) ** 1.8 + random() * 3.6;
    const point = (distance, y) => [Math.sin(angle) * distance, y, Math.cos(angle) * distance];
    return [point(r, rise), point(r - 7, rise * (.51 + random() * .18)), point(r - 15, -.18)];
  });
  return ridgeMesh([...ridge, ridge[0]], rock, cap, random);
}

function ridgeMesh(ridge, rock, cap, random) {
  const vertices = [], colors = [];
  function facet(a, b, c, tint) {
    vertices.push(...a, ...b, ...c);
    const shade = tint.clone().multiplyScalar(.83 + random() * .24);
    colors.push(shade.r, shade.g, shade.b, shade.r, shade.g, shade.b, shade.r, shade.g, shade.b);
  }
  for (let index = 1; index < ridge.length; index += 1) {
    const a = ridge[index - 1], b = ridge[index];
    facet(a[0], a[1], b[1], cap);
    facet(a[0], b[1], b[0], cap);
    facet(a[1], a[2], b[2], rock);
    facet(a[1], b[2], b[1], rock);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

function boundaryCliffs(yard, random) {
  const rock = new THREE.Color("#445b6d");
  const snowcap = new THREE.Color("#9db3c2");
  return [
    [yard.minX, yard.maxX, (along, height, out) => [along, height, yard.minZ - out]],
    [yard.minX, yard.maxX, (along, height, out) => [along, height, yard.maxZ + out]],
    [yard.minZ, yard.maxZ, (along, height, out) => [yard.minX - out, height, along]],
    [yard.minZ, yard.maxZ, (along, height, out) => [yard.maxX + out, height, along]]
  ].map(([start, end, point]) => {
    const sections = Math.ceil((end - start) / 6);
    const ridge = Array.from({ length: sections + 1 }, (_, index) => {
      const along = THREE.MathUtils.lerp(start, end, index / sections);
      const height = 5 + 7 * random() + 7 * Math.sin(index * .29) ** 2;
      return [point(along, height, 3 + random() * 6),
        point(along, height * (.46 + random() * .22), .35 + random() * .65), point(along, -.045, -.16)];
    });
    return ridgeMesh(ridge, rock, snowcap, random);
  });
}

const HILL_RINGS = 32;

function hillGeometry(mound) {
  const slices = 72;
  const rings = HILL_RINGS;
  const positions = [0, mound.height, 0], indices = [];
  for (let ring = 1; ring <= rings; ring += 1) {
    for (let slice = 0; slice < slices; slice += 1) {
      const angle = (slice + (ring % 2) * .5) * Math.PI * 2 / slices;
      const x = Math.cos(angle) * ring / rings * mound.radiusX;
      const z = Math.sin(angle) * ring / rings * mound.radiusZ;
      positions.push(x, moundHeightAt({ x: mound.x + x, z: mound.z + z }, mound), z);
      const current = 1 + (ring - 1) * slices + slice;
      const next = 1 + (ring - 1) * slices + (slice + 1) % slices;
      if (ring === 1) indices.push(0, next, current);
      else if (ring % 2 === 0) indices.push(current - slices, next - slices, current, current, next - slices, next);
      else indices.push(current - slices, next - slices, next, current - slices, next, current);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  const colors = [];
  const exposedRock = new THREE.Color("#81939e");
  const tint = new THREE.Color();
  for (let index = 0; index < normals.count; index += 1) {
    const x = positions[index * 3] + mound.x;
    const z = positions[index * 3 + 2] + mound.z;
    const brokenEdge = .055 * Math.sin(x * .54 + z * .33) + .04 * Math.sin(z * .97 - x * .23);
    const exposure = THREE.MathUtils.smoothstep(1 - normals.getY(index) + brokenEdge, .24, .42);
    tint.setRGB(1, 1, 1).lerp(exposedRock, exposure);
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createChristmasYard(layout, onReady) {
  const { building, yard, christmasScenery: { pines: yardPines, lanterns, pond, lake } } = layout;
  const group = new THREE.Group();
  group.name = "christmas-winter-yard";
  let seed = 749;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function add(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  const snowfield = snow("#d3e5ee");
  const hills = moundSurfaces(layout);
  const hillSnow = snow("#d3e5ee");
  hillSnow.flatShading = false;
  hillSnow.vertexColors = true;
  const groundAt = (x, z) => Math.max(0, ...hills.map(mound => moundHeightAt({ x, z }, mound)));
  const terrain = hills.map(hill => {
    const geometry = hillGeometry(hill);
    const mesh = add(geometry, hillSnow, hill.x, -.026, hill.z);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    return { mesh, geometry, matrix: mesh.matrix.clone(), hill, rings: HILL_RINGS };
  });
  const yardRadius = Math.hypot(Math.max(-yard.minX, yard.maxX), Math.max(-yard.minZ, yard.maxZ));
  const horizon = Math.ceil(yardRadius) + 90;
  for (const [left, right, front, back] of [
    [-horizon, horizon, -horizon, building.minZ],
    [-horizon, horizon, building.maxZ, horizon],
    [-horizon, building.minX, building.minZ, building.maxZ],
    [building.maxX, horizon, building.minZ, building.maxZ]
  ]) {
    const ground = add(new THREE.PlaneGeometry(right - left, back - front), snowfield,
      (left + right) / 2, -.026, (front + back) / 2);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
  }

  const oval = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  const bank = add(oval, snow("#e3edf2"), pond.x, -.020, pond.z);
  bank.scale.set(pond.radiusX * 1.12, 1, pond.radiusZ * 1.12);
  const ice = add(oval, snow("#83adbf"), pond.x, -.017, pond.z);
  ice.scale.set(pond.radiusX, 1, pond.radiusZ);
  if (lake) group.add(createChristmasLake(lake));
  group.add(createChristmasLandmarks(layout.christmasScenery, groundAt));
  const tracks = snow("#b8ceda");
  for (const [ax, az, bx, bz] of [
    [3.8, building.maxZ, 3.8, 25], [3.8, 25, 14, 21], [14, 21, 35, 28],
    [35, 28, 46, 30], [3.8, 25, -17, 20], [-17, 20, -32, 30]
  ]) {
    const track = add(oval, tracks, (ax + bx) / 2, -.023, (az + bz) / 2);
    track.rotation.y = Math.atan2(bx - ax, bz - az);
    track.scale.set(1.35, 1, Math.hypot(bx - ax, bz - az) / 2 + .65);
  }

  group.add(
    mountainRidge(horizon - 15, 1.7, new THREE.Color("#71879b"), new THREE.Color("#bacbd7"), random),
    mountainRidge(horizon - 47, .2, new THREE.Color("#536f80"), new THREE.Color("#a1b8c4"), random),
    ...boundaryCliffs(yard, random)
  );

  const pines = yardPines.map(({ x, z, height }) => [x, z, height, groundAt(x, z)]);
  for (let index = 0; index < 192; index += 1) {
    const angle = index * 2.399963;
    const radius = 1.02 + random() * .32;
    const x = Math.cos(angle) * Math.max(-yard.minX, yard.maxX) * radius;
    const z = Math.sin(angle) * Math.max(-yard.minZ, yard.maxZ) * radius;
    if (x > yard.minX && x < yard.maxX && z > yard.minZ && z < yard.maxZ) continue;
    pines.push([x, z, 4 + random() * 8, 0]);
  }
  void addChristmasForest(group, pines, onReady, terrain);

  const post = new THREE.BoxGeometry(.12, 2.1, .12);
  const fixture = new THREE.BoxGeometry(.36, .37, .36);
  const roof = new THREE.ConeGeometry(.30, .28, 4);
  const iron = new THREE.MeshStandardMaterial({ color: "#483d37", roughness: 1 });
  const gold = flat("#ffe19c");
  for (const { x, z } of lanterns) {
    const ground = groundAt(x, z);
    add(post, iron, x, ground + 1.03, z);
    add(fixture, gold, x, ground + 2.15, z);
    add(roof, iron, x, ground + 2.46, z).rotation.y = Math.PI / 4;
  }
  return group;
}
