// The straight back and elliptical front use local coordinates, measured toward the audience.
export function screenPlinthProfile(bounds) {
  const halfSpan = (bounds.maxX - bounds.minX) / 2 - 0.12;
  const screenWidth = 8.6;
  const freestanding = halfSpan >= screenWidth / 2;
  return {
    centerX: (bounds.minX + bounds.maxX) / 2, originZ: bounds.minZ + 0.025,
    halfSpan, radiusZ: bounds.maxZ - bounds.minZ - 0.56, back: 0.02, arcStart: 0.47, height: 0.22,
    screenWidth, frameDepth: 0.14, frameZ: freestanding ? 0.45 : 0.19, freestanding
  };
}

export function onScreenPlinth({ x, z }, deck) {
  const dx = (x - deck.centerX) / deck.halfSpan;
  const localZ = z - deck.originZ;
  if (localZ < deck.back) return false;
  const dz = Math.max(0, localZ - deck.arcStart) / deck.radiusZ;
  return dx * dx + dz * dz <= 1;
}
