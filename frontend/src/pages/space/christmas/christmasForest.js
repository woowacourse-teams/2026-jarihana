import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObject } from "../roomModels";

const FOREST_ASSETS = [
  "/game-assets/christmas/toolbench-snowy-pine.glb",
  "/game-assets/christmas/quaternius-snowy-pine.glb"
];

// A third-person camera can back into trees outside the previous frame's view.
function forestRaycast(instances, trees, local) {
  const part = new THREE.Mesh(instances.geometry, instances.material);
  const inverse = new THREE.Matrix4();
  const ray = new THREE.Ray();
  return (raycaster, hits) => {
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(instances.matrixWorld).invert());
    for (const tree of trees) {
      if (!ray.intersectsBox(tree.bounds)) continue;
      part.matrixWorld.multiplyMatrices(instances.matrixWorld, tree.matrix).multiply(local);
      const start = hits.length;
      part.raycast(raycaster, hits);
      for (let i = start; i < hits.length; i++) hits[i].object = instances;
    }
  };
}

// Keep the original trees when the optional WASM module cannot load.
async function loadSimplifier() {
  try {
    const { MeshoptSimplifier } = await import("three/addons/libs/meshopt_simplifier.module.js");
    if (!MeshoptSimplifier.supported) return;
    await MeshoptSimplifier.ready;
    return MeshoptSimplifier;
  } catch {
    return undefined;
  }
}

function distantGeometry(geometry, simplifier) {
  const { index, attributes: { position } } = geometry;
  if (!simplifier || !index || index.count < 900 || !(position.array instanceof Float32Array)
    || position.isInterleavedBufferAttribute) return geometry;
  // The pine has faceted normals. Allow collapses across seams with a low relative error.
  const [indices] = simplifier.simplify(index.array, position.array, 3,
    3 * Math.floor(index.count / 9), 0.008, ["Permissive"]);
  if (indices.length === index.count) return geometry;
  const reduced = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) reduced.setAttribute(name, attribute);
  reduced.setIndex(new THREE.BufferAttribute(indices, 1));
  return reduced;
}

function addPineInstances(group, model, pines, simplifier) {
  model.updateMatrixWorld();
  const bounds = new THREE.Box3().setFromObject(model, true);
  const height = bounds.max.y - bounds.min.y;
  const plant = new THREE.Object3D();
  const base = new THREE.Matrix4().makeTranslation(0, -bounds.min.y, 0);
  bounds.applyMatrix4(base);
  const trees = pines.map(([x, z, treeHeight, ground]) => {
    const turn = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    const variation = turn - Math.floor(turn);
    const scale = treeHeight / height;
    const width = scale * (0.95 + variation * 0.2);
    plant.position.set(x, ground, z);
    plant.scale.set(width, scale, width);
    plant.rotation.y = variation * Math.PI * 2;
    plant.updateMatrix();
    return {
      matrix: plant.matrix.clone(),
      center: new THREE.Vector3(x, ground + treeHeight / 2, z), height: treeHeight,
      bounds: bounds.clone().applyMatrix4(plant.matrix),
      tint: new THREE.Color().setScalar(0.83 + variation * 0.17)
    };
  });

  const parts = [];
  model.traverse((part) => {
    if (!part.isMesh) return;
    const material = part.material;
    const isSnow = material.name === "Snow";
    if (isSnow) material.color.set("#dae9f2");
    material.metalness = 0;
    material.roughness = 0.9;
    material.emissive.copy(material.color);
    material.emissiveIntensity = isSnow ? 0.24 : 0.09;

    const local = new THREE.Matrix4().multiplyMatrices(base, part.matrixWorld);
    const geometry = part.geometry;
    parts.push({ geometry, distant: distantGeometry(geometry, simplifier), material, local });
  });

  function createBatch(distant) {
    const transforms = [];
    const meshes = parts.map(({ geometry, distant: reduced, material, local }) => {
      const instances = new THREE.InstancedMesh(distant ? reduced : geometry, material, trees.length);
      instances.frustumCulled = false;
      // Snow, needles and trunk use the same positions and tint on each pine.
      const shared = transforms.find(part => part.local.equals(local));
      if (shared) {
        instances.instanceMatrix = shared.instances.instanceMatrix;
        instances.instanceColor = shared.instances.instanceColor;
      } else {
        instances.setColorAt(0, trees[0].tint);
        instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        instances.instanceColor.setUsage(THREE.DynamicDrawUsage);
        transforms.push({ instances, local });
      }
      instances.count = 0;
      // Only the original model participates in camera collisions, including offscreen trees.
      instances.raycast = distant ? () => {} : forestRaycast(instances, trees, local);
      group.add(instances);
      return instances;
    });
    // One representative mesh per batch avoids counting the same tree's parts twice.
    if (meshes.length) meshes[0].userData.treeLod = meshes[0].geometry === parts[0].geometry ? 0 : 1;
    return { meshes, transforms, slots: [], count: 0, changed: false };
  }

  const near = createBatch(false);
  const far = parts.some(part => part.distant !== part.geometry) && createBatch(true);
  const batches = far ? [near, far] : [near];
  const matrix = new THREE.Matrix4();
  return (frustum, projection, pixelsPerUnit, occlusion) => {
    for (const batch of batches) {
      batch.count = 0;
      batch.changed = false;
    }
    for (const tree of trees) {
      if (!frustum.intersectsBox(tree.bounds)) continue;
      if (occlusion && occlusion.hidden(tree)) continue;
      if (far) {
        // Clip-space w is depth in perspective and 1 for an orthographic camera.
        const { x, y, z } = tree.center;
        const e = projection.elements;
        const depth = e[3] * x + e[7] * y + e[11] * z + e[15];
        // Hysteresis avoids flicker when hovering at the detail boundary.
        tree.distant = tree.height * pixelsPerUnit < depth * (tree.distant ? 112 : 96);
      }
      const batch = tree.distant ? far : near;
      const index = batch.count++;
      if (batch.slots[index] === tree) continue;
      batch.slots[index] = tree;
      batch.changed = true;
      for (const { instances, local } of batch.transforms) {
        instances.setMatrixAt(index, matrix.multiplyMatrices(tree.matrix, local));
        instances.setColorAt(index, tree.tint);
      }
    }
    for (const batch of batches) {
      for (const mesh of batch.meshes) mesh.count = batch.count;
      if (!batch.changed) continue;
      for (const { instances } of batch.transforms) {
        instances.instanceMatrix.needsUpdate = true;
        instances.instanceColor.needsUpdate = true;
      }
    }
  };
}

export async function addChristmasForest(group, pines, onReady) {
  if (!pines.length) return;
  const loader = new GLTFLoader();
  const [results, simplifier] = await Promise.all([
    Promise.allSettled(FOREST_ASSETS.map((path) => loader.loadAsync(path))),
    loadSimplifier()
  ]);
  const models = results.map((result) => result.status === "fulfilled" ? result.value.scene : null);
  if (!group.parent?.parent) {
    models.forEach((model) => model && disposeObject(model));
    return;
  }
  if (models.every((model) => !model)) return;

  const locations = models.map(() => []);
  pines.forEach((pine, index) => {
    const preferred = index % 5 < 2 ? 0 : 1;
    locations[models[preferred] ? preferred : 1 - preferred].push(pine);
  });
  const batches = [];
  models.forEach((model, index) => {
    if (!model) return;
    if (locations[index].length) batches.push(addPineInstances(group, model, locations[index], simplifier));
    else disposeObject(model);
  });
  const previous = new THREE.Matrix4().makeScale(0, 0, 0);
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  let previousScale, previousOcclusion;
  group.userData.updateForest = (camera, height = Infinity, occlusion) => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    const pixelsPerUnit = height * camera.projectionMatrix.elements[5] * group.matrixWorld.getMaxScaleOnAxis() / 2;
    if (pixelsPerUnit === previousScale && occlusion === previousOcclusion && projection.equals(previous)) return;
    previousOcclusion = occlusion;
    previousScale = pixelsPerUnit;
    previous.copy(projection);
    frustum.setFromProjectionMatrix(projection);
    for (const update of batches) update(frustum, projection, pixelsPerUnit, occlusion);
  };
  onReady?.();
}
