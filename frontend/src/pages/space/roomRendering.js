import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { TOUCH_RENDER_PIXELS } from "./roomFrameQuality.js";
import { createRoomStillFrame } from "./roomStillFrame.js";
import { createRoomSilhouette } from "./roomSilhouette.js";

// Optical glow is limited to HDR emitters; the room itself remains sharp.
export function createRoomRendering(renderer, scene, camera, backdropScene, backdropCamera, { compact = false, postProcessing = true } = {}) {
  // Default framebuffer antialiasing does not apply to these offscreen scene passes.
  const samples = compact ? 0 : Math.min(renderer.capabilities?.maxSamples ?? 0, 2);
  // Highlight depth tests use the multisample buffer directly. Postprocessing only samples color.
  const sceneTarget = { type: THREE.HalfFloatType, samples, resolveDepthBuffer: false };
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, sceneTarget));
  const beauty = new RenderPass(scene, camera);
  const backdrop = backdropScene && new RenderPass(backdropScene, backdropCamera);
  if (backdrop) {
    // Both passes share coverage, but the near scene has its own depth buffer contents.
    beauty.clear = false;
    beauty.clearDepth = true;
  }
  const glowStrength = 0.075;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), glowStrength, 0.15, 4.2);
  const output = new OutputPass();
  // Sample the finished halo while tone mapping. This skips the full-size HDR
  // blend and, with multisampling, a second resolve of the same scene.
  bloom.blendMaterial.visible = false;
  output.uniforms.roomGlow = { value: null };
  output.material.fragmentShader = output.material.fragmentShader
    .replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse, roomGlow;")
    .replace("gl_FragColor = texture2D( tDiffuse, vUv );", `
      vec4 scene = texture2D(tDiffuse, vUv);
      vec3 glow = texture2D(roomGlow, vUv).rgb;
      float halo = clamp(max(glow.r, max(glow.g, glow.b)), 0.0, 1.0);
      gl_FragColor = vec4(scene.rgb + glow, max(scene.a, halo));`);
  // All scene passes write in place and output always draws directly to the canvas.
  output.needsSwap = false;
  const passes = [backdrop, beauty, bloom, output].filter(Boolean);
  for (const pass of passes) composer.addPass(pass);
  const flightTarget = new THREE.WebGLRenderTarget(1, 1, sceneTarget);
  const flightSize = new THREE.Vector2();
  const displaySize = new THREE.Vector2(1, 1);
  const composerSize = new THREE.Vector2(1, 1);

  let silhouette, highlighted;
  let stillFrame, staticRoots;
  const renderBeauty = beauty.render.bind(beauty);
  beauty.render = (activeRenderer, outputBuffer, sceneBuffer) => {
    if (staticRoots) stillFrame.render(activeRenderer, scene, beauty.camera, sceneBuffer, staticRoots);
    else renderBeauty(activeRenderer, outputBuffer, sceneBuffer);
    renderHighlight(beauty.camera, sceneBuffer, highlighted);
  };

  function renderHighlight(activeCamera, target, highlight) {
    if (!highlight) return;
    silhouette ??= createRoomSilhouette();
    silhouette.render(renderer, target, activeCamera, highlight.object);
  }

  function resizeComposer(size) {
    if (composerSize.equals(size)) return;
    composerSize.copy(size);
    composer.setSize(size.x, size.y);
  }

  function motionTarget(width, height) {
    // The next scene pass clears its input. Walking at native size can reuse it.
    const target = composer.readBuffer;
    if (target.width === width && target.height === height) {
      flightTarget.setSize(1, 1);
      return target;
    }
    flightTarget.setSize(width, height);
    return flightTarget;
  }

  // Even an empty render resolves the full multisampled HDR target.
  function hasBackdrop() {
    return Boolean(backdrop && (backdropScene.background || backdropScene.children.some(child => child.visible)));
  }

  function renderLayers(activeCamera, target, highlight) {
    const previousTarget = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(target);
      renderer.clear();
      if (hasBackdrop()) {
        renderer.render(backdropScene, backdropCamera);
        renderer.clearDepth();
      }
      renderer.render(scene, activeCamera);
      renderHighlight(activeCamera, target, highlight);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = autoClear;
    }
  }

  return {
    resize(w, h) {
      stillFrame?.invalidate();
      displaySize.set(w, h);
      if (postProcessing) resizeComposer(displaySize);
    },
    setPostProcessing(enabled) {
      if (enabled === postProcessing) return false;
      postProcessing = enabled;
      stillFrame?.invalidate();
      if (!enabled) {
        flightTarget.setSize(1, 1);
        composerSize.set(1, 1);
        composer.setSize(1, 1);
      } else resizeComposer(displaySize);
      return true;
    },
    compile(activeCamera) {
      const previousTarget = renderer.getRenderTarget();
      try {
        // Direct draws compile the screen color conversion into the scene materials.
        renderer.setRenderTarget(postProcessing ? flightTarget : null);
        return Promise.all([
          renderer.compileAsync(scene, activeCamera),
          backdrop && renderer.compileAsync(backdropScene, backdropCamera)
        ]);
      } finally { renderer.setRenderTarget(previousTarget); }
    },
    prepareAssets(activeCamera, width, height) {
      const hidden = [];
      const culled = [];
      scene.traverse((object) => {
        if (!object.visible && !object.isLight) { hidden.push(object); object.visible = true; }
        if (object.frustumCulled) { culled.push(object); object.frustumCulled = false; }
      });
      try {
        // Upload hidden floors and exterior assets before releasing the loading screen.
        this.prepareFlight(activeCamera, width, height, { warmShadows: true });
      } finally {
        hidden.forEach((object) => { object.visible = false; });
        culled.forEach((object) => { object.frustumCulled = true; });
      }
    },
    prepareFlight(activeCamera, width, height, { warmShadows = false } = {}) {
      if (!postProcessing) {
        // Never expose the temporarily expanded scene during asset upload.
        if (!warmShadows) return;
        width = height = 1;
      }
      const target = motionTarget(width, height);
      // Reserve the full-size HDR target in idle time while warming shaders over one pixel.
      target.viewport.set(0, 0, 1, 1);
      const shadowUpdate = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = warmShadows;
      try {
        // Submit an offscreen frame so shaders, geometry and textures are ready for the first visible move.
        renderLayers(activeCamera, target);
      } finally {
        target.viewport.set(0, 0, width, height);
        // A shadow warmup used a different presentation. Restore the map on the next frame.
        renderer.shadowMap.needsUpdate = shadowUpdate || warmShadows;
      }
    },
    render(activeCamera, atmosphere, { moving = false, flying = false, preview = false, continuousGlow = false, highlight, stillRoots, walking } = {}) {
      if (!highlight) silhouette?.clear();
      if (!postProcessing) {
        renderLayers(activeCamera, null, highlight);
        return;
      }
      // A resolved depth texture cannot preserve subpixel MSAA coverage.
      // Keep the additional HDR color and depth storage within the mobile pixel budget.
      const cacheable = walking && stillRoots && !samples && backdrop && !moving && !flying && !preview &&
        !renderer.shadowMap.needsUpdate && displaySize.x * displaySize.y <= TOUCH_RENDER_PIXELS;
      if (!cacheable) stillFrame?.invalidate();
      if (!walking && stillFrame) {
        stillFrame.dispose();
        stillFrame = undefined;
        composer.writeBuffer.dispose();
        composer.writeBuffer.depthTexture = null;
      }
      if (!continuousGlow && (flying || (moving && !preview))) {
        // Keep motion on the warmed linear material path; direct screen rendering needs different shaders.
        renderer.getDrawingBufferSize(flightSize);
        const target = motionTarget(flightSize.x, flightSize.y);
        renderLayers(activeCamera, target, highlight);
        output.uniforms.roomGlow.value = null;
        output.renderToScreen = true;
        output.render(renderer, null, target);
        return;
      }
      if (preview) flightTarget.setSize(1, 1);
      if (backdrop) {
        // Cached frames composite onto the initial pass, even with a transparent sky.
        backdrop.enabled = cacheable || hasBackdrop();
        beauty.clear = !backdrop.enabled;
        beauty.clearDepth = backdrop.enabled;
      }
      beauty.camera = activeCamera;
      // Startrack keeps the same effects while walking. Adaptive resolution still limits the cost.
      resizeComposer(continuousGlow && moving && !preview ? renderer.getDrawingBufferSize(flightSize) : displaySize);
      const showGlow = continuousGlow || !moving;
      bloom.enabled = showGlow && atmosphere.lamps > 0;
      output.uniforms.roomGlow.value = bloom.enabled ? bloom.renderTargetsHorizontal[0].texture : null;
      bloom.strength = glowStrength * Math.min(1, atmosphere.lamps / 100);
      if (cacheable) {
        stillFrame ??= createRoomStillFrame(composer.writeBuffer);
        staticRoots = stillRoots;
      }
      highlighted = highlight;
      try {
        composer.render();
      } finally {
        staticRoots = undefined;
        highlighted = undefined;
      }
    },
    dispose() {
      flightTarget.dispose();
      stillFrame?.dispose();
      silhouette?.dispose();
      for (const pass of passes) pass.dispose();
      composer.dispose();
    }
  };
}
