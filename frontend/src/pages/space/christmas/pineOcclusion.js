import { DoubleSide, Matrix4, Vector3 } from "three";
import { createSceneryOcclusion, solidMaterial } from "../sceneryOcclusion";

// A pair of opposite triangle fans with a shared rim forms a closed
// canopy. Only a cylinder INSIDE both fans is solid at every rotation.
// Open branches and models whose index changes with LOD never qualify.
export function canopySections({ geometry, material, local }) {
  const { index, attributes: { position } } = geometry;
  if (!index || index.count > 600 ||
    material.side !== DoubleSide || !solidMaterial(material) || geometry.drawRange.start ||
    geometry.drawRange.count < index.count || !local.equals(new Matrix4())) return [];
  const vertex = i => new Vector3().fromBufferAttribute(position, index.getX(i));
  const sections = [];
  let first, last, peak, base, radius, low, high, angle;
  for (let i = 0; i + 5 < index.count; i += 6) {
    const a = vertex(i), b = vertex(i + 1), top = vertex(i + 2), bottom = vertex(i + 5);
    if (!first) {
      first = last = a;
      peak = top;
      base = bottom;
      radius = low = Infinity;
      high = -Infinity;
      angle = 0;
    }
    const cross = a.z * b.x - a.x * b.z;
    if (cross <= 0 || !last.equals(a) || !a.equals(vertex(i + 4)) || !b.equals(vertex(i + 3)) ||
      !top.equals(peak) || !bottom.equals(base) || top.x || top.z || bottom.x || bottom.z) return [];
    radius = Math.min(radius, cross / Math.hypot(b.x - a.x, b.z - a.z));
    low = Math.min(low, a.y);
    high = Math.max(high, a.y, bottom.y);
    angle += Math.atan2(cross, a.x * b.x + a.z * b.z);
    last = b;
    if (!b.equals(first)) continue;
    if (Math.abs(angle - Math.PI * 2) < 1e-5 && low < peak.y) {
      for (const ratio of [0.7, 0.45]) {
        const max = peak.y - (peak.y - low) * ratio;
        if (max > high + 0.02) sections.push({ radius: radius * ratio, bottom: high + 0.01, top: max - 0.01 });
      }
    }
    first = null;
  }
  return sections;
}

// Only nearby crowns are large enough to justify indexing. They are
// well inside the distance at which the forest starts omitting trees.
const CANOPY_RANGE = 32;

function projectCanopies(index, eye, { patches, sections }) {
  for (const patch of patches.values()) {
    if (patch.bounds.distanceToPoint(eye) > CANOPY_RANGE) continue;
    for (const { center, bounds, matrix } of patch.trees) {
      if (eye.distanceToSquared(center) > CANOPY_RANGE ** 2 || bounds.distanceToPoint(eye) < 1) continue;
      const width = Math.sqrt(matrix.elements[0] ** 2 + matrix.elements[2] ** 2);
      const scale = matrix.elements[5], ground = matrix.elements[13];
      for (const { radius, bottom, top } of sections) {
        index.section(center.x, center.z, width * radius, width * radius, ground + bottom * scale, ground + top * scale);
      }
    }
  }
}

function projectHill(index, eye, { mesh, hill, rings }) {
  const { x, z, radiusX, radiusZ, height } = hill;
  const base = mesh.position.y;
  // From outside the footprint, a ray to a point inside the mound must
  // cross its upper surface. Leave two rings for staggered triangles.
  if (eye.y <= base || ((eye.x - x) / radiusX) ** 2 + ((eye.z - z) / radiusZ) ** 2 <= 1) return;
  for (let r = 0.125; r < 1 - 2 / rings; r += 0.125) {
    const top = base + height * (1 - (r + 2 / rings) ** 2) ** 2;
    index.section(x, z, r * radiusX, r * radiusZ, base, top);
  }
}

export function createForestOcclusion(group, blockers) {
  const index = createSceneryOcclusion({ dense: true });
  const identity = new Matrix4();
  const local = new Matrix4();
  const eye = new Vector3();
  let previous;
  return (camera, walls) => {
    if (!walls?.projectScenery || !camera.isPerspectiveCamera || camera.near > 0.2) return walls;
    if (!walls.toFloor(group.matrixWorld, local).equals(identity)) return;
    let changed = walls.revision !== previous;
    for (const item of blockers) {
      const { mesh, geometry, matrix, hill } = item;
      const active = mesh.visible && mesh.layers.test(camera.layers) && mesh.parent === group &&
        mesh.geometry === geometry && mesh.matrix.equals(matrix) && solidMaterial(mesh.material) &&
        (Boolean(hill) || mesh.material.side === DoubleSide);
      if (active !== item.active) changed = true;
      item.active = active;
    }
    if (changed) {
      previous = walls.revision;
      walls.projectScenery(index);
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(local.copy(group.matrixWorld).invert());
      for (const item of blockers) {
        if (!item.active) continue;
        if (item.hill) projectHill(index, eye, item);
        else projectCanopies(index, eye, item);
      }
    }
    return index;
  };
}
