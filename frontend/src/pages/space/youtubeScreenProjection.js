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

function clipPanel(points) {
  // Clip before dividing by w. A corner behind the near plane must not blank the whole panel.
  const planes = [
    p => p.w + p.z, p => p.w - p.z,
    p => p.w + p.x, p => p.w - p.x, p => p.w + p.y, p => p.w - p.y
  ];
  for (const distance of planes) {
    if (!points.length) break;
    const next = [];
    let previous = points.at(-1);
    for (const point of points) {
      const from = distance(previous.clip), to = distance(point.clip);
      if ((from < 0) !== (to < 0)) {
        const t = from / (from - to);
        next.push({ clip: previous.clip.clone().lerp(point.clip, t),
          u: previous.u + (point.u - previous.u) * t, v: previous.v + (point.v - previous.v) * t });
      }
      if (to >= 0) next.push(point);
      previous = point;
    }
    points = next;
  }
  return points;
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
  const localCamera = new Vector3();
  const inverseScreen = new Matrix4();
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
    localCamera.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverseScreen.copy(screen.matrixWorld).invert());
    if (localCamera.z <= frame.z) return null;
    const corners = VIEWPORT_CORNERS.map(([u, v]) => ({ u, v, clip: new Vector4(u, v, 0, 1).applyMatrix4(clip) }));
    const visible = clipPanel(corners);
    if (visible.length < 3 || visible.some(point => point.clip.w <= 0)) return null;
    const clippedArea = area(visible.map(({ clip: point }) => ({ x: point.x / point.w, y: point.y / point.w })));
    if (clippedArea * width * height / 4 < 1) return null;
    const fullArea = corners.every(({ clip: point }) => point.w > 0)
      ? area(corners.map(({ clip: point }) => ({ x: point.x / point.w, y: point.y / point.w }))) : Infinity;
    if (occlusion && OCCLUSION_SAMPLES.every(([x, y]) => {
      sample.set(fitWidth * x, frame.y + fitHeight * y, frame.z);
      return occlusion.occludes(sampleBox.setFromCenterAndSize(sample, sampleSize), screen.matrixWorld);
    })) return null;
    viewport.set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2,
      0, 0, 1, 0, 0, 0, 0, 1).multiply(clip);
    surface.makeScale(fitWidth, fitHeight, 1).setPosition(0, frame.y, frame.z).premultiply(screen.matrixWorld);
    // The DOM element is a 2D homography. Don't pass the WebGL camera's depth
    // into WebKit's compositor; the actual depth test is handled by the cutout.
    const e = viewport.elements;
    e[2] = 0; e[6] = 0; e[10] = 1; e[14] = 0;
    return { matrix: viewport, surface, mostlyVisible: clippedArea > fullArea / 2,
      clipPath: visible.length === corners.length && visible.every((p, i) => p === corners[i]) ? "" :
        `polygon(${visible.map(({ u, v }) => `${u}px ${v}px`).join(",")})` };

  }
  return { project };
}
