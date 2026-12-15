import { InstancedMesh } from "three";

function sameAttribute(a, b) {
  return a === b || (a && b && !a.isInterleavedBufferAttribute && !b.isInterleavedBufferAttribute &&
    a.itemSize === b.itemSize && a.normalized === b.normalized && a.gpuType === b.gpuType &&
    a.array.constructor === b.array.constructor && a.array.length === b.array.length &&
    a.array.every((value, i) => value === b.array[i]));
}

// Constructor parameters do not account for UV edits or baked transforms.
function sameGeometry(a, b) {
  if (a === b) return true;
  const attributes = Object.keys(a.attributes);
  return a.drawRange.start === b.drawRange.start && a.drawRange.count === b.drawRange.count &&
    sameAttribute(a.index, b.index) && attributes.length === Object.keys(b.attributes).length &&
    attributes.every(name => sameAttribute(a.attributes[name], b.attributes[name]));
}

// Run after the per-face occlusion bake. Only plain, fixed siblings may share a draw.
// Keep named parts, interactive surfaces and per-object atlas coordinates independent.
export function batchRoomDetails(root) {
  const batches = new Map();
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length ||
      mesh.name || !mesh.visible || !mesh.matrixAutoUpdate || !mesh.frustumCulled ||
      mesh.morphTargetInfluences || mesh.customDepthMaterial || mesh.customDistanceMaterial ||
      Object.keys(mesh.userData).length) return;
    const { geometry, material, parent } = mesh;
    if (!parent || !material?.isMeshStandardMaterial || material.transparent || geometry.hasAttribute("uv1")) return;
    const primitive = ["RoundedBoxGeometry", "BoxGeometry", "CylinderGeometry"].includes(geometry.type);
    const shape = primitive ? geometry.type + JSON.stringify(geometry.parameters) : geometry.id;
    const key = [parent.id, material.id, shape, mesh.castShadow, mesh.receiveShadow, mesh.layers.mask, mesh.renderOrder].join(":");
    if (!batches.has(key)) batches.set(key, []);
    const group = batches.get(key);
    if (!group.length || sameGeometry(geometry, group[0].geometry)) group.push(mesh);
  });
  for (const parts of batches.values()) {
    if (parts.length < 2 || parts.some(part => part.scale.x <= 0 || part.scale.y <= 0 || part.scale.z <= 0)) continue;
    const [first] = parts;
    const batch = new InstancedMesh(first.geometry, first.material, parts.length);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.layers.mask = first.layers.mask;
    batch.renderOrder = first.renderOrder;
    first.parent.add(batch);
    parts.forEach((part, index) => {
      part.updateMatrix();
      batch.setMatrixAt(index, part.matrix);
      part.removeFromParent();
    });
  }
}
