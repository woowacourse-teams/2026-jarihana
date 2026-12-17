import { BufferAttribute, BufferGeometry, FloatType, Frustum, Group, Material, Matrix4, Mesh, Object3D, StaticDrawUsage } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const attributeSizes = { position: 3, normal: 3, color: 3, uv: 2, uv1: 2 };

// Keep custom shaders, moving surfaces, lights and large instance fields on their native path.
function surfaceKey(material) {
  const painted = material?.vertexColors && (material.isMeshLambertMaterial || material.isMeshBasicMaterial);
  if ((!painted && !material?.isMeshStandardMaterial) || material.isMeshPhysicalMaterial || material.transparent ||
    material.alphaTest || material.alphaHash || material.displacementMap ||
    material.envMap || material.clippingPlanes || material.wireframe || material.emissive?.getHex() ||
    Object.keys(material.userData).some(key => key !== "surfaceProfile")) return;
  const program = material.customProgramCacheKey();
  const standard = Material.prototype.onBeforeCompile.toString();
  if (![standard, standard + "|room-diffuse-fill"].includes(program.replace("|room-grid", ""))) return;
  // Never serialize or re-atlas live textures. Only share those with the exact same material.
  if (Object.values(material).some(value => value?.isTexture)) return material.id;
  const surface = material.toJSON();
  delete surface.uuid;
  delete surface.name;
  if (!material.vertexColors) delete surface.color;
  return program + JSON.stringify(surface);
}

function eligible(mesh) {
  if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh || mesh.children.length ||
    mesh.morphTargetInfluences || mesh.customDepthMaterial || mesh.customDistanceMaterial ||
    mesh.onBeforeRender !== Object3D.prototype.onBeforeRender || mesh.onAfterRender !== Object3D.prototype.onAfterRender ||
    !mesh.frustumCulled || !mesh.layers.mask || !mesh.material || Array.isArray(mesh.material) ||
    mesh.userData.roomBulb || mesh.userData.roomGeneralBulb || mesh.userData.roomWindow ||
    mesh.userData.signScroll || mesh.matrixWorld.determinant() <= 0) return false;
  const { index, attributes, drawRange } = mesh.geometry;
  if (!index || drawRange.start !== 0 || drawRange.count < index.count || !attributes.position || !attributes.normal ||
    (mesh.material.vertexColors ? !attributes.color : !attributes.uv || attributes.color)) return false;
  for (const [name, attr] of Object.entries(attributes)) {
    if (attr.itemSize !== attributeSizes[name] || attr.normalized || attr.isInterleavedBufferAttribute ||
      attr.gpuType !== FloatType || !(attr.array instanceof Float32Array) || attr.usage !== StaticDrawUsage) return false;
  }
  if (mesh.isInstancedMesh) {
    if (mesh.instanceColor || mesh.count > 64 || !mesh.count || mesh.instanceMatrix.usage !== StaticDrawUsage) return false;
    const matrix = new Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      if (matrix.determinant() <= 0) return false;
    }
  }
  return true;
}

function createBatch(parts) {
  const first = parts[0];
  const shared = parts.every(mesh => mesh.material === first.material);
  const pieces = [];
  const transform = new Matrix4();
  const entries = parts.map(mesh => {
    const { geometry, material } = mesh;
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    for (let i = 0; i < count; i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, transform);
        transform.premultiply(mesh.matrixWorld);
      } else transform.copy(mesh.matrixWorld);
      const piece = new BufferGeometry().copy(geometry).applyMatrix4(transform);
      if (!shared && !material.vertexColors) {
        const colors = new Float32Array(piece.attributes.position.count * 3);
        for (let j = 0; j < colors.length; j += 3) material.color.toArray(colors, j);
        piece.setAttribute("color", new BufferAttribute(colors, 3));
      }
      pieces.push(piece);
    }
    return { mesh, geometry, material, color: material.color.clone(), matrix: mesh.matrixWorld.clone(),
      version: material.version, instances: mesh.instanceMatrix?.version, count, shown: false };
  });
  const geometry = mergeGeometries(pieces);
  const material = shared ? first.material : first.material.clone();
  if (!shared) {
    if (!material.vertexColors) material.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    material.onBeforeCompile = first.material.onBeforeCompile;
    material.customProgramCacheKey = first.material.customProgramCacheKey;
  }
  const batch = new Mesh(geometry, [material]);
  batch.frustumCulled = false;
  batch.receiveShadow = first.receiveShadow;
  batch.renderOrder = first.renderOrder;
  batch.layers.mask = first.layers.mask;
  batch.visible = false;
  batch.userData.visitBatchEntries = entries;
  let start = 0;
  for (const entry of entries) {
    entry.start = start;
    entry.length = entry.geometry.index.count * entry.count;
    start += entry.length;
  }
  return { batch, entries, shared };
}

function canDraw(entry, scene, camera, frustum) {
  const { mesh, material } = entry;
  // A screen can gain a video child after the scenery was batched.
  if (mesh.children.length || !mesh.visible || !mesh.layers.test(camera.layers) || mesh.material !== material || !material.visible ||
    material.transparent || material.version !== entry.version ||
    !material.color.equals(entry.color) || mesh.geometry !== entry.geometry || !mesh.matrixWorld.equals(entry.matrix) ||
    (mesh.isInstancedMesh && (mesh.count !== entry.count || mesh.instanceMatrix.version !== entry.instances))) return false;
  for (let node = mesh.parent; node !== scene; node = node.parent) if (!node?.visible) return false;
  return frustum.intersectsObject(mesh);
}

// The original scene remains authoritative for picking, shadows, outlines and editing.
// Draw contiguous visible ranges from immutable buffers. Re-uploading the indices while
// turning the camera can stall the GPU even when it saves a few extra draw calls.
export function createVisitBatches(scene, ...roots) {
  const bins = new Map(), surfaces = new Map();
  for (const root of roots) root?.traverse(mesh => {
    if (!eligible(mesh)) return;
    if (!surfaces.has(mesh.material)) surfaces.set(mesh.material, surfaceKey(mesh.material));
    const surface = surfaces.get(mesh.material);
    if (surface == null) return;
    const key = [surface, mesh.receiveShadow, mesh.renderOrder, mesh.layers.mask, Object.keys(mesh.geometry.attributes).sort()].join(":");
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(mesh);
  });
  const group = new Group();
  // Keep 16-bit indices for static scenery.
  const batches = [];
  for (const parts of bins.values()) {
    let chunk = [], vertices = 0;
    for (const mesh of parts) {
      const size = mesh.geometry.attributes.position.count * (mesh.isInstancedMesh ? mesh.count : 1);
      if (size > 65535) continue;
      if (vertices + size > 65535) {
        if (chunk.length > 1) batches.push(createBatch(chunk));
        chunk = [];
        vertices = 0;
      }
      chunk.push(mesh);
      vertices += size;
    }
    if (chunk.length > 1) batches.push(createBatch(chunk));
  }
  for (const { batch } of batches) group.add(batch);
  const frustum = new Frustum(), projection = new Matrix4(), masked = [];
  function restore() {
    group.removeFromParent();
    for (const mesh of masked) mesh.visible = true;
    masked.length = 0;
  }
  return {
    show(camera) {
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { batch, entries } of batches) {
        let changed = false;
        for (const entry of entries) {
          const shown = canDraw(entry, scene, camera, frustum);
          if (shown) {
            entry.mesh.visible = false;
            masked.push(entry.mesh);
          }
          if (entry.shown !== shown) changed = true;
          entry.shown = shown;
        }
        if (!changed) continue;
        const { geometry } = batch;
        geometry.clearGroups();
        let range;
        for (const entry of entries) {
          if (!entry.shown) range = undefined;
          else if (range) range.count += entry.length;
          else {
            geometry.addGroup(entry.start, entry.length, 0);
            range = geometry.groups.at(-1);
          }
        }
        batch.visible = geometry.groups.length > 0;
      }
      scene.add(group);
    },
    restore,
    dispose() {
      restore();
      for (const { batch, shared } of batches) {
        batch.geometry.dispose();
        if (!shared) batch.material[0].dispose();
      }
    }
  };
}
