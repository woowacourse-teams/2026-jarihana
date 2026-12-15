const CELL_SIZE = 4;
const MAX_CELLS_PER_AXIS = 16;

function cell(value) {
  return Math.floor(value / CELL_SIZE);
}

function canIndex({ minX, maxX, minZ, maxZ }) {
  return [minX, maxX, minZ, maxZ].every(value => Math.abs(value) < Number.MAX_SAFE_INTEGER)
    && minX <= maxX && minZ <= maxZ
    && cell(maxX) - cell(minX) < MAX_CELLS_PER_AXIS
    && cell(maxZ) - cell(minZ) < MAX_CELLS_PER_AXIS;
}

export function createFacilityCollisionGrid(facilities) {
  const buckets = new Map();
  const unindexed = [];

  for (const area of facilities) {
    if (!canIndex(area)) {
      unindexed.push(area);
      continue;
    }
    for (let x = cell(area.minX); x <= cell(area.maxX); x++) {
      for (let z = cell(area.minZ); z <= cell(area.maxZ); z++) {
        const key = `${x},${z}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(area);
      }
    }
  }

  return (bounds, blocks) => {
    if (!canIndex(bounds)) return facilities.some(blocks);
    for (let x = cell(bounds.minX); x <= cell(bounds.maxX); x++) {
      for (let z = cell(bounds.minZ); z <= cell(bounds.maxZ); z++) {
        if (buckets.get(`${x},${z}`)?.some(blocks)) return true;
      }
    }
    return unindexed.some(blocks);
  };
}
