import * as THREE from "three";

const TAU = 2 * Math.PI;
const up = new THREE.Vector3(0, 1, 0);

// Rotate the sheet-metal cross section about Y. The planting bed remains open.
function spunSteel(kit, name, section, color, roughness, metalness) {
  const points = section.map(([radius, height]) => new THREE.Vector2(radius, height));
  const part = kit.mesh(new THREE.LatheGeometry(points, 80), color, 0, 0, 0);
  part.name = name;
  part.material.roughness = roughness;
  part.material.metalness = metalness;
  return part;
}

function addTreeAndGrass(kit) {
  const branches = [], leaves = [];
  const transform = new THREE.Object3D();
  let seed = 893;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  function branch(start, end, radius) {
    const direction = end.clone().sub(start);
    transform.position.copy(start).lerp(end, 0.5);
    transform.quaternion.setFromUnitVectors(up, direction.clone().normalize());
    transform.scale.set(radius, direction.length(), radius);
    transform.updateMatrix();
    branches.push(transform.matrix.clone());
  }
  const base = new THREE.Vector3(0, 0.36, 0);
  for (let stem = 0; stem < 3; stem++) {
    const angle = stem * TAU / 3 + 0.19;
    const fork = new THREE.Vector3(Math.cos(angle) * 0.13, 1.02 + stem * 0.13, Math.sin(angle) * 0.13);
    branch(base, fork, 0.042 - stem * 0.006);
    for (let j = 0; j < 4; j++) {
      const heading = angle + j * 0.65 - 0.65;
      const reach = 0.57 - j * 0.1;
      const tip = fork.clone().add(new THREE.Vector3(Math.cos(heading) * reach, 0.6 + 0.24 * j, Math.sin(heading) * reach));
      branch(fork, tip, 0.019);
      for (let twig = 0; twig < 4; twig++) {
        const origin = fork.clone().lerp(tip, 0.3 + twig * 0.19);
        const a = heading + (twig % 2 ? 1.07 : -1.07);
        const end = origin.clone().add(new THREE.Vector3(Math.cos(a) * 0.27, 0.22 + random() * 0.12, Math.sin(a) * 0.27));
        branch(origin, end, 0.007);
        for (let n = 0; n < 6; n++) {
          transform.position.copy(origin).lerp(end, (n + 1) / 6);
          transform.rotation.set(0.12 + random() * 0.32, a + (n % 2 ? 1.2 : -1.2), -0.28 + random() * 0.5);
          transform.scale.setScalar(0.72 + 0.52 * random());
          transform.updateMatrix();
          leaves.push(transform.matrix.clone());
        }
      }
    }
  }

  const batch = (name, geometry, material, matrices, palette) => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.name = name;
    matrices.forEach((matrix, index) => {
      mesh.setMatrixAt(index, matrix);
      if (palette) mesh.setColorAt(index, new THREE.Color(palette[Math.floor(random() * palette.length)]));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    kit.group.add(mesh);
  };
  batch("ornamental-tree-branches", new THREE.CylinderGeometry(0.67, 1, 1, 7),
    kit.material("#756856", 0.93), branches);
  // The crease down the middle catches window light differently on each side.
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0, 0.045, 0.016, 0.075, 0, 0.063, 0.105,
    0, 0.063, 0.105, 0.045, 0.016, 0.075, 0, 0.086, 0.182,
    0, 0, 0, 0, 0.063, 0.105, -0.04, 0.027, 0.08,
    0, 0.063, 0.105, 0, 0.086, 0.182, -0.04, 0.027, 0.08
  ], 3));
  leaf.computeVertexNormals();
  const foliage = kit.material("#ffffff", 0.76);
  foliage.side = THREE.DoubleSide;
  batch("ornamental-tree-leaves", leaf, foliage, leaves, ["#557b40", "#759342", "#487156", "#889c52"]);

  const grass = [];
  for (let i = 0; i < 360; i++) {
    const angle = random() * TAU, radius = Math.sqrt(random()) * 0.92;
    transform.position.set(radius * Math.cos(angle), 0.345, radius * Math.sin(angle));
    transform.rotation.set(0.15 + random() * 0.45, random() * TAU, random() - 0.5);
    transform.scale.set(0.32 + random() * 0.38, 0.75 + random(), 0.24 + random() * 0.36);
    transform.updateMatrix();
    grass.push(transform.matrix.clone());
  }
  batch("planter-grasses", leaf, foliage, grass, ["#557341", "#778c46", "#88974a", "#647d39"]);
}

export function createStartrackPlanterBench(kit, color = "#b5bec1") {
  spunSteel(kit, "recessed-steel-plinth", [[1.35, 0.025], [1.47, 0.035], [1.47, 0.34]],
    "#798587", 0.38, 0.73);
  const rim = spunSteel(kit, "rolled-stainless-seat", [[1.02, 0.35], [1.59, 0.35], [1.64, 0.376],
    [1.65, 0.403], [1.65, 0.46], [1.627, 0.487], [1.59, 0.49], [1.035, 0.49],
    [1.002, 0.474], [0.988, 0.444], [0.988, 0.374], [1.02, 0.35]], color, 0.25, 0.88);
  rim.userData.customFinish = true;
  // Fine concentric brushing follows the rolled section around the entire seat.
  const size = 128, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const grain = 195 + 24 * Math.sin(y * 2.31) + 12 * Math.cos(y * 4.7);
    for (let x = 0; x < size; x++) {
      const value = grain + 9 * Math.sin(x * 0.24 + y * 4);
      pixels.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  const brushing = new THREE.DataTexture(pixels, size, size);
  brushing.wrapS = brushing.wrapT = THREE.RepeatWrapping;
  brushing.minFilter = THREE.LinearMipmapLinearFilter;
  brushing.magFilter = THREE.LinearFilter;
  brushing.generateMipmaps = true;
  brushing.repeat.set(8, 5);
  brushing.needsUpdate = true;
  rim.material.roughnessMap = brushing;
  rim.material.bumpMap = brushing;
  rim.material.bumpScale = 0.00025;
  spunSteel(kit, "inner-planting-lip", [[0.966, 0.33], [0.98, 0.348], [0.99, 0.456]],
    "#919c9d", 0.44, 0.46);
  kit.cylinder(0.97, 0.97, 0.055, "#554d39", 0, 0.321, 0).name = "planting-soil";
  addTreeAndGrass(kit);
  return kit.group;
}
