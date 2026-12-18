import { CubicBezierCurve3, Matrix4, Quaternion, Vector3 } from "three";
import { planPoint } from "./startrackFloor/floorPlan.js";
import { TOUR_SHOTS } from "./roomPreviewTourTiming.js";

const tourRoutes = new WeakMap();

function getTourRoutes(layout) {
  if (tourRoutes.has(layout)) return tourRoutes.get(layout);
  const { building, grandstandCamera: screen } = layout;
  const centerX = (building.minX + building.maxX) / 2;
  const west = building.minX;
  const south = building.maxZ;
  const windowBay = planPoint(0, 515).z;
  const aisle = planPoint(140, 542);
  const benches = [screen.targetX, 2.1, screen.targetZ];
  const stage = [screen.x + 0.55, 1.85, screen.z];
  const span = screen.targetZ - aisle.z;
  const height = building.height;
  // Starting pose, followed by ten compositions. The only facade crossing is the west window bay.
  const storyboard = [
    [[centerX + 12, height + 5.8, south + 32], [centerX, height * 0.44, south - 5], 0.62],
    [[centerX + 4, height + 5.2, south + 29], [centerX - 5, height * 0.44, south - 5], 0.61],
    [[west + 14, height + 2.7, south + 23], [west + 25, height * 0.44, south - 4], 0.60],
    [[west - 9.5, 3.5, south + 7.4], [west + 13, 1.7, windowBay + 4], 0.61],
    [[west - 4.8, 2.35, windowBay + 1.3], [west + 10, 1.65, windowBay - 1], 0.60],
    [[west + 2.8, 1.9, windowBay - 0.3], [west + 7.2, 1.15, windowBay - 3.6], 0.58],
    [[aisle.x, 1.86, aisle.z], [aisle.x + 4.4, 1.35, aisle.z - 4.5], 0.57],
    [[aisle.x + 0.12, 2.5, aisle.z + span * 0.22], [aisle.x + 6.9, -0.35, aisle.z - 3.5], 0.60],
    [[screen.targetX - 1.2, 2.35, aisle.z + span * 0.54], [screen.x - 1.2, 1.05, screen.z - 1.65], 0.58],
    [[screen.targetX + 2.7, 2.0, screen.z - 3.2], [stage[0], 1.55, screen.z], 0.56],
    [benches, stage, 0.55]
  ];

  const up = new Vector3(0, 1, 0);
  const matrix = new Matrix4();
  const keyframes = storyboard.map(([point, look, lens]) => {
    const position = new Vector3(...point);
    const target = new Vector3(...look);
    return {
      position, lens,
      rotation: new Quaternion().setFromRotationMatrix(matrix.lookAt(position, target, up)),
      distance: position.distanceTo(target)
    };
  });
  const routes = new Map(TOUR_SHOTS.map(({ id }, index) => {
    const { position: start } = keyframes[index];
    const { position: end } = keyframes[index + 1];
    const previous = keyframes[Math.max(0, index - 1)].position;
    const next = keyframes[Math.min(keyframes.length - 1, index + 2)].position;
    const a = start.clone().addScaledVector(end.clone().sub(previous), 1 / 6);
    const b = end.clone().addScaledVector(next.clone().sub(start), -1 / 6);
    return [id, { path: new CubicBezierCurve3(start, a, b, end), from: keyframes[index], to: keyframes[index + 1] }];
  }));
  tourRoutes.set(layout, routes);
  return routes;
}

export function frameRoomPreviewTour(camera, layout, shot, aspect, progress = 1) {
  if (layout.architectureStyle !== "startrack" || !layout.grandstandCamera) return null;
  const route = getTourRoutes(layout).get(shot);
  if (!route) return null;

  const ease = progress * progress * (3 - 2 * progress);
  // Keep a little forward travel through each waypoint, with no hard cuts or zoom jumps.
  const travel = progress * 0.55 + ease * 0.45;
  route.path.getPoint(travel, camera.position);
  camera.quaternion.slerpQuaternions(route.from.rotation, route.to.rotation, ease);
  camera.focus = route.from.distance + (route.to.distance - route.from.distance) * ease;
  camera.updateMatrixWorld();
  const halfHeight = route.from.lens + (route.to.lens - route.from.lens) * ease;
  return { halfHeight: Math.max(halfHeight, 0.65 / aspect), centerY: 0 };
}
