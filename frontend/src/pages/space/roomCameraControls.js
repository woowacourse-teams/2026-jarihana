import * as THREE from "three";
import { clubhouseViewport } from "./clubhouseViewport.js";
import { scaleRoomZoom } from "./roomCameraZoom";

export function createRoomCameraControls(defaultCamera, element, { onChange, onZoom, onClick }) {
  let camera = defaultCamera;
  const pan = new THREE.Vector3();
  const target = new THREE.Vector3();
  let azimuth;
  let polar;
  let gesture;
  const touches = new Map();
  let multiTouch = false;

  function localPoint(event) {
    return clubhouseViewport(element).toLocal(event.clientX, event.clientY);
  }

  function touchPair() {
    const [a, b] = touches.values();
    return b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function panBy(dx, dy) {
    const bounds = clubhouseViewport(element);
    if (!bounds.width || !bounds.height) return;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const verticalSpan = camera.isPerspectiveCamera
      ? 2 * camera.position.distanceTo(target) * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2))
      : (camera.top - camera.bottom) / camera.zoom;
    const horizontalSpan = camera.isPerspectiveCamera ? verticalSpan * camera.aspect : (camera.right - camera.left) / camera.zoom;
    const offset = right.multiplyScalar(-dx * horizontalSpan / bounds.width)
      .addScaledVector(up, dy * verticalSpan / bounds.height);
    pan.add(offset);
    camera.position.add(offset);
    camera.updateMatrixWorld();
  }

  return {
    hasGesture() { return multiTouch || gesture !== undefined; },
    isDragging() { return multiTouch || gesture?.moved === true; },
    frame(center, nextCamera = defaultCamera) {
      camera = nextCamera;
      target.copy(center).add(pan);
      if (camera.isOrthographicCamera) {
        // Center an off-axis fitted frustum without changing its projected image.
        target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), (camera.left + camera.right) / 2)
          .addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), (camera.top + camera.bottom) / 2);
        const halfWidth = (camera.right - camera.left) / 2;
        const halfHeight = (camera.top - camera.bottom) / 2;
        camera.left = -halfWidth; camera.right = halfWidth;
        camera.top = halfHeight; camera.bottom = -halfHeight;
      }
      const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(center));
      azimuth ??= orbit.theta;
      polar ??= orbit.phi;
      orbit.theta = azimuth;
      orbit.phi = polar;
      camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(orbit));
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
    turn(angle) {
      if (azimuth === undefined) return false;
      azimuth += angle;
      return true;
    },
    reset() {
      azimuth = undefined; polar = undefined; pan.set(0, 0, 0);
      const previous = gesture;
      gesture = undefined;
      const captured = new Set([...touches.keys(), ...(previous ? [previous.id] : [])]);
      touches.clear();
      multiTouch = false;
      for (const id of captured) if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
      element.style.cursor = "grab";
    },
    onTouchDown(event) {
      if (event.pointerType !== "touch" || !touches.size && event.isPrimary === false) return false;
      touches.set(event.pointerId, localPoint(event));
      if (touches.size < 2 && !multiTouch) return false;
      event.preventDefault();
      gesture = undefined;
      multiTouch = true;
      for (const id of touches.keys()) element.setPointerCapture(id);
      return true;
    },
    onDown(event, itemId) {
      if (gesture || ![0, 1, 2].includes(event.button)) return false;
      event.preventDefault();
      const { x, y } = localPoint(event);
      gesture = { id: event.pointerId, x, y,
        startX: x, startY: y, moved: false, itemId,
        pan: event.button !== 0 || event.shiftKey,
        click: event.button === 0 && !event.shiftKey };
      element.setPointerCapture(event.pointerId);
      return true;
    },
    onMove(event, zoom) {
      if (touches.has(event.pointerId)) {
        const before = touchPair();
        touches.set(event.pointerId, localPoint(event));
        if (multiTouch) {
          event.preventDefault();
          const after = touchPair();
          if (before && after) {
            panBy(after.x - before.x, after.y - before.y);
            element.setAttribute("data-ph-capture-attribute-action", "space_camera_pan");
            const nextZoom = before.distance > 0 && after.distance > 0 ? scaleRoomZoom(zoom, after.distance / before.distance) : zoom;
            if (nextZoom !== zoom) onZoom(nextZoom);
            else onChange();
          }
          return true;
        }
      }
      if (!gesture || gesture.id !== event.pointerId) return false;
      const { x, y } = localPoint(event);
      if (!gesture.moved && Math.hypot(x - gesture.startX, y - gesture.startY) < 5) return true;
      const dx = x - gesture.x;
      const dy = y - gesture.y;
      gesture.moved = true;
      gesture.x = x; gesture.y = y;
      if (gesture.pan) {
        panBy(dx, dy);
      } else {
        azimuth -= dx * 0.006;
        polar = THREE.MathUtils.clamp(polar - dy * 0.006, 0.02, Math.PI - 0.02);
      }
      element.style.cursor = "grabbing";
      element.setAttribute("data-ph-capture-attribute-action", gesture.pan ? "space_camera_pan" : "space_camera_rotate");
      onChange(gesture.pan ? undefined : { dx, dy });
      return true;
    },
    onUp(event) {
      if (touches.delete(event.pointerId) && multiTouch) {
        multiTouch = touches.size > 0;
        if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
        element.style.cursor = "grab";
        return true;
      }
      if (!gesture || gesture.id !== event.pointerId) return false;
      const previous = gesture;
      gesture = undefined;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
      element.style.cursor = "grab";
      if (event.type === "pointerup" && !previous.moved && previous.click) onClick(previous.itemId || null);
      return true;
    },
    onWheel(event, zoom) {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const factor = Math.exp(-THREE.MathUtils.clamp(event.deltaY * unit, -700, 700) * 0.0015);
      const next = scaleRoomZoom(zoom, factor);
      if (next !== zoom) onZoom(next);
    }
  };
}
