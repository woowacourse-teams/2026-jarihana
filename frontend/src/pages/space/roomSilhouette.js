import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { isOutlineSurface } from "./proximityHighlights.js";

const MAX_MASK_SIZE = 1024;
const STROKE_PX = 8;
const PADDING_PX = STROKE_PX + 3;
export function createRoomSilhouette() {
  const maskScene = new THREE.Scene();
  const mask = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture() });

  const parts = new Map();
  const batches = new Map();
  const materials = new Map();
  const bounds = new THREE.Box3();
  const partBounds = new THREE.Box3();
  const projection = new THREE.Matrix4();
  const corner = new THREE.Vector4();
  const rect = new THREE.Vector4();
  const clearColor = new THREE.Color();
  const previousScissor = new THREE.Vector4();
  const size = new THREE.Vector2();
  let previousObject;

  const stroke = new THREE.ShaderMaterial({
    uniforms: {
      mask: { value: mask.texture },
      maskDepth: { value: mask.depthTexture },
      stepUv: { value: new THREE.Vector2() },
      core: { value: new THREE.Color("#fff4b8") },
      gold: { value: new THREE.Color("#ffb41d") },
      rim: { value: new THREE.Color("#99521a") }
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D mask, maskDepth;
      uniform vec2 stepUv;
      uniform vec3 core, gold, rim;
      varying vec2 vUv;

      float sampleOutline(vec2 uv, inout float depth) {
        float coverage = texture2D(mask, uv).a;
        if (coverage > 0.0) depth = min(depth, texture2D(maskDepth, uv).r);
        return coverage;
      }

      void main() {
        float inside = texture2D(mask, vUv).a;
        if (inside >= 0.99) discard;
        float inner = 0.0;
        float outer = 0.0;
        float depth = 1.0;
        // Twice as many directions on the wider ring keep pointed details rounded.
        for (int i = 0; i < 16; ++i) {
          float angle = float(i) * 0.39269908;
          vec2 offset = vec2(cos(angle), sin(angle)) * stepUv;
          outer = max(outer, sampleOutline(vUv + offset, depth));
          if (i % 2 == 0) inner = max(inner, sampleOutline(vUv + offset * 0.48, depth));
        }
        float opacity = (1.0 - inside) * max(inner, outer);
        if (opacity < 0.01 || depth >= 1.0) discard;
        gl_FragDepth = depth;
        vec3 edge = mix(rim, gold, smoothstep(0.35, 1.0, outer));
        gl_FragColor = vec4(mix(edge, core, inner), opacity);
        #include <colorspace_fragment>
      }`
  });
  const quad = new FullScreenQuad(stroke);

  function maskMaterial(source) {
    // Shadows, glow planes and other overlays do not contribute to the model silhouette.
    if (!isOutlineSurface(source)) return undefined;
    const key = source.alphaTest ? source : source.side;
    if (!materials.has(key)) {
      materials.set(key, new THREE.MeshBasicMaterial({
        side: source.side,
        alphaTest: source.alphaTest,
        map: source.alphaTest ? source.map : null,
        alphaMap: source.alphaTest ? source.alphaMap : null
      }));
    }
    return materials.get(key);
  }

  function clearMask() {
    if (!previousObject) return;
    previousObject = undefined;
    parts.clear();
    for (const batch of batches.values()) batch.mesh?.dispose();
    batches.clear();
    maskScene.clear();
  }

  function addToBatch(part) {
    const material = maskMaterial(part.material);
    if (!material) return;
    const { geometry } = part;
    const key = `${geometry.id}:${material.id}`;
    if (!batches.has(key)) batches.set(key, { geometry, material, transforms: [] });
    batches.get(key).transforms.push(part.matrixWorld);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.union(partBounds.copy(geometry.boundingBox).applyMatrix4(part.matrixWorld));
  }

  function updateBatch(batch, camera) {
    const { geometry, material, transforms } = batch;
    if (!transforms.length) {
      if (batch.mesh) batch.mesh.count = 0;
      return;
    }
    if (!batch.mesh || batch.mesh.instanceMatrix.count < transforms.length) {
      batch.mesh?.removeFromParent();
      batch.mesh?.dispose();
      batch.mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
      batch.mesh.frustumCulled = false;
      batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      maskScene.add(batch.mesh);
    }
    batch.mesh.layers.mask = camera.layers.mask;
    batch.mesh.count = transforms.length;
    transforms.forEach((matrix, index) => batch.mesh.setMatrixAt(index, matrix));
    batch.mesh.instanceMatrix.needsUpdate = true;
  }

  function syncMask(object, camera) {
    if (previousObject !== object) {
      clearMask();
      previousObject = object;
    }
    for (const mesh of parts.values()) mesh.visible = false;
    for (const batch of batches.values()) batch.transforms.length = 0;
    bounds.makeEmpty();
    object.updateWorldMatrix(true, true);
    object.traverseVisible(part => {
      if (!part.isMesh || !part.layers.test(camera.layers)) return;
      // The board, gift and snowman reuse a few geometries across many pieces.
      if (!part.isInstancedMesh && !part.isSkinnedMesh && !part.morphTargetInfluences &&
          !Array.isArray(part.material) && part.matrixWorld.determinant() >= 0) {
        addToBatch(part);
        return;
      }
      let mesh = parts.get(part);
      if (!mesh) {
        const material = Array.isArray(part.material)
          ? part.material.map(surface => maskMaterial(surface)) : maskMaterial(part.material);
        if (Array.isArray(material) ? !material.some(Boolean) : !material) return;
        mesh = part.clone(false);
        mesh.material = material;
        mesh.matrixAutoUpdate = false;
        mesh.matrixWorldAutoUpdate = true;
        if (part.isInstancedMesh) mesh.instanceMatrix = part.instanceMatrix;
        maskScene.add(mesh);
        parts.set(part, mesh);
      }
      mesh.visible = true;
      mesh.matrix.copy(part.matrixWorld);
      mesh.updateMatrixWorld(true);
      bounds.expandByObject(mesh);
    });
    for (const batch of batches.values()) updateBatch(batch, camera);
  }

  function projectedRect(camera) {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    rect.set(Infinity, Infinity, -Infinity, -Infinity);
    for (let i = 0; i < 8; i += 1) {
      corner.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y,
        i & 4 ? bounds.max.z : bounds.min.z, 1).applyMatrix4(projection);
      // A model can cross the near plane when the player stands right beside it.
      if (corner.w <= 0) return rect.set(0, 0, 1, 1);
      const x = (corner.x / corner.w + 1) / 2;
      const y = (corner.y / corner.w + 1) / 2;
      rect.set(Math.min(rect.x, x), Math.min(rect.y, y), Math.max(rect.z, x), Math.max(rect.w, y));
    }
    return rect;
  }

  function setScissor(scissor, width, height) {
    const left = Math.max(0, Math.floor(rect.x * width));
    const bottom = Math.max(0, Math.floor(rect.y * height));
    const right = Math.min(width, Math.ceil(rect.z * width));
    const top = Math.min(height, Math.ceil(rect.w * height));
    scissor.set(left, bottom, right - left, top - bottom);
  }

  return {
    clear: clearMask,
    render(renderer, target, camera, object) {
      syncMask(object, camera);
      if (bounds.isEmpty()) return;
      renderer.getSize(size);
      projectedRect(camera);
      rect.x -= PADDING_PX / size.x; rect.z += PADDING_PX / size.x;
      rect.y -= PADDING_PX / size.y; rect.w += PADDING_PX / size.y;
      if (rect.x >= 1 || rect.y >= 1 || rect.z <= 0 || rect.w <= 0) return;
      const scale = Math.min(1, MAX_MASK_SIZE / Math.max(size.x, size.y));
      mask.setSize(Math.max(1, Math.round(size.x * scale)), Math.max(1, Math.round(size.y * scale)));
      // The stroke samples beyond the composite rectangle. Clear the whole mask to avoid stale edges.
      stroke.uniforms.stepUv.value.set(STROKE_PX / size.x, STROKE_PX / size.y);
      const autoClear = renderer.autoClear;
      const clearAlpha = renderer.getClearAlpha();
      renderer.getClearColor(clearColor);
      if (target) previousScissor.copy(target.scissor);
      else renderer.getScissor(previousScissor);
      const scissorTest = target ? target.scissorTest : renderer.getScissorTest();
      try {
        renderer.autoClear = false;
        renderer.setRenderTarget(mask);
        renderer.setClearColor(0, 0);
        renderer.clear(true, true, false);
        renderer.render(maskScene, camera);
        // One blended outline uses the room depth buffer, including foreground objects.
        if (target) {
          target.scissorTest = true;
          setScissor(target.scissor, target.width, target.height);
        } else {
          setScissor(rect, size.x, size.y);
          renderer.setScissor(rect);
          renderer.setScissorTest(true);
        }
        renderer.setRenderTarget(target);
        quad.render(renderer);
      } finally {
        if (target) {
          target.scissor.copy(previousScissor);
          target.scissorTest = scissorTest;
        } else {
          renderer.setScissor(previousScissor);
          renderer.setScissorTest(scissorTest);
        }
        renderer.setRenderTarget(target);
        renderer.setClearColor(clearColor, clearAlpha);
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      clearMask();
      mask.dispose();
      stroke.dispose();
      quad.dispose();
      for (const material of materials.values()) material.dispose();
    }
  };
}
