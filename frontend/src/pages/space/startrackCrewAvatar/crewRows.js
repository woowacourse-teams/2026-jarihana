import {
  Box3, DepthTexture, Frustum, Group, HalfFloatType, Matrix4, Mesh, NearestFilter, PerspectiveCamera,
  PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget
} from "three";
import { createInstanceVisibility } from "../roomInstanceVisibility";
import { AVATAR_RANGE, beyondBoxDistance } from "../roomDrawDistance";

const VIEW_HEIGHT = 160;
const MIN_DISTANCE = 4.5;
const REFRESH_PIXELS = 0.55;
const MAX_DRIFT_PIXELS = 1.25;

// A completed exhibit row is rigid and has an identity local transform.
// A moved bench still propagates its transform to every part before drawing.
class ExhibitRow extends Group {
  updateMatrixWorld(force) {
    if (this.parent && this.matrixWorld.equals(this.parent.matrixWorld)) return;
    super.updateMatrixWorld(force);
  }
}

// Capture a small off-axis view of neighbouring figures in the same row.
// The capture stays in bench coordinates when the visitor turns their head.
function createView(row, plane, budget) {
  const width = row.width, height = VIEW_HEIGHT;
  const target = new WebGLRenderTarget(width, height, {
    type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter,
    depthTexture: new DepthTexture(width, height)
  });
  const material = new ShaderMaterial({
    uniforms: {
      image: { value: target.texture }, depths: { value: target.depthTexture },
      eye: { value: new Vector3() }, range: { value: new Vector2() }
    },
    vertexShader: `
      uniform vec3 eye;
      varying vec2 imageUv;
      varying vec4 clipDepth;
      void main() {
        imageUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        vec4 origin = projectionMatrix * modelViewMatrix * vec4(eye, 1.);
        clipDepth = vec4(origin.zw, gl_Position.zw);
      }`,
    fragmentShader: `
      uniform sampler2D image;
      uniform highp sampler2D depths;
      uniform vec2 range;
      varying vec2 imageUv;
      varying vec4 clipDepth;
      void main() {
        float depth = texture2D(depths, imageUv).r;
        if (depth >= 1.) discard;
        // Recover the original surface along the captured ray. A plank or a
        // passing player can still cover a leg without hiding the entire row.
        float t = 1. / mix(range.x, range.y, depth);
        vec2 clip = mix(clipDepth.xy, clipDepth.zw, t);
        gl_FragDepth = .5 + .5 * clip.x / clip.y;
        gl_FragColor = texture2D(image, imageUv);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const view = new Mesh(plane, material);
  view.name = "crew-row-view";
  view.raycast = () => {};
  row.group.parent.add(view);
  row.view = view;
  row.target = target;
  budget.remainingPixels -= width * height;
  row.release = () => {
    budget.remainingPixels += width * height;
    view.removeFromParent();
    material.dispose();
    target.dispose();
    row.view = row.target = row.release = undefined;
    row.valid = false;
  };
}

// Project the eight corners onto the row's centre plane. Keep a border
// around the geometry even when looking across the bench at an angle.
function frame(row, eye) {
  const { min, max } = row.bounds;
  const z = row.center.z;
  const far = (eye.z - z) / (eye.z - min.z);
  const near = (eye.z - z) / (eye.z - max.z);
  row.left = Math.min((min.x - eye.x) * near, (min.x - eye.x) * far);
  row.right = Math.max((max.x - eye.x) * near, (max.x - eye.x) * far);
  row.bottom = Math.min((min.y - eye.y) * near, (min.y - eye.y) * far);
  row.top = Math.max((max.y - eye.y) * near, (max.y - eye.y) * far);
}

function extent(delta, lo, hi, near, far) {
  return Math.max(Math.abs(delta + lo * near), Math.abs(delta + hi * near),
    Math.abs(delta + lo * far), Math.abs(delta + hi * far));
}

// Bound the shift on the row plane for both ends of every viewing ray.
// An approach along a ray has much less parallax than an equal sideways step.
function drift(row, eye, pixels) {
  const { min, max } = row.bounds;
  const from = row.eye;
  // A rear view must never reuse the faces captured on the other side.
  if ((from.z - row.center.z) * (eye.z - row.center.z) <= 0) return Infinity;
  const dx = eye.x - from.x, dy = eye.y - from.y, dz = eye.z - from.z;
  const near = dz / (from.z - max.z), far = dz / (from.z - min.z);
  const x = extent(dx, min.x - from.x, max.x - from.x, near, far);
  const y = extent(dy, min.y - from.y, max.y - from.y, near, far);
  const halfDepth = max.z - row.center.z;
  return pixels * Math.sqrt(x * x + y * y) * halfDepth / (Math.abs(eye.z - row.center.z) - halfDepth);
}

export function createCrewRows(group) {
  const rows = [];
  const plane = new PlaneGeometry();
  const stage = new Scene();
  stage.matrixWorldAutoUpdate = false;
  const camera = new PerspectiveCamera();
  const local = new Vector3();
  const scale = new Vector3();
  const frustum = new Frustum();
  const projection = new Matrix4();
  const previous = new Matrix4();
  const projected = new Box3();
  let lighting;

  function capture(row, budget) {
    const { renderer, scene } = budget;
    if (!row.view) createView(row, plane, budget);
    const { view, target, center, bounds: box } = row;
    const rear = local.z < center.z;
    const distance = Math.abs(local.z - center.z);
    const halfDepth = box.max.z - center.z;
    const near = distance - halfDepth, far = distance + halfDepth;
    view.scale.set(row.right - row.left, row.top - row.bottom, 1);
    view.position.set(local.x + (row.left + row.right) / 2, local.y + (row.bottom + row.top) / 2, center.z);
    // Turning the capture camera and plane together also reverses local X.
    // Reuse this row's one color/depth target for either side of the bench.
    view.rotation.y = rear ? Math.PI : 0;
    const eye = view.material.uniforms.eye.value.subVectors(local, view.position).divide(view.scale);
    if (rear) { eye.x = -eye.x; eye.z = -eye.z; }
    view.material.uniforms.range.value.set(distance / near, distance / far);
    camera.position.copy(local).applyMatrix4(group.matrixWorld);
    camera.quaternion.setFromRotationMatrix(group.matrixWorld);
    if (rear) camera.rotateY(Math.PI);
    camera.near = near;
    camera.far = far;
    const f = near / distance;
    const left = rear ? -row.right : row.left, right = rear ? -row.left : row.right;
    camera.projectionMatrix.makePerspective(left * f, right * f, row.top * f, row.bottom * f, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    row.group.updateMatrixWorld(true);
    // Borrow the room's active lights and world transforms without reparenting
    // them or asking the shadow renderer for a second pass.
    stage.environment = scene.environment;
    stage.environmentIntensity = scene.environmentIntensity;
    stage.fog = scene.fog;
    stage.children.push(row.group);
    for (const child of scene.children) {
      if (child.isLight || child.name === "room-scene-light-proxies") stage.children.push(child);
    }
    const output = renderer.getRenderTarget();
    const shadowUpdate = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    try {
      renderer.setRenderTarget(target);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(stage, camera);
      row.eye.copy(local);
      row.valid = true;
    } finally {
      renderer.setRenderTarget(output);
      renderer.shadowMap.needsUpdate = shadowUpdate;
      stage.children.length = 0;
    }
  }

  return {
    add(objects, columns = 1, cache = true) {
      const batch = new ExhibitRow();
      batch.add(...objects);
      // Earlier figures may already have been drawn with a world transform.
      // Measure all parts together in the bench's local space before attaching.
      batch.updateMatrixWorld(true);
      const box = new Box3().setFromObject(batch).expandByScalar(0.04);
      // A wide batch of hands or shoes may be entirely below the screen
      // while its bounding sphere still covers the camera. Bending limbs
      // can extend outside their rest-pose boxes, so keep those intact.
      const parts = [];
      batch.traverseVisible(mesh => {
        if (!mesh.isInstancedMesh || !mesh.frustumCulled || mesh.geometry.hasAttribute("limbBend") ||
          mesh.count * (mesh.geometry.index?.count ?? 0) < 12000) return;
        const bounds = mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(0.004);
        // Preserve gl_InstanceID on painted faces. Solid body parts use
        // only their own transform and colour and can be packed together.
        const split = mesh.count >= 8 && mesh.userData.avatarMaterial && !Array.isArray(mesh.material) &&
          !mesh.material.userData.exhibitFaces && !mesh.userData.faceTexture && !mesh.material.transparent;
        parts.push({ mesh, bounds, visibility: split ? createInstanceVisibility(mesh) : null });
      });
      // Short exhibits and singletons share the test without paying for a view.
      if (!cache) {
        group.add(...objects);
        rows.push({ objects, parts, bounds: box, columns });
        return;
      }
      group.add(batch);
      const width = Math.min(512, Math.ceil((box.max.x - box.min.x + 0.55) * 176));
      rows.push({ group: batch, parts, width, bounds: box, columns, center: box.getCenter(new Vector3()), eye: new Vector3() });
    },
    update(active, budget) {
      let next, priority = REFRESH_PIXELS;
      group.updateWorldMatrix(true, false);
      scale.setFromMatrixScale(group.matrixWorld);
      // Non-rigid transforms would change depth in the capture camera.
      const enabled = budget && group.visible && group.parent?.visible && active.isPerspectiveCamera &&
        Math.abs(scale.x - 1) + Math.abs(scale.y - 1) + Math.abs(scale.z - 1) < 0.0001;
      const changed = budget?.lighting !== lighting || !previous.equals(group.matrixWorld);
      lighting = budget?.lighting;
      previous.copy(group.matrixWorld);
      if (enabled) {
        active.updateMatrixWorld();
        group.worldToLocal(local.copy(active.position));
        projection.multiplyMatrices(active.projectionMatrix, active.matrixWorldInverse).multiply(group.matrixWorld);
        frustum.setFromProjectionMatrix(projection);
      }
      for (const row of rows) {
        if (!budget) row.release?.();
        if (changed) row.valid = false;
        if (row.group) row.group.visible = true;
        if (row.view) row.view.visible = false;
        if (!enabled) continue;
        if (!frustum.intersectsBox(row.bounds) || budget.occlusion?.occludes(row.bounds, group.matrixWorld) ||
          (!budget.renderer.shadowMap.needsUpdate &&
            beyondBoxDistance(row, AVATAR_RANGE, projection, budget.renderer.domElement, projected))) {
          if (row.group) budget.outside?.push(row.group);
          else for (const object of row.objects) if (object.visible) budget.outside?.push(object);
          continue;
        }
        // The caller applies this mask only after any offscreen capture.
        if (budget.outside && !budget.renderer.shadowMap.needsUpdate) {
          for (const part of row.parts) {
            const { mesh, bounds, visibility } = part;
            if (!mesh.visible) continue;
            if (!frustum.intersectsBox(bounds)) budget.outside.push(mesh);
            else if (visibility && budget.partial && mesh.matrixWorld.equals(group.matrixWorld) &&
              frustum.planes.some(plane => plane.intersectsBox(bounds))) budget.partial.push(part);
          }
        }
        if (!row.group || budget.direct) continue;
        const distance = Math.abs(local.z - row.center.z);
        if (distance < MIN_DISTANCE || Math.abs(local.x - row.center.x) > distance * 1.15) continue;
        frame(row, local);
        const pixels = budget.renderer.domElement.height * active.projectionMatrix.elements[5] / (2 * distance);
        // Switch back to the meshes before the row would be magnified.
        if (pixels * (row.right - row.left) > row.width * 0.72 ||
          pixels * (row.top - row.bottom) > VIEW_HEIGHT * 0.72) continue;
        // Parallax from translation grows with the thickness of the row.
        // Pure rotation needs no refresh. Never queue a stale row in place of 3D.
        const error = row.valid ? drift(row, local, pixels) : Infinity;
        if (!budget.captured && error > REFRESH_PIXELS && (row.view || row.width * VIEW_HEIGHT <= budget.remainingPixels)) {
          // Once a view is stale, the size of the old error no longer matters.
          // Prefer a row that saves more draws over a longer sideways step.
          const halfDepth = row.bounds.max.z - row.center.z;
          const reuse = row.group.children.length * (distance - halfDepth) / (pixels * halfDepth);
          const score = error >= MAX_DRIFT_PIXELS && Number.isFinite(error) ? MAX_DRIFT_PIXELS + reuse : error;
          if (score > priority) {
            next = row;
            priority = score;
          }
        }
        if (error < MAX_DRIFT_PIXELS) {
          row.group.visible = false;
          row.view.visible = true;
        }
      }
      if (next) {
        next.group.visible = true;
        capture(next, budget);
        budget.captured = true;
        next.group.visible = false;
        next.view.visible = true;
      }
    },
    dispose() {
      for (const row of rows) {
        row.release?.();
        for (const part of row.parts) part.visibility?.dispose();
      }
      plane.dispose();
    }
  };
}
