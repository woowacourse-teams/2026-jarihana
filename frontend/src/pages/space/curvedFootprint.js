// Curved rows are bands around a parabola. Rectangular furniture continues to use its box.
import { boundsForBox, contains, overlaps } from "./roomLayout";
import { curveCenterAt as centerAt, curveProfile } from "../../features/group-space/curveProfile";

export function furnitureFootprint(item, size) {
  const bounds = boundsForBox({ ...item, ...size });
  if (!size.curveRise) return bounds;
  const alongZ = item.rotation % 2 === 1;
  const rise = size.curveRise * (item.scaleZ || 1) * (item.rotation >= 2 ? -1 : 1);
  const length = alongZ ? size.depth : size.width;
  const breadth = alongZ ? size.width : size.depth;
  const reverseX = item.rotation === 1 || item.rotation === 2;
  const offset = (size.curveCenterX ?? 0) * (item.scaleX ?? 1) * (reverseX ? -1 : 1);
  const profile = curveProfile(length, breadth, rise, offset);
  return { ...bounds, ...profile, alongZ, mid: (alongZ ? item.z : item.x) + offset,
    base: (alongZ ? item.x : item.z) + profile.base };
}

const along = (shape, alongZ) => alongZ ? [shape.minZ, shape.maxZ] : [shape.minX, shape.maxX];

function band(shape, alongZ) {
  if (shape.coefficient) return shape;
  const [low, high] = along(shape, !alongZ);
  return { mid: 0, base: (low + high) / 2, coefficient: 0, halfStrip: (high - low) / 2 };
}

// Difference between two quadratic centerlines over their shared span reaches its
// extrema at an end or at the single stationary point inside that interval.
function bandDifference(a, b, low, high) {
  const differenceAt = u => centerAt(a, u) - centerAt(b, u);
  const values = [differenceAt(low), differenceAt(high)];
  if (a.coefficient !== b.coefficient) {
    const vertex = (a.coefficient * a.mid - b.coefficient * b.mid) / (a.coefficient - b.coefficient);
    if (vertex > low && vertex < high) values.push(differenceAt(vertex));
  }
  return [Math.min(...values), Math.max(...values)];
}

function crossesAxes(a, b) {
  return a.coefficient && b.coefficient && a.alongZ !== b.alongZ;
}

// Quarter-turned rows have different longitudinal axes. Bound each short section
// of one row by its true extrema, in the same 32 spans used to draw the deck.
export function curvedSections(shape) {
  const [start, end] = along(shape, shape.alongZ);
  return Array.from({ length: 32 }, (_, index) => {
    const low = start + (end - start) * index / 32;
    const high = start + (end - start) * (index + 1) / 32;
    const values = [centerAt(shape, low), centerAt(shape, high)];
    if (low < shape.mid && shape.mid < high) values.push(shape.base);
    const min = Math.min(...values) - shape.halfStrip;
    const max = Math.max(...values) + shape.halfStrip;
    return shape.alongZ ? { minX: min, maxX: max, minZ: low, maxZ: high } : { minX: low, maxX: high, minZ: min, maxZ: max };
  });
}

export function footprintsOverlap(a, b, padding = 0) {
  if (!overlaps(a, b, padding - 1e-9)) return false;
  if (!a.coefficient && !b.coefficient) return true;
  if (crossesAxes(a, b)) return curvedSections(b).some(part => footprintsOverlap(a, part, padding));
  const axis = a.alongZ ?? b.alongZ;
  const [a0, a1] = along(a, axis), [b0, b1] = along(b, axis);
  const first = band(a, axis), second = band(b, axis);
  const [min, max] = bandDifference(first, second, Math.max(a0, b0 - padding), Math.min(a1, b1 + padding));
  const reach = first.halfStrip + second.halfStrip + padding;
  return min < reach - 1e-9 && max > -reach + 1e-9;
}

export function footprintContains(surface, item) {
  if (!contains(surface, item)) return false;
  if (!surface.coefficient) return true;
  if (crossesAxes(surface, item)) return curvedSections(item).every(part => footprintContains(surface, part));
  const guest = band(item, surface.alongZ);
  const [low, high] = along(item, surface.alongZ);
  const [min, max] = bandDifference(guest, surface, low, high);
  const tolerance = surface.halfStrip - guest.halfStrip + 1e-9;
  return min >= -tolerance && max <= tolerance;
}
