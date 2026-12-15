import * as THREE from "three";

function drawHolly(context, x, y, side) {
  for (const bend of [-1, 1]) {
    context.fillStyle = bend < 0 ? "#548866" : "#397354";
    context.beginPath();
    context.moveTo(x, y);
    context.bezierCurveTo(x + side * 22, y + bend * 34, x + side * 57, y + bend * 17, x + side * 74, y + bend * 27);
    context.bezierCurveTo(x + side * 61, y + bend * 3, x + side * 46, y - bend * 19, x, y);
    context.fill();
  }
  context.fillStyle = "#d95c56";
  for (const [dx, dy] of [[0, 0], [13, -7], [12, 9]]) {
    context.beginPath();
    context.arc(x - side * dx, y + dy, 8, 0, Math.PI * 2);
    context.fill();
  }
}

export function createChristmasTreeSign({ x, y, z, rotation }) {
  const group = new THREE.Group();
  group.name = "christmas-tree-sign";
  group.position.set(x, y, z);
  group.rotation.y = rotation;

  const wood = new THREE.MeshStandardMaterial({ color: "#78392f", roughness: .9 });
  const snow = new THREE.MeshStandardMaterial({ color: "#e4f3fc", roughness: 1 });
  function box(material, width, height, depth, x, y, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
  for (const side of [-1, 1]) box(wood, .22, 1.85, .21, side * 1.29, .925, -.12);
  box(wood, 3.50, 1.54, .20, 0, 2.24);
  box(snow, 3.58, .075, .27, 0, 3.035);

  const bulbGeometry = new THREE.SphereGeometry(.055, 10, 8);
  const light = new THREE.MeshBasicMaterial({ color: "#ffdb87", toneMapped: false });
  const cablePoints = Array.from({ length: 11 }, (_, index) => {
    const x = (index - 5) * .31;
    return new THREE.Vector3(x, 2.94 + .023 * x ** 2, .145);
  });
  const cable = new THREE.BufferGeometry().setFromPoints(cablePoints);
  group.add(new THREE.Line(cable, new THREE.LineBasicMaterial({ color: "#3d3326" })));
  const bulbs = new THREE.InstancedMesh(bulbGeometry, light, cablePoints.length);
  const placement = new THREE.Matrix4();
  cablePoints.forEach(({ x, y, z }, index) => bulbs.setMatrixAt(index, placement.makeTranslation(x, y, z)));
  group.add(bulbs);

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 444;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.42, 1.48), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.name = "christmas-tree-sign-face";
  face.position.set(0, 2.24, .105);
  group.add(face);

  let lastReadOnly;
  function update(readOnly) {
    if (lastReadOnly === readOnly) return;
    lastReadOnly = readOnly;
    context.fillStyle = "#17382f";
    context.fillRect(0, 0, 1024, 444);
    context.strokeStyle = "#e4bb6d";
    context.lineWidth = 6;
    context.strokeRect(18, 18, 988, 408);
    drawHolly(context, 130, 94, -1);
    drawHolly(context, 894, 94, 1);

    context.textAlign = "center";
    context.fillStyle = "#ffe0a1";
    context.font = "700 66px sans-serif";
    context.fillText("✦", 512, 108);
    context.fillStyle = "#fff4d9";
    context.font = "800 120px sans-serif";
    context.fillText("트리 꾸미기", 512, 238, 896);
    context.font = "600 55px sans-serif";
    context.fillText(readOnly ? "모임원이 장식을 달고" : "장식을 달아 보세요", 512, 320, 896);
    context.fillText(readOnly ? "편지를 써서 거는 트리예요" : "편지를 써서 걸 수도 있어요", 512, 388, 896);
    texture.needsUpdate = true;
  }
  update(false);
  return { group, update };
}
