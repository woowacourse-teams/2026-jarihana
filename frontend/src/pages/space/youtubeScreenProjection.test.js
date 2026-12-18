import { Group, PerspectiveCamera, Vector4 } from "three";
import { createYoutubeScreenProjection, YOUTUBE_PLAYER_SIZE } from "./youtubeScreenProjection.js";

const { width, height } = YOUTUBE_PLAYER_SIZE;
function setup() {
  const screen = new Group();
  screen.userData.projectionFrame = { width: 4, height: 2.25, y: 0, z: 0 };
  const camera = new PerspectiveCamera(45, 16 / 9, .1, 100);
  camera.position.z = 6;
  camera.updateMatrixWorld();
  return { screen, camera, projection: createYoutubeScreenProjection() };
}

test("projects the YouTube viewport onto the screen with perspective, not an upright rectangle", () => {
  const { projection, screen, camera } = setup();
  screen.rotation.y = .4;
  const { matrix } = projection.project(screen, camera, 1280, 720);
  expect(matrix).not.toBeNull();
  const points = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
    const result = new Vector4(x, y, 0, 1).applyMatrix4(matrix);
    return [result.x / result.w, result.y / result.w];
  });
  expect(points[0][0]).toBeLessThan(points[1][0]);
  expect(points[0][1]).not.toBeCloseTo(points[1][1]);
  expect(points[3][1]).toBeGreaterThan(points[0][1]);
});

test("does not show the video through walls, behind the screen or outside the viewport", () => {
  const { projection, screen, camera } = setup();
  expect(projection.project(screen, camera, 1280, 720, { occludes: () => true })).toBeNull();
  screen.rotation.y = Math.PI;
  expect(projection.project(screen, camera, 1280, 720)).toBeNull();
  screen.rotation.y = 0;
  screen.position.x = 9;
  expect(projection.project(screen, camera, 1280, 720)).toBeNull();
  screen.position.set(0, 0, 6.1);
  expect(projection.project(screen, camera, 1280, 720)).toBeNull();
});


test("keeps the same player while panning across the viewport edge and gates fresh playback below half visibility", () => {
  const { projection, screen, camera } = setup();
  screen.position.x = 3;
  expect(projection.project(screen, camera, 1280, 720)?.mostlyVisible).toBe(true);
  screen.position.x = 5;
  expect(projection.project(screen, camera, 1280, 720)?.mostlyVisible).toBe(false);
  screen.position.x = 9;
  expect(projection.project(screen, camera, 1280, 720)).toBeNull();
});


test("clips a crossing near-plane corner without dropping the visible screen", () => {
  const { projection, screen, camera } = setup();
  screen.rotation.y = 1.2;
  camera.position.set(0, 0, .8);
  camera.updateMatrixWorld();
  const result = projection.project(screen, camera, 1536, 709);
  expect(result.clipPath).toMatch(/^polygon\(/);
  expect(result.matrix.elements[2]).toBe(0);
  expect(result.matrix.elements[6]).toBe(0);
  expect(result.matrix.elements[14]).toBe(0);
});

test("does not turn a small but still visible screen black", () => {
  const { projection, screen, camera } = setup();
  camera.position.z = 75;
  expect(projection.project(screen, camera, 390, 844)).not.toBeNull();
});
