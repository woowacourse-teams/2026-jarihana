import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { TOUCH_RENDER_PIXELS } from "./roomFrameQuality.js";

// A stationary eye sees the same rays during a turn. Capture extra coverage at
// higher than native density, then look up each ray in this original image.
const SIDE_ANGLE = 0.46;
const OVERSCAN = 1.25;
const DENSITY = 1.4;

// Three adjoining perspectives share one HDR + depth target. Limit the extra
// field of view, never the pixel density, on wider or higher resolution screens.
export function roomTurnLayout(camera, outputWidth, outputHeight, maxSize) {
  if (!camera.isPerspectiveCamera || camera.view?.enabled || camera.filmOffset || camera.parent) return;
  const focal = camera.projectionMatrix.elements[0];
  const halfFov = Math.atan(1 / focal);
  const height = Math.ceil(outputHeight * OVERSCAN * DENSITY);
  const width = Math.min(Math.ceil(outputWidth * focal * Math.tan((halfFov + SIDE_ANGLE) / 3) * DENSITY),
    Math.floor(TOUCH_RENDER_PIXELS / height));
  const half = Math.atan(width / (outputWidth * focal * DENSITY));
  if (width * 3 > maxSize || height > maxSize || width * 3 < outputWidth || 3 * half < halfFov + 0.35) return;
  return { width, height, half };
}

// Capture only solid room surfaces. Glass, particles, animated lights, players
// and other live objects still go through the normal depth and blending passes.
function opaque(material) {
  return material.visible && !material.transparent && !material.transmission &&
    material.depthTest && material.depthWrite && material.colorWrite && !material.map?.isVideoTexture;
}

function without(parts, draw) {
  for (const entry of parts) entry.object.layers.mask = 0;
  try {
    draw();
  } finally {
    for (const entry of parts) entry.object.layers.mask = entry.mask;
  }
}

// The room composer writes in place. Its unused second target can hold one
// stationary view without allocating a third full-size render target.
export function createRoomStillFrame(target) {
  target.depthTexture = new THREE.DepthTexture(target.width, target.height);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      colorMap: { value: target.texture }, depthMap: { value: target.depthTexture },
      toCapture: { value: Array.from({ length: 3 }, () => new THREE.Matrix4()) }, rotating: { value: false }
    },
    blending: THREE.NoBlending,
    depthFunc: THREE.AlwaysDepth,
    toneMapped: false,
    vertexShader: `
      uniform mat4 toCapture[3];
      varying vec4 leftRay, centerRay, rightRay;
      void main() {
        gl_Position = vec4(position.xy, 0.0, 1.0);
        leftRay = toCapture[0] * gl_Position;
        centerRay = toCapture[1] * gl_Position;
        rightRay = toCapture[2] * gl_Position;
      }`,
    fragmentShader: `
      uniform sampler2D colorMap;
      uniform highp sampler2D depthMap;
      uniform bool rotating;
      varying vec4 leftRay, centerRay, rightRay;
      void main() {
        ivec2 pixel = ivec2(gl_FragCoord.xy);
        vec4 ray = centerRay;
        if (rotating) {
          // The nearest face has the largest forward component.
          int face = 1;
          if (leftRay.w > ray.w) { ray = leftRay; face = 0; }
          if (rightRay.w > ray.w) { ray = rightRay; face = 2; }
          ivec2 size = textureSize(depthMap, 0) / ivec2(3, 1);
          pixel = clamp(ivec2((ray.xy / ray.w * 0.5 + 0.5) * vec2(size)), ivec2(0), size - 1);
          pixel.x += face * size.x;
        }
        float depth = texelFetch(depthMap, pixel, 0).r;
        if (depth >= 1.0) discard;
        // For a pure rotation the old clip w is independent of the new z.
        float z = (depth * 2.0 - 1.0) * ray.w - ray.z;
        if (rotating && abs(z) > 1.0) discard;
        gl_FragDepth = rotating ? z * 0.5 + 0.5 : depth;
        gl_FragColor = texelFetch(colorMap, pixel, 0);
      }`
  });
  const quad = new FullScreenQuad(material);
  let fixed;
  let cameraMask;
  const view = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  const origin = new THREE.Vector3();
  const faceCamera = new THREE.PerspectiveCamera();
  const fromWorld = Array.from({ length: 3 }, () => new THREE.Matrix4());
  const toCapture = material.uniforms.toCapture.value;
  const corners = Array.from({ length: 4 }, () => fromWorld.map(() => new THREE.Vector4()));
  let wide = false;

  function covers(camera) {
    if (!origin.equals(camera.position)) return false;
    for (let i = 0; i < 3; i++) {
      toCapture[i].multiplyMatrices(fromWorld[i], camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    }
    // Each edge is linear within a face. Check its endpoints and both possible seams.
    for (let i = 0; i < 4; i++) {
      const rays = corners[i];
      let front = rays[0];
      for (let j = 0; j < 3; j++) {
        const ray = rays[j].set(i === 0 || i === 3 ? -1 : 1, i < 2 ? -1 : 1, 0, 1).applyMatrix4(toCapture[j]);
        if (ray.w > front.w) front = ray;
      }
      if (Math.max(Math.abs(front.x), Math.abs(front.y)) > front.w) return false;
    }
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      for (let j = 0; j < 2; j++) {
        const da = a[j].w - a[j + 1].w, db = b[j].w - b[j + 1].w;
        if (da * db >= 0) continue;
        const t = da / (da - db);
        if (Math.abs(THREE.MathUtils.lerp(a[j].y, b[j].y, t)) > THREE.MathUtils.lerp(a[j].w, b[j].w, t)) return false;
      }
    }
    return true;
  }

  function panorama(renderer, scene, camera, { width, height, half }) {
    target.setSize(width * 3, height);
    faceCamera.copy(camera, false);
    faceCamera.userData.roomOverscan = OVERSCAN;
    faceCamera.projectionMatrix.elements[0] = 1 / Math.tan(half);
    faceCamera.projectionMatrix.elements[5] /= OVERSCAN;
    faceCamera.projectionMatrixInverse.copy(faceCamera.projectionMatrix).invert();
    origin.copy(camera.position);
    for (let i = 0; i < 3; i++) {
      faceCamera.quaternion.copy(camera.quaternion);
      faceCamera.rotateY((1 - i) * 2 * half);
      faceCamera.updateMatrixWorld();
      fromWorld[i].multiplyMatrices(faceCamera.projectionMatrix, faceCamera.matrixWorldInverse);
      target.viewport.set(i * width, 0, width, height);
      renderer.setRenderTarget(target);
      if (i === 0) renderer.clear();
      renderer.render(scene, faceCamera);
    }
    covers(camera);
  }

  function capture(renderer, scene, camera, roots, output, turn) {
    fixed = undefined;
    const surfaces = new Set();
    for (const root of roots) root.traverseVisible(object => {
      if (!object.isMesh || object.isSkinnedMesh || object.userData.signScroll || !object.layers.test(camera.layers)) return;
      const { material } = object;
      if (Array.isArray(material) ? material.every(opaque) : opaque(material)) surfaces.add(object);
    });
    const solid = [];
    const live = [];
    scene.traverseVisible(object => {
      if (!object.material) return;
      (surfaces.has(object) ? solid : live).push({ object, mask: object.layers.mask });
    });
    projection.copy(camera.projectionMatrix);
    without(live, () => {
      if (turn) panorama(renderer, scene, camera, turn);
      else {
        target.viewport.set(0, 0, output.width, output.height);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, camera);
      }
    });
    wide = Boolean(turn);
    fixed = solid;
    cameraMask = camera.layers.mask;
    view.copy(camera.matrixWorldInverse);
  }

  return {
    invalidate() { fixed = undefined; },
    render(renderer, scene, camera, output, roots, turn) {
      const rotating = Boolean(turn);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        camera.updateMatrixWorld();
        if (!fixed || wide !== rotating || cameraMask !== camera.layers.mask ||
          !projection.equals(camera.projectionMatrix) ||
          !(rotating ? covers(camera) : view.equals(camera.matrixWorldInverse))) {
          capture(renderer, scene, camera, roots, output, turn);
        }
        material.uniforms.rotating.value = rotating;
        renderer.setRenderTarget(output);
        renderer.clearDepth();
        // Leave the animated sky intact wherever the cached layer has no surface.
        quad.render(renderer);
        without(fixed, () => renderer.render(scene, camera));
      } finally {
        renderer.setRenderTarget(output);
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      fixed = undefined;
      quad.dispose();
      material.dispose();
    }
  };
}
