import * as THREE from "three";
import { createRoomSkyBackdrop, frameRoomBackdrop } from "./roomSkyBackdrop";
import { createRoomSkyOrb } from "./roomSkyOrb";

test("uses the preview camera's pan and rotation for the landscape", () => {
  const preview = new THREE.OrthographicCamera(-12, 12, 6, -6);
  preview.position.set(10, 25, 30);
  preview.lookAt(-3, 1, 4);
  const backdrop = new THREE.PerspectiveCamera(68, 1);

  frameRoomBackdrop(backdrop, preview);

  expect(backdrop.position).toEqual(preview.position);
  expect(backdrop.quaternion.toArray()).toEqual(preview.quaternion.toArray());
  expect(backdrop.aspect).toBe(2);
  expect(backdrop.fov).toBe(44);
});

test("the night sky and moon move slightly against a sideways step and still follow camera rotation", () => {
  const width = 1920;
  const player = new THREE.PerspectiveCamera(58, width / 1080);
  const backdrop = new THREE.PerspectiveCamera();
  const sky = createRoomSkyBackdrop();
  const moon = createRoomSkyOrb();
  const clearNight = { phase: "night", weather: "clear" };
  sky.update(clearNight);
  moon.update(clearNight, new THREE.Vector3(0, 25, -100), false);
  const stars = sky.mesh.children[0];

  function projectNightSky() {
    frameRoomBackdrop(backdrop, player);
    sky.frame(backdrop, false);
    moon.frame(backdrop, sky.mesh.position);
    backdrop.updateMatrixWorld();
    return [
      stars.localToWorld(new THREE.Vector3(0, 250, -1000)).project(backdrop),
      moon.orb.position.clone().project(backdrop)
    ];
  }

  const original = projectNightSky();
  player.position.x = 6;
  const right = projectNightSky();
  player.position.x = -6;
  const left = projectNightSky();
  for (const [index, point] of original.entries()) {
    const pixels = (point.x - right[index].x) * width / 2;
    expect(pixels).toBeGreaterThan(2);
    expect(pixels).toBeLessThan(5);
    expect(left[index].x - point.x).toBeCloseTo(point.x - right[index].x);
  }

  player.position.y = 2;
  projectNightSky().forEach((point, index) => expect(point.distanceTo(left[index])).toBeLessThan(1e-8));
  player.rotateY(0.3);
  projectNightSky().forEach((point, index) => expect(Math.abs(point.x - left[index].x)).toBeGreaterThan(0.2));
  sky.frame(backdrop, true);
  expect(sky.mesh.visible).toBe(false);
  moon.dispose();
  sky.dispose();
});

test("keeps the night sky inside the far plane at large coordinates and centers the daytime sky", () => {
  const camera = new THREE.PerspectiveCamera(58, 1.5, 16, 1200);
  const sky = createRoomSkyBackdrop();
  camera.position.set(500, 20, 500);
  sky.update({ phase: "night", weather: "clear" });
  sky.frame(camera, false);
  const offset = sky.mesh.position.distanceTo(camera.position);
  expect(offset).toBeGreaterThan(0);
  expect(sky.mesh.geometry.parameters.radius + offset).toBeLessThan(camera.far);

  sky.update({ phase: "day", weather: "clear" });
  sky.frame(camera, false);
  expect(sky.mesh.position).toEqual(camera.position);
  sky.dispose();
});

test("shows a static aurora with reduced motion and limits the effect to Christmas nights", () => {
  const camera = new THREE.PerspectiveCamera();
  const sky = createRoomSkyBackdrop();
  const { winterGlow, winterTime } = sky.mesh.material.uniforms;
  sky.update({ phase: "night", weather: "clear" });
  sky.frame(camera, false, 1, 1000);
  expect(winterGlow.value).toBe(0);

  sky.setChristmas(true);
  sky.frame(camera, false, 1, 2000);
  sky.frame(camera, false, 1, 6500);
  expect(winterGlow.value).toBe(1);
  expect(winterTime.value).toBe(4.5);
  sky.frame(camera, false);
  expect(winterGlow.value).toBe(1);
  expect(winterTime.value).toBe(-1);

  sky.update({ phase: "day", weather: "clear" });
  sky.frame(camera, false, 1, 7000);
  expect(winterGlow.value).toBe(0);
  sky.dispose();
});
