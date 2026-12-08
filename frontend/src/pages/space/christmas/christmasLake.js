import * as THREE from "three";

export function createChristmasLake({ x, z, radiusX, radiusZ }) {
  const lake = new THREE.Group();
  lake.position.set(x, 0, z);
  const slices = 112;
  const rings = 16;
  const positions = [0, 0, 0];
  const indices = [];
  const deepIce = new THREE.Color("#426d8f");
  const paleIce = new THREE.Color("#92c5d4");
  const snow = new THREE.Color("#dcebf1");
  const colors = deepIce.toArray();
  const tint = new THREE.Color();
  for (let ring = 1; ring <= rings; ring += 1) {
    const fraction = ring / rings;
    for (let slice = 0; slice < slices; slice += 1) {
      const angle = slice * Math.PI * 2 / slices;
      const shore = 1 + .043 * Math.cos(angle * 3 + .3) + .033 * Math.sin(angle * 5 - .7);
      const u = Math.cos(angle) * fraction * shore;
      const v = Math.sin(angle) * fraction * shore;
      positions.push(u * radiusX, 0, v * radiusZ);
      const frost = .5 + .2 * Math.sin(u * 10 + v * 6) + .16 * Math.sin(v * 16 + u * 5);
      tint.copy(deepIce).lerp(paleIce, frost).lerp(snow, THREE.MathUtils.smoothstep(fraction, .80, 1));
      colors.push(tint.r, tint.g, tint.b);
      const current = 1 + (ring - 1) * slices + slice;
      const next = current - slice + (slice + 1) % slices;
      if (ring === 1) indices.push(0, next, current);
      else indices.push(current - slices, next - slices, current, current, next - slices, next);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: "#7eafc3", emissiveIntensity: .22, roughness: .62,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  surface.receiveShadow = true;
  lake.add(surface);

  const seams = [
    [[-.77,-.21],[-.56,-.16],[-.38,-.29],[-.12,-.15],[.11,-.24],[.36,-.12],[.5,-.25],[.76,-.2]],
    [[-.38,-.29],[-.29,-.42],[-.35,-.64]], [[-.12,-.15],[-.2,.08],[-.09,.25],[-.26,.54]],
    [[.11,-.24],[.21,-.47],[.13,-.69]], [[.36,-.12],[.26,.15],[.41,.36],[.38,.68]],
    [[-.66,.4],[-.51,.32],[-.27,.45],[-.09,.25],[.15,.39],[.41,.36],[.62,.47]]
  ];
  const seamVertices = [];
  for (const seam of seams) {
    const points = seam.map(([u, v]) => [u * radiusX, v * radiusZ]);
    for (let index = 1; index < points.length; index += 1) {
      const [ax, az] = points[index - 1];
      const [bx, bz] = points[index];
      const width = .035 + .022 * Math.sin(index * 2.1);
      const offset = width / Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) * offset, nz = (bx - ax) * offset;
      seamVertices.push(ax + nx,.006,az + nz, ax - nx,.006,az - nz, bx + nx,.006,bz + nz,
        bx + nx,.006,bz + nz, ax - nx,.006,az - nz, bx - nx,.006,bz - nz);
    }
  }
  const cracks = new THREE.BufferGeometry();
  cracks.setAttribute("position", new THREE.Float32BufferAttribute(seamVertices, 3));
  lake.add(new THREE.Mesh(cracks, new THREE.MeshBasicMaterial({
    color: "#c6e5f0", transparent: true, opacity: .52, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  })));
  return lake;
}
