import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { sculptLayeredHair, sculptedHairIds, hairShapeName } from './studio-layered-hair.js';
import { sideHairLoop } from './studio-loop-hair.js';
import { activeHairColors } from './hair-colors.js';

// Shapes for the editable avatar. The arena's original crew/coach keep their own sculpt.
function combine(parts) {
  const geometry = mergeGeometries(parts);
  let offset = 0;
  geometry.userData.sections = [];
  for (const part of parts) {
    const end = offset + part.index.count;
    if (part.userData.section) geometry.userData.sections.push({from:offset, end, key:part.userData.section});
    offset = end;
  }
  parts.forEach(part => part.dispose());
  return geometry;
}

function section(name, geometry) {
  geometry.userData.section = name;
  return geometry;
}

// Reuse vertices and their normals across regional meshes. Only their index lists differ.
const fringePanelEdges = [-.43,-.20,.08,.31,.55,Infinity];
export function segmentHair(style, source, fitted) {
  const keys = activeHairColors(style), indices = new Map();
  const pos = source.attributes.position, index = source.index;
  const ranges = source.userData.sections ?? [];
  const uv = source.attributes.uv;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    let key = keys.length === 1 ? keys[0] : ranges.find(range => i >= range.from && i < range.end)?.key;
    if (style === 'panelCrop' || style === 'panelFringe') {
      // Longitude boundaries follow mesh edges, making the color panels continuous around the head.
      const uMin = Math.min(uv.getX(a),uv.getX(b),uv.getX(c));
      const uMax = Math.max(uv.getX(a),uv.getX(b),uv.getX(c));
      const longitude = (uMin+uMax)*Math.PI;
      const lateral = -Math.cos(longitude);
      const z = (pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
      if (style === 'panelFringe') {
        const panel = fringePanelEdges.findIndex(edge => lateral < edge);
        key = keys[panel];
      } else if (z > .035 && z < .12) key = 'hairBand';
      else if (lateral < -.22) key = 'hairLeftPanel';
      else if (lateral < .16) key = 'hairMidLeft';
      else if (lateral < .50) key = 'hairMidRight';
      else key = 'hairRightPanel';
    }
    if (!key) {
      const x = Math.abs((pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3);
      const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      if (y > 0.245 && Math.hypot(x,z) < 0.195) key = 'hairCrown';
      else if (z >= 0 && z > 0.70 * x) key = 'hairFront';
      else if (z < 0 && -z > 0.60 * x) key = 'hairBack';
      else key = 'hairSide';
    }
    if (!indices.has(key)) indices.set(key, []);
    indices.get(key).push(a,b,c);
  }
  function surface(original, triangles) {
    const surface = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(original.attributes)) surface.setAttribute(name,attr);
    surface.setIndex(triangles);
    return surface;
  }
  return [...indices].map(([key, triangles]) => ({
    key, normal:surface(source,triangles), fitted:fitted && surface(fitted,triangles),
  }));
}

function volume(position, scale, rotation = 0) {
  const geometry = new THREE.SphereGeometry(1, 28, 20);
  geometry.scale(...scale); geometry.rotateZ(rotation); geometry.translate(...position);
  return geometry;
}

function strand(points, radius, depth = 0.72) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  const geometry = new THREE.TubeGeometry(curve, 40, radius, 16, false);
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  const offset = new THREE.Vector3();
  for (let index = 0; index < p.count; index++) {
    const t = uv.getX(index), center = curve.getPointAt(t);
    offset.fromBufferAttribute(p, index).sub(center);
    offset.multiplyScalar(Math.sin(Math.PI * t) ** 0.38);
    offset.z *= depth;
    p.setXYZ(index, center.x + offset.x, center.y + offset.y, center.z + offset.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function cap(frontDrop = 0) {
  const geometry = new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let index = 0; index < p.count; index++) {
    const phi = uv.getX(index) * Math.PI * 2, t = 1 - uv.getY(index);
    const front = Math.max(0, Math.sin(phi)), back = Math.max(0, -Math.sin(phi));
    // Follow the temples instead of cutting a low hemisphere through the cheeks.
    const theta = t * (1.82 + 0.70 * back - 0.78 * front ** 1.6 + frontDrop * front ** 2);
    p.setXYZ(index, -0.375 * Math.cos(phi) * Math.sin(theta),
      0.075 + 0.34 * Math.cos(theta), -0.03 + 0.34 * Math.sin(phi) * Math.sin(theta));
  }
  geometry.computeVertexNormals();
  return geometry;
}

function partedFringe() {
  return [
    strand([[-0.24, 0.18, 0.22], [-0.30, 0.30, 0.22], [-0.21, 0.40, 0.17], [-0.10, 0.40, 0.12]], 0.09),
    strand([[-0.15, 0.39, 0.17], [-0.06, 0.39, 0.28], [0.12, 0.29, 0.30], [0.29, 0.20, 0.17]], 0.115),
    strand([[-0.13, 0.40, 0.08], [0.01, 0.46, 0.15], [0.20, 0.37, 0.21], [0.33, 0.19, 0.10]], 0.09),
    strand([[-0.14, 0.37, -0.07], [0.04, 0.45, 0.02], [0.27, 0.34, 0.08], [0.35, 0.10, 0.01]], 0.075),
  ];
}

function centerFringe(length, frameFace = false) {
  return [-1, 1].map(sign => strand([
    [sign * 0.015, 0.405, 0.14], [sign * 0.15, frameFace ? 0.31 : 0.36, 0.29],
    [sign * 0.30, frameFace ? 0.17 : 0.22, 0.27], [sign * 0.36, -0.03, 0.19],
    [sign * 0.35, -length, 0.12],
  ], frameFace ? 0.10 : 0.085));
}

function longCurtain(length, wavy) {
  const geometry = new THREE.SphereGeometry(1, 40, 32);
  const p = geometry.attributes.position;
  for (let index = 0; index < p.count; index++) {
    const x = p.getX(index), y = p.getY(index), z = p.getZ(index);
    const wave = wavy ? 0.028 * Math.sin(y * 8 + 0.5) : 0;
    const groove = 0.008 * Math.cos(x * 24 + (wavy ? Math.sin(y * 7) * 1.4 : 0));
    p.setXYZ(index, Math.sign(x) * Math.abs(x) ** 0.83 * (0.44 + wave),
      0.12 - length / 2 + Math.sign(y) * Math.abs(y) ** 0.80 * (length / 2 + 0.20),
      -0.19 + z * (0.19 + groove));
  }
  geometry.computeVertexNormals();
  const parts = [section('hairBack', geometry)];
  for (const sign of [-1, 1]) {
    if (wavy) {
      // Continuous locks keep the wave readable without a stack of separate balls.
      parts.push(strand([[sign * 0.27, 0.30, -0.07], [sign * 0.38, 0.07, -0.04],
        [sign * 0.39, -0.19, -0.02], [sign * 0.44, -0.43, -0.04], [sign * 0.34, -0.76, -0.07]], 0.145));
      parts.push(strand([[sign * 0.28, 0.26, 0.23], [sign * 0.36, 0.01, 0.20],
        [sign * 0.34, -0.24, 0.20], [sign * 0.42, -0.45, 0.15], [sign * 0.34, -0.70, 0.08]], 0.095));
    } else {
      parts.push(strand([[sign * 0.31, 0.26, 0.13], [sign * 0.38, 0, 0.13],
        [sign * 0.38, -0.30, 0.10], [sign * 0.34, -length + 0.12, 0.10]], 0.085));
    }
  }
  for (const lock of parts.slice(1)) section('hairSide', lock);
  return parts;
}

function shoulderCurtain(style = 'curtain') {
  const blunt = style === 'bluntLong', framed = style === 'framedPart', swept = style === 'sweptBob';
  const leaf = style === 'leafCut', bluntBob = style === 'bluntTuckedBob';
  const tucked = leaf || bluntBob || style === 'earTuckedBob';
  const columns = 96, rows = 52;
  const shell = new THREE.SphereGeometry(1, columns, rows, 0, Math.PI * 2, 0, Math.PI / 2);
  const { position, uv } = shell.attributes;
  for (let index = 0; index < position.count; index++) {
    const angle = uv.getX(index) * Math.PI * 2;
    const row = (1 - uv.getY(index)) / 0.96;
    const t = Math.min(row, 1);
    const turnIn = Math.max(0, row - 1) / (1 / 0.96 - 1);
    const side = Math.cos(angle), direction = Math.sin(angle);
    const front = Math.max(0, direction), back = Math.max(0, -direction);
    const fall = THREE.MathUtils.smoothstep(t, 0.59, 1);
    const parting = blunt ? 0 : 0.31 * side * front * Math.sin(t * Math.PI / 2);
    let theta = t * (1.93 + 0.12 * back - (blunt ? 0.63 : 0.70) * front) + parting;
    let hem = blunt ? 0.62 * (1 - THREE.MathUtils.smoothstep(front, 0.27, 0.85)) : 0.33 * (1 - front) ** 1.35;
    if (framed || swept) {
      const fringe = framed
        ? 1.55 - 0.48 * Math.exp(-(((side-0.055)/0.33)**2))
        : 1.44 + 0.31 * side - 0.046 * Math.cos(3.6*side);
      theta = t * THREE.MathUtils.lerp(1.92,fringe,THREE.MathUtils.smoothstep(front,.13,.73));
      hem = (framed ? .54 : .255) * (1 - THREE.MathUtils.smoothstep(front,.10,.68));
    }
    if (tucked) {
      // The rim rises over the ear, then falls behind it. This keeps the ear
      // visible in profile as well as from the front when a cap covers the crown.
      const rear = THREE.MathUtils.smoothstep(back,.04,.52);
      const forelock = THREE.MathUtils.smoothstep(front,.30,.84);
      const part = Math.exp(-(((side-.16)/.32)**2));
      const bangTip = Math.sqrt(Math.max(0,1-((angle*23/Math.PI)%2-1)**2));
      const fringe = bluntBob ? 1.24+.16*bangTip : leaf ? 1.18 + .14 * side : 1.30 + .23 * side - .36 * part;
      theta = t * THREE.MathUtils.lerp(1.50 + .36 * rear,fringe,forelock);
      const tips = leaf ? .029 * Math.cos(7*angle + .6) : .018 * Math.cos(5*angle);
      hem = rear * ((leaf || bluntBob ? .38 : .28) + tips) + .024 * forelock;
    }
    const length = hem * (1 + 0.04 * Math.cos(angle * 5));
    // Sweep one surface from the crown into the fringe and rear hem.
    const grain = Math.sin(angle * 12 + t * 2.4) * 0.014 * Math.sin(t * Math.PI / 2);
    const sideVolume = tucked ? -.065 + .105 * THREE.MathUtils.smoothstep(back,.12,.52) : framed ? 0.18 : swept ? -0.035 : 0;
    const width = Math.sin(theta) + fall * (0.025 + 0.035 * back + sideVolume) + grain - turnIn * 0.055;
    const depth = Math.sin(theta) + fall * (0.08 - 0.095 * back) + grain - turnIn * 0.055;
    const x = -0.374 * side * width;
    const y = 0.075 + 0.342 * Math.cos(theta) - fall * length + turnIn * 0.012;
    const z = -t * 0.009 + direction * 0.350 * depth;
    // The head has a superelliptic cross section, so a plain elliptical shell cuts into some temples.
    const scalpRadius = Math.max(0, 1 - Math.abs(y / 0.325) ** (2 / 0.92)) ** 0.45;
    const shellRadius = (Math.abs(x / 0.351) ** (2 / 0.9) + Math.abs(z / 0.30) ** (2 / 0.9)) ** 0.45;
    const clearance = Math.max(1, scalpRadius * 1.034 / Math.max(0.0001, shellRadius));
    position.setXYZ(index, x * clearance, y, z * clearance);
  }
  shell.computeVertexNormals();
  const { normal } = shell.attributes;
  const seam = new THREE.Vector3();
  for (let row = 0; row <= rows; row++) {
    const first = row * (columns + 1), last = first + columns;
    seam.set(normal.getX(first) + normal.getX(last), normal.getY(first) + normal.getY(last),
      normal.getZ(first) + normal.getZ(last)).normalize();
    normal.setXYZ(first, seam.x, seam.y, seam.z);
    normal.setXYZ(last, seam.x, seam.y, seam.z);
  }
  if (framed || swept || tucked) {
    // The rear panel is visible through the space between cheek and shoulder.
    const inside = shell.clone();
    inside.scale(0.978,0.996,0.978);
    const triangles = inside.index.array;
    for (let i = 0; i < triangles.length; i += 3) {
      [triangles[i+1],triangles[i+2]] = [triangles[i+2],triangles[i+1]];
    }
    inside.computeVertexNormals();
    return combine([shell,inside]);
  }
  return shell;
}

// Cross-sections from crown to collar: an open forehead, narrow temples,
// full locks behind the cheeks, and a hem turning inward at the neck.
function tuckedLob() {
  const profile = [
    // Height, width, depth, opening angle measured from the front.
    [0.379,0.002,0.002,0], [0.370,0.105,0.092,0], [0.341,0.196,0.167,0],
    [0.292,0.256,0.219,0], [0.248,0.296,0.253,0], [0.230,0.308,0.268,0.30],
    [0.198,0.323,0.288,0.60], [0.145,0.345,0.302,0.83], [0.078,0.357,0.314,1.04],
    [0.010,0.365,0.321,1.13], [-0.063,0.368,0.315,1.21], [-0.145,0.360,0.296,1.19],
    [-0.221,0.345,0.269,1.14], [-0.292,0.322,0.249,1.04], [-0.348,0.293,0.233,0.93],
    [-0.380,0.261,0.202,0.89], [-0.408,0.220,0.166,0.87],
  ];
  const meridian = new THREE.CatmullRomCurve3(profile.map(([y,x,z]) => new THREE.Vector3(x,y,z)));
  const opening = new THREE.CatmullRomCurve3(profile.map(([y,,,angle]) => new THREE.Vector3(angle,y,0)));
  const rows = 64, columns = 112, positions = [], uvs = [], indices = [];
  const stride = columns + 1, layerSize = (rows + 1) * stride;
  for (let layer = 0; layer < 2; layer++) {
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const { x:width, y:height, z:depth } = meridian.getPoint(t);
      const gap = Math.max(0,opening.getPoint(t).x);
      // Place the part slightly to the viewer's right, sweeping down toward both temples.
      const part = 0.16 * Math.exp(-(((height - 0.19) / 0.17) ** 2));
      const ends = 1 - THREE.MathUtils.smoothstep(height,-0.38,-0.05);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const rightTemple = Math.exp(-((u / 0.065) ** 2));
        const leftTemple = Math.exp(-(((1-u) / 0.065) ** 2));
        // A pointed lock turns down at the right temple. The other side sweeps in more gently.
        const rightLock = Math.exp(-(((height - 0.071) / 0.035) ** 2)) * rightTemple;
        const leftSweep = Math.exp(-(((height - 0.106) / 0.075) ** 2)) * leftTemple;
        const angle = part + gap + u * (2 * Math.PI - 2 * gap) - 0.075 * rightLock + 0.10 * leftSweep;
        const side = Math.sin(angle), direction = Math.cos(angle);
        const ridge = 1 + 0.023 * Math.cos(12 * angle + 3.6 * Math.sin(Math.PI*t) + 0.4 * Math.sin(3 * angle)) * Math.sin(Math.PI*t);
        const thickness = layer ? 0.915 : 1;
        let x = width * side * ridge * thickness;
        let z = depth * direction * ridge * thickness;
        const y = height - ends * 0.032 * side * side - 0.016 * rightLock - 0.012 * leftSweep;
        // Match the slightly square cross-section of the studio face through the temples.
        const head = Math.max(0, 1 - Math.abs(y / 0.321) ** (2 / 0.92)) ** 0.45;
        const radius = (Math.abs(x / 0.333) ** (2 / 0.9) + Math.abs(z / 0.294) ** (2 / 0.9)) ** 0.45;
        const clear = layer ? 1 : Math.max(1, head * 1.018 / Math.max(radius,0.0001));
        x *= clear; z *= clear;
        // The cut curls under the jaw and forward from the nape. Stagger the two tips slightly.
        z += ends * (-0.010 + 0.065 * side * side);
        positions.push(x,y + layer * ends * 0.012 + ends * 0.013 * side,z);
        uvs.push(u,1-t);
      }
    }
  }
  const quad = (a,b,c,d) => indices.push(a,b,c,a,c,d);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const a = row * stride + col, b = a + stride, inner = layerSize;
      quad(a,b,b+1,a+1);
      quad(a+inner,a+1+inner,b+1+inner,b+inner);
    }
    if (opening.getPoint((row+1)/rows).x > 0 || opening.getPoint(row/rows).x > 0) {
      const a = row * stride, end = a + columns;
      quad(a,a+layerSize,a+stride+layerSize,a+stride);
      quad(end,end+stride,end+stride+layerSize,end+layerSize);
    }
  }
  for (let col = 0; col < columns; col++) {
    const end = rows * stride + col;
    quad(end,end+layerSize,end+layerSize+1,end+1);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shell.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  shell.setIndex(indices); shell.computeVertexNormals();
  // The wrapped crown shares one smooth surface above the part.
  const normal = shell.attributes.normal, left = new THREE.Vector3(), right = new THREE.Vector3();
  for (let row = 0; row <= rows && opening.getPoint(row/rows).x <= 0; row++) {
    for (const layer of [0,layerSize]) {
      const a = layer + row * stride, b = a + columns;
      left.fromBufferAttribute(normal,a+1).add(right.fromBufferAttribute(normal,b-1)).normalize();
      normal.setXYZ(a,left.x,left.y,left.z);
      normal.setXYZ(b,left.x,left.y,left.z);
    }
  }
  const templeLock = strand([[0.233,0.198,0.208],[0.268,0.153,0.203],
    [0.297,0.098,0.181],[0.301,0.058,0.167],[0.289,0.021,0.165]],0.023,0.75);
  return combine([shell,section('hairSide',templeLock)]);
}

// A continuous hairline leaves a real part or fringe visible from side views.
function croppedHair(style) {
  const columns = ['featherCrop','scallopedCrop','softCenterFringe'].includes(style) ? 144 : 80;
  const shell = new THREE.SphereGeometry(1, columns, 22, 0, 2 * Math.PI, 0, Math.PI / 2);
  shell.userData.fringeGrid = {columns,edgeRow:22};
  const { position, uv } = shell.attributes;
  for (let i = 0; i < position.count; i++) {
    const angle = uv.getX(i) * 2 * Math.PI;
    const side = -Math.cos(angle), direction = Math.sin(angle);
    const front = Math.max(0, direction), back = Math.max(0, -direction);
    let rim = 1.63 + 0.52 * back - (style === 'crop' ? 0.78 : 0.41) * front;
    if (style === 'inkFringe') rim = 1.47 + .58 * back - .73 * front;
    if (style === 'highSideKnot') {
      const arc = ((side*4.55+.26)%1+1)%1;
      const curl = Math.sqrt(Math.max(0,1-(2*arc-1)**2));
      rim = 1.72 + .43*back - front*(.54-.16*curl);
    }
    if (style === 'choppy') rim += front * (-0.20 + 0.18 * Math.max(0, Math.cos(17 * angle)) ** 2);
    if (style === 'shortFringe') rim += front * (-0.18 + 0.13 * Math.max(0, Math.cos(23 * angle)) ** 2);
    if (style === 'featherCrop') {
      const point = Math.max(0, Math.cos(31*angle + 2.1*Math.sin(3*angle))) ** 1.9;
      rim += front * (-0.22 + (0.21 + 0.08*Math.sin(8*angle)) * point);
    }
    if (style === 'brushUp') rim = 1.24 + 0.63 * back - 0.16 * front;
    if (style === 'scallopedCrop') {
      // Rounded, overlapping ends cross the forehead in a continuous row.
      const scallop = Math.sqrt(Math.max(0,1 - ((17*angle / Math.PI) % 2 - 1) ** 2));
      rim += front * (-0.22 + 0.25 * scallop);
    }
    if (style === 'splitFringe') {
      const split = Math.exp(-(((side - 0.11) / 0.145) ** 6));
      rim = 1.66 + 0.45 * back - front * (0.14 + 0.68 * split + 0.13 * side);
    }
    if (style === 'softCenterFringe') {
      // The tips meet near the brow, lifting only at the middle of the forehead.
      const centerLift = 0.25 * Math.exp(-((side / 0.115) ** 2));
      const tips = 0.045 * Math.sin(16 * side) ** 2;
      rim = 1.65 + 0.48 * back - front * (0.36 + centerLift - tips);
    }
    if (style === 'sideCrop') rim -= 0.33 * side * front;
    if (style === 'center') rim -= front * (0.09 + 0.52 * Math.exp(-(side ** 2) / 0.032));
    if (style === 'sweeping') {
      // The long lock falls on the viewer's left; the gap is just right of centre.
      rim += front * (0.56 * Math.exp(-((side + 0.32) ** 2) / 0.10) - 0.64 * Math.exp(-((side - 0.17) ** 2) / 0.014));
    }
    const row = (1 - uv.getY(i)) / 0.95, t = Math.min(1, row);
    const curlUnder = 1 - Math.max(0, row - 1) * 1.15;
    const theta = rim * t;
    let grain = 0;
    if (style === 'featherCrop') grain = 0.030 * Math.cos(27*angle + 1.6*Math.sin(3*angle) + 2*t) * Math.sin(theta);
    if (style === 'softCenterFringe') grain = 0.014 * Math.cos(32*Math.abs(side) + 2.4*t) * front * Math.sin(theta);
    const radius = Math.sin(theta) * curlUnder * (1 + grain);
    const x = side * radius, z = direction * radius, y = Math.cos(theta);
    // Three angular tufts rise from a continuous short hairline.
    let lift = 0;
    if (style === 'brushUp') {
      for (const [tipX,tipZ,height] of [[-.49,-.08,.19],[.08,-.18,.155],[.49,-.035,.13]]) {
        lift = Math.max(lift,height - .28*Math.abs(x-tipX) - .17*Math.abs(z-tipZ));
      }
      lift *= THREE.MathUtils.smoothstep(y,0.30,0.75);
    }
    position.setXYZ(i, Math.sign(x) * Math.abs(x) ** 0.9 * 0.346,
      0.012 + Math.sign(y) * Math.abs(y) ** 0.92 * 0.337 + lift,
      Math.sign(z) * Math.abs(z) ** 0.9 * 0.312);
  }
  shell.computeVertexNormals();
  return shell;
}

function sparseCrown(count) {
  const ends = count === 2
    ? [[-0.094, 0.359, 0.038], [0.070, 0.385, 0.026]]
    : [[-0.131, 0.433, 0.027], [-0.019, 0.469, -0.012], [0.105, 0.419, 0.043]];
  return combine(ends.map(([x, y, z], i) => strand([
    [x * 0.15, 0.298, 0.057], [x * 0.33, 0.340, 0.054],
    [x * 0.70, y + (count === 2 && i === 0 ? 0.017 : 0), z + 0.012], [x, y, z],
  ], count === 2 ? 0.017 : 0.021, 0.90)));
}

function crownLoops() {
  // One line of springy curls across an otherwise bare scalp.
  const points = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90, angle = 7.5 * Math.PI * t;
    points.push([-0.223 + 0.446 * t + 0.054 * Math.sin(angle),
      0.321 - 0.070 * (2 * t - 1) ** 2 - 0.070 * Math.cos(angle),
      0.106 + 0.050 * Math.cos(angle + 0.65)]);
  }
  return strand(points, 0.020, 0.96);
}

function sparseRadialStrands() {
  // Individual roots follow the curve of the scalp; the space between them stays open.
  const locks = [
    ['hairSide', [[-.292,.104,.042],[-.343,.116,.047],[-.398,.118,.052],[-.442,.115,.058]]],
    ['hairSide', [[-.232,.192,.072],[-.287,.228,.078],[-.331,.251,.074],[-.365,.264,.064]]],
    ['hairCrown',[[-.108,.282,.049],[-.132,.332,.042],[-.156,.376,.028],[-.161,.399,.015]]],
    ['hairCrown',[[.008,.293,.066],[.011,.351,.053],[.009,.390,.040],[.023,.424,.026]]],
    ['hairCrown',[[.137,.261,.069],[.169,.312,.061],[.209,.352,.039],[.240,.376,.019]]],
    ['hairSide', [[.245,.176,.062],[.292,.215,.061],[.347,.243,.055],[.393,.252,.042]]],
  ];
  return combine(locks.map(([region,points]) => section(region,strand(points,.010,.90))));
}

function tightCurls() {
  const parts = [croppedHair('crop')];
  for (const [count, radius, height] of [[19, 0.253, 0.221], [15, 0.196, 0.286], [9, 0.108, 0.33], [3, 0.040, 0.354]]) {
    for (let i = 0; i < count; i++) {
      const angle = (i + height) * 2 * Math.PI / count;
      const curl = new THREE.TorusGeometry(0.035, 0.019, 10, 24);
      curl.scale(1, 0.88 + 0.21 * Math.sin(i * 3.63), 1);
      curl.rotateZ(0.57 * Math.sin(i * 2.37)); curl.rotateX(-0.23); curl.rotateY(angle);
      curl.translate(radius * Math.sin(angle), height + 0.014 * Math.cos(i * 2.37), radius * 0.98 * Math.cos(angle));
      parts.push(curl);
    }
  }
  return combine(parts);
}

function fineFringe(withLoop, temples = false) {
  const strands = [-0.17, -0.06, 0.055, 0.145].map((x, i) => section('hairFront', strand([
    [x * 0.45, 0.318, 0.036], [x + 0.061, 0.288, 0.142], [x + 0.042, 0.222, 0.213],
    [x, 0.174 + 0.011 * (i % 2), 0.250 - 0.06 * Math.abs(x)],
  ], 0.014, 0.87)));
  if (temples) {
    for (const side of [-1,1]) {
      const end = side < 0 ? .046 : .115;
      strands.push(section('hairSide',strand([[side*.130,.298,.080],[side*.222,.251,.091],
        [side*.290,.159,.111],[side*.326,end,.107]],side < 0 ? .022 : .014)));
    }
  }
  if (withLoop) {
    const ring = new THREE.TorusGeometry(0.077, 0.017, 10, 30);
    ring.rotateY(-0.27); ring.translate(-0.18, 0.293, 0.025);
    strands.push(section('hairTie',ring), ...[-1, 1].map(sign => section('hairSide',strand([
      [sign * 0.138, 0.303, 0.081], [sign * 0.265, 0.215, 0.122],
      [sign * 0.299, 0.078, 0.132], [sign * 0.320, -0.067, 0.124],
    ], 0.018))));
  }
  return combine(strands);
}

function longSidePanel(side) {
  const panel = new THREE.SphereGeometry(1, 38, 32);
  const { position, uv } = panel.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = 1 - uv.getY(i), angle = uv.getX(i) * 2 * Math.PI;
    const fullness = Math.max(0, Math.sin(Math.PI * t)) ** 0.30;
    const width = (side < 0 ? 0.106 : 0.097) * fullness;
    // Start under the fringe, then open outward across the shoulder to a softly rounded hem.
    const center = 0.275 + 0.112 * t;
    position.setXYZ(i, side * center - width * Math.cos(angle), 0.244 - (side < 0 ? 0.76 : 0.736) * t,
      0.115 + 0.075 * t + 0.066 * fullness * Math.sin(angle));
  }
  panel.computeVertexNormals();
  return section('hairSide',panel);
}

export function createAvatarBrandSculpt(hairShapes) {
  const face = new THREE.SphereGeometry(1, 40, 32);
  const p = face.attributes.position, colors = new Float32Array(p.count * 3);
  for (let index = 0; index < p.count; index++) {
    const x = p.getX(index), y = p.getY(index), z = p.getZ(index);
    const jaw = 1 - 0.13 * Math.max(0, -y);
    const cheek = 1 + 0.055 * Math.exp(-(((y + 0.26) / 0.38) ** 2));
    p.setXYZ(index, Math.sign(x) * Math.abs(x) ** 0.90 * jaw * cheek,
      Math.sign(y) * Math.abs(y) ** 0.92, Math.sign(z) * Math.abs(z) ** 0.90);
    const blush = Math.exp(-(((Math.abs(x) - 0.62) / 0.25) ** 2) - ((y + 0.25) / 0.27) ** 2) * Math.max(0, z);
    colors.set([1, 1 - blush * 0.11, 1 - blush * 0.16], index * 3);
  }
  face.setAttribute('color', new THREE.BufferAttribute(colors, 3)); face.computeVertexNormals();
  const softTaper = face.clone();
  const tapered = softTaper.attributes.position;
  for (let i = 0; i < tapered.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Start beneath the temples. Preserve the central mouth surface for both
    // projected expressions and the small 3D mouth that can sit on it.
    const cheek = THREE.MathUtils.smoothstep(-y, .04, .87);
    const chin = Math.max(0, (-y - .28) / .72);
    const mouthPatch = (1 - THREE.MathUtils.smoothstep(Math.abs(x), .34, .62))
      * (1 - THREE.MathUtils.smoothstep(-y, .50, .76)) * THREE.MathUtils.smoothstep(z, .50, .75);
    const taper = 1 - mouthPatch;
    tapered.setXYZ(i, x * (1 - .32 * cheek * taper), y + .17 * chin ** 1.55 * taper, z * (1 - .10 * chin * chin * taper));
  }
  softTaper.computeVertexNormals();
  const smile = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, index) => {
    const x = (index / 12 - 0.5) * 0.17, y = -0.115 + 0.042 * (x / 0.085) ** 2;
    const z = 0.292 * Math.max(0, 1 - Math.abs(x / 0.33) ** (2 / 0.90) - Math.abs(y / 0.32) ** (2 / 0.92)) ** 0.45 + 0.014;
    return new THREE.Vector3(x, y, z);
  })), 24, 0.009, 8, false);
  return { avatarFace: face, avatarSoftTaperFace: softTaper, avatarSmile: smile, ...createAvatarHairShapes(hairShapes) };
}

export function createAvatarHairShapes(hairShapes) {
  const curly = () => combine([cap(),
    strand([[-0.33, 0.13, 0.13], [-0.29, 0.30, 0.24], [-0.18, 0.35, 0.28], [-0.11, 0.24, 0.29]], 0.105),
    strand([[-0.22, 0.36, 0.13], [-0.08, 0.43, 0.22], [0.05, 0.34, 0.30], [0.02, 0.24, 0.30]], 0.12),
    strand([[0.02, 0.40, 0.12], [0.18, 0.42, 0.22], [0.29, 0.27, 0.24], [0.32, 0.14, 0.13]], 0.115),
    volume([-0.17, 0.38, -0.035], [0.18, 0.12, 0.19], -0.22),
    volume([0.09, 0.41, -0.04], [0.20, 0.12, 0.19], 0.15),
  ]);
  const hairFactories = {
    ...Object.fromEntries(sculptedHairIds.map(id => [hairShapeName(id),() => sculptLayeredHair(id)])),
    avatarCurly: curly, avatarParted: () => combine([cap(), ...partedFringe().map(lock => section('hairFront',lock))]),
    avatarBob: () => combine([cap(), section('hairBack', volume([0, -0.055, -0.14], [0.40, 0.37, 0.23])), ...centerFringe(0.26).map(lock => section('hairSide', lock))]),
    avatarLong: () => combine([cap(0.16), ...longCurtain(0.66, false), ...centerFringe(0.32, true).map(lock => section('hairFront',lock))]),
    avatarFlowing: () => combine([cap(0.16), ...longCurtain(0.76, true), ...centerFringe(0.35, true).map(lock => section('hairFront',lock))]),
    avatarCurtain: () => shoulderCurtain(),
    avatarTuckedLob: () => tuckedLob(),
    avatarPanelCrop: () => croppedHair('crop'), avatarBluntTuckedBob: () => shoulderCurtain('bluntTuckedBob'),
    avatarLeafCut: () => shoulderCurtain('leafCut'), avatarEarTuckedBob: () => shoulderCurtain('earTuckedBob'),
    avatarFramedPart: () => shoulderCurtain('framedPart'), avatarSweptBob: () => shoulderCurtain('sweptBob'),
    avatarTwoStrands: () => sparseCrown(2), avatarThreeStrands: () => sparseCrown(3),
    avatarSparseRadialStrands: () => sparseRadialStrands(),
    avatarLoopCurls: () => crownLoops(), avatarTightCurls: () => tightCurls(), avatarWisps: () => fineFringe(false), avatarOutlinedBun: () => fineFringe(true),
    avatarTempleWisps: () => combine([croppedHair('inkFringe'),fineFringe(false,true)]),
    avatarHighSideKnot: () => combine([croppedHair('highSideKnot'),
      section('hairTie',volume([-.247,.289,-.084],[.112,.116,.102],-.24))]),
    avatarCrop: () => croppedHair('crop'), avatarBowl: () => croppedHair('bowl'), avatarChoppy: () => croppedHair('choppy'),
    avatarBrushUp: () => croppedHair('brushUp'), avatarSplitFringe: () => croppedHair('splitFringe'), avatarFeatherCrop: () => croppedHair('featherCrop'),
    avatarSoftCenterFringe: () => croppedHair('softCenterFringe'),
    avatarScallopedCrop: () => croppedHair('scallopedCrop'),
    avatarSweeping: () => croppedHair('sweeping'), avatarSideCrop: () => croppedHair('sideCrop'), avatarCenterCrop: () => croppedHair('center'),
    avatarSideLoop: () => combine([croppedHair('center'), section('hairTie',sideHairLoop()), ...[-.016,.049].map((x,i) => section('hairFront',strand([
      [x,.30,.105],[x+.010,.239,.213],[x+.043,.178,.256],[x+.084,.137+i*.015,.258],
    ],.014,.91)))]),
    avatarSideBun: () => combine([croppedHair('shortFringe'), section('hairTie',volume([-0.32, 0.15, -0.09], [0.13, 0.13, 0.13]))]),
    avatarTopBun: () => combine([croppedHair('shortFringe'),
      section('hairBand',volume([-.041,.331,-.088],[.143,.024,.128],-.1)), section('hairTie',volume([-0.04, 0.355, -0.095], [0.138, 0.127, 0.126]))]),
    avatarBluntLong: () => combine([shoulderCurtain('bluntLong'),longSidePanel(-1),longSidePanel(1)]),
  };
  return Object.fromEntries((hairShapes ? [...hairShapes] : Object.keys(hairFactories)).map(name => [name, hairFactories[name]()]));
}
