import * as THREE from "three";

const pixelsPerMetre = 18;

// These profiles are extruded on the XY plane and then rotated flat by the model.
function traceSeat(context, mesh) {
  const point = new THREE.Vector3();
  const outline = mesh.geometry.parameters.shapes.getPoints(24);
  for (const [index, { x, y }] of outline.entries()) {
    point.set(x, 0, -y).applyMatrix4(mesh.matrixWorld);
    if (index === 0) context.moveTo(point.x, point.z);
    else context.lineTo(point.x, point.z);
  }
  context.closePath();
}

function bakeContacts(context, contacts, root) {
  const pose = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const seats = [];
  context.beginPath();
  for (const { x, z, width, depth, yaw } of contacts) {
    context.save();
    context.translate(x, z);
    context.rotate(-yaw);
    context.rect(-width / 2, -depth / 2, width, depth);
    context.restore();
  }
  root.traverse(mesh => {
    if (mesh.name === "curved-bench-seat" || (mesh.name === "cowork-curved-bench" && mesh.position.y < 0.1)) {
      seats.push(mesh);
    }
    if (mesh.name !== "bench-post" || !mesh.isInstancedMesh) return;
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, pose);
      pose.premultiply(mesh.matrixWorld);
      const { x, z } = position.setFromMatrixPosition(pose);
      context.moveTo(x + 0.075, z);
      context.arc(x, z, 0.075, 0, 2 * Math.PI);
    }
  });

  // A tight contact edge and a wider penumbra keep thin supports grounded at a distance.
  context.fillStyle = "#000";
  context.shadowColor = "rgba(0,0,0,0.75)";
  context.shadowBlur = 0.42 * pixelsPerMetre;
  context.fill();
  context.shadowBlur = 0.12 * pixelsPerMetre;
  context.fill();

  // Offset the solid silhouettes off the canvas and keep just the soft shadows.
  context.save();
  context.translate(-context.canvas.width / pixelsPerMetre, 0);
  context.shadowOffsetX = context.canvas.width;
  context.shadowColor = "rgba(0,0,0,0.66)";
  context.shadowBlur = 0.85 * pixelsPerMetre;
  context.beginPath();
  for (const seat of seats) traceSeat(context, seat);
  context.fill();
  context.restore();
}

export function bakeFloorLighting(bounds, contacts, root, lights) {
  const canvas = document.createElement("canvas");
  const width = bounds.maxX - bounds.minX, depth = bounds.maxZ - bounds.minZ;
  canvas.width = Math.ceil(width * pixelsPerMetre);
  canvas.height = Math.ceil(depth * pixelsPerMetre);
  const context = canvas.getContext("2d");
  if (!context) return null;

  // R holds contact shadows. G and B hold the broad floor and tighter overhead light pools.
  context.fillStyle = "#f00";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(canvas.width / width, canvas.height / depth);
  context.translate(-bounds.minX, -bounds.minZ);
  bakeContacts(context, contacts, root);
  context.shadowColor = "transparent";
  // Roll off overlapping lamps gradually instead of clipping the low corridor ceiling to full brightness.
  context.globalCompositeOperation = "screen";
  const pool = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  // Let adjacent pools overlap on the floor while keeping the narrow ceiling highlights.
  pool.addColorStop(0, "#00ccff");
  pool.addColorStop(0.18, "#00bb79");
  pool.addColorStop(0.38, "#007b20");
  pool.addColorStop(0.60, "#003600");
  pool.addColorStop(0.8, "#000d00");
  pool.addColorStop(1, "#000000");
  context.fillStyle = pool;
  for (const { x, y, z } of lights) {
    context.save();
    context.translate(x, z);
    context.scale(y * 1.25, y * 1.45);
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = "startrack-floor-lighting";
  texture.flipY = false;
  return texture;
}
