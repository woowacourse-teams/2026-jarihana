import { Box3, Matrix4, Mesh, MeshBasicMaterial, NoBlending, PlaneGeometry, Vector3, Vector4 } from "three";
import { projectorFrame } from "./projectorSurface.js";

export const YOUTUBE_PLAYER_SIZE = { width: 480, height: 270 };

const VIEWPORT_CORNERS = [[0, 0], [YOUTUBE_PLAYER_SIZE.width, 0],
  [YOUTUBE_PLAYER_SIZE.width, YOUTUBE_PLAYER_SIZE.height], [0, YOUTUBE_PLAYER_SIZE.height]];
const OCCLUSION_SAMPLES = [[0, 0], [-.47, -.47], [.47, -.47], [.47, .47], [-.47, .47],
  [0, -.47], [.47, 0], [0, .47], [-.47, 0]];

function area(points) {
  return Math.abs(points.reduce((total, point, i) => {
    const next = points[(i + 1) % points.length];
    return total + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
}

function visibleArea(points) {
  // Clip the projected panel against the viewport, not just its bounding box.
  for (const [axis, direction] of [["x", 1], ["x", -1], ["y", 1], ["y", -1]]) {
    if (!points.length) return 0;
    const next = [];
    let previous = points.at(-1);
    for (const point of points) {
      const inside = point[axis] * direction <= 1;
      const previousInside = previous[axis] * direction <= 1;
      if (inside !== previousInside) {
        const t = (direction - previous[axis]) / (point[axis] - previous[axis]);
        next.push({ x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t });
      }
      if (inside) next.push(point);
      previous = point;
    }
    points = next;
  }
  return area(points);
}

export function createYoutubeScreenCutout() {
  // Only replace color where the screen passes the scene's existing depth test.
  // The DOM iframe stays behind the WebGL canvas, including behind avatars.
  const material = new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, blending: NoBlending,
    toneMapped: false, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.name = "youtube-screen-cutout";
  mesh.renderOrder = 1e6;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  return mesh;
}

export function createYoutubeScreenProjection() {
  const local = new Matrix4();
  const clip = new Matrix4();
  const viewport = new Matrix4();
  const surface = new Matrix4();
  const corners = VIEWPORT_CORNERS.map(() => new Vector4());
  const sample = new Vector3();
  const sampleBox = new Box3();
  const sampleSize = new Vector3(.004, .004, .004);

  function project(screen, camera, width, height, occlusion) {
    if (!screen || !width || !height) return null;
    for (let part = screen; part; part = part.parent) if (!part.visible) return null;
    const frame = projectorFrame(screen);
    const fitWidth = Math.min(frame.width, frame.height * 16 / 9);
    const fitHeight = fitWidth * 9 / 16;
    screen.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    // Convert iframe CSS pixels to the screen plane, then reuse the WebGL camera projection.
    local.makeScale(fitWidth / YOUTUBE_PLAYER_SIZE.width, -fitHeight / YOUTUBE_PLAYER_SIZE.height, 1)
      .setPosition(-fitWidth / 2, frame.y + fitHeight / 2, frame.z);
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(screen.matrixWorld).multiply(local);
    for (let i = 0; i < corners.length; ++i) {
      const [x, y] = VIEWPORT_CORNERS[i];
      const point = corners[i].set(x, y, 0, 1).applyMatrix4(clip);
      if (point.w <= 0 || Math.abs(point.z) > point.w) return null;
      point.multiplyScalar(1 / point.w);
    }
    const [a, b, c] = corners;
    const signed = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    // The vertical CSS axis is reversed relative to the WebGL camera.
    if (signed >= 0) return null;
    const fullArea = area(corners);
    if (fullArea * width * height / 4 < 120 * 70) return null;
    const clippedArea = visibleArea(corners);
    if (!clippedArea) return null;
    if (occlusion && OCCLUSION_SAMPLES.every(([x, y]) => {
      sample.set(fitWidth * x, frame.y + fitHeight * y, frame.z);
      return occlusion.occludes(sampleBox.setFromCenterAndSize(sample, sampleSize), screen.matrixWorld);
    })) return null;
    viewport.set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2,
      0, 0, 1, 0, 0, 0, 0, 1).multiply(clip);
    surface.makeScale(fitWidth, fitHeight, 1).setPosition(0, frame.y, frame.z).premultiply(screen.matrixWorld);
    return { matrix: viewport, surface, mostlyVisible: clippedArea > fullArea / 2 };
  }
  return { project };
}
