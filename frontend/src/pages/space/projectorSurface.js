import * as THREE from "three";

const WALL_SCREEN_FRAME = { width: 3.5, height: 1.9, y: 1.8, z: 0.12 };

export function createProjectorSurface(render) {
  let active;
  const worldScale = new THREE.Vector3();
  function detach() {
    if (!active) return;
    active.dispose();
    active = null;
  }
  function set(object, video) {
    const screen = object?.getObjectByName("presentation-screen");
    const frame = screen?.userData.projectionFrame ?? WALL_SCREEN_FRAME;
    if (screen && video) screen.getWorldScale(worldScale);
    const screenRatio = frame.width * worldScale.x / (frame.height * worldScale.y);
    if (active && screen === active.screen && video === active.video && screenRatio === active.screenRatio) return;
    detach();
    if (!screen || !video) return;
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.PlaneGeometry(1, 1);
    const background = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }));
    const image = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    background.position.set(0, frame.y, frame.z);
    background.scale.set(frame.width, frame.height, 1);
    image.position.z = 0.004;
    background.add(image);
    screen.add(background);
    function fit() {
      const ratio = video.videoWidth / video.videoHeight || 16 / 9;
      image.scale.set(Math.min(1, ratio / screenRatio), Math.min(1, screenRatio / ratio), 1);
      render();
    }
    video.addEventListener("resize", fit);
    fit();
    let frameHandle;
    let interval;
    if (video.requestVideoFrameCallback) {
      function onFrame() { render(); frameHandle = video.requestVideoFrameCallback(onFrame); }
      frameHandle = video.requestVideoFrameCallback(onFrame);
    } else interval = setInterval(render, 1000 / 15);
    active = { screen, video, screenRatio, dispose() {
      if (frameHandle !== undefined) video.cancelVideoFrameCallback(frameHandle);
      clearInterval(interval);
      video.removeEventListener("resize", fit);
      background.removeFromParent();
      texture.dispose();
      image.material.dispose();
      background.material.dispose();
      plane.dispose();
      render();
    } };
  }
  return { set, detach };
}
