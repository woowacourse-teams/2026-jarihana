// A cropped parabolic strip is centered in its bounding box, even when its vertex
// is outside the piece. Distances and the returned centerline use the same units.
export function curveProfile(width, depth, rise, mid = 0) {
  const half = width / 2;
  const coefficient = rise / (half * half);
  const near = coefficient * Math.max(0, Math.abs(mid) - half) ** 2;
  const far = coefficient * (Math.abs(mid) + half) ** 2;
  const spanZ = Math.abs(far - near);
  return { mid, coefficient, base: -(near + far) / 2, spanZ, halfStrip: (depth - spanZ) / 2 };
}

export const curveCenterAt = (profile, x) => profile.base + profile.coefficient * (x - profile.mid) ** 2;
