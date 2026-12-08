import * as THREE from 'three';
import { fittedHair } from './avatar-accessories.js';
import { supportsHemCurl } from './avatar-part-definitions.js';
import { sculptLayeredHair } from './studio-layered-hair.js';

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const tau = Math.PI * 2;
const looseStyles = new Set([
  'bald',
  'twoStrands',
  'threeStrands',
  'sparseRadialStrands',
  'loopCurls',
  'wisps',
  'outlinedBun',
]);

export function hasFringeDesign(design) {
  return Boolean(design && (design.arc > 0 || design.sideBlend > 0 || design.tipRoundness > 0 || design.length > 0));
}

function hasBobDesign(style, design) {
  return (design?.hemCurl > 0 || design?.bobLength > 0 || design?.lowerVolume > 0 || design?.jawWrap > 0) && supportsHemCurl(style);
}

export function hasHairDesign(style, design) {
  return hasFringeDesign(design) || hasBobDesign(style, design);
}

function fillGaps(values) {
  const known = values.flatMap((height, index) => (Number.isFinite(height) ? [index] : []));
  if (!known.length) return values.fill(0.14);
  let next = 0;
  for (let i = 0; i < values.length; i++) {
    while (next + 1 < known.length && known[next] < i) next++;
    if (Number.isFinite(values[i])) continue;
    const right = known[next],
      left = known[Math.max(0, next - 1)];
    values[i] =
      left === right
        ? values[right]
        : lerp(values[left], values[right], clamp((i - left) / (right - left), 0, 1));
  }
  return values;
}

function smoothed(values, radius) {
  return values.map((value, i) => {
    let total = 0,
      weight = 0;
    for (let k = -radius; k <= radius; k++) {
      const w = Math.exp(-2 * (k / radius) ** 2);
      total += w * values[clamp(i + k, 0, values.length - 1)];
      weight += w;
    }
    return total / weight;
  });
}

// Sample the cut's own outline. Longitude metadata identifies both surfaces of
// a folded shell, whose inner vertices should move together with the outer lip.
function fringeOutline(source) {
  const grid = source.userData.fringeGrid;
  const position = source.attributes.position;
  const steps = grid ? grid.columns / 2 : 96;
  const angleAt = grid
    ? (i) =>
        THREE.MathUtils.euclideanModulo(
          ((i % (grid.columns + 1)) / grid.columns) * tau + Math.PI / 2,
          tau,
        ) - Math.PI
    : (i) => Math.atan2(position.getX(i) / 0.353, position.getZ(i) / 0.308);
  const heights = Array(steps + 1).fill(Infinity);
  for (let i = 0; i < position.count; i++) {
    if (grid && Math.floor(i / (grid.columns + 1)) !== grid.edgeRow) continue;
    const a = angleAt(i),
      y = position.getY(i);
    if (Math.abs(a) > Math.PI / 2 + 0.0001 || (!grid && (y < -0.28 || position.getZ(i) < 0.04))) continue;
    const bin = clamp(Math.round((a / Math.PI + 0.5) * steps), 0, steps);
    heights[bin] = Math.min(heights[bin], y);
  }
  fillGaps(heights);
  const rounded = smoothed(heights, Math.max(2, Math.round(steps * 0.065)));
  const temple = smoothed(rounded, Math.max(3, Math.round(steps * 0.13)));
  const center = Math.round(steps / 2),
    reach = Math.round(steps * 0.14);
  const middle = rounded.slice(center - reach, center + reach + 1);
  const highest = Math.max(...middle);
  // Carry the original part a little to its own side, including asymmetric leaf cuts.
  const part =
    highest - Math.min(...middle) > 0.045
      ? ((center - reach + middle.indexOf(highest)) / steps - 0.5) * Math.PI
      : 0;
  const crownHeight = clamp(highest + 0.046, 0.1, 0.255);
  const ends = [temple[Math.round(steps * 0.06)], temple[Math.round(steps * 0.94)]].map((y) =>
    clamp(y, -0.035, 0.07),
  );
  return { angleAt, heights, rounded, temple, steps, part, crownHeight, ends };
}

export function shapeFringe(source, design, cut = source) {
  const shape = source.clone();
  if (!hasFringeDesign(design)) return shape;
  const { arc = 0, sideBlend = 0, tipRoundness = 0, length = 0 } = design;
  const archWeight = 1 - (1 - arc) ** 1.7;
  const roundWeight = 1 - (1 - tipRoundness) ** 2;
  // The original cut defines the forehead even when its lower hem is rolled.
  const { angleAt, heights, rounded, temple, steps, part, crownHeight, ends } = fringeOutline(cut);
  const position = shape.attributes.position;
  const grid = Boolean(source.userData.fringeGrid);
  // Keep the unmodified normals on the rear, crown, ties, and original UV seam.
  const originalNormal = source.attributes.normal;
  const fixed = new Set();
  for (const { key, from, end } of source.userData.sections ?? []) {
    if (key === 'hairTie' || key === 'hairBand') {
      for (let i = from; i < end; i++) fixed.add(source.index.getX(i));
    }
  }
  const moved = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const a = angleAt(i),
      x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    if (Math.abs(a) >= 1.55 || z <= 0 || y >= 0.305 || y < -0.22 || fixed.has(i)) continue;
    const edgeIndex = clamp((a / Math.PI + 0.5) * steps, 0, steps);
    const lo = Math.floor(edgeIndex),
      hi = Math.min(steps, lo + 1);
    const sample = (values) => lerp(values[lo], values[hi], edgeIndex - lo);
    const edge = sample(heights),
      soft = sample(rounded);
    const side = Math.abs(Math.sin(a));
    const join = smoothstep(side, 0.38, 0.94) * sideBlend;
    const tip = clamp(soft - edge, grid ? -0.15 : -0.015, grid ? 0.15 : 0.015) * roundWeight;
    const extent = a < part ? 1.45 + part : 1.45 - part;
    const progress = clamp(Math.abs(a - part) / extent, 0, 1);
    const arcHeight = lerp(crownHeight, ends[a < part ? 0 : 1], 1 - Math.cos((progress * Math.PI) / 2));
    const bend = archWeight * (grid ? arcHeight - soft : 0.045 - 0.09 * side ** 1.85);
    const blend = join * (clamp(sample(temple) - soft, -0.035, 0.035) - 0.019 * side);
    // Fade into the untouched side length at the ear, and into the crown above.
    const lateral = 1 - smoothstep(Math.abs(a), 0.88 + 0.2 * sideBlend, 1.54);
    const height = smoothstep(0.305 - y, 0, grid ? Math.max(0.055, 0.305 - edge) : 0.215);
    const lower = smoothstep(y, -0.22, -0.07);
    // Bound a deep curtain's rise so its upper strands cannot fold onto the
    // untouched long locks when the edge of the part turns sharply down.
    const maxShift = grid ? lerp(0.13, 0.23, smoothstep(edge, -0.07, 0.03)) : 0.065;
    const extension = .09 * length * (1 - smoothstep(Math.abs(a), .55, 1.08));
    const change = (maxShift * Math.tanh((tip + bend + blend) / maxShift) * lateral - extension) * height * lower;
    if (Math.abs(change) < 0.000001) continue;
    const newY = y + change;
    const latitude = (h) => Math.max(0.08, 1 - Math.abs((h - 0.008) / 0.35) ** (2 / 0.92)) ** 0.45;
    const dilation = clamp(latitude(newY) / latitude(y), 0.83, 1.2);
    position.setXYZ(i, x * dilation, newY, z * dilation);
    moved[i] = 1;
  }
  shape.computeVertexNormals();
  const normal = shape.attributes.normal;
  for (let i = 0; i < position.count; i++)
    if (!moved[i]) normal.setXYZ(i, originalNormal.getX(i), originalNormal.getY(i), originalNormal.getZ(i));
  return shape;
}

// A bare scalp or a few separate hairs have no edge to deform. Grow a tapered
// section from the forehead into the temples while keeping the existing locks.
function newForelock({ arc: curve = 0, sideBlend = 0, tipRoundness = 0, length = 0 }) {
  const cols = 64,
    rows = 20,
    geometry = new THREE.PlaneGeometry(1, 1, cols, rows * 2);
  const { uv, position } = geometry.attributes;
  const amount = Math.max(curve, sideBlend, tipRoundness, length);
  for (let i = 0; i < position.count; i++) {
    const a = (uv.getX(i) - 0.5) * (2.12 + 0.72 * sideBlend),
      s = Math.sin(a),
      f = Math.cos(a);
    const v = (1 - uv.getY(i)) * 2,
      t = v <= 1 ? v : 2 - v;
    const taper = 1 - smoothstep(Math.abs(uv.getX(i) - 0.5), 0.42, 0.5);
    const root = 0.12 + 0.32 * s ** 2;
    const arc = 0.22 + 0.62 * s ** 2;
    const tips = 0.06 * Math.cos(20 * a) ** 2 * (1 - tipRoundness);
    const extension = .30 * length * (1 - smoothstep(Math.abs(a), .55, 1.08));
    const theta = root + 0.018 + t * taper * (amount * (1.05 + curve * (arc - 0.39) + tips) + extension);
    const shell = (0.94 + 0.12 * Math.sin(Math.PI * t * 0.72)) * taper + (1 - taper) * 0.94;
    const thickness = v > 1 ? 0.014 * Math.sin(t * Math.PI) : 0;
    position.setXYZ(
      i,
      s * 0.365 * Math.sin(theta) * (shell - thickness),
      0.01 + 0.334 * Math.cos(theta) * (shell - thickness),
      f * 0.325 * Math.sin(theta) * (shell - thickness),
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createFringeParts(style, source, sections, design, hat) {
  if (!hasHairDesign(style, design)) return [];
  const supplemental = looseStyles.has(style);
  const bob = hasBobDesign(style,design) ? sculptLayeredHair(style,design.hemCurl,design) : null;
  const original = supplemental ? newForelock(design)
    : hasFringeDesign(design) ? shapeFringe(bob ?? source, design, source) : bob;
  if (bob && original !== bob) bob.dispose();
  const surface = hat ? fittedHair(original) : original;
  if (surface !== original) original.dispose();
  if (supplemental) return [{ key: 'hairFront', geometry: surface }];
  const parts = sections.map(({ key, normal }) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(surface.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(normal.index.clone());
    return { key, geometry };
  });
  surface.dispose();
  return parts;
}

export function keepsOriginalHair(style) {
  return looseStyles.has(style);
}
