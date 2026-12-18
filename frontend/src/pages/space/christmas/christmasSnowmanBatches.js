import { Box3, DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4 } from "three";
import { beyondBoxDistance, EVENT_RANGE, fullDrawTarget } from "../roomDrawDistance";

// Each patch already stores its parts in world coordinates. Keep the original
// distance thresholds, but submit visible patches together for each shape.
export function createSnowmanBatches(patches) {
  if (patches.children.length < 2) return;
  const group = new Group();
  const batches = new Map();
  const frustum = new Frustum();
  const projection = new Matrix4();
  const previous = new Matrix4().makeScale(0, 0, 0);
  const projected = new Box3();
  let previousWidth, previousHeight;
  patches.traverse(mesh => {
    if (!mesh.isInstancedMesh) return;
    const key = mesh.geometry.id + ":" + mesh.material.id;
    if (!batches.has(key)) batches.set(key, { sources: [], capacity: 0 });
    const batch = batches.get(key);
    mesh.computeBoundingBox();
    batch.sources.push({ mesh, bounds: mesh.boundingBox });
    batch.capacity += mesh.count;
  });
  for (const batch of batches.values()) {
    const first = batch.sources[0].mesh;
    const mesh = new InstancedMesh(first.geometry, first.material, batch.capacity);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (first.instanceColor) {
      mesh.setColorAt(0, first.material.color);
      mesh.instanceColor.setUsage(DynamicDrawUsage);
    }
    mesh.count = 0;
    batch.mesh = mesh;
    batch.slots = [];
    group.add(mesh);
  }
  group.visible = false;
  return {
    group,
    update(camera, target) {
      group.visible = Boolean(camera);
      patches.visible = !camera;
      if (!camera) {
        // A different camera can change the original patches' distance levels.
        previous.makeScale(0, 0, 0);
        return;
      }
      if (!fullDrawTarget(camera, target)) target = undefined;
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (projection.equals(previous) && previousWidth === target?.width && previousHeight === target?.height) return;
      previousWidth = target?.width;
      previousHeight = target?.height;
      previous.copy(projection);
      frustum.setFromProjectionMatrix(projection);
      for (const patch of patches.children) {
        if (patch.isLOD) patch.update(camera);
      }
      for (const { mesh, sources, slots } of batches.values()) {
        let offset = 0, slot = 0;
        let changed = false;
        for (const part of sources) {
          const source = part.mesh;
          if (!source.parent.visible || !frustum.intersectsObject(source) ||
            (target && beyondBoxDistance(part, EVENT_RANGE, projection, target, projected))) continue;
          // A patch entering or leaving the view shifts the following ranges.
          if (slots[slot] !== source) changed = true;
          if (changed) {
            mesh.instanceMatrix.array.set(source.instanceMatrix.array, offset * 16);
            if (mesh.instanceColor) mesh.instanceColor.array.set(source.instanceColor.array, offset * 3);
            slots[slot] = source;
          }
          offset += source.count;
          slot++;
        }
        slots.length = slot;
        mesh.count = offset;
        if (!changed) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  };
}
