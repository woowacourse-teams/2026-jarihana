// A high-resolution display or zoom can keep an object legible well past
// its usual distance. Require both limits and leave a small band on return.
function range(depth, pixels) {
  return { depth, pixels, returnDepth: depth * 0.95, returnPixels: pixels * 1.1 };
}

export const PROP_RANGE = range(24, 2.5);
export const FURNITURE_RANGE = range(48, 1.6);
// A whole furnishing can disappear well before its individual painted
// surfaces. Keep the building, displays on the crew bench and game targets.
export const FURNITURE_GROUP_RANGE = range(64, 24);
export const EVENT_RANGE = range(64, 1.5);
export const DETAIL_RANGE = range(64, 0.9);
export const AVATAR_RANGE = range(96, 1.75);
export const TREE_RANGE = range(154, 36);

export function beyondDrawDistance(part, limit, depth, pixels) {
  part.outOfRange = part.outOfRange
    ? depth > limit.returnDepth && pixels < limit.returnPixels
    : depth > limit.depth && pixels < limit.pixels;
  return part.outOfRange;
}

// Test a conservative band around each pixel center, including rasterizer
// rounding. On multisampled targets protect both halves of the pixel instead.
function betweenSamples(min, max, size, samples) {
  const scale = samples ? size : size / 2;
  const margin = samples ? 0.3 : 0.02;
  const first = Math.ceil((min + 1) * scale - 0.5 - margin);
  return first > (max + 1) * scale - 0.5 + margin;
}

export function fullDrawTarget(camera, target) {
  return camera?.isPerspectiveCamera && target?.width > 0 && target.height > 0 && target.samples <= 4 &&
    target.viewport?.x === 0 && target.viewport.y === 0 && target.viewport.z === target.width && target.viewport.w === target.height;
}

// Take the corner closest to the eye, including rotated rooms and benches.
// Callers supply the complete box of the part, batch or row they would omit.
function nearestDepth({ min, max }, { elements: e }) {
  return e[3] * (e[3] < 0 ? max.x : min.x) + e[7] * (e[7] < 0 ? max.y : min.y) +
    e[11] * (e[11] < 0 ? max.z : min.z) + e[15];
}

export function beyondBoxDistance(part, limit, projection, target, projected, scaledSize = 0) {
  const depth = nearestDepth(part.bounds, projection);
  // Only plain static parts may also use gaps between pixel samples up close.
  const samples = scaledSize > 0 && (limit === PROP_RANGE || limit === FURNITURE_RANGE);
  if (scaledSize >= depth * limit.returnPixels || (!samples && depth <= limit.returnDepth)) {
    part.outOfRange = false;
    return false;
  }
  const { min, max } = projected.copy(part.bounds).applyMatrix4(projection);
  if (min.z <= -1 || max.z >= 1) return false;
  const pixels = Math.max((max.x - min.x) * target.width / (part.columns ?? 1), (max.y - min.y) * target.height) / 2;
  if (beyondDrawDistance(part, limit, depth, pixels)) return true;
  return samples && pixels < 1 && (betweenSamples(min.x, max.x, target.width, target.samples) ||
    betweenSamples(min.y, max.y, target.height, target.samples));
}
