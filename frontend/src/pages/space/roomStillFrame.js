import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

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
    uniforms: { colorMap: { value: target.texture }, depthMap: { value: target.depthTexture } },
    blending: THREE.NoBlending,
    depthFunc: THREE.AlwaysDepth,
    toneMapped: false,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      uniform sampler2D colorMap;
      uniform highp sampler2D depthMap;
      void main() {
        ivec2 pixel = ivec2(gl_FragCoord.xy);
        float depth = texelFetch(depthMap, pixel, 0).r;
        if (depth >= 1.0) discard;
        gl_FragDepth = depth;
        gl_FragColor = texelFetch(colorMap, pixel, 0);
      }`
  });
  const quad = new FullScreenQuad(material);
  let fixed;
  let cameraMask;
  const view = new THREE.Matrix4();
  const projection = new THREE.Matrix4();

  function capture(renderer, scene, camera, roots) {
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
    renderer.setRenderTarget(target);
    renderer.clear();
    without(live, () => renderer.render(scene, camera));
    fixed = solid;
    cameraMask = camera.layers.mask;
    view.copy(camera.matrixWorldInverse);
    projection.copy(camera.projectionMatrix);
  }

  return {
    invalidate() { fixed = undefined; },
    render(renderer, scene, camera, output, roots) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        camera.updateMatrixWorld();
        if (!fixed || cameraMask !== camera.layers.mask ||
          !view.equals(camera.matrixWorldInverse) || !projection.equals(camera.projectionMatrix)) {
          capture(renderer, scene, camera, roots);
        }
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
