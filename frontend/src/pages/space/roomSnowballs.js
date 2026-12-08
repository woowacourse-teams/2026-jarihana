import * as THREE from "three";
import { createWalkGrip, disposeObject, updateWalkPropAppearance } from "./roomModels.js";
import { PLAY_ACTION_DURATION_MS } from "./roomPlayTiming.js";

const FLIGHT_SECONDS = 1.6;
const SPLASH_SECONDS = 0.64;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const transform = new THREE.Object3D();

export function projectilePosition(position, velocity, seconds, out = {}) {
  out.x = position.x + velocity.x * seconds;
  out.y = position.y + velocity.y * seconds - 9 * seconds * seconds;
  out.z = position.z + velocity.z * seconds;
  return out;
}

function flakes(count, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function placeFlake(mesh, i, size, stretch = 1) {
  transform.scale.set(size, size * stretch, size);
  transform.updateMatrix();
  mesh.setMatrixAt(i, transform.matrix);
}

function makeFlight() {
  const geometry = new THREE.IcosahedronGeometry(0.145, 1);
  const vertices = geometry.getAttribute("position");
  const colors = [];
  // Slightly different snow tones on the facets give the ball a visible tumble.
  const palette = ["#e2f1fa", "#f5fbff", "#cadfeb", "#ffffff"].map(color => new THREE.Color(color));
  for (let i = 0; i < vertices.count; i++) {
    const face = Math.floor(i / 3);
    const tint = palette[(face + Math.floor(face / 7)) % palette.length];
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const ball = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 1, emissive: "#667e8e", emissiveIntensity: 0.45,
  }));
  const dust = flakes(9, new THREE.IcosahedronGeometry(1), new THREE.MeshBasicMaterial({ color: "#d7edf6" }));
  dust.name = "snow-trail";
  const root = new THREE.Group();
  root.add(ball, dust);
  return { root, ball, dust };
}

function fly(flight, event, seconds, reduced) {
  const { root, ball, dust } = flight;
  projectilePosition(event.position, event.velocity, seconds, root.position);
  ball.rotation.set(reduced ? 0 : seconds * 8, 0.2, reduced ? 0 : seconds * 5);
  ball.scale.set(1, 0.93, 1.04);
  dust.visible = !reduced;
  if (reduced) return;
  // Sample earlier positions on this exact arc, so the wake bends with the snowball.
  dust.count = Math.min(9, Math.floor(seconds / 0.015));
  for (let i = 0; i < dust.count; i++) {
    const age = (i + 1) * 0.015;
    projectilePosition(event.position, event.velocity, seconds - age, transform.position).sub(root.position);
    transform.position.x += Math.cos(i * GOLDEN_ANGLE) * age * 0.55;
    transform.position.y += Math.sin(i * GOLDEN_ANGLE) * age * 0.45;
    transform.rotation.set(i, 0, seconds * 3);
    placeFlake(dust, i, 0.052 - i * 0.004, 0.87);
  }
  dust.instanceMatrix.needsUpdate = true;
}

function makeSplash(event, launch, selfHit) {
  const root = new THREE.Group();
  const plume = new THREE.Group();
  plume.position.copy(event.position);
  const ground = !event.targetId && (!launch || event.position.y < launch.position.y - 0.7);
  if (launch) plume.rotation.y = Math.atan2(-launch.velocity.x, -launch.velocity.z);
  const chips = flakes(event.targetId ? 18 : 12, new THREE.IcosahedronGeometry(1),
    new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, emissive: "#889fae", emissiveIntensity: 0.42 }));
  chips.name = "snow-chips";
  const powder = flakes(7, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({
    color: "#e3f3fa", transparent: true, depthWrite: false,
  }));
  const shades = ["#fafdff", "#d0e6f3", "#aecdde"].map(color => new THREE.Color(color));
  const velocities = Array.from({length: chips.count}, (_, i) => {
    const angle = i * GOLDEN_ANGLE;
    const speed = 0.75 + (i % 5) * 0.31;
    chips.setColorAt(i, shades[i % shades.length]);
    return new THREE.Vector3(Math.cos(angle) * speed, (ground ? 0.9 : 0.25) + ((i * 7) % 13) * 0.16,
      Math.sin(angle) * speed + (ground ? 0 : 0.95));
  });
  let spray;
  if (selfHit) {
    spray = flakes(7, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: "#dfedf5", transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    spray.renderOrder = 8;
    spray.name = "snow-on-lens";
    root.add(spray);
  }
  plume.add(chips, powder);
  root.add(plume);
  return { root, chips, powder, spray, velocities, ground };
}

function splash(effect, seconds, camera, reduced) {
  const { chips, powder, velocities, ground, spray } = effect;
  const t = seconds / SPLASH_SECONDS;
  const spread = reduced ? 0.105 : seconds;
  for (let i = 0; i < chips.count; i++) {
    transform.position.copy(velocities[i]).multiplyScalar(spread);
    transform.position.y -= 4.8 * spread * spread;
    if (ground) transform.position.y = Math.max(0.02, transform.position.y);
    transform.rotation.set(i + spread * 8, i * GOLDEN_ANGLE, spread * 5);
    placeFlake(chips, i, (0.042 + i % 4 * 0.018) * (1 - t * t), 0.83);
  }
  chips.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < powder.count; i++) {
    const angle = i * GOLDEN_ANGLE;
    const radius = 0.055 + spread * (ground ? 1.0 : 0.78);
    transform.position.set(Math.cos(angle) * radius, 0.1 + spread * (0.28 + i % 3 * 0.16), Math.sin(angle) * radius);
    transform.rotation.set(i, angle, 0);
    placeFlake(powder, i, (0.075 + (i % 3) * 0.02 + spread * 0.21), 0.74);
  }
  powder.material.opacity = 0.57 * (1 - t) ** 2;
  powder.instanceMatrix.needsUpdate = true;
  if (!spray) return;
  spray.visible = Boolean(camera);
  if (!spray.visible) return;
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.48;
  spray.quaternion.copy(camera.quaternion);
  spray.position.set(0, 0, -0.48).applyQuaternion(camera.quaternion).add(camera.position);
  for (let i = 0; i < spray.count; i++) {
    const angle = i * GOLDEN_ANGLE + 0.7;
    transform.position.set(Math.cos(angle) * halfHeight * camera.aspect * (0.62 + i % 3 * 0.115),
      (Math.sin(angle) * 0.7 - (reduced ? 0 : t * t * 0.26)) * halfHeight, 0);
    transform.rotation.set(0, 0, angle);
    transform.scale.set(1, 0.78, 0.2).multiplyScalar(halfHeight * (0.036 + (i % 3) * 0.024));
    transform.updateMatrix();
    spray.setMatrixAt(i, transform.matrix);
  }
  spray.instanceMatrix.needsUpdate = true;
  spray.material.opacity = Math.min(reduced ? 0.55 : 0.84, 1.65 * (1 - t));
}

export function createSnowballEffects(layer, getFirstPersonCamera) {
  const effects = new Map();
  let hand;
  let releaseTime = 0;

  function clearHand() {
    if (hand) disposeObject(hand);
    hand = null;
  }
  function remove(id) {
    const effect = effects.get(id);
    if (effect) disposeObject(effect.root);
    effects.delete(id);
  }

  return {
    add(event, state, now) {
      const launch = effects.get(event.id)?.event;
      remove(event.id);
      const flight = event.kind === "SNOWBALL_THROW";
      const effect = flight ? makeFlight() : makeSplash(event, launch, event.targetId === state.selfId);
      effect.event = event;
      effect.born = now;
      effect.root.name = `room-play-${event.id}`;
      effect.root.visible = false;
      layer.add(effect.root);
      effects.set(event.id, effect);
      if (flight && event.actorId === state.selfId && getFirstPersonCamera()) {
        const actor = state.participants.find(person => person.memberId === state.selfId);
        if (actor) {
          clearHand();
          hand = createWalkGrip(actor.avatarColor);
          updateWalkPropAppearance(hand, actor.avatarAppearance, actor.avatarColor);
          hand.visible = false;
          releaseTime = now;
          layer.add(hand);
        }
      }
    },
    update(now, reduced) {
      if (!hand && !effects.size) return false;
      const camera = getFirstPersonCamera();
      if (hand) {
        const t = Math.max(0, (now - releaseTime) / PLAY_ACTION_DURATION_MS.THROW_SNOWBALL);
        if (!camera || t >= 1) clearHand();
        else {
          const snap = reduced ? 0.5 : 1 - (1 - Math.min(1, t / 0.26)) ** 3;
          const settle = reduced ? 0 : Math.max(0, (t - 0.26) / 0.74) ** 1.4;
          hand.position.set(0.11 - 0.17 * snap + 0.18 * settle, -0.15 + 0.13 * snap - 0.33 * settle,
            -0.3 - 0.32 * snap + 0.37 * settle).applyQuaternion(camera.quaternion).add(camera.position);
          hand.quaternion.copy(camera.quaternion);
          hand.rotateX(-0.48 + 0.8 * snap - 0.5 * settle);
          hand.rotateZ(-0.35 + 0.54 * snap);
          hand.visible = true;
        }
      }
      for (const [id, effect] of effects) {
        const { event } = effect;
        const flight = event.kind === "SNOWBALL_THROW";
        const seconds = Math.max(0, (now - (flight ? event.at : effect.born)) / 1000);
        if (seconds >= (flight ? FLIGHT_SECONDS : SPLASH_SECONDS)) { remove(id); continue; }
        effect.root.visible = true;
        if (flight) fly(effect, event, seconds, reduced);
        else splash(effect, seconds, camera, reduced);
      }
      return Boolean(hand) || effects.size > 0;
    },
    clear() {
      clearHand();
      for (const id of effects.keys()) remove(id);
    },
  };
}
