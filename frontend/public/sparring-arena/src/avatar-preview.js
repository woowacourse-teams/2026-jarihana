import * as THREE from 'three';
import { createWalkingCharacters } from './walking-characters.js';
import { readAvatarAppearance } from './avatar-appearance.js';
import { createStudioEnvironment } from './studio-materials.js';

export { drawFace } from './studio-face.js';

const componentFramings = new Set(['feet', 'bag', 'handheld', 'belt']);
const groundOffset = appearance => {
  const item = appearance?.details?.items?.find(item => item.anchor === 'groundSide');
  return item ? .36 + item.size * .12 : 0;
};

function frameAttachment(camera, scene, anchor) {
  // The platform and avatar meshes are hidden here, leaving the equipped item to measure.
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  scene.traverseVisible(object => {
    if (object.isMesh) bounds.expandByObject(object);
  });
  if (bounds.isEmpty()) return false;

  const center = bounds.getCenter(new THREE.Vector3());
  const dimensions = bounds.getSize(new THREE.Vector3());
  const span = Math.max(dimensions.x, dimensions.y, dimensions.z) * 0.64;
  camera.left = camera.bottom = -span;
  camera.right = camera.top = span;
  const back = anchor === 'back';
  camera.position.copy(center).add(new THREE.Vector3(back ? 0.35 : 0.9, 0.5, back ? -5 : 5));
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  return true;
}

// One model factory for live full-body previews and fixed, transparent face images.
export function createAvatarPreview(container, {
  platformColor = 0xf7f8ed, lightweight = false, initialAppearance = null
} = {}) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lightweight ? 1.25 : 1.7));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = !lightweight;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0xffffff, 0);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  if (!lightweight) scene.environment = createStudioEnvironment(renderer);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe5e7eb, lightweight ? 2.2 : 0.7));
  const sun = new THREE.DirectionalLight(0xfff5e9, 2.6);
  sun.position.set(-4, 10, 7); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 2.5, bottom: -1, near: 0.5, far: 25 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.012; sun.shadow.bias = -0.0002; scene.add(sun);
  const fill = new THREE.DirectionalLight(0xe9faff, 0.5); fill.position.set(5, 4, -5); scene.add(fill);
  if (!lightweight) {
    const bounce = new THREE.DirectionalLight(0xf1f5ff, 0.65);
    bounce.position.set(4, 3, 5); scene.add(bounce);
  }
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(0.91, 1, 0.12, 64), lightweight
    ? new THREE.MeshLambertMaterial({ color: platformColor }) : new THREE.MeshStandardMaterial({ color: platformColor, roughness: 0.9 }));
  platform.position.y = -0.06; platform.receiveShadow = true; scene.add(platform);
  const camera = new THREE.OrthographicCamera(-1.7, 1.7, 2.5, -0.25, 0.1, 30);
  camera.position.set(0, 1.75, 8); camera.lookAt(0, 1, 0);
  const portraitCamera = new THREE.OrthographicCamera(-0.75, 0.75, 0.75, -0.75, 0.1, 15);
  portraitCamera.position.set(0, 1.72, 6); portraitCamera.lookAt(0, 1.72, 0);
  const feetCamera = new THREE.OrthographicCamera(-0.5, 0.5, 0.25, -0.25, 0.1, 15);
  feetCamera.position.set(0.7, 1.8, 2.5); feetCamera.lookAt(0, 0.1, 0.07);
  const bodyCamera = new THREE.OrthographicCamera(-1.52, 1.52, 1.52, -1.52, 0.1, 30);
  const outfitCamera = new THREE.OrthographicCamera(-.90, .90, .90, -.90, 0.1, 15);
  outfitCamera.position.set(0, .95, 6); outfitCamera.lookAt(0, .95, 0);
  const detailCamera = new THREE.OrthographicCamera(-0.60, 0.60, 0.60, -0.60, 0.1, 15);
  // The small, idle MyPage card uses the same geometry with inexpensive lighting.
  const models = createWalkingCharacters(scene, 1, { lightweight }), origin = new THREE.Vector3();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let appearance = readAvatarAppearance(initialAppearance), pose = 'idle', yaw = 0, frame = 0, disposed = false, visible = true;
  let width = 1, height = 1, view = 'body';
  function draw(time = 0) {
    if (disposed) return;
    const moving = !reduced.matches;
    const packed = pose === 'packed';
    const state = packed ? { crouch: 0.9, leftArm: -0.95, rightArm: -0.95, head: 0.04 }
      : { stride: pose === 'walk' && moving ? Math.sin(time * 5) : 0,
        stepLift: 0.05, speaking: pose === 'talk' && moving, time };
    models.draw(0, { appearance }, origin, 1, state, yaw);
    const reach = groundOffset(appearance);
    platform.scale.x = 1 + reach;
    platform.rotation.y = yaw;
    platform.position.set(reach * Math.cos(yaw), -0.06, -reach * Math.sin(yaw));
    const center = view === 'body' ? reach * Math.cos(yaw) : 0;
    const targetY = view === 'face' ? 1.72 : 1;
    camera.position.set(center, view === 'face' ? 1.72 : 1.75, 8);
    camera.lookAt(center, targetY, 0);
    renderer.render(scene, camera);
  }
  function animate(now) {
    frame = 0; draw(now / 1000);
    if (!disposed && visible && !document.hidden && !reduced.matches && (pose === 'walk' || pose === 'talk')) frame = requestAnimationFrame(animate);
  }
  function refresh(force = false) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    // Explicit edits must reach the canvas even if an observer still reports it offscreen.
    // Continuous animation remains paused while hidden or outside the viewport.
    if (!disposed && (force === true || (visible && !document.hidden))) animate(performance.now());
  }
  function resize() {
    width = Math.max(1, container.clientWidth); height = Math.max(1, container.clientHeight);
    const span = view === 'face' ? 0.8 : 1.5;
    camera.position.set(0, view === 'face' ? 1.72 : 1.75, 8);
    camera.lookAt(0, view === 'face' ? 1.72 : 1, 0);
    camera.left = -span * width / height; camera.right = span * width / height;
    camera.top = span; camera.bottom = -span; camera.updateProjectionMatrix();
    renderer.setSize(width, height, false); refresh();
  }
  const observer = new ResizeObserver(resize); observer.observe(container);
  const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; refresh(); }); intersection.observe(container);
  document.addEventListener('visibilitychange', refresh); reduced.addEventListener('change', refresh);
  const contextLost = event => { event.preventDefault(); container.dispatchEvent(new Event('avatarerror')); };
  renderer.domElement.addEventListener('webglcontextlost', contextLost);
  resize();
  return {
    setAppearance(value) { appearance = readAvatarAppearance(value); refresh(true); },
    setPose(value) { if (pose !== value && ['idle', 'walk', 'talk', 'packed'].includes(value)) { pose = value; refresh(true); } },
    setRotation(degrees) { yaw = THREE.MathUtils.degToRad(degrees); refresh(true); },
    setView(value) { if (view !== value && ['body', 'face'].includes(value)) { view = value; resize(); refresh(true); } },
    portrait(value, size = 256, framing = 'face') {
      const normalized = readAvatarAppearance(value);
      if (!normalized) throw new Error('캐릭터 외형을 확인해 주세요.');
      const ratio = renderer.getPixelRatio();
      let visibility;
      try {
        const feet = framing === 'feet';
        const attachment = framing === 'attachment' ? normalized.details?.items?.[0] : null;
        let body = framing === 'body' || (framing === 'attachment' && !attachment);
        let useDetailCamera = componentFramings.has(framing);
        renderer.setPixelRatio(1); renderer.setSize(feet ? size * 2 : size, size, false); platform.visible = false;
        models.draw(0, { appearance: normalized }, origin, 1, {}, 0);
        visibility = models.pickMeshes.map(mesh => [mesh, mesh.visible]);
        if (feet) for (const [mesh] of visibility) mesh.visible &&= ['footwear', 'sole', 'studioFoot', 'studioShoeTrim', 'studioShoeDetail'].includes(mesh.userData.avatarMaterial);
        if (framing === 'belt') {
          detailCamera.left = detailCamera.bottom = -.46;
          detailCamera.right = detailCamera.top = .46;
          detailCamera.position.set(0, .84, 6);
          detailCamera.lookAt(0, .84, 0);
          detailCamera.updateProjectionMatrix();
        }
        if (framing === 'bag') {
          for (const [mesh] of visibility) mesh.visible &&= mesh.userData.avatarMaterial.startsWith('bag');
          const angle = normalized.bag === 'backpack' ? [1.2, 1.4, -3.5] : normalized.bag === 'shoulder' ? [2.7, 1.3, -1.8] : [0.9, 1.35, 3.4];
          detailCamera.left = -0.60; detailCamera.right = 0.60; detailCamera.top = 0.60; detailCamera.bottom = -0.60;
          detailCamera.position.set(...angle); detailCamera.lookAt(0.12, 1.04, 0); detailCamera.updateProjectionMatrix();
        }
        if (framing === 'handheld') {
          for (const [mesh] of visibility) mesh.visible &&= mesh.userData.avatarMaterial.startsWith('item');
          const laptop = normalized.handheld === 'laptop', span = laptop ? 0.42 : 0.27;
          detailCamera.left = -span; detailCamera.right = span; detailCamera.top = span; detailCamera.bottom = -span;
          detailCamera.position.set(laptop ? 0.9 : 0.85, 1.65, 3.4);
          detailCamera.lookAt(laptop ? 0.41 : 0.24, laptop ? 1.24 : 1.06, 0.4); detailCamera.updateProjectionMatrix();
        }
        if (attachment) {
          for (const [mesh] of visibility) mesh.visible = false;
          useDetailCamera = frameAttachment(detailCamera, scene, attachment.anchor);
          body = !useDetailCamera;
          if (body) for (const [mesh, visible] of visibility) mesh.visible = visible;
        }
        if (body) {
          const center = groundOffset(normalized);
          bodyCamera.position.set(center, 1.58, 8);
          bodyCamera.lookAt(center, 1.07, 0);
        }
        models.showStudioItems(!componentFramings.has(framing));
        const camera = body ? bodyCamera : feet ? feetCamera : useDetailCamera ? detailCamera
          : framing === 'outfit' ? outfitCamera : portraitCamera;
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } finally {
        if (visibility) for (const [mesh, visible] of visibility) mesh.visible = visible;
        models.showStudioItems(true);
        platform.visible = true; renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); draw();
      }
    },
    dispose() {
      disposed = true; if (frame) cancelAnimationFrame(frame);
      observer.disconnect(); intersection.disconnect();
      reduced.removeEventListener('change', refresh); document.removeEventListener('visibilitychange', refresh);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
      models.dispose();
      const geometries = new Set(), materials = new Set();
      scene.traverse(object => {
        if (object.geometry) geometries.add(object.geometry);
        for (const material of [object.material, object.customDepthMaterial, object.customDistanceMaterial].flat().filter(Boolean)) materials.add(material);
        if (object.isInstancedMesh) object.dispose();
      });
      geometries.forEach(value => value.dispose()); materials.forEach(value => value.dispose());
      scene.environment?.dispose(); sun.shadow.map?.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
