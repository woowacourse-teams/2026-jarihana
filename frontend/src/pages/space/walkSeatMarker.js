import * as THREE from "three";
import { disposeObject } from "./roomModels";

// The marker follows the same world-space seat anchor as the interaction prompt.
export function createWalkSeatMarker(scene, container, hud) {
  const ring = new THREE.Group();
  ring.name = "walk-seat-marker";
  ring.rotation.x = -Math.PI / 2;
  for (const [inner, outer] of [[0.241, 0.372], [0.267, 0.346]]) {
    const band = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 48),
      new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }));
    band.position.z = ring.children.length * 0.003;
    ring.add(band);
  }
  scene.add(ring);
  const pin = document.createElement("span");
  pin.className = "room-canvas__seat-pin";
  pin.setAttribute("aria-hidden", "true");
  container.appendChild(pin);
  const point = new THREE.Vector3();
  let layout;

  function update(seat, camera, visitor, view, numbered) {
    ring.visible = Boolean(seat);
    pin.hidden = !seat || !numbered;
    if (!seat) return;
    const currentLayout = hud?.dataset.hudLayout ?? "";
    if (layout !== currentLayout) {
      layout = currentLayout;
      const palette = getComputedStyle(hud ?? container);
      ring.children[0].material.color.set(palette.getPropertyValue("--clubhouse-on-highlight").trim() || "#173c3b");
      ring.children[1].material.color.set(palette.getPropertyValue("--clubhouse-highlight").trim() || "#71ffdc");
    }
    ring.position.set(seat.x, seat.y + 0.025, seat.z);
    ring.scale.setScalar(view === "firstPerson" ? 0.72 : 1);
    if (!numbered) return;
    point.copy(ring.position).applyMatrix4(camera.matrixWorldInverse);
    const behind = point.z >= -camera.near;
    // Keep directions stable across the near plane when the visitor stands over the seat.
    point.z = -Math.max(camera.near, Math.abs(point.z));
    point.applyMatrix4(camera.projectionMatrix);
    const offscreen = behind || Math.abs(point.x) > 1 || Math.abs(point.y) > 1;
    let direction = "";
    if (offscreen) {
      const underfoot = Math.hypot(seat.x - visitor.x, seat.z - visitor.z) < 0.5;
      if (underfoot || behind) {
        direction = underfoot ? "발밑" : "뒤쪽";
        point.set(underfoot ? 0 : THREE.MathUtils.clamp(point.x, -1, 1), -1, 0);
      } else {
        const side = Math.abs(point.x) > Math.abs(point.y);
        direction = side ? (point.x < 0 ? "왼쪽" : "오른쪽") : (point.y < 0 ? "아래쪽" : "위쪽");
        point.divideScalar(Math.max(Math.abs(point.x), Math.abs(point.y)));
      }
    }
    const label = (direction ? direction + " · " : "") + (seat.slot + 1) + "번";
    if (pin.textContent !== label) pin.textContent = label;
    pin.toggleAttribute("data-offscreen", offscreen);
    pin.toggleAttribute("data-raised", view === "thirdPerson" && !offscreen && point.y < 0.65);
    pin.style.left = `clamp(52px, ${(point.x + 1) * 50}%, calc(100% - 52px))`;
    pin.style.top = `clamp(54px, ${(1 - point.y) * 50}%, calc(100% - 76px))`;
  }
  return { update, dispose() { pin.remove(); disposeObject(ring); } };
}
