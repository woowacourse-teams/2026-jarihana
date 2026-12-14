const CELL_SIZE = 4;
const DEFAULT_REACH = 4.2;
const MAX_REACH = 12;
const FLOOR_TOLERANCE = 1.2;

export function highlightRadius(settings, key) {
  const radius = settings?.[key];
  if (radius === true) return DEFAULT_REACH;
  return Number.isFinite(radius) && radius > 0 && radius <= MAX_REACH ? radius : 0;
}

export function indexProximityHighlights(candidates) {
  const cells = new Map();
  for (const candidate of candidates) {
    const { x, z, radius } = candidate;
    if (!radius || !candidate.object) continue;
    for (let cx = cell(x - radius); cx <= cell(x + radius); cx += 1) {
      for (let cz = cell(z - radius); cz <= cell(z + radius); cz += 1) {
        const key = `${cx}:${cz}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(candidate);
      }
    }
  }
  return position => cells.size ? cells.get(`${cell(position.x)}:${cell(position.z)}`) : undefined;
}

function cell(value) {
  return Math.floor(value / CELL_SIZE);
}

export function isOutlineSurface(material) {
  return material?.visible && (!material.transparent || material.depthWrite || material.alphaTest);
}

function isVisible(object) {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

function isOutlineHit({ object, face }) {
  const material = Array.isArray(object.material) ? object.material[face?.materialIndex] : object.material;
  return object.isMesh && isOutlineSurface(material) && isVisible(object);
}

export function selectProximityHighlight(position, aim, ...candidateLists) {
  if (!aim) return undefined;
  let aimed, aimedDistance = Infinity;
  for (const candidates of candidateLists) {
    if (!candidates) continue;
    for (const candidate of candidates) {
      const { x, y, z, radius, object, available } = candidate;
      const distance = (x - position.x) ** 2 + (z - position.z) ** 2;
      if (distance > radius ** 2 || Math.abs(y - position.y) > FLOOR_TOLERANCE ||
          available?.() === false || !isVisible(object)) continue;
      // Batched snowmen keep independent model hierarchies for the outline and hit test.
      object.updateWorldMatrix(true, true);
      const hit = aim.raycaster.intersectObject(object).find(isOutlineHit);
      if (hit && hit.distance < aimedDistance) {
        aimed = candidate;
        aimedDistance = hit.distance;
      }
    }
  }
  if (!aimed || aim.isBlocked(aim.raycaster.ray, aimedDistance ** 2)) return undefined;
  return aimed;
}
