import * as THREE from "three";

export const NOTICE_BOARD_SIZE = { width: 3.5, depth: .32, bottom: .72, top: 3.13 };

function drawGift(context, centerX, centerY) {
  context.fillStyle = "#bc3d49";
  context.fillRect(centerX - 35, centerY - 17, 70, 62);
  context.fillStyle = "#9f2f41";
  context.fillRect(centerX - 40, centerY - 23, 80, 15);
  context.fillStyle = "#e9c473";
  context.fillRect(centerX - 6, centerY - 23, 12, 68);
  context.strokeStyle = "#d08e39";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(centerX, centerY - 23);
  for (const side of [-1, 1]) {
    context.bezierCurveTo(centerX + side * 47, centerY - 29, centerX + side * 21, centerY - 65, centerX, centerY - 23);
  }
  context.stroke();
}

function drawSnowman(context, centerX, centerY) {
  const circle = (x, y, radius, color) => {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  };
  circle(centerX, centerY + 22, 31, "#faf6e8");
  circle(centerX, centerY - 17, 24, "#fffdf3");
  context.fillStyle = "#3d699f";
  context.fillRect(centerX - 25, centerY + 2, 50, 12);
  context.fillRect(centerX + 10, centerY + 7, 12, 24);
  for (const side of [-1, 1]) {
    circle(centerX + side * 25, centerY - 16, 8, "#b53b49");
    circle(centerX + side * 7, centerY - 19, 2.8, "#372c2b");
  }
  context.fillStyle = "#d6843e";
  context.fillRect(centerX - 2, centerY - 12, 13, 4);
}

export function createChristmasNoticeBoard({ x, y = 0, z, rotation = 0 }) {
  const group = new THREE.Group();
  group.name = "christmas-notice-board";
  group.position.set(x, y, z);
  group.rotation.y = rotation;

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const timber = new THREE.MeshStandardMaterial({ color: "#744c36", roughness: .9 });
  const frame = new THREE.MeshStandardMaterial({ color: "#7f3039", roughness: .75 });
  const snow = new THREE.MeshStandardMaterial({ color: "#e4f3fc", roughness: 1 });
  const trim = new THREE.MeshBasicMaterial({ color: "#c89750", toneMapped: false });
  const glow = new THREE.MeshBasicMaterial({ color: "#ffcd78", transparent: true, opacity: .22, depthWrite: false, toneMapped: false });
  const glowFrame = new THREE.Group();
  glowFrame.name = "christmas-notice-board-glow";
  glowFrame.visible = false;
  group.add(glowFrame);

  function box(material, x, y, z, width, height, depth, parent = group) {
    const mesh = new THREE.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
  }

  for (const side of [-1, 1]) {
    box(timber, side * 1.38, 1.45, -.05, .19, 2.9, .26);
    box(snow, side * 1.38, .055, -.04, .41, .11, .4);
    box(trim, side * 1.69, 1.91, .13, .027, 2.24, .02);
    box(glow, side * 1.69, 1.91, .13, .14, 2.34, .023, glowFrame);
  }
  box(frame, 0, 1.91, 0, 3.5, 2.36, .22);
  for (const height of [.79, 3.03]) {
    box(trim, 0, height, .13, 3.4, .028, .02);
    box(glow, 0, height, .13, 3.54, .14, .023, glowFrame);
  }
  for (const side of [-1, 1]) {
    const roof = new THREE.Mesh(cube, timber);
    roof.position.set(side * .91, 3.19, -.005);
    roof.scale.set(1.92, .12, .43);
    roof.rotation.z = -side * .23;
    group.add(roof);
    const cap = new THREE.Mesh(cube, snow);
    cap.position.copy(roof.position);
    cap.position.y += .083;
    cap.scale.set(1.93, .086, .46);
    cap.rotation.z = roof.rotation.z;
    group.add(cap);
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 660;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.23, 2.13), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.name = "christmas-notice-board-face";
  face.position.set(0, 1.91, .121);
  group.add(face);

  function update({ found = 0, total = 10, winner = "", wantedCount = 1, wantedFound = 0, loading = false, readOnly = false } = {}) {
    context.fillStyle = "#16382f";
    context.fillRect(0, 0, 1000, 660);
    context.strokeStyle = "#ad844c";
    context.lineWidth = 2;
    context.strokeRect(23, 23, 954, 614);
    context.textAlign = "center";
    context.fillStyle = "#f2c97f";
    context.font = "600 36px sans-serif";
    context.fillText("✦", 70, 112);
    context.fillText("✦", 930, 112);
    context.fillStyle = "#fff0ca";
    context.font = "800 68px sans-serif";
    context.fillText("크리스마스 현황판", 500, 118, 790);

    if (readOnly) {
      drawGift(context, 412, 284);
      drawSnowman(context, 588, 284);
      context.font = "700 43px sans-serif";
      context.fillText("모임원만 이벤트에 참여할 수 있어요.", 500, 465, 850);
      texture.needsUpdate = true;
      return;
    }

    for (const [index, title, value] of [
      [0, "선물 찾기", loading ? "불러오는 중" : `내 기록 ${found} / ${total}`],
      [1, "수배 눈사람", loading ? "불러오는 중" : wantedCount > 1 ? `${wantedFound} / ${wantedCount}마리 발견`
        : winner ? `최초 발견 · ${winner}` : "수배 중"]
    ]) {
      const left = 58 + index * 455;
      const center = left + 214;
      context.fillStyle = index === 0 ? "#f6dfbd" : "#e4e9e1";
      context.fillRect(left, 167, 428, 355);
      context.strokeStyle = "#a57a4b";
      context.strokeRect(left + 14, 181, 400, 327);
      (index === 0 ? drawGift : drawSnowman)(context, center, 272);
      context.fillStyle = "#39312c";
      context.font = "800 49px sans-serif";
      context.fillText(title, center, 394, 380);
      context.fillStyle = "#734342";
      context.font = "700 34px sans-serif";
      context.fillText(value, center, 463, 370);
    }
    context.fillStyle = "#ffe3aa";
    context.font = "700 34px sans-serif";
    context.fillText("가까이 와서 현황 자세히 보기", 500, 596);
    texture.needsUpdate = true;
  }

  return {
    group,
    update,
    setHighlighted(active) {
      if (glowFrame.visible === active) return;
      glowFrame.visible = active;
      trim.color.set(active ? "#fff0bb" : "#c89750");
    }
  };
}
