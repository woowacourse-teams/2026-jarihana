import * as THREE from "three";
import { createWalkGrip, disposeObject, updateWalkPropAppearance } from "./roomModels.js";
import { PLAY_ACTION_DURATION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";
import { createSnowballEffects } from "./roomSnowballs.js";

export { projectilePosition } from "./roomSnowballs.js";

function createFist(actor) {
  const fist = createWalkGrip(actor.avatarColor);
  updateWalkPropAppearance(fist, actor.avatarAppearance, actor.avatarColor);
  const palm = fist.getObjectByName("first-person-hand");
  const sleeve = fist.getObjectByName("first-person-sleeve");
  palm.position.set(0, 0, 0);
  palm.scale.set(0.061, 0.05, 0.060);
  sleeve.scale.set(0.058, 0.054, 0.14);
  sleeve.position.set(0.027, -0.045, 0.128);
  sleeve.rotation.x = 0.34;
  const thumb = palm.clone();
  thumb.name = "first-person-thumb";
  thumb.scale.set(0.025, 0.026, 0.044);
  thumb.position.set(-0.047, -0.01, 0.002);
  thumb.rotation.y = -0.38;
  fist.add(thumb);
  return fist;
}

function swing(fist, elapsed, camera, reduced) {
  fist.visible = Boolean(camera);
  if (!camera) return;
  const duration = PLAY_ACTION_DURATION_MS.PUNCH;
  const windup = reduced ? 0 : THREE.MathUtils.smoothstep(elapsed, 0, 55);
  const extend = reduced ? 0.38 : THREE.MathUtils.smoothstep(elapsed, 55, PUNCH_CONTACT_MS);
  const retract = reduced ? 0 : THREE.MathUtils.smoothstep(elapsed, PUNCH_CONTACT_MS + 30, duration);
  const reach = extend * (1 - retract);
  const depth = 0.41 + reach * 0.23;
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
  const side = (0.55 + 0.16 * windup - reach * 0.74 + 0.19 * retract) * Math.min(1.15, camera.aspect);
  const height = -0.92 + windup * 0.23 + reach * 0.56 - 0.72 * retract;
  fist.position.set(side * halfHeight, height * halfHeight, -depth).applyQuaternion(camera.quaternion).add(camera.position);
  fist.quaternion.copy(camera.quaternion);
  fist.rotateY(0.38 + 0.46 * reach);
  fist.rotateZ(-0.20 - 0.62 * reach);
  fist.scale.setScalar(1.24 + reach * 0.35);
}

function impactBurst() {
  const burst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({
    color: "#ffc276", transparent: true, depthWrite: false, toneMapped: false,
  }), 8);
  const ray = new THREE.Object3D();
  for (let i = 0; i < burst.count; i++) {
    const angle = 2 * Math.PI * i / burst.count + 0.14;
    const length = i % 2 ? 0.045 : 0.082;
    ray.position.set(Math.cos(angle) * (0.095 + length), Math.sin(angle) * (0.095 + length), 0);
    ray.rotation.z = angle;
    ray.scale.set(length, 0.023, 0.019);
    ray.updateMatrix();
    burst.setMatrixAt(i, ray.matrix);
  }
  burst.name = "punch-impact";
  return burst;
}

function placeImpact(burst, event, actor) {
  burst.position.copy(event.position);
  if (!actor) return;
  // The server reports the torso center. Show contact on its surface facing the punch.
  const normal = new THREE.Vector3().subVectors(actor.position, event.position);
  normal.y = 0;
  if (normal.lengthSq() === 0) normal.set(-Math.sin(actor.yaw), 0, Math.cos(actor.yaw));
  normal.normalize();
  burst.position.addScaledVector(normal, 0.31);
  burst.rotation.y = Math.atan2(normal.x, normal.z);
}

function updateImpact(effect, elapsed, camera, reduced) {
  const { burst, lens } = effect;
  const progress = (elapsed - PUNCH_CONTACT_MS) / (PLAY_ACTION_DURATION_MS.PUNCH - PUNCH_CONTACT_MS);
  burst.visible = progress >= 0;
  if (lens) lens.visible = burst.visible && Boolean(camera);
  if (!burst.visible) return;
  burst.material.opacity = (reduced ? 0.65 : 1) * (1 - THREE.MathUtils.smoothstep(progress, 0.21, 1));
  const spread = reduced ? 1 : 0.45 + 1.05 * (1 - (1 - progress) ** 3);
  burst.scale.setScalar(spread);
  if (!lens?.visible) return;
  const depth = 0.46;
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
  const side = effect.hitSide;
  lens.position.set(side * halfHeight * camera.aspect * 0.64, halfHeight * 0.27, -depth)
    .applyQuaternion(camera.quaternion).add(camera.position);
  lens.quaternion.copy(camera.quaternion);
  lens.scale.setScalar(halfHeight * 0.83 * spread);
  lens.material.opacity = burst.material.opacity;
}

export function createRoomPlayEffects(layer, getFirstPersonCamera) {
  const effects = new Map();
  const snowballs = createSnowballEffects(layer, getFirstPersonCamera);
  function remove(id) {
    const effect = effects.get(id);
    if (effect) disposeObject(effect.root);
    effects.delete(id);
  }
  return {
    add(event, state, now) {
      if (event.kind !== "PUNCH") { snowballs.add(event, state, now); return; }
      remove(event.id);
      const actor = state.participants.find(({ memberId }) => memberId === event.actorId);
      const hand = actor && actor.memberId === state.selfId ? createFist(actor) : null;
      if (!hand && !event.targetId) return;
      const root = new THREE.Group();
      root.name = `room-play-${event.id}`;
      root.visible = false;
      const effect = { root, born: now, hand };
      if (hand) root.add(hand);
      if (event.targetId) {
        const burst = impactBurst();
        placeImpact(burst, event, actor);
        root.add(burst);
        effect.burst = burst;
        if (event.targetId === state.selfId) {
          const lens = burst.clone();
          lens.name = "punch-hit-cue";
          lens.material = burst.material.clone();
          lens.material.depthTest = false;
          lens.renderOrder = 8;
          const self = state.participants.find(({ memberId }) => memberId === state.selfId);
          const right = actor && self ? (actor.position.x - self.position.x) * Math.cos(self.yaw) +
            (actor.position.z - self.position.z) * Math.sin(self.yaw) : 0;
          effect.hitSide = right < 0 ? -1 : 1;
          effect.lens = lens;
          root.add(lens);
        }
      }
      layer.add(root);
      effects.set(event.id, effect);
    },
    update(now, reducedMotion) {
      const snowActive = snowballs.update(now, reducedMotion);
      for (const [id, effect] of effects) {
        const elapsed = Math.max(0, now - effect.born);
        if (elapsed >= PLAY_ACTION_DURATION_MS.PUNCH) { remove(id); continue; }
        effect.root.visible = true;
        const camera = getFirstPersonCamera();
        if (effect.hand) swing(effect.hand, elapsed, camera, reducedMotion);
        if (effect.burst) updateImpact(effect, elapsed, camera, reducedMotion);
      }
      return snowActive || effects.size > 0;
    },
    clear() {
      snowballs.clear();
      for (const id of effects.keys()) remove(id);
    },
  };
}
