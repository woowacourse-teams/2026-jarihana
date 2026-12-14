import { BufferGeometry, Uint16BufferAttribute, Vector3 } from "three";

// The fixed body's surfaces are regular grids. Reuse their sculpted positions, normals
// and texture coordinates, connecting fewer samples when small on screen.
function gridIndex(columns, rows, stepX, stepY, reverse = false) {
  if (columns % stepX || rows % stepY || (columns + 1) * (rows + 1) > 65536) return null;
  const indices = [];
  for (let y = 0; y < rows; y += stepY) {
    for (let x = 0; x < columns; x += stepX) {
      const a = y * (columns + 1) + x;
      const b = a + stepY * (columns + 1);
      if (reverse) indices.push(a, a + stepX, b, b, a + stepX, b + stepX);
      else indices.push(a, b, a + stepX, b, b + stepX, a + stepX);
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
function roundedIndex() {
  const indices = [];
  const steps = [0, 1, 2, 6, 7, 8];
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

export function createCrewDetail(shapes, bench) {
  const indices = new Map();
  for (const sphere of [shapes.sphere, shapes.soft]) {
    const { widthSegments, heightSegments } = sphere.parameters;
    indices.set(sphere.attributes.position, gridIndex(widthSegments, heightSegments, 2, 3));
  }
  for (const body of [shapes.sleeve, shapes.trouser, shapes.avatarSweater]) {
    const { points, segments } = body.parameters;
    indices.set(body.attributes.position, gridIndex(points.length - 1, segments, 3, 2));
  }
  const { tubularSegments, radialSegments } = shapes.collar.parameters;
  indices.set(shapes.collar.attributes.position, gridIndex(tubularSegments, radialSegments, 3, 2, true));

  const rounded = shapes.rounded;
  if (rounded?.parameters.widthSegments === 8 && rounded.parameters.heightSegments === 8 && rounded.parameters.depthSegments === 8) {
    indices.set(rounded.attributes.position, roundedIndex());
  }

  const hairIndices = new Map();
  const distant = new Map();
  const parts = [];
  const cameraLocal = new Vector3();
  const previousEye = new Vector3();
  let previousScale, previousOrthographic;
  return {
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
      const index = indices.get(position);
      if (!index) return;
      let reduced = distant.get(original);
      if (!reduced) {
        reduced = new BufferGeometry();
        for (const [name, attribute] of Object.entries(original.attributes)) reduced.setAttribute(name, attribute);
        reduced.setIndex(index);
        distant.set(original, reduced);
      }
      mesh.computeBoundingSphere();
      parts.push({ mesh, original, reduced, hair: Boolean(original.userData.fringeGrid) });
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
      for (const { mesh, original, reduced, hair } of parts) {
        // Restore hair earlier than the body so close-ups retain the entire silhouette.
        const near = scale / (hair ? 130 : 300);
        const { center, radius } = mesh.boundingSphere;
        const close = orthographic ? near >= 1
          : cameraLocal.distanceToSquared(center) <= (near + radius) ** 2;
        mesh.geometry = close ? original : reduced;
      }
    },
    dispose() {
      for (const { mesh, original } of parts) mesh.geometry = original;
      distant.forEach(geometry => geometry.dispose());
    }
  };
}
