import { Box3, DynamicDrawUsage, Frustum, InstancedMesh, Matrix4 } from "three";

// Adjacent placements usually belong to the same planter or wall. Limit the
// number of frustum tests even for a batch containing thousands of leaves.
export function createInstanceVisibility(mesh) {
  const { geometry, instanceMatrix, count } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const matrix = new Matrix4();
  const bounds = new Box3();
  const blocks = [];
  // Keep expensive furniture separate. Cheap leaves share a test with neighbours.
  const elements = geometry.index?.count ?? geometry.attributes.position.count;
  const size = Math.max(Math.ceil(count / 160), elements >= 900 || mesh.userData.roomFurnishing ? 1 : 8);
  for (let start = 0; start < count; start += size) {
    const box = new Box3();
    const end = Math.min(count, start + size);
    for (let i = start; i < end; i++) {
      mesh.getMatrixAt(i, matrix);
      box.union(bounds.copy(geometry.boundingBox).applyMatrix4(matrix));
    }
    blocks.push({ box, start, end, offset: -1 });
  }

  const frustum = new Frustum();
  let previous;
  const subset = new InstancedMesh(geometry, mesh.material, count);
  subset.userData.lodSourceMesh = mesh;
  if (mesh.userData.avatarMaterial) subset.userData.avatarMaterial = mesh.userData.avatarMaterial;
  subset.instanceMatrix.setUsage(DynamicDrawUsage);
  subset.matrixAutoUpdate = subset.matrixWorldAutoUpdate = subset.frustumCulled = false;
  let colors = mesh.instanceColor, colorVersion;
  if (colors) subset.instanceColor = colors.clone().setUsage(DynamicDrawUsage);

  return {
    apply(projection, occlusion) {
      if (Boolean(mesh.instanceColor) !== Boolean(colors)) return;
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(projection, mesh.matrixWorld));
      if (occlusion) occlusion.toFloor(mesh.matrixWorld, matrix);
      if (occlusion && !previous?.equals(matrix)) {
        previous ??= new Matrix4();
        previous.copy(matrix);
        for (const block of blocks) {
          block.bounds ??= new Box3();
          block.bounds.copy(block.box).applyMatrix4(matrix);
          block.revision = undefined;
        }
      }
      const range = occlusion?.blockRange(mesh);
      let visible = 0;
      for (const block of blocks) {
        block.visible = frustum.intersectsBox(block.box) && !occlusion?.hidden(block)
          && !(range && occlusion.distantBlock(block, range));
        if (block.visible) visible += block.end - block.start;
      }
      if (visible === count) return;
      mesh.visible = false;
      if (!visible) return;

      // Reuse unchanged spans. Painting a flower bed only changes its colors.
      const recolor = colors !== mesh.instanceColor || colorVersion !== mesh.instanceColor?.version;
      colors = mesh.instanceColor;
      colorVersion = colors?.version;
      let changed = false, offset = 0;
      for (const block of blocks) {
        if (!block.visible) {
          block.offset = -1;
          continue;
        }
        const moved = block.offset !== offset;
        if (moved || recolor) {
          for (let i = block.start; i < block.end; i++) {
            const slot = offset + i - block.start;
            if (moved) subset.instanceMatrix.copyAt(slot, instanceMatrix, i);
            if (colors) subset.instanceColor.copyAt(slot, colors, i);
          }
          if (moved) changed = true;
          block.offset = offset;
        }
        offset += block.end - block.start;
      }
      if (changed) subset.instanceMatrix.needsUpdate = true;
      if (colors && (changed || recolor)) subset.instanceColor.needsUpdate = true;
      subset.count = visible;
      subset.geometry = mesh.geometry;
      subset.material = mesh.material;
      subset.receiveShadow = mesh.receiveShadow;
      subset.layers.mask = mesh.layers.mask;
      subset.renderOrder = mesh.renderOrder;
      subset.matrixWorld.copy(mesh.matrixWorld);
      mesh.parent.add(subset);
    },
    restore() {
      subset.removeFromParent();
      mesh.visible = true;
    },
    dispose() { subset.dispose(); }
  };
}
