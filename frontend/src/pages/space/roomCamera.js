import * as THREE from "three";
import { moundSurfaces } from "../../features/group-space/moundSurface";
import { getDioramaBounds } from "./islandLayout";
import { christmasFrontYard } from "./roomLayout";
import { DEFAULT_ROOM_ZOOM } from "./roomCameraZoom";

function projectVolumes(camera, volumes) {
  const bounds = new THREE.Box2();
  for (const area of volumes) {
    for (const x of [area.minX, area.maxX]) for (const y of [area.minY, area.maxY]) for (const z of [area.minZ, area.maxZ]) {
      const point = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      const depth = camera.isPerspectiveCamera ? -point.z : 1;
      bounds.expandByPoint(new THREE.Vector2(point.x / depth, point.y / depth));
    }
  }
  return bounds;
}

export function frameRoomFrontCamera(camera, { layout, template, aspect, christmasSubject }) {
  if (christmasSubject) {
    const { x, y, z, rotation = 0, treeOnly = false } = christmasSubject;
    // Move back on narrow previews so the end seats stay in frame without a fisheye lens.
    const distance = treeOnly ? 15 + Math.max(0, 9 / aspect - 5) : Math.max(5, 9.35 / aspect + 0.95);
    const yaw = rotation * Math.PI / 2;
    const cameraHeight = treeOnly ? 1.15 : 0.88;
    camera.position.set(x + Math.sin(yaw) * distance, y + cameraHeight, z + Math.cos(yaw) * distance);
    const target = new THREE.Vector3(x, y + (treeOnly ? 5.5 : Math.min(2.43, 1.68 + (distance - 5) * 0.25)), z);
    camera.lookAt(target);
    camera.focus = camera.position.distanceTo(target);
    camera.updateMatrixWorld();
    // Keep the closest avatars' feet in the frame when the field of view narrows.
    const centerY = THREE.MathUtils.clamp((aspect - 1.6) * 0.16, -0.07, treeOnly ? 0 : -0.05);
    return { halfHeight: 0.56, centerY };
  }

  const { building, terrace } = layout;
  const apron = getDioramaBounds(layout);
  const centerX = (building.minX + building.maxX) / 2;
  camera.position.set(centerX, 1.45 + (layout.groundWalkAreas ? layout.mezzanine?.height ?? 0 : 0), apron.maxZ + 7.5);
  camera.rotation.set(0, 0, 0);
  const screen = template === "startrack" && layout.facilityWalk?.find(area => area.id === "screen-plinth");
  if (screen) {
    // Stand on the plaza near the first row and frame the seated group at eye level.
    const elevation = screen.level === 1 ? layout.mezzanine?.height ?? 0 : 0;
    camera.position.set(centerX, elevation + 1.8, screen.maxZ + 0.8);
    camera.lookAt(centerX, elevation + 1.9, building.maxZ - 4);
    camera.updateMatrixWorld();
    camera.focus = building.maxZ - 4 - camera.position.z;
    return { halfHeight: THREE.MathUtils.clamp(0.9 / aspect, 0.36, 0.95), centerY: 0 };
  }
  camera.focus = camera.position.z - building.maxZ;
  camera.updateMatrixWorld();
  const facade = projectVolumes(camera, [{
    minX: building.minX - 0.5, maxX: building.maxX + 0.5,
    minY: 0, maxY: building.height + (terrace ? 0.67 : 0.25),
    minZ: building.minZ, maxZ: building.maxZ + 0.75
  }]);
  if (template === "dining" && terrace) {
    facade.union(projectVolumes(camera, [{ ...building, minY: 4.5, maxY: 5.1, minZ: building.maxZ, maxZ: building.maxZ + 2 }]));
  }
  const foreground = projectVolumes(camera, [terrace ? {
    ...apron, maxZ: apron.maxZ + 0.16, minY: -0.22
  } : apron]);
  const lower = Math.min(facade.min.y, foreground.min.y);
  // Fit the facade horizontally and keep the front lip of the paving above the body seam.
  const span = Math.max((facade.max.y - lower) / 0.95, (facade.max.x - facade.min.x) / (aspect * 0.94));
  return { halfHeight: span / 2, centerY: lower + span * 0.475 };
}

// Stand just in front of the display, facing the benches like the campus photo.
export function frameGrandstandCamera(camera, layout, aspect, zoom) {
  if (layout.grandstandCamera) {
    const { x, z, targetX, targetZ } = layout.grandstandCamera;
    const elevation = layout.mezzanine?.height ?? 0;
    camera.position.set(x, elevation + 2.65, z);
    camera.lookAt(targetX, elevation + 1.4, targetZ);
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(0.58, 1.10 / aspect)));
    camera.zoom = zoom / DEFAULT_ROOM_ZOOM;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return;
  }
  const wall = layout.facilityWalk?.find(area => area.id === "screen-plinth");
  if (!wall) return;
  const wingRail = layout.facilityWalk.find(area => area.id === "upper-deck-side-rail");
  const screenCenter = (wall.minX + wall.maxX) / 2;
  const wing = layout.handrails?.find(rail => rail.id === "upper-deck-side-rail");
  const tipX = wing?.points[0][0] ?? wingRail?.maxX ?? screenCenter;
  const opposite = layout.handrails?.find(rail => rail.id === "left-stair-rail");
  const centerX = wing && opposite ? (tipX + opposite.points[0][0]) / 2 :
    THREE.MathUtils.lerp(screenCenter, tipX, 0.21);
  const cameraZ = wall.minZ + 0.64;
  const targetZ = layout.building.maxZ - 4;
  const upperLevel = wing?.points[0][1] ?? 1.68;
  camera.position.set(centerX, upperLevel + 1.77, cameraZ);
  camera.lookAt(centerX, upperLevel * 0.5 + 0.51, targetZ);
  camera.aspect = aspect;
  // Frame the three rows from the screen, leaving the AV-side extension in view.
  const wingZ = wing?.points[0][2] ?? wingRail?.maxZ;
  const horizontalSpan = wingZ === undefined ? 1.42 :
    Math.max(1.12, (tipX - centerX) / (wingZ - cameraZ) * 1.14,
      opposite ? (centerX - opposite.points[0][0]) / (opposite.points[0][2] - cameraZ) * 1.06 : 0);
  const halfHeight = THREE.MathUtils.clamp(horizontalSpan / aspect, 0.45, 2.1);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight));
  camera.zoom = zoom / DEFAULT_ROOM_ZOOM;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function setRoomFrontLens(camera, lens, aspect, wideAngle) {
  const halfHeight = lens.halfHeight * (1 + wideAngle / 100);
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight));
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[9] = lens.centerY / halfHeight;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export function frameRoomCameraFlight(camera, from, to, fromRect, toRect, canvasRect, progress) {
  const lerp = (a, b) => THREE.MathUtils.lerp(a, b, progress);
  camera.position.lerpVectors(from.position, to.position, progress);
  camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, progress);
  // Keep both endpoints in the same screen positions when the canvas changes size.
  if (from.isPerspectiveCamera || to.isPerspectiveCamera) {
    const distance = from.focus ?? to.focus;
    const fromProjection = fitFlightProjection(from, fromRect, canvasRect, distance);
    const toProjection = fitFlightProjection(to, toRect, canvasRect, distance);
    camera.aspect = canvasRect.width / canvasRect.height;
    camera.focus = distance;
    camera.projectionMatrix.elements.forEach((_, index, elements) => {
      elements[index] = lerp(fromProjection[index], toProjection[index]);
    });
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  } else {
    const fromUnit = (from.right - from.left) / fromRect.width;
    const toUnit = (to.right - to.left) / toRect.width;
    const unit = lerp(fromUnit, toUnit);
    camera.left = lerp(from.left + (canvasRect.left - fromRect.left) * fromUnit, to.left + (canvasRect.left - toRect.left) * toUnit);
    camera.top = lerp(from.top - (canvasRect.top - fromRect.top) * fromUnit, to.top - (canvasRect.top - toRect.top) * toUnit);
    camera.right = camera.left + canvasRect.width * unit;
    camera.bottom = camera.top - canvasRect.height * unit;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}

function fitFlightProjection(camera, rect, canvasRect, distance) {
  const scaleX = rect.width / canvasRect.width;
  const scaleY = rect.height / canvasRect.height;
  const x = 2 * (rect.left - canvasRect.left) / canvasRect.width + scaleX - 1;
  const y = 1 - 2 * (rect.top - canvasRect.top) / canvasRect.height - scaleY;
  const matrix = camera.projectionMatrix.elements;
  // Give both projections the same homogeneous weight at the reference depth.
  return new THREE.Matrix4().set(scaleX, 0, 0, x, 0, scaleY, 0, y, 0, 0, 1, 0, 0, 0, 0, 1)
    .multiply(camera.projectionMatrix).multiplyScalar(1 / (matrix[15] - distance * matrix[11])).elements;
}

export function frameChristmasEditorCamera(camera, { layout, view, floorView, aspect, zoom, wideAngle = 0 }) {
  const { building, yard } = layout;
  const showYard = view === "top" && floorView === "all";
  const bounds = showYard ? yard : view === "site" ? { ...building, maxZ: christmasFrontYard(layout).maxZ } : building;
  const minY = floorView === "mezzanine" ? layout.mezzanine?.height ?? 0 : 0;
  const maxY = showYard
    ? Math.max(building.height, ...moundSurfaces(layout).map(({ height }) => height))
    : building.height;
  const center = new THREE.Vector3((bounds.minX + bounds.maxX) / 2, (minY + maxY) / 2, (bounds.minZ + bounds.maxZ) / 2);
  const direction = view === "top" ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(7.5, 22, 32).normalize();
  camera.position.copy(center).add(direction);
  camera.lookAt(center);
  const inverseOrientation = camera.quaternion.clone().invert();
  const halfSlope = Math.tan(THREE.MathUtils.degToRad(45 / 2));
  const corner = new THREE.Vector3();
  let fitDistance = 0;
  for (const x of [bounds.minX, bounds.maxX]) for (const y of [minY, maxY]) for (const z of [bounds.minZ, bounds.maxZ]) {
    corner.set(x, y, z).sub(center).applyQuaternion(inverseOrientation);
    fitDistance = Math.max(fitDistance, corner.z + Math.max(Math.abs(corner.x) / (halfSlope * aspect * 0.9),
      Math.abs(corner.y) / (halfSlope * 0.85)));
  }
  const distance = THREE.MathUtils.clamp(fitDistance * (DEFAULT_ROOM_ZOOM / zoom), 1, fitDistance * 8);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfSlope * (1 + wideAngle * 0.0035)));
  camera.far = distance + Math.max(480, Math.hypot(yard.maxX - yard.minX, yard.maxZ - yard.minZ));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return center;
}

export function frameRoomCamera(camera, { layout, template, view = "perspective", floorView = "all", aspect = 1, zoom = 1, focusBuilding = false }) {
  const front = view === "front";
  const exterior = view === "exterior";
  const upper = Boolean(layout.mezzanine) && floorView === "mezzanine";
  const buildingOnly = (focusBuilding || template === "startrack") && view === "perspective" && !upper;
  const closeInterior = view === "perspective" && !upper && aspect >= 1.35;
  const building = layout.building;
  const center = upper
    ? new THREE.Vector3((layout.mezzanine.minX + layout.mezzanine.maxX) / 2, layout.mezzanine.height, (layout.mezzanine.minZ + layout.mezzanine.maxZ) / 2)
    : new THREE.Vector3(0, front ? 3.1 : building.height / 3, (building.minZ + building.maxZ) / 2);
  const height = closeInterior
    ? (layout.island ? 23 : Math.max(7, Math.min(22, 36 / aspect)))
    : template === "boardgame" ? 25 : template === "climbing" ? 18 : 23.5;
  const fromLeft = layout.walls.some((wall) => wall.x === building.minX && wall.cutaway);
  // A wider orthographic framing for warming meshes before expansion.
  const offset = front ? new THREE.Vector3(0, -1.6, 30)
    : exterior ? new THREE.Vector3(-18, 15, 36)
    : view === "top" ? new THREE.Vector3(0, 36, 0.01)
    : template === "startrack" && view === "perspective" ? new THREE.Vector3(7.5, 22, 32)
    : fromLeft ? new THREE.Vector3(-17, height, 27) : new THREE.Vector3(19, height, 29);
  camera.position.copy(center).add(offset);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const entrance = { ...layout.entrance, minY: -0.2, maxY: 2.8 };
  let volumes = upper
    ? [{ ...layout.mezzanine, minY: layout.mezzanine.height - 0.3, maxY: layout.mezzanine.height + 2.8 }]
    : [{ ...building, minY: -0.35, maxY: building.height + 0.4 }, entrance];
  if (front) {
    volumes.push(getDioramaBounds(layout));
  } else if (layout.island && !upper && !buildingOnly) {
    const { surface, walkable, bottomY } = layout.island;
    if (closeInterior) {
      const centerX = (surface.minX + surface.maxX) / 2;
      const centerZ = (surface.minZ + surface.maxZ) / 2;
      // Fit both usable yards without letting the closest trees set the building scale.
      volumes = [
        { ...building, minY: -0.2, maxY: building.height + 0.4 },
        { ...walkable, minY: -0.35, maxY: 0.5 },
        { minX: centerX - 3, maxX: centerX + 3, minZ: centerZ - 2, maxZ: centerZ + 2,
          minY: bottomY, maxY: 0 }
      ];
    } else {
      volumes = [
        { ...building, minY: -0.35, maxY: building.height + 0.4 },
        { ...surface, minY: bottomY, maxY: 0.5 },
        { ...surface, maxZ: walkable.minZ, minY: 0, maxY: 7 },
        { ...surface, maxX: walkable.minX, maxZ: surface.maxZ - 6, minY: 0, maxY: 7 },
        { ...surface, minX: walkable.maxX, maxZ: surface.maxZ - 6, minY: 0, maxY: 7 }
      ];
    }
  }
  if (layout.terrace && !upper && !buildingOnly) {
    volumes.push({ ...layout.terrace, minY: -0.3, maxY: exterior ? 2 : 0 });
    if (front || exterior) volumes.push({ ...building, minX: building.minX - 0.7, maxX: building.maxX + 0.7,
      minZ: building.minZ - 0.7, maxZ: building.maxZ + 0.7, minY: building.height, maxY: building.height + 1.3 });
  }
  const projected = projectVolumes(camera, volumes);
  const size = projected.getSize(new THREE.Vector2());
  const middle = projected.getCenter(new THREE.Vector2());
  let verticalSpan = Math.max(size.y + 1.2, (size.x + 1.2) / aspect);
  if (front) {
    // Leave room for the group title and camera buttons above the facade.
    verticalSpan = Math.max((size.y + 0.24) / 0.85, (size.x + 0.4) / (aspect * 0.92));
    middle.y = projected.min.y + verticalSpan * 0.47;
  } else if (buildingOnly) {
    verticalSpan = DEFAULT_ROOM_ZOOM * Math.max(size.y / 0.88, size.x / (aspect * 0.90));
  } else if (closeInterior && !layout.island) {
    // Favor the interior above the floor center; the outer entrance corners may crop.
    const floor = projectVolumes(camera, [
      { ...building, minY: -0.2, maxY: 0.2 }, entrance
    ]);
    const floorSize = floor.getSize(new THREE.Vector2());
    middle.copy(floor.getCenter(new THREE.Vector2()));
    verticalSpan = Math.max(floorSize.y + 0.8, (size.x + 0.6) / (aspect * 0.86));
    middle.y += verticalSpan * 0.12;
  }
  verticalSpan /= zoom;
  camera.left = middle.x - verticalSpan * aspect / 2;
  camera.right = middle.x + verticalSpan * aspect / 2;
  camera.top = middle.y + verticalSpan / 2;
  camera.bottom = middle.y - verticalSpan / 2;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return center;
}
