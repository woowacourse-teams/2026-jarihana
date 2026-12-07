// Older blueprint responses contain only the reserved rectangle for this display.
export function legacyScreenFacility(bounds) {
  const x = (bounds.minX + bounds.maxX) / 2;
  const originZ = bounds.minZ + 0.025;
  const halfWidth = (bounds.maxX - bounds.minX) / 2 - 0.12;
  const width = 8.6;
  const freestanding = halfWidth >= width / 2;
  return {
    walkSurface: { shape: "roundFront", x, minZ: originZ + 0.02, arcStartZ: originZ + 0.47,
      halfWidth, radiusZ: bounds.maxZ - bounds.minZ - 0.56, height: 0.22 },
    obstacle: { x, z: originZ + (freestanding ? 0.45 : 0.19), width, depth: 0.14 },
    freestanding
  };
}
