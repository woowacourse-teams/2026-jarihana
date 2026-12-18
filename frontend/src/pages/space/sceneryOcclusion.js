export function solidMaterial(material) {
  return !material.isShaderMaterial && material.visible && material.depthTest && material.depthWrite && material.colorWrite &&
    !material.transparent && !material.transmission && !material.alphaTest && !material.alphaMap &&
    !material.alphaHash && !material.wireframe && !material.clippingPlanes?.length && !material.displacementMap;
}

// Index the silhouettes of solid surfaces in floor space. Rotating the camera
// only changes the frustum, so a tree's visibility can survive many frames.
export function createSceneryOcclusion({ dense = false } = {}) {
  const bins = dense ? 96 : 24;
  const bin = slope => Math.max(0, Math.min(bins - 1, Math.floor((slope + 1.5) * bins / 3)));
  const sides = Array.from({ length: 4 }, () => Array.from({ length: bins }, () => []));
  const spans = [];
  let eye, count, revision;

  function add(side, left, right, bottom, top, depth) {
    if (left >= right || bottom >= top || (dense && (right < -1.5 || left > 1.5))) return;
    const span = spans[count] ??= {};
    count++;
    span.left = left;
    span.right = right;
    span.bottom = bottom;
    span.top = top;
    span.depth = depth;
    const end = bin(right);
    for (let i = bin(left); i <= end; i++) sides[side][i].push(span);
  }

  function wall({ box: { min, max }, acrossX }) {
    const axis = acrossX ? "z" : "x";
    const span = acrossX ? "x" : "z";
    const near = Math.max(min[axis] - eye[axis], eye[axis] - max[axis]);
    if (near <= 0.5) return;
    // Move slightly inside the near face, never extending over a window.
    const depth = near + Math.min(0.1, (max[axis] - min[axis]) / 2);
    const side = (acrossX ? 0 : 2) + (min[axis] > eye[axis] ? 0 : 1);
    add(side, (min[span] + 0.01 - eye[span]) / depth, (max[span] - 0.01 - eye[span]) / depth,
      (min.y + 0.01 - eye.y) / depth, (max.y - 0.01 - eye.y) / depth, depth);
  }

  // A roof blocks rays through the slab from its near edge to its far
  // edge. Use only the horizontal interval shared by BOTH edges.
  function slab(side, left, right, bottom, top, near, far) {
    near = Math.max(near, 0.5);
    if (far <= near) return;
    // The front portion also covers targets above the far edge and
    // rays that exit through the side before reaching the back.
    const mid = (near + far) / 2;
    add(side, Math.max(left / near, left / mid), Math.min(right / near, right / mid),
      Math.min(bottom / near, bottom / mid), Math.max(top / near, top / mid), mid);
    add(side, Math.max(left / near, left / far), Math.min(right / near, right / far),
      Math.min(bottom / near, bottom / far), Math.max(top / near, top / far), far);
  }

  function roof({ min, max }) {
    const x1 = min.x + 0.01 - eye.x, x2 = max.x - 0.01 - eye.x;
    const z1 = min.z + 0.01 - eye.z, z2 = max.z - 0.01 - eye.z;
    const low = min.y + 0.01 - eye.y, high = max.y - 0.01 - eye.y;
    if (low <= 0 && high >= 0) return;
    slab(0, x1, x2, low, high, z1, z2);
    slab(1, x1, x2, low, high, -z2, -z1);
    slab(2, z1, z2, low, high, x1, x2);
    slab(3, z1, z2, low, high, -x2, -x1);
  }

  // Cross sections are INSIDE the solid, unlike a mesh's bounding box.
  function section(x, z, radiusX, radiusZ, bottom, top) {
    const dx = x - eye.x, dz = z - eye.z;
    const ax = Math.abs(dx), az = Math.abs(dz);
    if (az > 0.5) add(dz > 0 ? 0 : 1, (dx - radiusX) / az, (dx + radiusX) / az,
      (bottom - eye.y) / az, (top - eye.y) / az, az);
    if (ax > 0.5) add(dx > 0 ? 2 : 3, (dz - radiusZ) / ax, (dz + radiusZ) / ax,
      (bottom - eye.y) / ax, (top - eye.y) / ax, ax);
  }

  function covered(list, near, left, right, bottom, top) {
    // Join overlapping vertical intervals only when each spans the full
    // width of the target. An opening between them must stay visible.
    let start;
    do {
      start = bottom;
      for (const span of list) {
        if (span.depth < near && span.left < left && span.right > right &&
          span.bottom < bottom && span.top > bottom) {
          if (span.top > top) return true;
          bottom = span.top;
        }
      }
    } while (bottom > start);
    return false;
  }

  function along(axis, a, b, low, high, c, d) {
    const near = Math.max(c, -d);
    if (near <= 0.5) return false;
    const list = sides[axis + (c > 0 ? 0 : 1)][bin((a + b) / Math.abs(c + d))];
    if (!list.length) return false;
    const far = Math.max(d, -c);
    return covered(list, near, Math.min(a / near, a / far), Math.max(b / near, b / far),
      Math.min(low / near, low / far), Math.max(high / near, high / far));
  }

  function behind({ min, max }) {
    const x1 = min.x - eye.x, x2 = max.x - eye.x, z1 = min.z - eye.z, z2 = max.z - eye.z;
    const low = min.y - eye.y, high = max.y - eye.y;
    // In dense vegetation only query the dominant axis. The secondary
    // axis can have hundreds of grazing sections in its outermost bin.
    if (dense && Math.abs(x1 + x2) > Math.abs(z1 + z2)) return along(2, z1, z2, low, high, x1, x2);
    return along(0, x1, x2, low, high, z1, z2) || (!dense && along(2, z1, z2, low, high, x1, x2));
  }

  return {
    get revision() { return revision; },
    behind,
    reset(position, walls) {
      revision = {};
      eye = position;
      count = 0;
      for (const side of sides) for (const list of side) list.length = 0;
      for (const block of walls) {
        if (!block.active) continue;
        if (block.horizontal) roof(block.box);
        else wall(block);
      }
    },
    section,
    hidden(part) {
      if (part.revision !== revision) {
        part.revision = revision;
        part.hidden = behind(part.bounds);
      }
      return part.hidden;
    }
  };
}
