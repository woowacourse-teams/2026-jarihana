import * as THREE from "three";

const FONT = '600 30px "Noto Sans KR", sans-serif';
const MAX_LINE_WIDTH = 400;
const PIXELS_PER_UNIT = 260;

export function speechSprite(message, showAuthor = false) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.font = FONT;
  const text = showAuthor && message.memberName ? `${message.memberName} · ${message.content}` : message.content;
  const lines = [];
  let line = "";
  for (const character of text) {
    if (line && context.measureText(line + character).width > MAX_LINE_WIDTH) {
      lines.push(line.trimEnd());
      line = "";
    }
    if (line || character !== " ") line += character;
  }
  if (line) lines.push(line);

  const lineHeight = 38;
  const bodyHeight = lines.length * lineHeight + 12;
  canvas.width = Math.max(32, Math.ceil(Math.max(...lines.map(value => context.measureText(value).width))) + 28);
  canvas.height = bodyHeight + 9;
  const middle = canvas.width / 2;
  context.fillStyle = "#fffaf2";
  context.beginPath();
  context.roundRect(0, 0, canvas.width, bodyHeight, 14);
  context.fill();
  context.beginPath();
  context.moveTo(middle - 8, bodyHeight - 1);
  context.lineTo(middle, canvas.height);
  context.lineTo(middle + 8, bodyHeight - 1);
  context.fill();
  context.font = FONT;
  context.fillStyle = "#3f3734";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((value, index) => context.fillText(value, middle, 6 + (index + 0.5) * lineHeight));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, toneMapped: false }));
  sprite.center.set(0.5, 0);
  sprite.scale.set(canvas.width / PIXELS_PER_UNIT, canvas.height / PIXELS_PER_UNIT, 1);
  return sprite;
}

export function placeSpeechAboveHead(anchor, headTop) {
  const model = anchor.parent;
  if (headTop) anchor.position.copy(headTop);
  else model.getObjectByName("mascot-crown").getWorldPosition(anchor.position);
  model.worldToLocal(anchor.position);
  anchor.position.y += 0.045;
}
