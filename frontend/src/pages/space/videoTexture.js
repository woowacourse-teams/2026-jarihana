import * as THREE from "three";

export function createVideoTexture(video, render) {
  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;
  let frameHandle;
  let interval;
  let disposed = false;
  if (video.requestVideoFrameCallback) {
    function onFrame() {
      if (disposed) return;
      render();
      frameHandle = video.requestVideoFrameCallback(onFrame);
    }
    frameHandle = video.requestVideoFrameCallback(onFrame);
  } else interval = setInterval(render, 1000 / 15);
  return { texture, dispose() {
    disposed = true;
    if (frameHandle !== undefined) video.cancelVideoFrameCallback(frameHandle);
    clearInterval(interval);
    texture.dispose();
  } };
}
