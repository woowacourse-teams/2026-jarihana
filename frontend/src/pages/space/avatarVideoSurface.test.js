import * as THREE from "three";
import { createAvatarVideos } from "./avatarVideoSurface.js";
import { createMascot, disposeObject } from "./roomModels.js";

function video(width = 800, height = 600) {
  const element = document.createElement("video");
  Object.defineProperties(element, { videoWidth: { value: width }, videoHeight: { value: height } });
  element.requestVideoFrameCallback = jest.fn().mockReturnValue(1);
  element.cancelVideoFrameCallback = jest.fn();
  return element;
}

test("face video preserves aspect ratio, follows transformed head centers and respects depth", () => {
  const render = jest.fn();
  const faces = createAvatarVideos(render);
  const camera = video();
  const scene = new THREE.Group();
  const avatar = new THREE.Group();
  avatar.position.set(4, 2, -3);
  avatar.rotation.y = Math.PI / 2;
  avatar.scale.setScalar(0.8);
  scene.add(avatar);
  try {
    faces.set([{ memberId: "2", video: camera }]);
    const head = new THREE.Vector3(0, 1.3, 0);
    const world = avatar.localToWorld(head.clone());
    faces.place("2", avatar, world, scene);
    const face = avatar.getObjectByName("avatar-webcam");
    expect(face.geometry.type).toBe("CircleGeometry");
    expect(face.material.depthTest).toBe(true);
    expect(face.material.map.image).toBe(camera);
    expect(face.material.map.repeat.toArray()).toEqual([0.75, 1]);
    expect(face.material.map.offset.toArray()).toEqual([0.125, 0]);
    expect(face.position.x).toBeCloseTo(0);
    expect(face.position.y).toBeCloseTo(1.3);
    expect(face.position.z).toBeCloseTo(0.37);
    expect(face.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(4 + 0.37 * 0.8);
    faces.beginFrame();
    face.onBeforeRender();
    render.mockClear();
    camera.requestVideoFrameCallback.mock.calls.at(-1)[0]();
    expect(render).toHaveBeenCalled();
  } finally { faces.dispose(); }
  expect(camera.cancelVideoFrameCallback).toHaveBeenCalled();
});

test("visible webcams share a redraw and cameras outside the last frame cannot wake the scene", () => {
  jest.useFakeTimers();
  const render = jest.fn();
  const faces = createAvatarVideos(render);
  const a = video(), b = video();
  const first = new THREE.Group(), second = new THREE.Group();
  const update = element => element.requestVideoFrameCallback.mock.calls.at(-1)[0]();
  try {
    faces.set([{ memberId: "1", video: a }, { memberId: "2", video: b }]);
    faces.place("1", first, new THREE.Vector3(), first);
    faces.place("2", second, new THREE.Vector3(), second);
    faces.beginFrame();
    first.getObjectByName("avatar-webcam").onBeforeRender();
    second.getObjectByName("avatar-webcam").onBeforeRender();
    render.mockClear();
    update(a); update(b);
    expect(render).not.toHaveBeenCalled();
    jest.advanceTimersByTime(70);
    expect(render).toHaveBeenCalledTimes(1);
    faces.beginFrame();
    update(a); update(b);
    jest.advanceTimersByTime(100);
    expect(render).toHaveBeenCalledTimes(1);
    faces.beginFrame();
    first.getObjectByName("avatar-webcam").onBeforeRender();
    update(a);
    faces.dispose();
    jest.advanceTimersByTime(100);
    expect(render).toHaveBeenCalledTimes(1);
  } finally { faces.dispose(); jest.useRealTimers(); }
});

test("model replacement retains its texture and removing a participant releases frames and geometry", () => {
  const faces = createAvatarVideos(jest.fn());
  const camera = video(600, 800);
  const standing = createMascot({ color: "#536bd6", pose: "standing" });
  const seated = createMascot({ color: "#536bd6", pose: "seated" });
  faces.set([{ memberId: "2", video: camera }]);
  faces.place("2", standing);
  const face = standing.getObjectByName("avatar-webcam");
  const height = face.position.y;
  const textureDispose = jest.spyOn(face.material.map, "dispose");
  const geometryDispose = jest.spyOn(face.geometry, "dispose");
  expect(face.material.map.repeat.toArray()).toEqual([1, 0.75]);
  faces.place("2", null);
  disposeObject(standing);
  expect(textureDispose).not.toHaveBeenCalled();
  faces.place("2", seated);
  expect(seated.getObjectByName("avatar-webcam")).toBe(face);
  expect(height - face.position.y).toBeCloseTo(0.22);
  faces.set([]);
  expect(face.parent).toBeNull();
  expect(textureDispose).toHaveBeenCalledTimes(1);
  expect(geometryDispose).toHaveBeenCalledTimes(1);
  expect(camera.cancelVideoFrameCallback).toHaveBeenCalled();
  disposeObject(seated);
});

test("photo capture hides faces during pose updates and restores them even when capture fails", () => {
  const faces = createAvatarVideos(jest.fn());
  const avatar = new THREE.Group();
  faces.set([{ memberId: "1", video: video() }]);
  const head = new THREE.Vector3(0, 1.3, 0);
  faces.place("1", avatar, head, avatar);
  const face = avatar.getObjectByName("avatar-webcam");
  expect(() => faces.withoutVideos(() => {
    expect(face.visible).toBe(false);
    faces.place("1", avatar, head, avatar);
    expect(face.visible).toBe(false);
    throw new Error("capture failed");
  })).toThrow("capture failed");
  expect(face.visible).toBe(true);
  faces.dispose();
});
