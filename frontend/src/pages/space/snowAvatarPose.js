import { MathUtils } from "three";
import { PLAY_ACTION_DURATION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";

export function attackGesture(event, now) {
  if (event.kind === "PUNCH") return { kind: "punch", at: now };
  if (event.kind === "SNOWBALL_THROW") return { kind: "throw", at: now };
  return null;
}

export function impactGesture(event, target, attacker, now) {
  if (!target || !event.targetId) return null;
  const punch = event.kind === "PUNCH";
  const source = punch ? attacker?.position : event.position;
  if (!source) return null;
  const dx = source.x - target.position.x, dz = source.z - target.position.z;
  const right = dx * Math.cos(target.yaw) + dz * Math.sin(target.yaw);
  const front = dx * Math.sin(target.yaw) - dz * Math.cos(target.yaw);
  if (punch) {
    const distance = Math.hypot(dx, dz);
    return { kind: "stagger", at: now, roll: distance ? -right / distance : 0, pitch: distance ? -front / distance : -1 };
  }
  return { kind: "hit", at: now, roll: right < 0 ? 1 : -1, pitch: front < 0 ? 1 : -1 };
}

function punchPose(elapsed, reducedMotion) {
  if (elapsed >= PLAY_ACTION_DURATION_MS.PUNCH) return null;
  const smooth = MathUtils.smoothstep;
  const prepare = smooth(elapsed, 0, 55) * (1 - smooth(elapsed, 55, PUNCH_CONTACT_MS));
  const extend = smooth(elapsed, 52, PUNCH_CONTACT_MS) * (1 - smooth(elapsed, PUNCH_CONTACT_MS + 20, PLAY_ACTION_DURATION_MS.PUNCH));
  const strength = reducedMotion ? 0.45 : 1;
  // The avatars face local +Z, so their anatomical right is the rig's negative-X (left) arm.
  return {
    leftArm: (0.38 * prepare - 1.72 * extend) * strength,
    leftElbow: -1.52 * prepare * strength, leftSpread: (-0.18 * prepare + 0.2 * extend) * strength,
    leftGrip: Math.max(prepare, extend), rightArm: -(0.7 * prepare + 0.58 * extend) * strength,
    rightElbow: -(0.8 * prepare + 0.6 * extend) * strength, rightSpread: 0.22 * extend * strength,
    torsoTwist: (-0.29 * prepare + 0.48 * extend) * strength, forwardLean: (-0.07 * prepare + 0.21 * extend) * strength,
    lean: (-0.08 * prepare + 0.11 * extend) * strength, crouch: (0.44 * prepare + 0.13 * extend) * strength,
    lunge: -0.6 * extend * strength, head: -0.12 * extend * strength,
  };
}

function staggerPose(gesture, elapsed, reducedMotion) {
  if (elapsed >= PLAY_ACTION_DURATION_MS.PUNCH) return null;
  const afterContact = Math.max(0, elapsed - PUNCH_CONTACT_MS);
  const smooth = MathUtils.smoothstep;
  const flinch = smooth(afterContact, 0, 42) * (1 - smooth(afterContact, 48, 205)) * (reducedMotion ? 0.25 : 1);
  const catchBalance = reducedMotion ? 0 : smooth(afterContact, 60, 170) * (1 - smooth(afterContact, 170, PLAY_ACTION_DURATION_MS.PUNCH - PUNCH_CONTACT_MS));
  const rock = flinch - 0.38 * catchBalance;
  return {
    rightArm: -0.86 * flinch + 0.22 * catchBalance, rightSpread: 1.02 * flinch + 0.28 * catchBalance,
    rightElbow: -0.32 * flinch, leftArm: -0.7 * flinch, leftSpread: -1.08 * flinch - 0.23 * catchBalance,
    torsoTwist: 0.21 * rock, lean: gesture.roll * 0.44 * rock, forwardLean: gesture.pitch * 0.46 * rock,
    crouch: 0.66 * flinch + 0.16 * catchBalance, lunge: 0.57 * catchBalance, head: 0.17 * gesture.pitch * rock,
  };
}

export function samplePlayPose(gesture, now, reducedMotion) {
  if (!gesture) return null;
  const elapsed = Math.max(0, now - gesture.at);
  if (gesture.kind === "punch") return punchPose(elapsed, reducedMotion);
  if (gesture.kind === "stagger") return staggerPose(gesture, elapsed, reducedMotion);
  const throwing = gesture.kind === "throw";
  const progress = elapsed / (throwing ? PLAY_ACTION_DURATION_MS.THROW_SNOWBALL : 570);
  if (progress >= 1) return null;
  if (throwing) {
    // The ball is already leaving the hand. Lead with the elbow, then swing across the chest.
    const swing = MathUtils.smoothstep(progress, 0, 0.26);
    const weight = (reducedMotion ? 0.32 : 1) * (1 - MathUtils.smoothstep(progress, 0.18, 1));
    return {
      rightArm: (-2.65 + swing * 1.08) * weight, rightElbow: -1.26 * (1 - swing) * weight,
      rightSpread: (0.75 - swing * 1.02) * weight, leftArm: 0.43 * weight, leftSpread: -0.32 * weight,
      torsoTwist: (0.54 - swing * 0.96) * weight, forwardLean: (-0.08 + swing * 0.28) * weight,
      lean: (0.13 - swing * 0.19) * weight, crouch: 0.22 * weight, head: -0.12 * swing * weight,
    };
  }
  // Compress on impact, overshoot lightly, then settle back onto the feet.
  const flinch = (reducedMotion ? 0.20 : 1) * (0.55 + 0.45 * MathUtils.smoothstep(progress, 0, 0.10)) *
    (1 - MathUtils.smoothstep(progress, 0.13, 0.66));
  const rebound = reducedMotion ? 0 : Math.sin(Math.PI * MathUtils.smoothstep(progress, 0.30, 1));
  return {
    rightArm: -0.94 * flinch, rightElbow: -0.72 * flinch, rightSpread: 0.55 * flinch,
    leftArm: -0.78 * flinch, leftSpread: -0.64 * flinch,
    torsoTwist: gesture.roll * 0.18 * flinch, forwardLean: gesture.pitch * (0.24 * flinch - 0.08 * rebound),
    lean: gesture.roll * (0.16 * flinch - 0.05 * rebound), crouch: 0.84 * flinch,
    head: -0.22 * flinch + 0.10 * rebound,
  };
}


// A player can land a punch on the same frame that someone else hits them.
export function samplePlayerGestures(gestures, now, reducedMotion) {
  const action = samplePlayPose(gestures?.action, now, reducedMotion);
  const hit = samplePlayPose(gestures?.hit, now, reducedMotion);
  if (!action || !hit) return action ?? hit;
  return {
    ...action, head: action.head + hit.head, crouch: Math.max(action.crouch, hit.crouch),
    lean: action.lean + hit.lean, forwardLean: action.forwardLean + hit.forwardLean,
    torsoTwist: action.torsoTwist + hit.torsoTwist,
  };
}
