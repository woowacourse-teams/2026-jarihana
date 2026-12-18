import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { canCluster, clusterGeometry, fitsFarDetail, withDetailIndex } from "../roomDetail";
import { beyondDrawDistance, TREE_RANGE } from "../roomDrawDistance";
import { canopySections, createForestOcclusion } from "./pineOcclusion";
import { loadSimplifier } from "../loadSimplifier";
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

const MAX_WIDTH = 1.15;

function distantGeometry(geometry, simplifier, error, triangles) {
  const { index, attributes: { position } } = geometry;
  if (!simplifier || !index || index.count < 900 || !(position.array instanceof Float32Array)
    || position.isInterleavedBufferAttribute) return geometry;
  // Allocate the same absolute error across the trunk and smaller clusters of leaves.
  const [indices] = simplifier.simplify(index.array, position.array, 3,
    3 * Math.min(triangles, Math.floor(index.count / 15)), error, ["Permissive", "ErrorAbsolute"]);
  if (indices.length < 3 || indices.length >= index.count) return geometry;
  return withDetailIndex(geometry, new THREE.BufferAttribute(indices, 1));
}

function addPineInstances(group, model, pines, simplifier, blockers) {
  model.updateMatrixWorld();
  const bounds = new THREE.Box3().setFromObject(model, true);
  const height = bounds.max.y - bounds.min.y;
  const plant = new THREE.Object3D();
  const base = new THREE.Matrix4().makeTranslation(0, -bounds.min.y, 0);
  bounds.applyMatrix4(base);
  // Rotating an axis-aligned box around a pine also rotates its empty corners.
  // All vertices (including the distant index) fit inside this vertical cylinder.
  let radiusSquared = 0;
  const point = new THREE.Vector3();
  model.traverse(part => {
    if (!part.isMesh) return;
    const positions = part.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
      radiusSquared = Math.max(radiusSquared, point.x ** 2 + point.z ** 2);
    }
  });
  const radius = Math.sqrt(radiusSquared);
  const trees = pines.map(([x, z, treeHeight, ground]) => {
    const turn = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    const variation = turn - Math.floor(turn);
    const scale = treeHeight / height;
    const width = scale * (0.95 + variation * (MAX_WIDTH - 0.95));
    plant.position.set(x, ground, z);
    plant.scale.set(width, scale, width);
    plant.rotation.y = variation * Math.PI * 2;
    plant.updateMatrix();
    const box = bounds.clone().applyMatrix4(plant.matrix);
    const extent = width * radius + 0.001;
    box.min.x = Math.max(box.min.x, x - extent);
    box.max.x = Math.min(box.max.x, x + extent);
    box.min.z = Math.max(box.min.z, z - extent);
    box.max.z = Math.min(box.max.z, z + extent);
    return {
      matrix: plant.matrix.clone(),
      center: new THREE.Vector3(x, ground + treeHeight / 2, z), height: treeHeight,
      bounds: box,
      tint: new THREE.Color().setScalar(0.83 + variation * 0.17)
    };
  });

  // Nearby trees share a visibility test before the exact per-tree checks.
  // Use the full union, including branches that extend outside the grid cell.
  const patches = new Map();
  const cellSize = 24;
  for (const tree of trees) {
    const key = Math.floor(tree.center.x / cellSize) + ":" + Math.floor(tree.center.z / cellSize);
    if (!patches.has(key)) patches.set(key, { bounds: new THREE.Box3(), trees: [] });
    const patch = patches.get(key);
    patch.bounds.union(tree.bounds);
    patch.trees.push(tree);
  }
  const parts = [];
  let farError = 0;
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
    // Include the widest placement in the bound, not only a unit-scale tree.
    const localHeight = height / (local.getMaxScaleOnAxis() * MAX_WIDTH);
    const distant = distantGeometry(geometry, simplifier, localHeight * 0.065, 38);
    const middle = distant === geometry ? geometry : distantGeometry(geometry, simplifier, localHeight * 0.018, 120);
    const candidate = canCluster(part) && clusterGeometry(geometry, simplifier, 36);
    let tiny = distant;
    const elements = distant.index ?? distant.attributes.position;
    if (candidate && candidate.index.count < elements.count * 0.8) {
      tiny = withDetailIndex(geometry, candidate.index);
      farError = Math.max(farError, candidate.error / localHeight);
    }
    parts.push({ geometry, middle, distant, tiny, material, local });
  });

  function createBatch(level, order) {
    const transforms = [];
    const meshes = parts.map(part => {
      const { material, local } = part;
      const instances = new THREE.InstancedMesh(part[level], material, trees.length);
      instances.frustumCulled = false;
      // The opaque forest surrounds the room. Draw it behind the foreground
      // and nearer foliage so the depth buffer can reject hidden fragments.
      instances.renderOrder = order;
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
      instances.raycast = level === "geometry" ? forestRaycast(instances, trees, local) : () => {};
      group.add(instances);
      return instances;
    });
    // One representative mesh per batch avoids counting the same tree's parts twice.
    if (meshes.length) meshes[0].userData.treeLod = meshes[0].geometry === parts[0].geometry ? 0 : 1;
    return { meshes, transforms, slots: [], count: 0, changed: false };
  }

  const near = createBatch("geometry", 0.5);
  const middle = parts.some(part => part.middle.index?.count < part.geometry.index?.count * 0.9 &&
    part.middle.index.count > part.distant.index.count) && createBatch("middle", 0.55);
  const far = parts.some(part => part.distant !== part.geometry) && createBatch("distant", 0.6);
  const tiny = parts.some(part => part.tiny !== part.distant) && createBatch("tiny", 0.7);
  const batches = [near, middle, far, tiny].filter(Boolean);
  if (batches.length === 1) {
    parts.forEach((part, i) => {
      const sections = canopySections(part);
      const mesh = near.meshes[i];
      if (sections.length) blockers.push({ mesh, geometry: part.geometry, matrix: mesh.matrix.clone(), sections, patches });
    });
  }
  const matrix = new THREE.Matrix4();
  return (frustum, projection, pixelsPerUnit, occlusion) => {
    for (const batch of batches) {
      batch.count = 0;
      batch.changed = false;
    }
    for (const patch of patches.values()) {
      if (patch.trees.length >= 8 && (!frustum.intersectsBox(patch.bounds) || occlusion?.hidden(patch))) continue;
      for (const tree of patch.trees) {
        if (!frustum.intersectsBox(tree.bounds)) continue;
        if (occlusion?.hidden(tree)) continue;
        if (far || tiny || occlusion) {
          // Clip-space w is depth in perspective and 1 for an orthographic camera.
          const { x, y, z } = tree.center;
          const e = projection.elements;
          const depth = e[3] * x + e[7] * y + e[11] * z + e[15];
          // Hysteresis avoids flicker when hovering at the detail boundary.
          const height = depth > 0 ? tree.height * pixelsPerUnit / depth : Infinity;
          if (occlusion && beyondDrawDistance(tree, TREE_RANGE, depth, height)) continue;
          const fartherAway = depth - tree.height / 2 >= 8;
          const middleLimit = fartherAway ? (tree.middle ? 320 : 285) : (tree.middle ? 192 : 172);
          const farLimit = fartherAway ? (tree.distant ? 220 : 195) : (tree.distant ? 112 : 96);
          tree.middle = Boolean(middle) && height < middleLimit;
          tree.distant = Boolean(far) && height < farLimit;
          tree.tiny = Boolean(tiny) && (fartherAway
            ? height < (tree.tiny ? 152 : 132) && height * farError < (tree.tiny ? 9 : 7.5)
            : fitsFarDetail(height, height * farError, tree.tiny));
        }
        const batch = tree.tiny ? tiny : tree.distant ? far : tree.middle ? middle : near;
        const index = batch.count++;
        if (batch.slots[index] === tree) continue;
        batch.slots[index] = tree;
        batch.changed = true;
        for (const { instances, local } of batch.transforms) {
          instances.setMatrixAt(index, matrix.multiplyMatrices(tree.matrix, local));
          instances.setColorAt(index, tree.tint);
        }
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

export async function addChristmasForest(group, pines, onReady, terrain = []) {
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
  const blockers = [...terrain];
  models.forEach((model, index) => {
    if (!model) return;
    if (locations[index].length) batches.push(addPineInstances(group, model, locations[index], simplifier, blockers));
    else disposeObject(model);
  });
  const previous = new THREE.Matrix4().makeScale(0, 0, 0);
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const forestOcclusion = createForestOcclusion(group, blockers);
  let previousScale, previousOcclusion, previousRevision;
  group.userData.updateForest = (camera, height = Infinity, walls) => {
    const occlusion = forestOcclusion(camera, walls);
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    const pixelsPerUnit = height * camera.projectionMatrix.elements[5] * group.matrixWorld.getMaxScaleOnAxis() / 2;
    if (pixelsPerUnit === previousScale && occlusion === previousOcclusion &&
      occlusion?.revision === previousRevision && projection.equals(previous)) return;
    previousRevision = occlusion?.revision;
    previousOcclusion = occlusion;
    previousScale = pixelsPerUnit;
    previous.copy(projection);
    frustum.setFromProjectionMatrix(projection);
    for (const update of batches) update(frustum, projection, pixelsPerUnit, occlusion);
  };
  onReady?.();
}
