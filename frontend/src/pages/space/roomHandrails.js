// Each blueprint point is [x, walking surface height, z]. Adjacent points share a post.
const paths = new WeakMap();
const railRadius = 0.035;

function segments(layout) {
  let result = paths.get(layout);
  if (!result) {
    result = (layout.handrails ?? []).flatMap(({ points }) => points.slice(1).map(([x, y, z], i) => {
      const [ax, ay, az] = points[i];
      return { ax, ay, az, dx: x - ax, dy: y - ay, dz: z - az };
    }));
    paths.set(layout, result);
  }
  return result;
}

export function touchesHandrail(layout, position, radius, height) {
  return segments(layout).some(({ ax, ay, az, dx, dy, dz }) => {
    const x = position.x - ax, z = position.z - az;
    const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)));
    const base = ay + t * dy;
    return position.y + height > base + 0.05 && position.y < base + 1.02 &&
      (x - t * dx) ** 2 + (z - t * dz) ** 2 < (radius + railRadius) ** 2;
  });
}

export function handrailCrossesFootprint(layout, bounds) {
  // Separate a segment and a rectangle on X, Z, or the segment's normal.
  const halfX = (bounds.maxX - bounds.minX) / 2 + railRadius;
  const halfZ = (bounds.maxZ - bounds.minZ) / 2 + railRadius;
  return segments(layout).some(({ ax, az, dx, dz }) => {
    const x = (bounds.minX + bounds.maxX - dx) / 2 - ax;
    const z = (bounds.minZ + bounds.maxZ - dz) / 2 - az;
    return Math.abs(x) <= halfX + Math.abs(dx) / 2 && Math.abs(z) <= halfZ + Math.abs(dz) / 2 &&
      Math.abs(x * dz - z * dx) <= halfX * Math.abs(dz) + halfZ * Math.abs(dx);
  });
}
