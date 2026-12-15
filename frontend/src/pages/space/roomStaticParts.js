import { InstancedMesh } from "three";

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
    // Room boxes have the same grid and face UVs for each set of dimensions.
    // Other shapes must already share the very same geometry.
    const shape = geometry.type === "RoundedBoxGeometry" ? JSON.stringify(geometry.parameters) : geometry.id;
    const key = [parent.id, material.id, shape, mesh.castShadow, mesh.receiveShadow, mesh.layers.mask, mesh.renderOrder].join(":");
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(mesh);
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
