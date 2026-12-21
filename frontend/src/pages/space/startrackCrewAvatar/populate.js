import { Group, InstancedBufferAttribute, InstancedMesh, Vector3 } from "three";
import { createCrewRows } from "./crewRows";
import { loadSimplifier } from "../loadSimplifier";
import { createCrewDetail } from "./crewDetail.js";
import presets from "./presets.json";
import { createStaticStudioCharacter, createStaticStudioResources } from "../../../../public/sparring-arena/src/walking-characters.js";

const wave = { rightSpread: 2.22, rightArm: -0.28, rightElbow: -0.38, leftSpread: -0.18, lean: 0.08 };
const poses = {
  wave,
  "tilted-wave": { ...wave, headRoll: 0.06 },
  lap: { seated: 1, lap: 1, forwardLean: 0.05, leftArm: -0.36, rightArm: -0.36, leftElbow: -0.49,
    rightElbow: -0.49, leftSpread: -0.22, rightSpread: 0.22, leftGrip: 0.65, rightGrip: 0.65 },
  sit: { seated: 1, forwardLean: 0.13, leftArm: -0.65, rightArm: -0.65, leftElbow: -0.29, rightElbow: -0.29 },
  lean: { fallRoll: -0.18, lean: -0.09, head: -0.07, leftSpread: -0.37, rightSpread: 0.82 },
  side: { fallRoll: -Math.PI / 2, rightSpread: 0.28, leftSpread: -0.24 },
  inverted: { fallRoll: Math.PI - 0.29, leftSpread: -0.22, rightSpread: 0.34 },
  "diagonal-inverted": { fallRoll: -2.63, leftSpread: -0.3, rightSpread: 0.46 },
  slide: { fallRoll: -1.15, rightSpread: 1.42, leftSpread: -1.2, leftKick: 0.42 },
};

function addFigure(group, { id, x, y, z, scale }, textureScale, staticParts, resources) {
  const studio = presets[id];
  const pose = poses[studio.pose] ?? {};
  const avatar = new Group();
  avatar.name = "startrack-crew-avatar";
  avatar.userData.characterId = id;
  const seated = pose.seated ? -0.45 * scale : 0;
  const tilted = { side: 0.06, slide: 0.10, inverted: 0.66, "diagonal-inverted": 0.53 }[studio.pose] ?? 0;
  const edge = pose.seated ? 0.12 : 0;
  avatar.userData.releaseExhibit = createStaticStudioCharacter(avatar, studio,
    new Vector3(x, y + seated + tilted, z + edge), scale, pose, textureScale, staticParts, resources);
  avatar.traverse(mesh => {
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
  });
  group.add(avatar);
  return avatar;
}

function batchStaticParts(group, parts) {
  const visible = parts.filter(mesh => mesh.count > 0);
  if (visible.length < 2) return;
  const count = visible.reduce((total, mesh) => total + mesh.count, 0);
  const [first] = visible;
  if (first.userData.faceTexture) {
    // Only pay for a multi-texture program on a sizeable row. One head per
    // instance, in the same order as the transforms and skin colors below.
    if (count < 4 || count !== visible.length) return;
    first.material.userData.exhibitFaces = visible.map(mesh => mesh.userData.faceTexture);
    first.material.defines = { ...first.material.defines, EXHIBIT_FACES: count };
    first.material.needsUpdate = true;
  }
  const batch = new InstancedMesh(first.geometry, first.material, count);
  batch.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const bends = first.geometry.hasAttribute("limbBend") ? new InstancedBufferAttribute(new Float32Array(count), 1) : null;
  // Static character matrices already include their position on the bench.
  let offset = 0;
  for (const mesh of visible) {
    batch.instanceMatrix.array.set(mesh.instanceMatrix.array.subarray(0, mesh.count * 16), offset * 16);
    batch.instanceColor.array.set(mesh.instanceColor.array.subarray(0, mesh.count * 3), offset * 3);
    if (bends) bends.array.set(mesh.geometry.attributes.limbBend.array.subarray(0, mesh.count), offset);
    offset += mesh.count;
    mesh.removeFromParent();
  }
  // Each limb has its own geometry wrapper. The first now belongs to this batch.
  if (bends) batch.geometry.setAttribute("limbBend", bends);
  batch.userData.avatarMaterial = first.userData.avatarMaterial;
  batch.userData.releaseExhibit = () => {
    batch.removeFromParent();
    batch.dispose();
  };
  group.add(batch);
  return batch;
}

export async function populateStartrackCrew(group, positions, textureScale, render) {
  // The optional optimiser must never delay the first figures on a slow connection.
  let simplifier;
  loadSimplifier().then(module => { simplifier = module; });
  await new Promise(requestAnimationFrame);
  if (group.userData.exhibitDisposed) return;
  const resources = createStaticStudioResources();
  const bench = group.parent ?? group;
  const detail = createCrewDetail(resources.shapes, bench);
  const rows = createCrewRows(group);
  bench.userData.updateCrewRows = rows.update;
  bench.userData.updateCrewDetail = detail.update;
  group.userData.releaseExhibit = () => {
    delete bench.userData.updateCrewDetail;
    delete bench.userData.updateCrewRows;
    rows.dispose();
    detail.dispose();
    resources.dispose();
  };

  // Build one figure per frame, batching neighbours so close-ups still cull off-camera rows.
  const staticParts = new Map();
  const neighbours = [];
  const programs = new Map();
  const materials = new Map();
  // Group opaque draws across figures by shader, retaining transparent depth order.
  function register(mesh) {
    detail.add(mesh);
    const material = mesh.material;
    if (!material || material.transparent || Array.isArray(material)) return;
    const key = [material.type, material.customProgramCacheKey(), mesh.isInstancedMesh,
      material.defines?.EXHIBIT_FACES].join("/");
    if (!programs.has(key)) programs.set(key, programs.size + 1);
    // Keep these opaque batches between ordinary geometry and outlines (order 1).
    mesh.renderOrder = programs.get(key) / 1000;
  }
  for (const [index, figure] of positions.entries()) {
    await new Promise(requestAnimationFrame);
    if (group.userData.exhibitDisposed) return;
    const avatar = addFigure(group, figure, textureScale, staticParts, resources);
    neighbours.push(avatar);
    detail.prepareShape(simplifier);
    detail.prepareHair(avatar, simplifier);
    // Break at steps and gaps so a cached view only covers nearby figures.
    const next = positions[index + 1];
    if (neighbours.length === 7 || !next || next.y !== figure.y || Math.abs(next.x - figure.x) > 1.3) {
      const objects = [...neighbours];
      for (const [key, parts] of staticParts) {
        const batch = batchStaticParts(group, parts);
        if (batch) {
          if (!batch.material.userData.exhibitFaces) {
            if (!materials.has(key)) materials.set(key, batch.material);
            batch.material = materials.get(key);
          }
          register(batch);
          objects.push(batch);
        }
      }
      for (const avatar of neighbours) avatar.children.forEach(register);
      rows.add(objects, neighbours.length, neighbours.length >= 2 && positions.length > 7);
      staticParts.clear();
      neighbours.length = 0;
      render();
    }
  }
}
