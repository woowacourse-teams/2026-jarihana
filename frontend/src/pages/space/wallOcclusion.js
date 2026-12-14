import { Matrix4, Vector3 } from "three";

// Only use solid sections of the built shell. Window openings have their own
// geometry. A floor plan or the bounding box of an entire wall would fill them in.
function opaqueBox({ geometry, material }) {
  return geometry.type === "BoxGeometry" && geometry.index?.count === 36 &&
    geometry.drawRange.start === 0 && geometry.drawRange.count >= 36 &&
    material.visible && material.depthTest && material.depthWrite && material.colorWrite &&
    !material.transparent && !material.transmission && !material.alphaTest && !material.alphaMap &&
    !material.alphaHash && !material.wireframe && !material.clippingPlanes?.length && !material.displacementMap;
}

function solidWalls(floor, inverse) {
  const walls = [];
  const local = new Matrix4();
  const transform = new Matrix4();
  const size = new Vector3();
  floor.traverseVisible(mesh => {
    if (!mesh.isMesh || (mesh.userData.roomSurface !== "wall" && !mesh.userData.wallBoxes) ||
      !opaqueBox(mesh)) return;
    const { geometry } = mesh;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, transform);
        transform.premultiply(local);
      } else transform.copy(local);
      // Side walls are often nested under a quarter turn. A diagonal or tilted
      // wall cannot safely occlude the corners of its axis-aligned bounds.
      const m = transform.elements;
      if (Math.abs(m[1]) + Math.abs(m[4]) + Math.abs(m[6]) + Math.abs(m[9]) > 1e-7 ||
        Math.min(Math.abs(m[0]) + Math.abs(m[10]), Math.abs(m[2]) + Math.abs(m[8])) > 1e-7) continue;
      const box = geometry.boundingBox.clone().applyMatrix4(transform);
      box.getSize(size);
      if (size.y < 1.9 || Math.max(size.x, size.z) < 2 || Math.min(size.x, size.z) < 0.01) continue;
      walls.push({ mesh, box, acrossX: size.x >= size.z, matrix: mesh.matrixWorld.clone() });
    }
  });
  return walls;
}

function visibleWall(wall, camera) {
  const { mesh } = wall;
  if (!mesh.layers.test(camera.layers) || !opaqueBox(mesh) || !mesh.matrixWorld.equals(wall.matrix)) return false;
  for (let parent = mesh; parent; parent = parent.parent) {
    if (!parent.visible) return false;
  }
  return true;
}

// Project the wall out from the eye. Both the near and far corners of the
// entire box must fit. Even a sliver of visible geometry keeps the whole mesh.
function covers(wall, min, max, bottom, top, near, far) {
  return near > wall.depth &&
    min > wall.left * (wall.left < 0 ? near : far) &&
    max < wall.right * (wall.right < 0 ? far : near) &&
    bottom > wall.bottom * (wall.bottom < 0 ? near : far) &&
    top < wall.top * (wall.top < 0 ? far : near);
}

// Only mask leaves for the current draw. Moving characters, dynamic batches
// and shader-driven effects do not have fixed geometry bounds.
function staticParts(floor, furniture, inverse) {
  const parts = [];
  const local = new Matrix4();
  function collect(mesh) {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length ||
      mesh.morphTargetInfluences || !mesh.frustumCulled || mesh.userData.signScroll ||
      mesh.userData.roomSurface || mesh.userData.wallBoxes || !mesh.material.depthTest ||
      mesh.material.isShaderMaterial || mesh.material.displacementMap) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    parts.push({ mesh, matrix: mesh.matrixWorld.clone(), bounds: geometry.boundingBox.clone().applyMatrix4(local) });
  }
  floor.traverseVisible(collect);
  furniture?.traverseVisible(collect);
  return parts;
}

export function createWallOcclusion(floor, furniture) {
  const inverse = new Matrix4().copy(floor.matrixWorld).invert();
  const walls = solidWalls(floor, inverse);
  const eye = new Vector3(Infinity, Infinity, Infinity);
  const local = new Vector3();
  const sides = [[], [], [], []];
  let revision;
  const parts = walls.length ? staticParts(floor, furniture, inverse) : [];
  const hiddenParts = [];
  const masked = [];

  function behindWall(bounds) {
    const { min, max } = bounds;
    const x1 = min.x - eye.x, x2 = max.x - eye.x, z1 = min.z - eye.z, z2 = max.z - eye.z;
    const y1 = min.y - eye.y, y2 = max.y - eye.y;
    for (const wall of sides[z1 > 0 ? 0 : 1]) {
      if (covers(wall, x1, x2, y1, y2, z1 > 0 ? z1 : -z2, z1 > 0 ? z2 : -z1)) return true;
    }
    for (const wall of sides[x1 > 0 ? 2 : 3]) {
      if (covers(wall, z1, z2, y1, y2, x1 > 0 ? x1 : -x2, x1 > 0 ? x2 : -x1)) return true;
    }
    return false;
  }

  return {
    update(camera) {
      const world = floor.matrixWorld;
      local.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(world).invert());
      let changed = !eye.equals(local);
      for (const wall of walls) {
        const active = visibleWall(wall, camera);
        if (wall.active !== active) changed = true;
        wall.active = active;
      }
      if (!changed) return;
      eye.copy(local);
      // Trees can outlive this index when the room is edited.
      revision = {};
      for (const side of sides) side.length = 0;
      for (const wall of walls) {
        if (!wall.active) continue;
        const { box: { min, max }, acrossX } = wall;
        const axis = acrossX ? "z" : "x";
        const span = acrossX ? "x" : "z";
        const delta = (max[axis] + min[axis]) * 0.5 - eye[axis];
        // Ignore walls close enough to clip through the near plane.
        if (eye[axis] > min[axis] - 0.5 && eye[axis] < max[axis] + 0.5) continue;
        wall.depth = Math.abs(delta);
        wall.left = (min[span] + 0.01 - eye[span]) / wall.depth;
        wall.right = (max[span] - 0.01 - eye[span]) / wall.depth;
        wall.bottom = (min.y + 0.01 - eye.y) / wall.depth;
        wall.top = (max.y - 0.01 - eye.y) / wall.depth;
        sides[(acrossX ? 0 : 2) + (delta > 0 ? 0 : 1)].push(wall);
      }
      hiddenParts.length = 0;
      for (const part of parts) {
        if (behindWall(part.bounds)) hiddenParts.push(part);
      }
    },
    hidden(tree) {
      // Rotating in place changes the frustum but not the lines of sight.
      if (tree.revision !== revision) {
        tree.revision = revision;
        tree.hidden = behindWall(tree.bounds);
      }
      return tree.hidden;
    },
    hideParts() {
      for (const { mesh, matrix } of hiddenParts) {
        if (!mesh.visible || !mesh.matrixWorld.equals(matrix)) continue;
        mesh.visible = false;
        masked.push(mesh);
      }
    },
    restore() {
      for (const mesh of masked) mesh.visible = true;
      masked.length = 0;
    }
  };
}
