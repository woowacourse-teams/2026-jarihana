import { BufferAttribute, Matrix4, Uint16BufferAttribute, Vector3 } from "three";
import { farIndexCount, fitsDetail, largestInstanceScale, simplifyGeometry, withDetailIndex } from "../roomDetail";

// The fixed body's surfaces are regular grids. Reuse their sculpted positions, normals
// and texture coordinates, connecting fewer samples when small on screen.
function gridIndex(columns, rows, across, down, { reverse, poles } = {}) {
  if (!Number.isInteger(across) || !Number.isInteger(down) || across < 1 || down < 1 ||
    across > columns || down > rows ||
    (columns + 1) * (rows + 1) > 65536) return null;
  const indices = [];
  // Round to existing samples, including both ends of the UV seam.
  for (let y = 0; y < down; y++) {
    const top = Math.round(y * rows / down) * (columns + 1);
    const bottom = Math.round((y + 1) * rows / down) * (columns + 1);
    for (let x = 0; x < across; x++) {
      const left = Math.round(x * columns / across);
      const right = Math.round((x + 1) * columns / across);
      const a = top + left, b = bottom + left, c = top + right, d = bottom + right;
      if (reverse) indices.push(a, c, b, b, c, d);
      else {
        if (!poles || y > 0) indices.push(a, b, c);
        if (!poles || y + 1 < down) indices.push(b, d, c);
      }
    }
  }
  return new Uint16BufferAttribute(indices, 1);
}

// Keep every strand around the head and the original fringe, including the
// inner layer. At distance we only need every other row between those edges.
function fringeIndex(geometry) {
  const { widthSegments, heightSegments, thetaLength } = geometry.parameters;
  const { columns, edgeRow } = geometry.userData.fringeGrid;
  if (widthSegments !== columns || edgeRow % 2 || heightSegments % 2) return;
  const indices = [];
  for (let y = 0; y < heightSegments;) {
    const step = y >= edgeRow - 2 && y < edgeRow + 2 ? 1 : 2;
    for (let x = 0; x < columns; x++) {
      const top = y * (columns + 1) + x;
      const bottom = top + step * (columns + 1);
      if (y > 0) indices.push(top + 1, top, bottom + 1);
      if (y + step < heightSegments || thetaLength < Math.PI) indices.push(top, bottom, bottom + 1);
    }
    y += step;
  }
  return new Uint16BufferAttribute(indices, 1);
}

// The middle five samples of each rounded box face lie in the same plane.
// Retain every curved edge and the endpoints of the flat span.
function roundedIndex(steps) {
  const indices = [];
  for (let face = 0; face < 6; face++) {
    for (let y = 1; y < steps.length; y++) {
      for (let x = 1; x < steps.length; x++) {
        const a = face * 81 + steps[y - 1] * 9 + steps[x - 1];
        const b = face * 81 + steps[y] * 9 + steps[x - 1];
        const dx = steps[x] - steps[x - 1];
        indices.push(a, b, a + dx, b, b + dx, a + dx);
      }
    }
  }
  return new Uint16BufferAttribute(indices, 1);
}

// Lock the entire hairline. Away from the face the error budget is in
// head coordinates, and normals help retain ridges and curls.
function smallHairIndex(geometry, simplifier) {
  const { index, attributes: { position, normal }, userData: { fringeGrid } } = geometry;
  if (!index || index.count < 1200 || !normal || position.itemSize !== 3 || normal.itemSize !== 3 ||
    position.isInterleavedBufferAttribute || normal.isInterleavedBufferAttribute) return;
  let locked = null;
  if (fringeGrid) {
    const { columns, edgeRow } = fringeGrid;
    locked = new Uint8Array(position.count);
    locked.fill(1, edgeRow * (columns + 1), (edgeRow + 1) * (columns + 1));
  }
  // Keep seams between independently coloured panels closed. At scale 0.3
  // the local error target corresponds to 0.32 px at 235 pixels per unit.
  const [indices] = simplifier.simplifyWithAttributes(index.array, position.array, 3,
    normal.array, 3, [0.04, 0.04, 0.04], locked, farIndexCount(index), 0.0045, ["ErrorAbsolute", "LockBorder"]);
  if (indices.length && indices.length < index.count) return new BufferAttribute(indices, 1);
}

// Reserve the original model throughout a close-up, even for tiny parts.
const CLOSE_PIXELS = 400;
const DISTANT_PIXELS = 130;
const EXIT_RATIO = 0.95;

export function createCrewDetail(shapes, bench) {
  const indices = new Map();
  const small = new Map();
  const tiny = new Map();
  for (const sphere of [shapes.sphere, shapes.soft]) {
    const { widthSegments, heightSegments } = sphere.parameters;
    const soft = sphere === shapes.soft;
    const position = sphere.attributes.position;
    const rings = (across, down) => gridIndex(widthSegments, heightSegments, across, down, { poles: true });
    indices.set(position, rings(widthSegments / 2, heightSegments / 3));
    small.set(position, soft ? rings(12, 8) : rings(8, 6));
    tiny.set(position, soft ? rings(8, 6) : rings(6, 4));
  }
  for (const body of [shapes.sleeve, shapes.trouser, shapes.avatarSweater]) {
    const { points, segments } = body.parameters;
    indices.set(body.attributes.position, gridIndex(points.length - 1, segments, 16, 16));
    small.set(body.attributes.position, gridIndex(points.length - 1, segments, 12, 8));
    tiny.set(body.attributes.position, gridIndex(points.length - 1, segments, 8, 8));
  }
  const { tubularSegments, radialSegments } = shapes.collar.parameters;
  indices.set(shapes.collar.attributes.position, gridIndex(tubularSegments, radialSegments, 32, 5, { reverse: true }));
  small.set(shapes.collar.attributes.position, gridIndex(tubularSegments, radialSegments, 16, 5, { reverse: true }));

  const rounded = shapes.rounded;
  if (rounded?.parameters.widthSegments === 8 && rounded.parameters.heightSegments === 8 && rounded.parameters.depthSegments === 8) {
    indices.set(rounded.attributes.position, roundedIndex([0, 1, 2, 6, 7, 8]));
    small.set(rounded.attributes.position, roundedIndex([0, 2, 6, 8]));
  }

  // Avoid the general simplifier on faces. Sample the same UV grid and
  // vertex colours, keeping the poles, seam and one texture per instance.
  const faceIndex = gridIndex(40, 32, 20, 16, { poles: true });
  const smallFaceIndex = gridIndex(40, 32, 16, 12, { poles: true });
  const tinyFaceIndex = gridIndex(40, 32, 10, 8, { poles: true });
  // Prepare one shared body shape at a time, never during camera movement.
  const pending = [shapes.collar, shapes.avatarSweater, shapes.soft, shapes.sphere];
  const fine = new Map();
  const matrix = new Matrix4();
  const sculpted = new Map();
  const hairIndices = new Map();
  const levels = new Map();
  const parts = [];
  const cameraLocal = new Vector3();
  const previousEye = new Vector3();
  let previousScale, previousOrthographic;
  return {
    prepareShape(simplifier) {
      if (!simplifier || !pending.length) return;
      const shape = pending.pop();
      const detail = simplifyGeometry(shape, simplifier);
      if (detail) fine.set(shape.attributes.position, detail);
    },
    // At most one figure per frame. Never simplify on a camera movement.
    prepareHair(avatar, simplifier) {
      if (!simplifier) return;
      for (const mesh of avatar.children) {
        if (!mesh.isInstancedMesh || !mesh.userData.avatarMaterial?.startsWith("hair")) continue;
        const { geometry } = mesh;
        if (!sculpted.has(geometry)) sculpted.set(geometry, smallHairIndex(geometry, simplifier));
      }
    },
    add(mesh) {
      if (!mesh.isInstancedMesh) return;
      const original = mesh.geometry;
      const position = original.attributes.position;
      if (mesh.userData.avatarMaterial === "hairCrown" && original.type === "SphereGeometry" &&
        original.userData.fringeGrid && !indices.has(position)) {
        const { widthSegments, heightSegments, thetaLength } = original.parameters;
        const key = [widthSegments, heightSegments, thetaLength, original.userData.fringeGrid.edgeRow].join(":");
        if (!hairIndices.has(key)) hairIndices.set(key, fringeIndex(original));
        indices.set(position, hairIndices.get(key));
      }
      const face = mesh.userData.avatarMaterial === "complexion" && original.type === "SphereGeometry" &&
        original.parameters.widthSegments === 40 && original.parameters.heightSegments === 32 &&
        original.index?.count === 40 * 31 * 6 && position.count === 41 * 33;
      let level = levels.get(original);
      if (!level) {
        // Different hair colours can share the same vertices but not the same triangles.
        const index = face ? faceIndex : sculpted.get(original) ?? indices.get(position);
        if (!index) return;
        const reduced = withDetailIndex(original, index);
        const farIndex = face ? smallFaceIndex : small.get(position);
        const distant = farIndex ? withDetailIndex(original, farIndex) : reduced;
        const tinyIndex = face ? tinyFaceIndex : tiny.get(position);
        const smallest = tinyIndex && withDetailIndex(original, tinyIndex);
        const limit = sculpted.get(original) ? 235 : original.userData.fringeGrid ? 130 : 300;
        const detail = fine.get(position);
        const close = detail && withDetailIndex(original, detail.index);
        level = { original, reduced, distant, smallest, limit, close, error: detail?.error };
        levels.set(original, level);
      }
      // A bounding sphere around seven neighbours can reach the viewer
      // even when all their hands are still metres away.
      mesh.computeBoundingBox();
      const instanceScale = largestInstanceScale(mesh, matrix);
      const error = level.close ? instanceScale * level.error : 0;
      // A 20-sided face has less than 0.35 px of circular silhouette error
      // at 26 px radius. Use the largest instance in the entire batch.
      if (!original.boundingSphere) original.computeBoundingSphere();
      const radius = original.boundingSphere.radius * instanceScale;
      let limit = level.limit, farLimit = DISTANT_PIXELS, tinyLimit = 0;
      if (face) {
        limit = Math.min(limit, 26 / radius);
        farLimit = Math.min(limit, 16 / radius);
        tinyLimit = Math.min(farLimit, 10 / radius);
      } else if (position === shapes.sphere.attributes.position) {
        farLimit = Math.min(245, Math.max(DISTANT_PIXELS, 7 / radius));
        tinyLimit = Math.min(farLimit, 6.5 / radius);
      } else if (position === shapes.soft.attributes.position) {
        farLimit = Math.min(230, Math.max(DISTANT_PIXELS, 20 / radius));
        tinyLimit = Math.max(DISTANT_PIXELS, Math.min(farLimit, 11 / radius));
      } else if (level.smallest) {
        // Keep extra samples along a bent knee or elbow even when the
        // whole row is small. Both levels share the original bend data.
        farLimit = Math.min(215, Math.max(DISTANT_PIXELS, 23 / radius));
        tinyLimit = Math.min(165, 18 / radius);
      } else if (level.distant !== level.reduced) {
        farLimit = Math.max(farLimit, Math.min(185, 21 / radius));
      }
      parts.push({ mesh, ...level, error, limit, farLimit, tinyLimit });
      previousScale = undefined;
    },
    update(camera, height) {
      bench.worldToLocal(cameraLocal.copy(camera.position));
      const pixelsPerUnit = height * camera.projectionMatrix.elements[5] / 2;
      const orthographic = camera.isOrthographicCamera;
      // Looking around without moving doesn't change the distance to any figure.
      const scale = pixelsPerUnit * bench.matrixWorld.getMaxScaleOnAxis();
      if (scale === previousScale && orthographic === previousOrthographic && cameraLocal.equals(previousEye)) return;
      previousEye.copy(cameraLocal);
      previousScale = scale;
      previousOrthographic = orthographic;
      for (const { mesh, original, reduced, distant, smallest, limit, farLimit, tinyLimit, close, error } of parts) {
        const pixels = orthographic ? scale : scale / mesh.boundingBox.distanceToPoint(cameraLocal);
        // A narrow overlap avoids toggling detail when walking along a boundary.
        const near = mesh.geometry === original || mesh.geometry === close ? limit * EXIT_RATIO : limit;
        const far = mesh.geometry === distant || mesh.geometry === smallest ? farLimit : farLimit * EXIT_RATIO;
        const tiny = mesh.geometry === smallest ? tinyLimit : tinyLimit * EXIT_RATIO;
        if (pixels < near) {
          if (smallest && pixels < tiny) mesh.geometry = smallest;
          else mesh.geometry = pixels < far ? distant : reduced;
        } else {
          const active = mesh.geometry === close;
          const threshold = active ? CLOSE_PIXELS : CLOSE_PIXELS * EXIT_RATIO;
          mesh.geometry = close && pixels < threshold && fitsDetail(pixels * error, active) ? close : original;
        }
      }
    },
    dispose() {
      for (const { mesh, original } of parts) mesh.geometry = original;
      for (const { reduced, distant, smallest, close } of levels.values()) {
        smallest?.dispose();
        close?.dispose();
        if (distant !== reduced) distant.dispose();
        reduced.dispose();
      }
    }
  };
}
