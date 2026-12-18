import { Data3DTexture, RGIntegerFormat, UnsignedIntType, Vector2, Vector3 } from "three";

// Each 1 m cell holds one 32-bit mask per light type. The bounding
// sphere encloses the entire cell, including geometry on either side of a seam.
const WIDTH = 64, HEIGHT = 16, CELL = 1;
const MAX_LIGHTS = 32;
const RADIUS = Math.sqrt(3) * CELL / 2 + 0.01;
const ORIGIN = new Vector3(-32, -2, -32);

function addLight(cells, light, position, direction, bit) {
  if (!light.intensity) return;
  const channel = light.isPointLight ? 0 : 1;
  const range = light.distance > 0 ? light.distance + RADIUS : Infinity;
  const reach = range * range;
  const minX = Math.max(0, Math.floor((position.x - ORIGIN.x - range) / CELL));
  const maxX = Math.min(WIDTH, Math.ceil((position.x - ORIGIN.x + range) / CELL));
  const cone = light.isSpotLight && light.angle <= Math.PI / 2 && direction.lengthSq() > 0;
  const cos = cone && Math.cos(light.angle), sin = cone && Math.sin(light.angle);
  for (let z = 0; z < WIDTH; z++) {
    const dz = ORIGIN.z + (z + 0.5) * CELL - position.z;
    if (dz * dz > reach) continue;
    for (let y = 0; y < HEIGHT; y++) {
      const dy = ORIGIN.y + (y + 0.5) * CELL - position.y;
      const yz = dy * dy + dz * dz;
      if (yz > reach) continue;
      for (let x = minX; x < maxX; x++) {
        const dx = ORIGIN.x + (x + 0.5) * CELL - position.x;
        const distanceSq = dx * dx + yz;
        if (distanceSq > reach) continue;
        if (cone) {
          const along = dx * direction.x + dy * direction.y + dz * direction.z;
          const radial = Math.sqrt(Math.max(0, distanceSq - along * along));
          if (along < -RADIUS || radial * cos - along * sin > RADIUS) continue;
        }
        cells[2 * (x + WIDTH * (y + HEIGHT * z)) + channel] |= bit;
      }
    }
  }
}

export function createRoomLightGrid() {
  const cells = new Uint32Array(WIDTH * HEIGHT * WIDTH * 2);
  const texture = new Data3DTexture(cells, WIDTH, HEIGHT, WIDTH);
  texture.format = RGIntegerFormat;
  texture.type = UnsignedIntType;
  texture.needsUpdate = true;
  const counts = new Vector2(-1, -1);
  let previous;
  return {
    uniforms: { roomLightGrid: { value: texture }, roomLightCounts: { value: counts } },
    refresh(lights) {
      const local = lights.filter(light => light.isPointLight || light.isSpotLight);
      const points = local.filter(light => light.isPointLight).length;
      const spots = local.length - points;
      // Shadow and cookie lights can be reordered by the renderer. Fall back to the original loop.
      if (points > MAX_LIGHTS || spots > MAX_LIGHTS || local.some(light => light.map || light.castShadow || light.layers.mask !== 1)) {
        counts.set(-1, -1);
        previous = undefined;
        return;
      }
      const key = JSON.stringify(local.map(light => [light.id, !!light.intensity, light.distance, light.angle,
        light.matrixWorld.elements.slice(12, 15), light.target?.position]));
      if (previous === key) return;
      const position = new Vector3(), direction = new Vector3();
      cells.fill(0);
      let point = 0, spot = 0;
      for (const light of local) {
        position.setFromMatrixPosition(light.matrixWorld);
        if (light.isSpotLight) direction.subVectors(light.target.position, position).normalize();
        addLight(cells, light, position, direction, 1 << (light.isPointLight ? point++ : spot++));
      }
      counts.set(points, spots);
      previous = key;
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); }
  };
}

// Keep Three's constant light indices, attenuation, shadow code and accumulation order.
// Outside the grid or with an unmatched light list, all lights remain eligible.
export const gridLookup = `
  #if ( NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS > 0 ) && NUM_POINT_LIGHTS <= ${MAX_LIGHTS} && NUM_SPOT_LIGHTS <= ${MAX_LIGHTS} && NUM_POINT_LIGHT_SHADOWS == 0 && NUM_SPOT_LIGHT_SHADOWS == 0 && NUM_SPOT_LIGHT_MAPS == 0
    #define ROOM_LIGHT_GRID
    vec3 cellPosition = cameraPosition - vViewPosition * mat3(viewMatrix);
    ivec3 cell = ivec3(floor((cellPosition - vec3(${ORIGIN.toArray().join(",")})) / ${CELL}.0));
    uvec2 roomMask = uvec2(0xffffffffu);
    if (all(equal(roomLightCounts, vec2(NUM_POINT_LIGHTS, NUM_SPOT_LIGHTS))) &&
        all(greaterThanEqual(cell, ivec3(0))) && all(lessThan(cell, textureSize(roomLightGrid, 0)))) {
      roomMask = texelFetch(roomLightGrid, cell, 0).rg;
    }
  #endif
`;
