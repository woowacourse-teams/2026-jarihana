import { BufferAttribute, BufferGeometry, Matrix4, StaticDrawUsage, Vector3 } from "three";
import { loadSimplifier } from "./loadSimplifier";
import { createInstanceVisibility } from "./roomInstanceVisibility";

export function withDetailIndex(geometry, index) {
  const reduced = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) reduced.setAttribute(name, attribute);
  reduced.setIndex(index);
  reduced.boundingSphere = geometry.boundingSphere;
  reduced.boundingBox = geometry.boundingBox;
  return reduced;
}

// A target per surface, never a hard cap. Seams and the error limit can
// require more triangles. The final choice depends on the drawing buffer.
export function farIndexCount({ count }) {
  return 3 * Math.min(40, Math.floor(count / 24));
}

export function fitsFarDetail(sizePixels, errorPixels, active) {
  return sizePixels < (active ? 64 : 56) && errorPixels < (active ? 3.2 : 2.8);
}

// Clustering can cross UV and normal seams. Reserve it for plain surfaces
// and convert the returned relative error back to local units for projection.
export function clusterGeometry(geometry, simplifier, targetCount) {
  const { index, attributes: { position } } = geometry;
  const elements = index ?? position;
  if (!simplifier?.simplifySloppy || elements.count < 216 || elements.count % 3 || position.itemSize !== 3 ||
    position.isInterleavedBufferAttribute || !(position.array instanceof Float32Array)) return;
  // Rounded boxes and other triangle lists have one vertex per corner.
  // Supply temporary indices without mutating the geometry used for picking.
  const source = index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i);
  const [indices, error] = simplifier.simplifySloppy(source, position.array, 3, null, targetCount ?? farIndexCount(elements), targetCount ? 0.4 : 0.2);
  if (indices.length < 12 || indices.length > elements.count * 0.8) return;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new Vector3());
  return { index: new BufferAttribute(indices, 1), error: error * Math.max(size.x, size.y, size.z) };
}

export function canCluster({ material, userData }) {
  return !userData.avatarMaterial && !material.vertexColors && !material.map && !material.normalMap &&
    !material.aoMap && !material.emissiveMap && !material.lightMap && !material.bumpMap &&
    !material.roughnessMap && !material.metalnessMap;
}

// Both fixed scenery and a close-up exhibit use the measured geometric
// error, scaled to screen pixels. Keep the original vertex attributes.
export function simplifyGeometry(geometry, simplifier, far = false, targetCount) {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { index, attributes: { position, normal }, boundingSphere } = geometry;
  const weight = boundingSphere.radius * 0.03;
  const [indices, error] = simplifier.simplifyWithAttributes(index.array, position.array, 3,
    normal.array, 3, [weight, weight, weight], null, targetCount ?? (far ? farIndexCount(index) : 3 * Math.floor(index.count / 12)),
    boundingSphere.radius * (targetCount ? 0.40 : far ? 0.22 : 0.10), ["LockBorder", "ErrorAbsolute"]);
  if (indices.length < 3 || indices.length > index.count * 0.8) return;
  return { index: new BufferAttribute(indices, 1), error: Math.max(error, boundingSphere.radius * 0.0004) };
}

export function largestInstanceScale(mesh, matrix) {
  let scale = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    scale = Math.max(scale, matrix.getMaxScaleOnAxis());
  }
  return scale;
}

export function fitsDetail(errorPixels, active) {
  return errorPixels < (active ? 0.45 : 0.35);
}

function canReduce({ index, attributes: { normal, position }, drawRange }) {
  // Tiny primitives cost more to switch than they save. Cap each optional
  // simplification job, and keep partial draws and dynamic buffers unchanged.
  const count = index?.count ?? position?.count;
  return count >= 288 && count <= 48000 && !drawRange.start && drawRange.count >= count &&
    (!index || index.array instanceof Uint16Array || index.array instanceof Uint32Array) &&
    [normal, position].every(a => a?.itemSize === 3 && a.usage === StaticDrawUsage && !a.isInterleavedBufferAttribute && a.array instanceof Float32Array);
}

function eligible(mesh, fixedPose) {
  const { material } = mesh;
  if (mesh.isInstancedMesh && (!mesh.count || (!fixedPose && mesh.instanceMatrix.usage !== StaticDrawUsage))) return false;
  return mesh.isMesh && !mesh.isSkinnedMesh && !mesh.children.length && mesh.frustumCulled &&
    !mesh.morphTargetInfluences && !mesh.morphTexture && !mesh.customDepthMaterial && !mesh.customDistanceMaterial &&
    (material?.isMeshStandardMaterial || material?.isMeshLambertMaterial) && !material.transparent && !material.transmission && !material.wireframe &&
    !material.displacementMap && !material.alphaTest && !material.alphaMap && !mesh.userData.signScroll;
}

export function createRoomDetail() {
  const parts = new Set();
  const levels = new Map();
  const pending = new Set();
  const roots = new Set();
  const projection = new Matrix4();
  const local = new Matrix4();
  const center = new Vector3();
  const active = [];
  let loading, simplifier, timer;

  function prepareLevel(level) {
    const { original, farPass, tinyPass } = level;
    const elements = original.index ?? original.attributes.position;
    const target = tinyPass ? 3 * Math.max(4, Math.floor(farIndexCount(elements) / 30)) : undefined;
    const clustered = farPass && level.plain;
    const result = clustered ? clusterGeometry(original, simplifier, target) :
      simplifyGeometry(original, simplifier, farPass, target);
    const previous = level.far?.reduced ?? level.detail?.reduced ?? original;
    if (result && result.index.count <= (previous.index ?? previous.attributes.position).count * 0.8) {
      const cut = { reduced: withDetailIndex(original, result.index), error: result.error, clustered };
      if (tinyPass) level.tiny = cut;
      else if (farPass) level.far = cut;
      else level.detail = cut;
    }
    // Finish the first pass for other assets before taking a second cut.
    if (!farPass && (level.detail?.reduced ?? original).index.count >= 480) {
      level.farPass = true;
      pending.add(level);
    } else if (farPass && !tinyPass && level.far && level.far.reduced.index.count >= 48) {
      level.tinyPass = true;
      pending.add(level);
    }
  }

  // Build once in short slices, outside render and pointer handling. The
  // original remains drawable if WebAssembly isn't available.
  function schedule() {
    if (!pending.size || timer !== undefined) return;
    if (!loading) {
      loading = loadSimplifier().then(result => {
        simplifier = result;
        if (result) schedule();
      });
    }
    if (!simplifier) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      const until = performance.now() + 1.5;
      for (const level of pending) {
        pending.delete(level);
        prepareLevel(level);
        if (performance.now() >= until) break;
      }
      schedule();
    }, 16);
  }

  function restore() {
    for (const { mesh, level, visibility } of active) {
      mesh.geometry = level.original;
      visibility?.restore();
    }
    active.length = 0;
  }

  return {
    parts,
    add(root) {
      const members = [];
      const fixedPose = root.name === "yard-greeters";
      function collect(mesh) {
        // These subtrees already switch detail or poses themselves.
        if (mesh.isLOD || mesh.name === "startrack-crew-figures") return;
        for (const child of mesh.children) collect(child);
        if (!eligible(mesh, fixedPose)) return;
        const geometry = mesh.geometry;
        const large = !fixedPose && mesh.isInstancedMesh && (mesh.userData.roomFurnishing ||
          (mesh.count >= 8 && mesh.count * (geometry.index?.count ?? geometry.attributes.position.count) >= 12000));
        const reduce = canReduce(geometry) && (geometry.index !== null || canCluster(mesh));
        if (!large && !reduce) return;
        let level = levels.get(geometry);
        if (!level) {
          level = { original: geometry, users: 0, farPass: !geometry.index };
          levels.set(geometry, level);
        }
        if (reduce && !level.queued) {
          level.queued = true;
          level.plain = canCluster(mesh);
          pending.add(level);
        }
        level.users++;
        // A painted batch can share geometry with a plain one while only
        // participating in visibility tests. It has no cached LOD bounds.
        let scale = reduce ? 1 : 0;
        if (mesh.isInstancedMesh && reduce) {
          mesh.computeBoundingSphere();
          scale = largestInstanceScale(mesh, local);
        }
        const part = { mesh, level, scale, visibility: large ? createInstanceVisibility(mesh) : null,
          instances: mesh.instanceMatrix, version: mesh.instanceMatrix?.version, count: mesh.count };
        parts.add(part);
        members.push(part);
      }
      collect(root);
      if (!members.length) return;
      schedule();
      function remove() {
        root.removeEventListener("removed", remove);
        roots.delete(remove);
        for (const part of members) {
          parts.delete(part);
          part.visibility?.dispose();
          const { level } = part;
          if (--level.users) continue;
          pending.delete(level);
          levels.delete(level.original);
          level.detail?.reduced.dispose();
          level.far?.reduced.dispose();
          level.tiny?.reduced.dispose();
        }
      }
      roots.add(remove);
      root.addEventListener("removed", remove);
    },
    apply(camera, height, occlusion) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const pixels = height * camera.projectionMatrix.elements[5] / 2;
      for (const part of parts) {
        const { mesh, level: { original, detail, far, tiny }, scale, visibility } = part;
        if ((!detail && !far && !visibility) || !mesh.visible || !mesh.parent || !mesh.layers.test(camera.layers) ||
          mesh.geometry !== original || mesh.material.transparent || mesh.material.displacementMap) continue;
        // Never rely on old bounds after an application starts moving instances.
        if (mesh.isInstancedMesh && (part.instances !== mesh.instanceMatrix ||
          part.version !== mesh.instanceMatrix.version || part.count !== mesh.count)) continue;
        if (scale && (detail || far)) {
          const sphere = mesh.isInstancedMesh ? mesh.boundingSphere : original.boundingSphere;
          const worldScale = mesh.matrixWorld.getMaxScaleOnAxis();
          center.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
          const p = projection.elements;
          const depth = camera.isOrthographicCamera ? 1 :
            p[3] * center.x + p[7] * center.y + p[11] * center.z + p[15] - sphere.radius * worldScale;
          // Leave a small overlap so walking near the boundary doesn't flicker.
          const unit = depth > 0 ? scale * worldScale * pixels / depth : Infinity;
          const size = original.boundingSphere.radius * 2 * unit;
          // Depth uses the nearest edge of the bounds, including for instance batches.
          const fartherAway = !camera.isOrthographicCamera && depth >= 9;
          part.tiny = far && (!far.clustered || canCluster(mesh)) &&
            (fartherAway
              ? size < (part.tiny ? 176 : 154) && far.error * unit < (part.tiny ? 10 : 8)
              : fitsFarDetail(size, far.error * unit, part.tiny));
          part.extreme = tiny && (!tiny.clustered || canCluster(mesh)) &&
            (fartherAway
              ? size < (part.extreme ? 132 : 115) && tiny.error * unit < (part.extreme ? 8 : 6.5)
              : size < (part.extreme ? 46 : 40) && fitsFarDetail(size, tiny.error * unit, part.extreme));
          const useScreenBudget = !camera.isOrthographicCamera && depth >= 5 &&
            size < (part.distant ? 276 : 240);
          part.distant = detail && (useScreenBudget
            ? detail.error * unit < (part.distant ? 3.4 : 2.8)
            : fitsDetail(detail.error * unit, part.distant));
          if (part.extreme) mesh.geometry = tiny.reduced;
          else if (part.tiny) mesh.geometry = far.reduced;
          else if (part.distant) mesh.geometry = detail.reduced;
        }
        if (mesh.geometry !== original || visibility) active.push(part);
        visibility?.apply(projection, occlusion);
      }
    },
    restore,
    dispose() {
      restore();
      window.clearTimeout(timer);
      for (const remove of roots) remove();
    }
  };
}
