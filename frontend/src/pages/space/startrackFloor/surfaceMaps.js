import * as THREE from "three";

function noise(x, y, scale) {
  const a = Math.floor(x / scale), b = Math.floor(y / scale);
  const t = x / scale - a, u = y / scale - b;
  const sample = (i, j) => {
    const bits = Math.imul(i + 4047, 374761393) + Math.imul(j + 1043, 668265263);
    return ((Math.imul(bits ^ (bits >>> 13), 1274126177) >>> 10) & 1023) / 1023;
  };
  const top = THREE.MathUtils.lerp(sample(a, b), sample(a + 1, b), t);
  const bottom = THREE.MathUtils.lerp(sample(a, b + 1), sample(a + 1, b + 1), t);
  return THREE.MathUtils.lerp(top, bottom, u) - 0.5;
}

function grayTexture(size, shades) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shades(x, y);
      pixels.data[i + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export function tileMap() {
  return grayTexture(384, (x, y) => {
    const joint = Math.min(x % 192, y % 192, 192 - x % 192, 192 - y % 192);
    if (joint <= 1) return 177 + noise(x, y, 1) * 9;
    const slab = [208, 211, 214, 209][Math.floor(x / 192) + 2 * Math.floor(y / 192)];
    return slab + noise(x, y, 64) * 8 + noise(x, y, 15) * 7 + noise(x, y, 1) * 11;
  });
}

export function concreteMap() {
  return grayTexture(256, (x, y) => {
    const fine = noise(x, y, 1);
    const seam = Math.abs(y % 64 - 2);
    const hole = Math.hypot(x % 128 - 35, (y % 128 - 17) * 4);
    const joints = (seam < 1 ? 18 : 0) + (hole < 3.7 ? 40 : hole < 5 ? 10 : 0);
    return 223 + noise(x, y * 4.5, 34) * 25 + noise(x, y * 4.5, 8) * 17 + fine * 18
      - (fine < -0.475 ? 25 : 0) - joints;
  });
}

export function woodMap() {
  return grayTexture(256, (x, y) => {
    const warp = y * 0.07 + noise(x, y, 85) * 9;
    const grain = x + warp;
    return 239 + noise(grain * 7, y * 0.25, 18) * 24
      + noise(grain * 16, y * 0.20, 13) * 13 + noise(x, y, 1) * 5;
  });
}

export function fabricMap() {
  return grayTexture(128, (x, y) => {
    const weave = (x % 3 === 0 ? -12 : 0) + (y % 3 === 0 ? -12 : 0);
    return 234 + weave + noise(x, y, 15) * 20 + noise(x, y, 1) * 14;
  });
}

// One repeating running bond, with courses measured in world metres.
export function createBrickCladding() {
  const columns = 4, rows = 12;
  const length = 0.43, course = 0.135;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d");
  const brickColors = ["#ad624a", "#a95d45", "#b1684e", "#ac614a"];
  context.fillStyle = "#91533f";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const width = canvas.width / columns, height = canvas.height / rows;
  const jointX = width * 0.007 / length, jointY = height * 0.007 / course;
  for (let row = 0; row < rows; row++) {
    for (let column = -1; column < columns; column++) {
      context.fillStyle = brickColors[(row * 3 + (column + columns) % columns) % brickColors.length];
      context.fillRect((column + (row % 2) / 2) * width + jointX / 2, row * height,
        width - jointX, height - jointY);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.008, roughness: 0.86 });

  function face(group, x, z, width, height, bottom = 0, yaw = 0, offset = 0) {
    if (width <= 0 || height <= 0) return;
    const geometry = new THREE.PlaneGeometry(width, height);
    scaleUVs(geometry.attributes.uv, 0, width, height, offset, bottom);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "startrack-brick-cladding";
    mesh.rotation.y = yaw;
    mesh.position.set(x, bottom + height / 2, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  function scaleUVs(uv, start, width, height, left, bottom) {
    for (let i = start; i < start + 4; i++) {
      uv.setXY(i, (left + uv.getX(i) * width) / (columns * length),
        (bottom + uv.getY(i) * height) / (rows * course));
    }
  }

  function block(group, x, z, width, depth, height, bottom) {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const uv = geometry.attributes.uv;
    // BoxGeometry face order is +X, -X, +Y, -Y, +Z, -Z.
    // Unwrap the four vertical faces in perimeter order so the bond wraps around both ends.
    scaleUVs(uv, 16, width, height, 0, bottom);
    scaleUVs(uv, 0, depth, height, width, bottom);
    scaleUVs(uv, 20, width, height, width + depth, bottom);
    scaleUVs(uv, 4, depth, height, 2 * width + depth, bottom);
    scaleUVs(uv, 8, width, depth, 0, 0);
    scaleUVs(uv, 12, width, depth, 0, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "startrack-brick-wall";
    mesh.userData.wallBoxes = true;
    mesh.position.set(x, bottom + height / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  return { face, block };
}
