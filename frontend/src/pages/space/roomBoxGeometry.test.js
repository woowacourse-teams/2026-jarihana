import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createRoomBox } from "./roomBoxGeometry";

test.each([1, 2, 3])("shares only identical corners within each rounded face at %i segments", (segments) => {
  const args = [0.65, 0.08, 0.15, segments, 0.05];
  const original = new RoundedBoxGeometry(...args);
  const packed = createRoomBox(...args);
  expect(packed.parameters).toEqual(original.parameters);
  expect(packed.groups).toEqual(original.groups);
  expect(packed.attributes.position.count).toBeLessThan(original.attributes.position.count / 2);
  const expanded = packed.toNonIndexed();
  for (const name of ["position", "normal", "uv"]) {
    expect(expanded.attributes[name].array).toEqual(original.attributes[name].array);
  }
});
