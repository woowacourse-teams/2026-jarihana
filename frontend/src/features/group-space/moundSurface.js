export function moundHeightAt({ x, z }, mound) {
  const dx = (x - mound.x) / mound.radiusX;
  const dz = (z - mound.z) / mound.radiusZ;
  return mound.height * Math.max(0, 1 - dx * dx - dz * dz) ** 2;
}

export function moundSurfaces(geometry) {
  return (geometry.facilityWalk ?? []).map(({ walkSurface }) => walkSurface)
    .filter(surface => surface?.shape === "mound");
}
