import { BoxGeometry, BufferAttribute } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const grids = new Map();

function faceGrid(segments) {
  if (!grids.has(segments)) {
    // RoundedBoxGeometry expands a subdivided box to calculate per-face texture coordinates.
    // Restore that exact grid without welding normals or UVs across adjacent faces.
    const side = 2 * segments + 1;
    const box = new BoxGeometry(1, 1, 1, side, side, side);
    const corners = new Uint32Array(box.attributes.position.count);
    box.index.array.forEach((vertex, corner) => { corners[vertex] = corner; });
    grids.set(segments, { index: box.index, corners });
  }
  return grids.get(segments);
}

export function createRoomBox(...args) {
  const geometry = new RoundedBoxGeometry(...args);
  if (geometry.index) return geometry;
  const { index, corners } = faceGrid(geometry.parameters.segments);
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const packed = new BufferAttribute(new Float32Array(corners.length * attribute.itemSize), attribute.itemSize);
    corners.forEach((corner, vertex) => packed.copyAt(vertex, attribute, corner));
    geometry.setAttribute(name, packed);
  }
  geometry.setIndex(index.clone());
  return geometry;
}
