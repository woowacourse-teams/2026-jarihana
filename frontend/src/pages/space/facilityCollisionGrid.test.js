import { createFacilityCollisionGrid } from "./facilityCollisionGrid";
import { boundsForBox, overlaps } from "./roomLayout";

test("checks an adjacent negative cell and preserves exact overlap", () => {
  const tree = { minX: -4.6, maxX: -4.1, minZ: -1, maxZ: 1, level: 1 };
  const blocksFacility = createFacilityCollisionGrid([tree]);
  const collides = (x, level) => {
    const bounds = boundsForBox({ x, z: 0, width: 0.6, depth: 0.6 });
    return blocksFacility(bounds, area => area.level === level && overlaps(bounds, area));
  };

  expect(collides(-3.9, 1)).toBe(true);
  expect(collides(-3.9, 0)).toBe(false);
  expect(collides(-3.7, 1)).toBe(false);
});
