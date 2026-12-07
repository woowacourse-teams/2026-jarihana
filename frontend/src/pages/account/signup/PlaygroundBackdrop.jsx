import { useLayoutEffect, useRef } from "react";
import { usePlaygroundLight } from "./playground-light.js";

function paintPlayground(canvas, light) {
  const stage = canvas.parentElement;
  const pixel = Math.max(1, Math.min(3, stage.clientWidth / 310, stage.clientHeight / 176));
  const w = Math.max(1, Math.round(stage.clientWidth / pixel));
  const h = Math.max(1, Math.round(stage.clientHeight / pixel));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;

  let seed = 1589;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function rect(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(x),
      Math.round(y),
      Math.max(1, Math.round(width)),
      Math.max(1, Math.round(height))
    );
  }
  function shape(points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) =>
      i ? ctx.lineTo(Math.round(x), Math.round(y)) : ctx.moveTo(Math.round(x), Math.round(y))
    );
    ctx.closePath();
    ctx.fill();
  }
  function line(x1, y1, x2, y2, color, thickness = 1) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
    for (let i = 0; i <= steps; i++) {
      rect(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, thickness, thickness, color);
    }
  }
  function oval(x, y, rx, ry, color) {
    const height = Math.max(1, Math.round(ry));
    for (let row = -height; row <= height; row++) {
      const span = Math.round(rx * Math.sqrt(1 - (row / height) ** 2));
      rect(x - span, y + row, 2 * span + 1, 1, color);
    }
  }
  function place(x, y, scale, draw) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    draw();
    ctx.restore();
  }

  const compact = w / h > 1.15;
  const grassY = Math.round(h * (compact ? 0.75 : 0.67));
  const floorY = Math.round(h * (compact ? 0.86 : 0.77));
  const size = Math.min(w / 305, h / (compact ? 252 : 275), 1.65);
  const sky = ctx.createLinearGradient(0, 0, 0, grassY + 8);
  sky.addColorStop(0, light.skyTop);
  sky.addColorStop(0.57, light.skyMiddle);
  sky.addColorStop(1, light.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = light.starOpacity;
  for (let i = 0; i < 96; i++) {
    const x = random() * w,
      y = random() * grassY * 0.88;
    rect(x, y, i % 9 === 0 ? 2 : 1, 1, i % 3 ? "#d2e1e4" : "#ffefc5");
  }
  for (const [x, y] of [
    [0.11, 0.29],
    [0.59, 0.16],
    [0.87, 0.33]
  ]) {
    rect(w * x - 1, h * y, 3, 1, "#f0dfbc");
    rect(w * x, h * y - 1, 1, 3, "#f0dfbc");
  }
  ctx.restore();

  // On a phone the avatar stands to the right of the nickname field.
  const celestialX = compact ? light.celestialX - 0.23 : light.celestialX;
  const cx = Math.round(w * celestialX);
  const cy = Math.round(h * light.celestialY);
  const radius = Math.max(5, Math.round(Math.min(w, h) * 0.033));
  ctx.save();
  ctx.globalAlpha = light.sunOpacity;
  oval(cx, cy, radius, radius, "#ffdf96");
  ctx.globalAlpha = light.moonOpacity;
  // Offset the cutout row by row so the sky remains visible through the crescent.
  for (let dy = -radius; dy <= radius; dy++) {
    const span = Math.round(Math.sqrt(radius * radius - dy * dy));
    const cutY = dy + Math.round(radius * 0.26);
    const inside = Math.abs(cutY) <= radius;
    const cutX = inside
      ? Math.round(radius * 0.43 - Math.sqrt(radius * radius - cutY * cutY))
      : span + 1;
    if (cutX > -span) rect(cx - span, cy + dy, Math.min(2 * span + 1, span + cutX), 1, "#ffe9bc");
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.47;
  for (const [x, y, length] of [
    [-0.02, 0.4, 0.18],
    [0.25, 0.48, 0.12],
    [0.63, 0.33, 0.18],
    [0.88, 0.45, 0.2]
  ]) {
    rect(w * x, h * y, w * length, 2, light.horizon);
    rect(w * (x + length * 0.22), h * y - 2, w * length * 0.55, 2, light.horizon);
    rect(w * (x + length * 0.46), h * y + 4, w * length * 0.62, 1, light.horizon);
  }
  ctx.restore();

  function ridge(y, amplitude, color, phase) {
    const edge = [];
    for (let x = -4; x <= w + 10; x += 8) {
      const offset = Math.sin((x / w) * 11 + phase) + 0.42 * Math.sin((x / w) * 25 + phase);
      edge.push([x, y + offset * amplitude]);
    }
    shape([...edge, [w, h], [0, h]], color);
  }
  ridge(grassY - h * 0.15, h * 0.035, light.hillFar, 0.4);
  ridge(grassY - h * 0.1, h * 0.023, light.hillNear, 2.2);

  // The crown is built in little flat-topped clusters, like leaves in a tile map.
  function tree(x, y, s, color, highlights) {
    place(x, y, s, () => {
      rect(-2, 0, 4, 24, color);
      line(-1, 14, -10, 5, color, 2);
      line(1, 10, 8, 2, color, 2);
      oval(-9, -3, 10, 8, color);
      oval(0, -10, 12, 12, color);
      oval(10, -4, 9, 8, color);
      if (highlights) {
        rect(-9, -14, 7, 2, highlights);
        rect(-14, -7, 5, 2, highlights);
        rect(1, -18, 5, 2, highlights);
      }
    });
  }
  for (let x = -6; x < w + 16; x += 9 + random() * 9) {
    const treeSize = size * (0.43 + random() * 0.4);
    tree(x, grassY - 9 - 8 * random(), treeSize, light.trees);
  }

  rect(0, grassY, w, h - grassY, light.grass);
  const backEdge = grassY + Math.round((floorY - grassY) * 0.42);
  for (let x = -3; x < w + 3; x += 10) {
    const postTop = backEdge - 8 * size + Math.sin((x / w) * 7) * 1.6;
    rect(x, postTop, 2, 8 * size, light.hillNear);
    rect(x, postTop + 2, 10, 2, light.hillNear);
  }
  shape(
    [
      [0, backEdge + 1],
      [w * 0.22, backEdge - 2],
      [w * 0.51, backEdge + 2],
      [w * 0.75, backEdge],
      [w, backEdge + 2],
      [w, h],
      [0, h]
    ],
    light.ground
  );
  shape(
    [
      [0, floorY + 12 * size],
      [w * 0.16, floorY + 9 * size],
      [w * 0.49, floorY + 10 * size],
      [w * 0.81, floorY + 5 * size],
      [w, floorY + 9 * size],
      [w, h],
      [0, h]
    ],
    light.path
  );
  ctx.save();
  ctx.globalAlpha = 0.4;
  for (let i = 0; i < Math.round(w * 0.8); i++) {
    rect(
      random() * w,
      backEdge + random() * (h - backEdge),
      1 + random() * 3,
      1,
      i % 3 ? light.ground : light.shadow
    );
  }
  ctx.restore();

  const wood = "#966e58",
    timber = "#685044",
    woodSun = "#c68e73",
    darkWood = "#493f37";
  const mint = "#77bcb0",
    mintDark = "#3d7374",
    coral = "#cc8576";
  function clubhouse() {
    oval(42, 78, 46, 4, light.shadow);
    tree(3, 43, 1.25, light.trees, light.hillNear);
    rect(16, 49, 4, 26, timber);
    rect(40, 47, 4, 29, darkWood);
    line(20, 70, 39, 52, timber, 2);
    // The off-centre, boarded-up wall leaves an open doorway onto the slide deck.
    rect(9, 29, 33, 23, timber);
    for (let y = 30; y < 51; y += 4) {
      rect(10, y, 30, 3, wood);
      rect(11, y, 20, 1, woodSun);
    }
    rect(14, 32, 15, 13, darkWood);
    rect(16, 34, 11, 9, "#8a8b89");
    ctx.save();
    ctx.globalAlpha = light.lampGlow;
    rect(16, 34, 11, 9, "#ffcc81");
    ctx.restore();
    rect(21, 34, 1, 9, timber);
    rect(16, 38, 11, 1, timber);
    rect(13, 44, 17, 2, woodSun);
    rect(33, 33, 7, 18, darkWood);
    rect(44, 28, 3, 23, woodSun);
    rect(54, 40, 2, 12, wood);
    rect(43, 39, 14, 2, woodSun);
    rect(5, 51, 54, 4, timber);
    rect(5, 50, 54, 2, woodSun);
    rect(7, 14, 1, 14, woodSun);
    // A fabric pennant, striped roof and string of lights mark the clubhouse.
    rect(23, 2, 2, 15, woodSun);
    shape(
      [
        [25, 3],
        [38, 5],
        [30, 7],
        [25, 9]
      ],
      coral
    );
    shape(
      [
        [2, 29],
        [19, 13],
        [36, 11],
        [52, 27],
        [51, 30],
        [2, 32]
      ],
      darkWood
    );
    shape(
      [
        [4, 28],
        [20, 15],
        [35, 13],
        [49, 26]
      ],
      mintDark
    );
    shape(
      [
        [11, 24],
        [22, 14],
        [34, 12],
        [42, 20]
      ],
      mint
    );
    line(6, 28, 49, 26, "#a3c2ac", 2);
    for (const [x, y] of [
      [10, 31],
      [17, 32],
      [24, 32],
      [31, 31],
      [38, 30],
      [45, 29]
    ]) {
      rect(x, y, 2, 2, "#d1a780");
      ctx.save();
      ctx.globalAlpha = light.lampGlow;
      rect(x, y, 2, 2, "#ffe5aa");
      ctx.restore();
    }
    // Ladder and wavy slide, with the side rail kept visible against the ground.
    line(5, 54, 0, 76, woodSun, 2);
    line(12, 54, 7, 76, woodSun, 2);
    for (let i = 0; i < 5; i++) rect(5 - i, 55 + i * 4, 7, 1, wood);
    const slide = [
      [48, 48],
      [56, 48],
      [62, 52],
      [68, 60],
      [74, 66],
      [80, 68],
      [87, 68],
      [89, 71],
      [85, 73],
      [77, 73],
      [70, 70],
      [63, 65],
      [56, 57],
      [51, 55],
      [48, 55]
    ];
    shape(slide, mintDark);
    const rim = [
      [49, 48],
      [56, 48],
      [62, 52],
      [68, 60],
      [74, 65],
      [81, 68],
      [88, 68]
    ];
    for (let i = 1; i < rim.length; i++) line(...rim[i - 1], ...rim[i], mint, 2);
    line(53, 48, 53, 43, mintDark, 2);
    line(53, 43, 56, 41, mint, 2);
    line(56, 41, 58, 45, mint, 2);
    // A chair waits in the shade beneath the clubhouse.
    rect(23, 61, 6, 8, mintDark);
    rect(23, 67, 12, 3, mint);
    rect(24, 70, 2, 6, mintDark);
    rect(32, 70, 2, 6, mintDark);
  }

  function swings() {
    oval(48, 71, 47, 4, light.shadow);
    line(20, 18, 32, 69, mintDark, 3);
    line(77, 18, 89, 68, mintDark, 3);
    line(20, 18, 6, 70, timber, 4);
    line(77, 18, 63, 70, timber, 4);
    line(21, 18, 8, 69, woodSun, 2);
    line(78, 18, 65, 69, woodSun, 2);
    line(13, 52, 28, 52, mintDark, 2);
    line(71, 52, 85, 52, mintDark, 2);
    rect(17, 16, 65, 5, mintDark);
    rect(18, 16, 63, 2, mint);
    for (const [x, shift, seatColor] of [
      [32, -2, coral],
      [54, 2, mint]
    ]) {
      rect(x, 20, 2, 3, "#c0ae8d");
      rect(x + 10, 20, 2, 3, "#c0ae8d");
      line(x + 1, 22, x + shift, 53, "#d9bca0");
      line(x + 11, 22, x + shift + 12, 53, "#d9bca0");
      rect(x + shift - 1, 54, 15, 3, darkWood);
      rect(x + shift, 53, 13, 2, seatColor);
    }
    // Loose pennants hang on their own string above the crossbar.
    const wire = [
      [19, 8],
      [33, 11],
      [49, 12],
      [66, 11],
      [80, 8]
    ];
    for (let i = 1; i < wire.length; i++) line(...wire[i - 1], ...wire[i], timber);
    rect(19, 8, 2, 9, timber);
    rect(79, 8, 2, 9, timber);
    [
      [26, 10, coral],
      [39, 12, mint],
      [52, 12, "#d5b376"],
      [65, 11, coral],
      [73, 9, mint]
    ].forEach(([x, y, col]) => {
      shape(
        [
          [x, y],
          [x + 5, y + 1],
          [x + 2, y + 6]
        ],
        col
      );
    });
  }
  place(Math.max(3, w * 0.035), floorY - 78 * size, size, clubhouse);
  place(w - 98 * size - w * 0.015, floorY - 72 * size, size, swings);

  // Chalk hopscotch on the front edge of the play yard, receding toward the fort.
  place(w * (compact ? 0.27 : 0.19), floorY + 7 * size, size, () => {
    ctx.save();
    ctx.globalAlpha = 0.65;
    for (let row = 0; row < 4; row++) {
      const y = row * 4,
        width = 5 + row;
      for (const center of row % 2 ? [-width / 2, width / 2] : [0]) {
        const x = center + row * 0.8;
        line(x - width / 2, y, x + width / 2, y, "#ddc0ad");
        line(x - width / 2, y, x - width / 2 + 1, y + 4, "#ddc0ad");
        line(x + width / 2, y, x + width / 2 + 1, y + 4, "#ddc0ad");
        line(x - width / 2 + 1, y + 4, x + width / 2 + 1, y + 4, "#ddc0ad");
      }
    }
    rect(11, 18, 3, 1, mint);
    rect(14, 20, 2, 1, coral);
    ctx.restore();
  });
}

export function PlaygroundBackdrop() {
  const canvas = useRef(null);
  const light = usePlaygroundLight();
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element?.parentElement) return;
    const draw = () => paintPlayground(element, light);
    draw();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", draw);
      return () => window.removeEventListener("resize", draw);
    }
    const observer = new ResizeObserver(draw);
    observer.observe(element.parentElement);
    return () => observer.disconnect();
  }, [light]);
  return (
    <>
      <canvas
        ref={canvas}
        className="game-avatar-stage__landscape"
        aria-hidden="true"
        data-time-of-day={light.period}
      />
      <div
        className="game-avatar-stage__mist"
        aria-hidden="true"
        style={{ "--sky-shade": 0.12 + 0.6 * light.sunOpacity }}
      />
      <div
        className="game-avatar-stage__fireflies"
        aria-hidden="true"
        style={{ "--firefly-opacity": light.starOpacity }}
      >
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
    </>
  );
}
