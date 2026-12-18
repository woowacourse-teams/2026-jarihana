import { Box3, Frustum, Matrix4, StaticDrawUsage, Vector3 } from "three";
import { beyondBoxDistance, DETAIL_RANGE, EVENT_RANGE, FURNITURE_GROUP_RANGE, FURNITURE_RANGE, fullDrawTarget, PROP_RANGE } from "./roomDrawDistance";
import { createSceneryOcclusion, solidMaterial } from "./sceneryOcclusion";

// Only use solid sections of the built shell. Window openings have their own
// geometry. A floor plan or the bounding box of an entire wall would fill them in.
function opaqueBox({ geometry, material }) {
  return geometry.type === "BoxGeometry" && geometry.index?.count === 36 &&
    geometry.drawRange.start === 0 && geometry.drawRange.count >= 36 &&
    solidMaterial(material);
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
      // Long partial walls can hide distant scenery even if the top of the
      // wall is below standing height. Skip narrow trim and railings.
      const horizontal = size.y >= 0.05 && size.y < 0.5 && Math.min(size.x, size.z) >= 2;
      if ((!horizontal && size.y < 0.5) || Math.max(size.x, size.z) < 2 || Math.min(size.x, size.z) < 0.01) continue;
      walls.push({ mesh, box, horizontal, acrossX: size.x >= size.z, matrix: mesh.matrixWorld.clone() });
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

// Rows are tested as a whole in crewRows, before either a capture or a draw.
// Keep smaller thresholds for features of a fixed character or a game target.
function detailRange(mesh, size) {
  let range = size <= 0.2 ? PROP_RANGE : FURNITURE_RANGE;
  for (let node = mesh; node; node = node.parent) {
    if (node.isLOD || node.name === "startrack-crew-figures" || node.name === "startrack-crew-avatar") return;
    if (node.userData.avatarMaterial || node.userData.roomBulb || node.name === "mascot" ||
      node.name === "yard-greeters") return DETAIL_RANGE;
    if (node.name === "christmas-event") return EVENT_RANGE;
    if (node.userData.itemId || node.name === "startrackCrewBench") {
      range = node.userData.roomProp ? PROP_RANGE : FURNITURE_RANGE;
    }
  }
  return range;
}

function materialRange(material, range) {
  if (!range || material.displacementMap || material.wireframe || material.isShaderMaterial) return;
  const { emissive } = material;
  if (material.transparent || material.map || material.emissiveMap || emissive?.r || emissive?.g || emissive?.b ||
    material.alphaMap || material.alphaTest || material.alphaHash || material.transmission ||
    !material.depthWrite || !(material.isMeshStandardMaterial || material.isMeshLambertMaterial)) return DETAIL_RANGE;
  return range;
}

// Collect complete furniture and static leaves once for this room layout.
// Moving characters and shader-driven effects have no fixed geometry bounds.
function staticParts(floor, objects, inverse) {
  const parts = [];
  const furnishings = [];
  const local = new Matrix4();
  function collect(mesh, fixedPose = false) {
    if (mesh.userData.roomFurnishing && !mesh.isInstancedMesh) {
      const bounds = new Box3().setFromObject(mesh).applyMatrix4(inverse);
      if (!bounds.isEmpty()) furnishings.push({ model: mesh, matrix: mesh.matrixWorld.clone(), bounds });
    }
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.children.length || !mesh.material?.depthTest ||
      mesh.morphTargetInfluences || !mesh.frustumCulled || mesh.geometry.hasAttribute("limbBend") ||
      mesh.userData.roomSurface || mesh.userData.wallBoxes || mesh.material.isShaderMaterial ||
      mesh.material.displacementMap || mesh.geometry.attributes.position?.usage !== StaticDrawUsage) return;
    if (mesh.isInstancedMesh && (mesh.morphTexture || mesh.material.userData.exhibitFaces ||
      (!fixedPose && (mesh.instanceMatrix.usage !== StaticDrawUsage || mesh.userData.avatarMaterial)))) return;
    const shape = mesh.isInstancedMesh ? mesh : mesh.geometry;
    if (mesh.isInstancedMesh || !shape.boundingBox) shape.computeBoundingBox();
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    const bounds = shape.boundingBox.clone().applyMatrix4(local);
    const { min, max } = bounds;
    const size = Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
    const range = detailRange(mesh, size);
    parts.push({ mesh, matrix: mesh.matrixWorld.clone(), bounds, range, size: range ? size : Infinity,
      geometry: mesh.geometry, position: mesh.geometry.attributes.position,
      positionVersion: mesh.geometry.attributes.position.version, instances: mesh.instanceMatrix,
      version: mesh.instanceMatrix?.version, count: mesh.count });
  }
  floor.traverseVisible(collect);
  for (const root of objects) {
    if (root?.name === "yard-greeters") root.traverseVisible(mesh => collect(mesh, true));
    else root?.traverseVisible(collect);
  }
  return { parts, furnishings };
}

export function createWallOcclusion(floor, ...objects) {
  const inverse = new Matrix4().copy(floor.matrixWorld).invert();
  const walls = solidWalls(floor, inverse);
  const eye = new Vector3(Infinity, Infinity, Infinity);
  const local = new Vector3();
  const architecture = createSceneryOcclusion();
  const { parts, furnishings } = staticParts(floor, objects, inverse);
  const frustum = new Frustum();
  const relative = new Matrix4();
  const projected = new Box3();
  const masked = [];
  const props = new WeakMap();
  let drawTarget;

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
      architecture.reset(eye, walls);
    },
    // Vegetation adds its own blockers without affecting room objects.
    projectScenery(scenery) { scenery.reset(eye, walls); },
    get revision() { return architecture.revision; },
    toFloor(world, target) {
      return target.multiplyMatrices(inverse, world);
    },
    // A bench can be moved or rotated independently of the floor.
    occludes(box, world) {
      return architecture.behind(projected.copy(box).applyMatrix4(relative.multiplyMatrices(inverse, world)));
    },
    hidden: architecture.hidden,
    // Portable items change parents, size and pose. Only pay for current
    // bounds when the item's origin is already far from the visitor.
    hideProp(model) {
      if (!drawTarget || !model.visible) return;
      local.setFromMatrixPosition(model.matrixWorld).applyMatrix4(inverse);
      let part = props.get(model);
      if (local.distanceToSquared(eye) <= PROP_RANGE.returnDepth ** 2) {
        if (part) part.outOfRange = false;
        return;
      }
      if (!part) {
        part = { bounds: new Box3() };
        props.set(model, part);
      }
      part.bounds.setFromObject(model).applyMatrix4(inverse);
      if (!beyondBoxDistance(part, PROP_RANGE, relative, drawTarget, projected)) return;
      model.visible = false;
      masked.push(model);
    },
    blockRange(mesh) {
      if (!drawTarget) return;
      return mesh.userData.roomFurnishing ? FURNITURE_GROUP_RANGE : materialRange(mesh.material, detailRange(mesh, Infinity));
    },
    distantBlock(block, range) {
      return beyondBoxDistance(block, range, relative, drawTarget, projected);
    },
    hideParts(camera, target) {
      // The box of a long tabletop or row is often much tighter than its sphere.
      if (camera) {
        relative.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(floor.matrixWorld);
        frustum.setFromProjectionMatrix(relative);
      }
      // Measure in render pixels, including zoom. Ignore cropped warm-up passes.
      const scale = fullDrawTarget(camera, target)
        ? target.height * camera.projectionMatrix.elements[5] * floor.matrixWorld.getMaxScaleOnAxis() / 2
        : 0;
      drawTarget = scale ? target : undefined;
      // Omit a complete desk, including its lit screen and trim. Keep the
      // existing per-part tests for closer views and for large architectural batches.
      if (drawTarget) {
        for (const part of furnishings) {
          const { model, matrix } = part;
          if (!model.visible || !matrix.equals(model.matrixWorld) ||
            !beyondBoxDistance(part, FURNITURE_GROUP_RANGE, relative, target, projected)) continue;
          model.visible = false;
          masked.push(model);
        }
      }
      const limit = scale ? camera.far * Math.max(PROP_RANGE.returnPixels, FURNITURE_RANGE.returnPixels) / scale : 0;
      for (const part of parts) {
        if ((!camera || frustum.intersectsBox(part.bounds)) && !architecture.hidden(part)) {
          if (part.size >= limit) continue;
          const range = materialRange(part.mesh.material, part.range);
          if (!range || !beyondBoxDistance(part, range, relative, target, projected, part.size * scale)) continue;
        }
        const { mesh, matrix, geometry, instances, version, count } = part;
        if (!mesh.visible || !mesh.matrixWorld.equals(matrix) || mesh.geometry !== geometry ||
          geometry.attributes.position !== part.position || part.position.version !== part.positionVersion ||
          (instances && (instances !== mesh.instanceMatrix || instances.version !== version || count !== mesh.count))) continue;
        mesh.visible = false;
        masked.push(mesh);
      }
    },
    restore() {
      drawTarget = undefined;
      for (const mesh of masked) mesh.visible = true;
      masked.length = 0;
    }
  };
}
