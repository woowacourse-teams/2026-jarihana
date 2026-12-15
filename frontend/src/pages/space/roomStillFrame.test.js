import * as THREE from "three";
import { createRoomStillFrame, roomTurnLayout } from "./roomStillFrame";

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
  const draw = turn => frame.render(renderer, scene, camera, output, [wall], turn);
  return { frame, camera, renderer, draw, draws, target, output, wall, player };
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

test("turning in place reuses the original three views while the player and glass stay live", () => {
  const { frame, camera, renderer, draw, draws, target, output } = setup();
  camera.aspect = 2;
  camera.fov = 62;
  camera.position.set(7, 1.45, 34);
  camera.updateProjectionMatrix();
  const lens = camera.projectionMatrix.clone();
  const turn = roomTurnLayout(camera, output.width, output.height, 4096);
  const captures = () => draws.filter(row => row[0] === "capture").length;
  draw(turn);
  expect(target.width).toBe(3 * turn.width);
  for (const yaw of [0.32, -0.32, 0.15, 0]) {
    camera.rotation.set(0.02, yaw, 0, "YXZ");
    draw(turn);
    expect(draws.at(-1)).toEqual(["live", 0, 1, 1, 5]);
  }
  expect(captures()).toBe(3);
  expect(camera.projectionMatrix).toEqual(lens);
  expect(camera.userData).toEqual({});
  expect(renderer.autoClear).toBe(true);
  camera.rotation.y = 0.8;
  draw(turn);
  camera.rotation.x = -0.5;
  draw(turn);
  camera.position.x += 0.01;
  draw(turn);
  expect(captures()).toBe(12);
  frame.invalidate();
  draw(turn);
  draw();
  draw();
  expect(captures()).toBe(16);
  expect(target.viewport.toArray()).toEqual([0, 0, output.width, output.height]);
  frame.dispose();
});

test("each turn view fits the texture and total memory limits without reducing the output resolution", () => {
  const lens = new THREE.PerspectiveCamera(62, 1478 / 860, 0.08, 480);
  const layout = roomTurnLayout(lens, 1478, 860, 4096);
  expect(layout.width * 3 * layout.height).toBeLessThanOrEqual(4_500_000);
  expect(layout.height).toBeGreaterThan(860);
  expect(roomTurnLayout(lens, 1478, 860, 2048)).toBeUndefined();
  expect(roomTurnLayout(new THREE.PerspectiveCamera(62, 1), 1200, 1200, 4096)).toBeUndefined();
  expect(roomTurnLayout(new THREE.OrthographicCamera(), 1478, 860, 4096)).toBeUndefined();
  lens.setViewOffset(1478, 860, 200, 0, 1278, 860);
  expect(roomTurnLayout(lens, 1278, 860, 4096)).toBeUndefined();
});

test("a failed side view cannot leave a partial turn or a hidden player", () => {
  const { renderer, camera, wall, player, output, draw, draws, frame } = setup();
  const turn = roomTurnLayout(camera, 80, 40, 4096);
  renderer.render.mockImplementationOnce(() => {}).mockImplementationOnce(() => { throw new Error("draw failed"); });
  expect(() => draw(turn)).toThrow("draw failed");
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(output);
  expect(renderer.autoClear).toBe(true);
  expect([wall.layers.mask, player.layers.mask]).toEqual([3, 5]);
  draw(turn);
  expect(draws.map(row => row[0])).toEqual(["capture", "capture", "capture", "live"]);
  frame.dispose();
});
