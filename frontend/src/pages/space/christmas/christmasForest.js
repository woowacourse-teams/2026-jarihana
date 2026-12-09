import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObject } from "../roomModels";

const FOREST_ASSETS = [
  "/game-assets/christmas/toolbench-snowy-pine.glb",
  "/game-assets/christmas/quaternius-snowy-pine.glb"
];

function addPineInstances(group, model, pines) {
  model.updateMatrixWorld();
  const bounds = new THREE.Box3().setFromObject(model, true);
  const height = bounds.max.y - bounds.min.y;
  const plant = new THREE.Object3D();
  const base = new THREE.Matrix4().makeTranslation(0, -bounds.min.y, 0);
  const geometryMatrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  const patches = new Map();
  for (const pine of pines) {
    const [x, z] = pine;
    const key = `${Math.floor(x / 48)},${Math.floor(z / 48)}`;
    if (!patches.has(key)) patches.set(key, []);
    patches.get(key).push(pine);
  }

  model.traverse((part) => {
    if (!part.isMesh) return;
    const material = part.material;
    const isSnow = material.name === "Snow";
    if (isSnow) material.color.set("#dae9f2");
    material.metalness = 0;
    material.roughness = 0.9;
    material.emissive.copy(material.color);
    material.emissiveIntensity = isSnow ? 0.24 : 0.09;

    geometryMatrix.multiplyMatrices(base, part.matrixWorld);
    for (const patch of patches.values()) {
      const instances = new THREE.InstancedMesh(part.geometry, material, patch.length);
      patch.forEach(([x, z, treeHeight, ground], index) => {
        const turn = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        const variation = turn - Math.floor(turn);
        const scale = treeHeight / height;
        const width = scale * (0.95 + variation * 0.2);
        plant.position.set(x, ground, z);
        plant.scale.set(width, scale, width);
        plant.rotation.y = variation * Math.PI * 2;
        plant.updateMatrix();
        instances.setMatrixAt(index, plant.matrix.multiply(geometryMatrix));
        instances.setColorAt(index, tint.setScalar(0.83 + variation * 0.17));
      });
      instances.computeBoundingSphere();
      group.add(instances);
    }
  });
}

export async function addChristmasForest(group, pines, onReady) {
  if (!pines.length) return;
  const loader = new GLTFLoader();
  const results = await Promise.allSettled(FOREST_ASSETS.map((path) => loader.loadAsync(path)));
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
  models.forEach((model, index) => {
    if (!model) return;
    if (locations[index].length) addPineInstances(group, model, locations[index]);
    else disposeObject(model);
  });
  onReady?.();
}
