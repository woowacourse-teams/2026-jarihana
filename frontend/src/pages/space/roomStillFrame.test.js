import * as THREE from "three";
import { createRoomStillFrame } from "./roomStillFrame";

function setup() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(80, 40);
  const output = target.clone();
  const frame = createRoomStillFrame(target);
  const wall = new THREE.Mesh();
  const glass = new THREE.Mesh();
  glass.material.transparent = true;
  const sign = new THREE.Mesh();
  sign.userData.signScroll = {};
  wall.add(glass, sign);
  const player = new THREE.Mesh();
  wall.layers.enable(1);
  player.layers.enable(2);
  scene.add(wall, player);
  const draws = [];
  let bound;
  const renderer = {
    autoClear: true,
    clear: jest.fn(),
    clearDepth: jest.fn(),
    setRenderTarget: jest.fn(value => { bound = value; }),
    render: jest.fn(root => {
      if (root === scene) draws.push([bound === target ? "capture" : "live", wall, glass, sign, player]
        .map(item => item.layers?.mask ?? item));
    })
  };
  const draw = () => frame.render(renderer, scene, camera, output, [wall]);
  return { frame, camera, renderer, draw, draws, output, wall, player };
}

test("reuses only solid room surfaces, preserving transparent children, scrolling signs and players", () => {
  const { frame, camera, renderer, draw, draws, wall, player } = setup();
  draw();
  draw();
  expect(draws).toEqual([["capture", 3, 0, 0, 0], ["live", 0, 1, 1, 5], ["live", 0, 1, 1, 5]]);
  expect([wall.layers.mask, player.layers.mask]).toEqual([3, 5]);
  expect(renderer.clearDepth).toHaveBeenCalledTimes(2);
  camera.position.x++;
  draw();
  camera.aspect = 2;
  camera.updateProjectionMatrix();
  draw();
  camera.layers.enable(1);
  draw();
  frame.invalidate();
  draw();
  expect(renderer.clear).toHaveBeenCalledTimes(5);
  frame.dispose();
});

test("a failed capture restores the scene and target and is retried on the next frame", () => {
  const { frame, renderer, draw, draws, output, wall, player } = setup();
  renderer.render.mockImplementationOnce(() => { throw new Error("draw failed"); });
  expect(draw).toThrow("draw failed");
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(output);
  expect(renderer.autoClear).toBe(true);
  expect([wall.layers.mask, player.layers.mask]).toEqual([3, 5]);
  draw();
  expect(draws.map(row => row[0])).toEqual(["capture", "live"]);
  frame.dispose();
});
