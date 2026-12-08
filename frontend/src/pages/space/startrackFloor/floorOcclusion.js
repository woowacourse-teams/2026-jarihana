import * as THREE from "three";

export function createFloorOcclusion(bounds, wallFootprints, seatFootprints) {
  const pixelsPerMetre = 18;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((bounds.maxX - bounds.minX) * pixelsPerMetre);
  canvas.height = Math.ceil((bounds.maxZ - bounds.minZ) * pixelsPerMetre);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const pixelX = x => (x - bounds.minX) / (bounds.maxX - bounds.minX) * canvas.width;
  const pixelZ = z => (z - bounds.minZ) / (bounds.maxZ - bounds.minZ) * canvas.height;

  // The wall hides the core of each mark. Only its feathered edge spills onto the visible floor.
  context.fillStyle = "rgba(0, 0, 0, 0.20)";
  context.shadowColor = "rgba(0, 0, 0, 0.44)";
  context.shadowBlur = 0.55 * pixelsPerMetre;
  for (const { minX, maxX, minZ, maxZ } of wallFootprints) {
    context.fillRect(pixelX(minX), pixelZ(minZ), pixelX(maxX) - pixelX(minX), pixelZ(maxZ) - pixelZ(minZ));
  }

  context.fillStyle = "rgba(0, 0, 0, 0.17)";
  context.shadowColor = "rgba(0, 0, 0, 0.25)";
  context.shadowBlur = 1.0 * pixelsPerMetre;
  for (const { min, max } of seatFootprints) {
    const left = pixelX(min.x), right = pixelX(max.x);
    const near = pixelZ(min.z), far = pixelZ(max.z);
    context.beginPath();
    context.ellipse((left + right) / 2, (near + far) / 2, (right - left) / 2, (far - near) / 2, 0, 0, 2 * Math.PI);
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = "startrack-floor-contact-occlusion";
  texture.userData.startrackFloorOcclusion = true;
  texture.flipY = false;
  texture.channel = 1;
  return texture;
}
