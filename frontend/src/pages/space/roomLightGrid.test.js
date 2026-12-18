import * as THREE from "three";
import { createRoomSceneLights } from "./roomSceneLights";
import { createRoomLighting } from "./roomLighting";
import { getRoomLayout } from "./roomLayout";
import { DEFAULT_ATMOSPHERE } from "./roomState";

function setup(...lights) {
  const scene = new THREE.Scene();
  const fixtures = new THREE.Group();
  fixtures.add(...lights);
  scene.add(fixtures);
  const runtime = createRoomSceneLights(scene);
  const grid = runtime.lightGrid;
  runtime.sync();
  const texture = grid.uniforms.roomLightGrid.value;
  const counts = grid.uniforms.roomLightCounts.value;
  const { data, width, height } = texture.image;
  const mask = (x, y, z) => {
    const index = 2 * (Math.floor(x + 32) + width * (Math.floor(y + 2) + height * Math.floor(z + 32)));
    return [data[index], data[index + 1]];
  };
  return { scene, fixtures, runtime, grid, texture, counts, mask };
}

test("light indices stay in renderer order when a floor goes dark or furniture moves", () => {
  const dim = new THREE.PointLight(0xffffff, 0, 4);
  const spot = new THREE.SpotLight(0xffffff, 2, 9, Math.PI / 10);
  spot.position.set(0, 5, 0);
  const lamp = new THREE.PointLight(0xffffff, 1, 1);
  const { runtime, fixtures, texture, counts, mask } = setup(dim, spot, lamp);
  expect(counts.toArray()).toEqual([2, 1]);
  expect(mask(0, 0, 0)).toEqual([2, 1]);
  expect(mask(0, 3, 0)).toEqual([0, 1]);
  expect(mask(4, 3, 0)).toEqual([0, 0]);
  const version = texture.version;
  lamp.intensity = 4;
  runtime.refresh();
  expect(texture.version).toBe(version);
  lamp.position.x = 8;
  spot.target.position.set(6, 5, 0);
  runtime.refresh();
  expect(mask(0, 0, 0)).toEqual([0, 0]);
  expect(mask(8, 0, 0)).toEqual([2, 0]);
  expect(mask(4, 5, 0)).toEqual([0, 1]);
  fixtures.visible = false;
  runtime.refresh();
  expect(mask(8, 0, 0)).toEqual([0, 0]);
  expect(counts.toArray()).toEqual([2, 1]);
  const dispose = jest.spyOn(texture, "dispose");
  runtime.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test("light coverage includes cell corners, both sides of a seam and unlimited lights", () => {
  const lamp = new THREE.PointLight(0xffffff, 1, 0.01);
  const unlimited = new THREE.PointLight(0xffffff, 1, 0);
  const { runtime, mask } = setup(lamp, unlimited);
  expect(mask(-0.001, -0.001, -0.001)).toEqual([3, 0]);
  expect(mask(0.001, 0.001, 0.001)).toEqual([3, 0]);
  expect(mask(31, 13, -32)).toEqual([2, 0]);
  runtime.dispose();
});

test("oversized or reordered light lists fall back and recover without stale bits", () => {
  const spots = Array.from({ length: 33 }, () => new THREE.SpotLight(0xffffff, 1, 2));
  const { runtime, counts, fixtures, mask } = setup(new THREE.PointLight(0xffffff, 1, 1), ...spots);
  expect(counts.toArray()).toEqual([-1, -1]);
  fixtures.remove(spots.pop());
  runtime.sync();
  expect(counts.toArray()).toEqual([1, 32]);
  expect(mask(0, 0, 0)).toEqual([1, 0xffffffff]);
  spots[31].intensity = 0;
  runtime.refresh();
  expect(mask(0, 0, 0)).toEqual([1, 0x7fffffff]);
  spots[0].map = new THREE.Texture();
  runtime.refresh();
  expect(counts.toArray()).toEqual([-1, -1]);
  spots[0].map = null;
  runtime.refresh();
  expect(counts.toArray()).toEqual([1, 32]);
  runtime.dispose();
});

test("light layers outside the default camera mask disable the grid until removed", () => {
  const extra = new THREE.PointLight();
  extra.layers.set(2);
  const { runtime, fixtures, counts, mask } = setup(new THREE.PointLight(0xffffff, 1, 4), extra);
  expect(counts.toArray()).toEqual([-1, -1]);
  fixtures.remove(extra);
  runtime.sync();
  expect(counts.toArray()).toEqual([1, 0]);
  expect(mask(0, 0, 0)).toEqual([1, 0]);
  runtime.dispose();
});

test("Lambert decor keeps its original diffuse shading and the same point and spot light equations", () => {
  const { runtime, scene, grid, texture } = setup(new THREE.PointLight());
  const update = createRoomLighting(scene, grid);
  const { building } = getRoomLayout("lounge");
  const decor = new THREE.MeshLambertMaterial(), wall = new THREE.MeshStandardMaterial();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), [decor, wall]));
  update(DEFAULT_ATMOSPHERE, scene, false, "lounge", { building });
  for (const material of [decor, wall]) {
    const shader = { uniforms: {}, fragmentShader: "#include <lights_fragment_begin>\n#include <lights_fragment_end>" };
    material.onBeforeCompile(shader);
    expect(shader.uniforms.roomLightGrid.value).toBe(texture);
    expect(shader.fragmentShader).toContain("getPointLightInfo");
    expect(shader.fragmentShader).toContain("getSpotLightInfo");
    expect(shader.fragmentShader).toContain("texelFetch(roomLightGrid");
    expect(shader.fragmentShader).toContain("roomMask.r & (1u << UNROLLED_LOOP_INDEX)");
    expect(shader.fragmentShader).toContain("roomMask.g & (1u << UNROLLED_LOOP_INDEX)");
    expect(shader.fragmentShader).toContain("NUM_SPOT_LIGHTS <= 32");
    expect(shader.fragmentShader).toContain("NUM_SPOT_LIGHT_SHADOWS == 0");
    expect(Boolean(shader.uniforms.roomFill)).toBe(material === wall);
  }
  runtime.dispose();
});
