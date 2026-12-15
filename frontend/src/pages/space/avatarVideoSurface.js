import * as THREE from "three";
import { createVideoTexture } from "./videoTexture.js";

export function createAvatarVideos(render) {
  const surfaces = new Map();
  const orientation = new THREE.Quaternion();
  const forward = new THREE.Vector3();
  let hidden = false;
  let frame = 0;
  let nextRefresh = 0;
  let pending;

  function beginFrame() {
    if (!surfaces.size) return;
    frame++;
    nextRefresh = performance.now() + 1000 / 15;
    clearTimeout(pending);
    pending = undefined;
  }

  // Movement renders independently. While idle, coalesce visible webcam updates into one scene redraw.
  function updateVideo() {
    if (pending !== undefined) return;
    const wait = nextRefresh - performance.now();
    if (surfaces.size === 1 || wait <= 0) render();
    else pending = setTimeout(render, wait);
  }

  function remove(memberId) {
    const surface = surfaces.get(memberId);
    if (!surface) return;
    surface.mesh.removeFromParent();
    surface.video.removeEventListener("resize", surface.crop);
    surface.frames.dispose();
    surface.mesh.geometry.dispose();
    surface.mesh.material.dispose();
    surfaces.delete(memberId);
    if (!surfaces.size) { clearTimeout(pending); pending = undefined; }
  }

  function set(videos = []) {
    const next = new Map((videos ?? []).map(entry => [String(entry.memberId), entry.video]));
    for (const [id, surface] of surfaces) if (next.get(id) !== surface.video) remove(id);
    for (const [id, video] of next) {
      if (!video || surfaces.has(id)) continue;
      let drawn = -1;
      const frames = createVideoTexture(video, () => { if (drawn === frame) updateVideo(); });
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 48), new THREE.MeshBasicMaterial({
        map: frames.texture, toneMapped: false,
      }));
      mesh.name = "avatar-webcam";
      mesh.onBeforeRender = () => { drawn = frame; };
      mesh.visible = false;
      function crop() {
        const ratio = video.videoWidth / video.videoHeight || 4 / 3;
        frames.texture.repeat.set(Math.min(1, 1 / ratio), Math.min(1, ratio));
        frames.texture.offset.set((1 - frames.texture.repeat.x) / 2, (1 - frames.texture.repeat.y) / 2);
        render();
      }
      video.addEventListener("resize", crop);
      crop();
      surfaces.set(id, { video, mesh, frames, crop });
    }
    render();
  }

  function place(memberId, model, head, headSpace) {
    const surface = surfaces.get(String(memberId));
    if (!surface) return;
    const { mesh } = surface;
    if (!model) { mesh.removeFromParent(); return; }
    if (mesh.parent !== model) model.add(mesh);
    if (head) {
      mesh.quaternion.identity();
      mesh.position.copy(head);
      headSpace.localToWorld(mesh.position);
      model.worldToLocal(mesh.position);
    } else {
      const face = model.getObjectByName("mascot-face-center");
      if (!face) { mesh.visible = false; return; }
      face.getWorldPosition(mesh.position);
      model.worldToLocal(mesh.position);
      face.getWorldQuaternion(mesh.quaternion);
      model.getWorldQuaternion(orientation);
      mesh.quaternion.premultiply(orientation.invert());
    }
    mesh.position.add(forward.set(0, 0, 0.37).applyQuaternion(mesh.quaternion));
    mesh.visible = !hidden;
  }

  function withoutVideos(capture) {
    hidden = true;
    const visibility = new Map([...surfaces.values()].map(({ mesh }) => [mesh, mesh.visible]));
    visibility.forEach((_, mesh) => { mesh.visible = false; });
    try { return capture(); }
    finally {
      hidden = false;
      visibility.forEach((visible, mesh) => { mesh.visible = visible; });
      render();
    }
  }

  return { set, place, beginFrame, withoutVideos, dispose() { for (const id of surfaces.keys()) remove(id); } };
}
