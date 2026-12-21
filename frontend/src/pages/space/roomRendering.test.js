import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { createRoomRendering } from "./roomRendering";

jest.mock("three/addons/postprocessing/EffectComposer.js", () => ({ EffectComposer: jest.fn((renderer, target) => ({
  readBuffer: target.clone(), writeBuffer: target,
  passes: [], addPass(pass) { this.passes.push(pass); },
  setSize: jest.fn(function (w, h) { this.readBuffer.setSize(w, h); this.writeBuffer.setSize(w, h); }), render: jest.fn(), dispose: jest.fn()
})) }));
jest.mock("three/addons/postprocessing/RenderPass.js", () => ({ RenderPass: jest.fn((scene, camera) => ({ camera, render: jest.fn(), dispose: jest.fn() })) }));
jest.mock("three/addons/postprocessing/UnrealBloomPass.js", () => ({ UnrealBloomPass: jest.fn((size, strength, radius, threshold) => ({
  strength, radius, threshold, renderTargetsHorizontal: [{ texture: {} }], blendMaterial: {}, dispose: jest.fn()
})) }));
jest.mock("three/addons/postprocessing/OutputPass.js", () => {
  const { OutputPass } = jest.requireActual("three/addons/postprocessing/OutputPass.js");
  return { OutputPass: jest.fn(() => Object.assign(new OutputPass(), { render: jest.fn(), dispose: jest.fn() })) };
});

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const runtime = createRoomRendering({}, scene, camera);
  const composer = EffectComposer.mock.results.at(-1).value;
  return { scene, camera, runtime, composer, passes: composer.passes };
}

test("adds glow while retaining coverage without two full-screen copy passes", () => {
  const { runtime, composer, scene, camera, passes: [beauty, bloom, output] } = setup();
  runtime.resize(1200, 800);
  runtime.render(camera, { shadows: true, lamps: 100 });
  expect(composer.passes).toHaveLength(3);
  expect(beauty.camera).toBe(camera);
  expect(bloom.blendMaterial.visible).toBe(false);
  expect(output.uniforms.roomGlow.value).toBe(bloom.renderTargetsHorizontal[0].texture);
  expect(output.material.fragmentShader).toContain("uniform sampler2D tDiffuse, roomGlow;");
  expect(output.material.fragmentShader).toContain("vec4(scene.rgb + glow, max(scene.a, halo))");
  expect(scene.background).toBeNull();
  expect(bloom).toMatchObject({ strength: 0.075, radius: 0.15, threshold: 4.2 });
  expect(output.needsSwap).toBe(false);
  expect(composer.setSize).toHaveBeenCalledWith(1200, 800);
  runtime.dispose();
  for (const pass of composer.passes) expect(pass.dispose).toHaveBeenCalledTimes(1);
  expect(composer.dispose).toHaveBeenCalledTimes(1);
});

test("switches walking camera projection and adjusts bloom to the lamp setting", () => {
  const { runtime, camera, passes: [beauty, bloom, output] } = setup();
  const perspective = new THREE.PerspectiveCamera();
  runtime.render(perspective, { lamps: 50 });
  expect(beauty.camera).toBe(perspective);
  expect(bloom.strength).toBe(0.0375);
  runtime.render(camera, { lamps: 0 });
  expect(beauty.camera).toBe(camera);
  expect(bloom.enabled).toBe(false);
  expect(output.uniforms.roomGlow.value).toBeNull();
});

test("draws the horizon behind the near scene in the same scene target", () => {
  const scene = new THREE.Scene();
  const backdrop = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const horizonCamera = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering({}, scene, camera, backdrop, horizonCamera);
  const { passes } = EffectComposer.mock.results.at(-1).value;
  expect(passes[0].camera).toBe(horizonCamera);
  expect(passes[1]).toMatchObject({ camera, clear: false, clearDepth: true });
  expect(passes).toHaveLength(4);
  runtime.dispose();
});

test("direct rendering skips both postprocessing paths and restores the current size when enabled", () => {
  const renderer = { autoClear: true, getRenderTarget: () => null, setRenderTarget: jest.fn(),
    clear: jest.fn(), clearDepth: jest.fn(), render: jest.fn() };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, scene, camera, null, null, { postProcessing: false });
  const composer = EffectComposer.mock.results.at(-1).value;
  runtime.resize(1440, 900);
  for (const moving of [false, true]) runtime.render(camera, { lamps: 100 }, { moving, continuousGlow: true });
  expect(renderer.render.mock.calls).toEqual([[scene, camera], [scene, camera]]);
  expect(renderer.setRenderTarget.mock.calls.every(([target]) => target === null)).toBe(true);
  expect(composer.render).not.toHaveBeenCalled();
  expect(composer.passes.at(-1).render).not.toHaveBeenCalled();
  expect(runtime.setPostProcessing(true)).toBe(true);
  expect(runtime.setPostProcessing(true)).toBe(false);
  runtime.render(camera, { lamps: 100 });
  expect(composer.render).toHaveBeenCalledTimes(1);
  expect(composer.setSize).toHaveBeenLastCalledWith(1440, 900);
  runtime.setPostProcessing(false);
  expect(composer.setSize).toHaveBeenLastCalledWith(1, 1);
  runtime.render(camera, { lamps: 100 }, { moving: true });
  expect(composer.render).toHaveBeenCalledTimes(1);
  runtime.dispose();
});

test("direct rendering still outlines interactive objects and restores the screen scissor", () => {
  const renderer = {
    autoClear: true, getRenderTarget: () => null, setRenderTarget: jest.fn(),
    getClearAlpha: () => 0, getClearColor: color => color.set(0), setClearColor: jest.fn(),
    getSize: size => size.set(900, 600), getScissor: rect => rect.set(0, 0, 900, 600),
    getScissorTest: () => false, setScissor: jest.fn(), setScissorTest: jest.fn(),
    clear: jest.fn(), render: jest.fn()
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100);
  const object = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  object.position.z = -4;
  scene.add(object);
  const runtime = createRoomRendering(renderer, scene, camera, null, null, { postProcessing: false });
  runtime.render(camera, { lamps: 100 }, { moving: true, walking: true, highlight: { object } });
  expect(renderer.setScissorTest.mock.calls).toEqual([[true], [false]]);
  expect(renderer.setScissor).toHaveBeenLastCalledWith(new THREE.Vector4(0, 0, 900, 600));
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  expect(renderer.render).toHaveBeenCalledTimes(3);
  expect(renderer.autoClear).toBe(true);
  runtime.dispose();
  object.geometry.dispose();
  object.material.dispose();
});

test("moving frames preserve the HDR material path and settled frames restore effects", () => {
  const renderer = { autoClear: true, capabilities: { maxSamples: 4 }, getRenderTarget: () => null,
    setRenderTarget: jest.fn(), clear: jest.fn(), clearDepth: jest.fn(), render: jest.fn(),
    getDrawingBufferSize: (size) => size.set(960, 540) };
  const scene = new THREE.Scene();
  const backdrop = new THREE.Scene();
  const sky = new THREE.Group();
  backdrop.add(sky);
  const camera = new THREE.OrthographicCamera();
  const horizon = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, scene, camera, backdrop, horizon);
  const composer = EffectComposer.mock.results.at(-1).value;
  const output = composer.passes.at(-1);
  const atmosphere = { shadows: true, lamps: 100 };

  runtime.render(camera, atmosphere, { moving: true });
  const target = renderer.setRenderTarget.mock.calls[0][0];
  expect(target).toBeInstanceOf(THREE.WebGLRenderTarget);
  expect(target).toMatchObject({ width: 960, height: 540, samples: 2 });
  expect(target.texture.type).toBe(THREE.HalfFloatType);
  expect(output.renderToScreen).toBe(true);
  expect(output.render).toHaveBeenCalledWith(renderer, null, target);
  expect(renderer.clear).toHaveBeenCalledTimes(1);
  expect(renderer.render.mock.calls).toEqual([[backdrop, horizon], [scene, camera]]);
  expect(renderer.clearDepth.mock.invocationCallOrder[0]).toBeGreaterThan(renderer.render.mock.invocationCallOrder[0]);
  expect(renderer.clearDepth.mock.invocationCallOrder[0]).toBeLessThan(renderer.render.mock.invocationCallOrder[1]);
  expect(renderer.autoClear).toBe(true);
  expect(composer.render).not.toHaveBeenCalled();

  sky.visible = false;
  renderer.render.mockClear();
  runtime.render(camera, atmosphere, { moving: true });
  expect(renderer.render.mock.calls).toEqual([[scene, camera]]);
  expect(renderer.clearDepth).toHaveBeenCalledTimes(1);
  sky.visible = true;
  runtime.render(camera, atmosphere, { moving: true });
  expect(renderer.render.mock.calls.slice(-2)).toEqual([[backdrop, horizon], [scene, camera]]);

  runtime.render(camera, atmosphere, { moving: true, preview: true });
  expect(renderer.render).toHaveBeenCalledTimes(3);
  expect(composer.render).toHaveBeenCalledTimes(1);
  expect(composer.passes.slice(2).map((pass) => pass.enabled)).toEqual([false, true]);
  expect(output.uniforms.roomGlow.value).toBeNull();

  runtime.render(camera, atmosphere);
  expect(composer.render).toHaveBeenCalledTimes(2);
  expect(composer.passes[0].enabled).toBe(true);
  expect(composer.passes[1]).toMatchObject({ clear: false, clearDepth: true });
  expect(composer.passes.slice(2).map((pass) => pass.enabled)).toEqual([true, true]);
  expect(output.uniforms.roomGlow.value).toBe(composer.passes[2].renderTargetsHorizontal[0].texture);
  sky.visible = false;
  runtime.render(camera, atmosphere);
  expect(composer.passes[0].enabled).toBe(false);
  expect(composer.passes[1]).toMatchObject({ clear: true, clearDepth: false });
  runtime.render(camera, atmosphere, { moving: true });
  expect(output.uniforms.roomGlow.value).toBeNull();
  runtime.dispose();
});

test("Startrack keeps the same lamp glow while moving and adapts the render resolution", () => {
  const renderer = { getDrawingBufferSize: size => size.set(640, 360) };
  const camera = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, new THREE.Scene(), camera);
  const composer = EffectComposer.mock.results.at(-1).value;
  const [, bloom] = composer.passes;

  runtime.resize(1280, 720);
  for (const options of [{ moving: true }, { moving: true, preview: true }, { moving: true, flying: true }, {}]) {
    runtime.render(camera, { lamps: 60 }, { ...options, continuousGlow: true });
    expect(bloom.enabled).toBe(true);
    expect(bloom.strength).toBeCloseTo(0.045);
  }
  expect(composer.setSize.mock.calls).toEqual([[1280, 720], [640, 360], [1280, 720], [640, 360], [1280, 720]]);
  runtime.render(camera, { lamps: 0 }, { moving: true, continuousGlow: true });
  expect(bloom.enabled).toBe(false);
  expect(composer.render).toHaveBeenCalledTimes(5);
  runtime.dispose();
});

test("walking at display size reuses the lit scene buffer, including after a resize", () => {
  const size = new THREE.Vector2(1748, 804);
  const renderer = { getDrawingBufferSize: (target) => target.copy(size), getRenderTarget: () => null,
    setRenderTarget: jest.fn(), clear: jest.fn(), render: jest.fn(), shadowMap: {} };
  const camera = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, new THREE.Scene(), camera);
  const { readBuffer, passes } = EffectComposer.mock.results.at(-1).value;
  const output = passes.at(-1);
  runtime.resize(size.x, size.y);
  runtime.prepareFlight(camera, size.x, size.y);
  expect(renderer.setRenderTarget.mock.calls[0][0]).toBe(readBuffer);
  expect(readBuffer.viewport.toArray()).toEqual([0, 0, size.x, size.y]);
  expect(readBuffer.depthBuffer).toBe(true);
  expect(readBuffer.resolveDepthBuffer).toBe(false);
  runtime.render(camera, {}, { moving: true });
  expect(output.render.mock.calls.at(-1)[2]).toBe(readBuffer);
  size.set(800, 450);
  runtime.render(camera, {}, { moving: true });
  const smaller = output.render.mock.calls.at(-1)[2];
  expect(smaller).not.toBe(readBuffer);
  expect(readBuffer.width).toBe(1748);
  runtime.resize(size.x, size.y);
  runtime.render(camera, {}, { flying: true });
  expect(output.render.mock.calls.at(-1)[2]).toBe(readBuffer);
  expect(smaller.width).toBe(1);
  runtime.dispose();
});

test("reserves the flight buffer during warmup and reuses it at the visible resolution", () => {
  let warmViewport;
  const renderer = { autoClear: true, capabilities: { maxSamples: 4 }, shadowMap: { needsUpdate: true }, getRenderTarget: () => null,
    setRenderTarget: jest.fn((target) => { if (target) warmViewport = target.viewport.clone(); }),
    clear: jest.fn(), render: jest.fn(),
    getDrawingBufferSize: (size) => size.set(800, 450) };
  const camera = new THREE.OrthographicCamera();
  const runtime = createRoomRendering(renderer, new THREE.Scene(), camera);
  const composer = EffectComposer.mock.results.at(-1).value;
  const output = composer.passes.at(-1);

  runtime.prepareFlight(camera, 800, 450);
  const target = renderer.setRenderTarget.mock.calls[0][0];
  expect(target).toMatchObject({ width: 800, height: 450, samples: 2 });
  expect(EffectComposer.mock.calls.at(-1)[1].samples).toBe(2);
  expect(warmViewport.toArray()).toEqual([0, 0, 1, 1]);
  expect(target.viewport.toArray()).toEqual([0, 0, 800, 450]);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  expect(renderer.shadowMap.needsUpdate).toBe(true);
  expect(output.render).not.toHaveBeenCalled();

  renderer.shadowMap.needsUpdate = false;
  renderer.render.mockImplementationOnce(() => {
    expect(renderer.shadowMap.needsUpdate).toBe(true);
    renderer.shadowMap.needsUpdate = false;
  });
  runtime.prepareFlight(camera, 800, 450, { warmShadows: true });
  expect(renderer.shadowMap.needsUpdate).toBe(true);

  const disposeTarget = jest.spyOn(target, "dispose");
  runtime.render(camera, {}, { moving: true });
  expect(renderer.setRenderTarget.mock.calls.at(-2)[0]).toBe(target);
  expect(output.render).toHaveBeenCalledWith(renderer, null, target);
  runtime.render(camera, {}, { moving: true, flying: true });
  expect(target).toMatchObject({ width: 800, height: 450 });
  expect(disposeTarget).not.toHaveBeenCalled();
  expect(output.renderToScreen).toBe(true);
  expect(output.render).toHaveBeenCalledTimes(2);
  expect(output.render).toHaveBeenCalledWith(renderer, null, target);
  expect(composer.render).not.toHaveBeenCalled();

  runtime.render(camera, {}, { preview: true });
  expect(disposeTarget).toHaveBeenCalledTimes(1);
  expect(target).toMatchObject({ width: 1, height: 1 });
  runtime.dispose();
});


test("precompiles room materials for HDR without leaving a render target bound", async () => {
  let resolveRoom;
  let target;
  const roomReady = new Promise((resolve) => { resolveRoom = resolve; });
  const renderer = { getRenderTarget: () => null, setRenderTarget: (value) => { target = value; },
    compileAsync: jest.fn(() => { expect(target.texture.type).toBe(THREE.HalfFloatType); return roomReady; }) };
  const scene = new THREE.Scene();
  const backdrop = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const horizon = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, scene, camera, backdrop, horizon);
  let ready = false;
  const compilation = runtime.compile(camera).then(() => { ready = true; });
  expect(target).toBeNull();
  expect(renderer.compileAsync.mock.calls).toEqual([[scene, camera], [backdrop, horizon]]);
  await Promise.resolve();
  expect(ready).toBe(false);
  resolveRoom(); await compilation;
  expect(ready).toBe(true);
  runtime.dispose();
});

test("uploads hidden floor assets offscreen and restores visibility and culling even on failure", () => {
  const { runtime, scene, camera } = setup();
  const floor = new THREE.Group(); floor.visible = false;
  const chair = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  floor.add(chair); scene.add(floor);
  runtime.prepareFlight = jest.fn(() => {
    expect(floor.visible).toBe(true);
    expect(chair.frustumCulled).toBe(false);
    throw new Error("context lost");
  });
  expect(() => runtime.prepareAssets(camera, 1200, 800)).toThrow("context lost");
  expect(runtime.prepareFlight).toHaveBeenCalledWith(camera, 1200, 800, { warmShadows: true });
  expect(floor.visible).toBe(false);
  expect(chair.frustumCulled).toBe(true);
  runtime.dispose();
});

test.each([0, 4])("keeps the still view within the pixel budget and preserves multisampling (%i samples supported)", maxSamples => {
  const renderer = { capabilities: { maxSamples }, shadowMap: {}, getDrawingBufferSize: size => size.set(1748, 804) };
  const camera = new THREE.PerspectiveCamera();
  const runtime = createRoomRendering(renderer, new THREE.Scene(), camera, new THREE.Scene(), camera);
  const { writeBuffer } = EffectComposer.mock.results.at(-1).value;
  const options = { walking: true, stillRoots: [new THREE.Group()], continuousGlow: true };
  runtime.resize(1920, 1080);
  runtime.render(camera, {}, options);
  expect(writeBuffer.depthTexture).toBeNull();
  runtime.resize(1748, 804);
  for (const state of [{ moving: true }, { flying: true }, { preview: true }]) {
    runtime.render(camera, {}, { ...options, ...state });
    expect(writeBuffer.depthTexture).toBeNull();
  }
  renderer.shadowMap.needsUpdate = true;
  runtime.render(camera, {}, options);
  expect(writeBuffer.depthTexture).toBeNull();
  renderer.shadowMap.needsUpdate = false;
  runtime.render(camera, {}, options);
  if (maxSamples) expect(writeBuffer.depthTexture).toBeNull();
  else expect(writeBuffer.depthTexture).toBeInstanceOf(THREE.DepthTexture);
  const release = jest.spyOn(writeBuffer, "dispose");
  runtime.render(camera, {}, { preview: true });
  expect(writeBuffer.depthTexture).toBeNull();
  expect(release).toHaveBeenCalledTimes(maxSamples ? 0 : 1);
  runtime.dispose();
});
