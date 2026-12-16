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
  const rings = [ring];
  const group = new THREE.Group();
  group.add(ring);
  scene.add(group);
  const pin = document.createElement("span");
  pin.className = "room-canvas__seat-pin";
  pin.setAttribute("aria-hidden", "true");
  container.appendChild(pin);
  const point = new THREE.Vector3();
  let layout;

  function update(choices, seat, camera, visitor, view, numbered) {
    // Reuse meshes and materials across frames. Only the E-key target gets a number pin.
    while (rings.length < choices.length) {
      const extra = ring.clone();
      group.add(extra);
      rings.push(extra);
    }
    const scale = view === "firstPerson" ? 0.72 : 1;
    let index = 0;
    function place(anchor, size) {
      const marker = rings[index++];
      marker.visible = true;
      marker.position.set(anchor.x, anchor.y + 0.025, anchor.z);
      marker.scale.setScalar(scale * size);
    }
    if (seat) place(seat, 1);
    for (const { aimedSeat } of choices) if (aimedSeat !== seat) place(aimedSeat, 0.85);
    for (; index < rings.length; index++) rings[index].visible = false;
    pin.hidden = !seat || !numbered;
    if (!choices.length) return;
    const currentLayout = hud?.dataset.hudLayout ?? "";
    if (layout !== currentLayout) {
      layout = currentLayout;
      const palette = getComputedStyle(hud ?? container);
      ring.children[0].material.color.set(palette.getPropertyValue("--clubhouse-on-highlight").trim() || "#173c3b");
      ring.children[1].material.color.set(palette.getPropertyValue("--clubhouse-highlight").trim() || "#71ffdc");
    }
    if (pin.hidden) return;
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
  return { update, dispose() { pin.remove(); disposeObject(group); } };
}

// The center is clickable too. In a dense row resolve overlapping touch areas by nearest center.
export function pointedSeat(choices, camera, ray, pointer, { width, height }) {
  let selected = null;
  let best = Infinity;
  const center = new THREE.Vector3();
  const hit = new THREE.Vector3();
  for (const choice of choices) {
    const { x, y, z } = choice.aimedSeat;
    center.set(x, y + 0.025, z).project(camera);
    if (Math.abs(center.z) > 1 || Math.abs(center.x) > 1 || Math.abs(center.y) > 1) continue;
    const distance = Math.hypot((center.x - pointer.x) * width / 2, (center.y - pointer.y) * height / 2);
    if (distance >= best) continue;
    if (distance > 22) {
      const t = (y + 0.025 - ray.origin.y) / ray.direction.y;
      if (!Number.isFinite(t) || t < 0) continue;
      ray.at(t, hit);
      if (Math.hypot(hit.x - x, hit.z - z) > 0.38) continue;
    }
    selected = choice;
    best = distance;
  }
  return selected;
}
