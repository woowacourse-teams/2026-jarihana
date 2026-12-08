import * as THREE from "three";
import { letterSprite } from "./tree-assets.js";

export function createLetterAsset() {
  const letter = new THREE.Group();
  letter.name = "tree-letter-envelope";

  const texture = new THREE.TextureLoader().load(letterSprite);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;

  // Trim the four transparent columns on each side without changing the source image.
  texture.offset.x = 4 / 32;
  texture.repeat.x = 24 / 32;
  const height = 0.34;
  const geometry = new THREE.PlaneGeometry(height * texture.repeat.x, height);
  const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, roughness: 0.9 });

  const front = new THREE.Mesh(geometry, material);
  front.position.z = 0.003;
  const back = front.clone();
  back.position.z = -0.003;
  back.rotation.y = Math.PI;
  letter.add(front, back);
  return letter;
}

export function createLetterRim(width, height) {
  const canvas = document.createElement("canvas");
  const scale = 400;
  const padding = 20;
  canvas.width = Math.ceil(width * scale) + padding * 2;
  canvas.height = Math.ceil(height * scale) + padding * 2;
  const context = canvas.getContext("2d");
  context.beginPath();
  context.roundRect(
    padding - 2,
    padding - 2,
    canvas.width - 2 * padding + 4,
    canvas.height - 2 * padding + 4,
    3
  );
  context.strokeStyle = "#fff";
  context.lineWidth = 5;
  context.shadowColor = "#fff";
  context.shadowBlur = 13;
  context.stroke();

  const geometry = new THREE.PlaneGeometry(canvas.width / scale, canvas.height / scale);
  const idle = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    color: "#ffd18a",
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    toneMapped: false
  });
  const active = idle.clone();
  active.color.set("#fff2c2");
  active.opacity = 1;
  return { geometry, idle, active };
}
