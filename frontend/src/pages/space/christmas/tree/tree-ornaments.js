import * as THREE from "three";
import { christmasOrnaments } from "../../../../features/group-space/christmasOrnaments.js";
import { createLetterAsset, createLetterRim } from "./tree-letter-asset.js";

const TAU = Math.PI * 2;

export function makeSlots(tree, model = "kaykit") {
  tree.updateWorldMatrix(true, true);
  const treeBounds = new THREE.Box3().setFromObject(tree);
  const reach =
    model === "kaykit"
      ? 1.7
      : Math.max(
          Math.abs(treeBounds.min.x),
          Math.abs(treeBounds.max.x),
          Math.abs(treeBounds.min.z),
          Math.abs(treeBounds.max.z)
        ) *
          1.48 +
        0.1;
  const slots = [],
    ray = new THREE.Raycaster();
  const meshes = [],
    foliage = [];
  const foliageNames = /branch|needles?|foliage/i;
  tree.traverse((obj) => {
    if (!obj.isMesh || obj.name === "tree-string-lights") return;
    // Yard trees move and scale after slots are built. Keep ray probes in normalized tree space.
    const probe = obj.clone(false);
    probe.matrixWorld.copy(obj.matrixWorld);
    meshes.push(probe);
    if (
      !/glow/i.test(obj.material?.name || "") &&
      (model === "kaykit" || foliageNames.test(obj.name))
    )
      foliage.push(probe);
  });
  const pickMeshes = foliage.length ? foliage : meshes;
  const texturePixels = new Map();
  if (model === "kaykit")
    for (const mesh of pickMeshes) {
      const texture = mesh.material.map;
      if (!texture?.image || texturePixels.has(texture)) continue;
      const canvas = document.createElement("canvas");
      canvas.width = texture.image.width;
      canvas.height = texture.image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(texture.image, 0, 0);
      texturePixels.set(texture, {
        pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
        width: canvas.width,
        height: canvas.height
      });
    }
  function foliageHit(hit) {
    if (model !== "kaykit") return true;
    const texture = hit.object.material.map,
      image = texturePixels.get(texture);
    if (!image || !hit.uv) return true;
    const x = Math.min(image.width - 1, Math.max(0, Math.floor(hit.uv.x * image.width)));
    const v = texture.flipY ? 1 - hit.uv.y : hit.uv.y;
    const y = Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height)));
    const offset = (y * image.width + x) * 4;
    const [red, green, blue] = image.pixels.slice(offset, offset + 3);
    return green > red * 1.1 && green > blue * 1.1;
  }
  function surfaceAt(angle, y, foliageOnly = true) {
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    ray.set(new THREE.Vector3(reach * dx, y, reach * dz), new THREE.Vector3(-dx, 0, -dz));
    const hits = ray.intersectObjects(foliageOnly ? pickMeshes : meshes, false);
    return (foliageOnly ? hits.find(foliageHit) : hits[0])?.point;
  }
  function attachmentAt(angle, y) {
    for (const offset of [0, 0.04, -0.04, 0.08, -0.08, 0.14, -0.14, 0.22, -0.22]) {
      const point = surfaceAt(angle, y + offset);
      if (point) return point;
    }
    // A narrow tip can sit between ray samples; its closest foliage vertex still gives a real contact.
    const candidate = new THREE.Vector3(),
      nearest = new THREE.Vector3();
    let distance = Infinity;
    for (const mesh of pickMeshes) {
      const positions = mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        candidate.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        const angular = Math.atan2(candidate.x, candidate.z) - angle;
        const score = (candidate.y - y) ** 2 + Math.sin(angular / 2) ** 2 * 4;
        if (score < distance) {
          distance = score;
          nearest.copy(candidate);
        }
      }
    }
    return nearest;
  }
  function slopeAt(angle, point) {
    const below = surfaceAt(angle, point.y - 0.18);
    if (!below) return 0;
    const outward = (below.x - point.x) * Math.sin(angle) + (below.z - point.z) * Math.cos(angle);
    return Math.atan(THREE.MathUtils.clamp(outward / 0.18, 0, 1.1));
  }
  function letterAttachment(angle, point, width, height, standalone) {
    const radius = Math.hypot(point.x, point.z),
      side = 0.28 / Math.max(0.35, radius);
    let best = null;
    for (const turn of standalone ? [0] : [side, -side, side * 1.65, -side * 1.65])
      for (const rise of standalone ? [0] : [0, -0.12, 0.12]) {
        const candidateAngle = angle + turn;
        const contact = standalone ? point : attachmentAt(candidateAngle, point.y + rise);
        const lean = slopeAt(candidateAngle, contact),
          sine = Math.sin(lean),
          cosine = Math.cos(lean);
        let intrusion = 0;
        for (const horizontal of [-0.44, 0, 0.44])
          for (const vertical of [-0.44, 0, 0.44]) {
            const x = horizontal * width,
              y = -0.045 - height / 2 + vertical * height;
            const depth = -sine * y + 0.025 * cosine;
            const world = new THREE.Vector3(
              contact.x + Math.cos(candidateAngle) * x + Math.sin(candidateAngle) * depth,
              contact.y + cosine * y + 0.025 * sine,
              contact.z - Math.sin(candidateAngle) * x + Math.cos(candidateAngle) * depth
            );
            const hit = surfaceAt(Math.atan2(world.x, world.z), world.y, false);
            if (hit)
              intrusion = Math.max(
                intrusion,
                Math.hypot(hit.x, hit.z) - Math.hypot(world.x, world.z)
              );
          }
        const clearance = Math.max(0.025, intrusion / cosine + 0.025);
        const score =
          Math.max(0, clearance - 0.1) * 12 +
          clearance +
          Math.abs(rise) * 0.12 +
          Math.abs(turn) * 0.02;
        if (!best || score < best.score)
          best = {
            point: contact,
            angle: candidateAngle,
            lean,
            clearance: Math.min(0.14, clearance),
            score
          };
      }
    return best;
  }
  const levels = [
    [0.79, 18, "bottom"],
    [1.16, 17, "bottom"],
    [1.56, 16, "middle"],
    [1.94, 14, "middle"],
    [2.32, 12, "middle"],
    [2.7, 9, "top"],
    [3.02, 7, "top"],
    [3.3, 3, "top"]
  ];
  levels.forEach(([y, count, band], row) => {
    for (let i = 0; i < count; i++) {
      const angle = ((i + (row % 2) * 0.5) * TAU) / count + row * 0.09;
      const point = attachmentAt(angle, y);
      let letterMount, standaloneLetterMount;
      slots.push({
        id: "r" + (row + 1) + "-" + String(i + 1).padStart(2, "0"),
        band,
        angle,
        point,
        lean: slopeAt(angle, point),
        row,
        index: i,
        getLetterMount(width, height, standalone) {
          if (standalone) {
            return (standaloneLetterMount ??= letterAttachment(angle, point, width, height, true));
          }
          return (letterMount ??= letterAttachment(angle, point, width, height));
        }
      });
    }
  });
  return slots;
}

export function createTreeDecorations(parent, slots, library, { highlightLetters = false } = {}) {
  // A larger yard tree spreads out its slots without enlarging everything hung from them.
  const letterScale = Math.min(1, 1.35 / parent.scale.x);
  const ornamentScale = letterScale * 0.72;
  const byId = new Map(slots.map((slot) => [slot.id, slot]));
  const ornaments = new THREE.Group();
  ornaments.name = "player-tree-decorations";
  parent.add(ornaments);
  const bulbs = new Map();
  const stringLightMaterial = parent.getObjectByName("tree-string-lights")?.material;
  const stringLightIntensity = stringLightMaterial?.emissiveIntensity;
  library.light?.traverse((node) => {
    if (!node.isMesh) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material.emissive?.getHex()) bulbs.set(material, material.emissiveIntensity);
    }
  });
  const stemGeometry = new THREE.CylinderGeometry(0.004, 0.004, 1, 6);
  const hookGeometry = new THREE.TorusGeometry(0.034, 0.006, 6, 12);
  const hookMaterial = new THREE.MeshStandardMaterial({
    color: 0xe6bd72,
    roughness: 0.35,
    metalness: 0.15
  });
  const letterAsset = createLetterAsset();
  const letterBounds = new THREE.Box3().setFromObject(letterAsset);
  const letterSize = letterBounds.getSize(new THREE.Vector3());
  const rimAsset = highlightLetters ? createLetterRim(letterSize.x, letterSize.y) : null;

  const glowingMaterials = new Map();
  const originalMaterials = new WeakMap();

  function glowMaterial(material) {
    if (!material.emissive) return material;
    if (!glowingMaterials.has(material)) {
      const glow = material.clone();
      glow.emissive.set(0xffbc61);
      glow.emissiveIntensity = 0.48;
      glowingMaterials.set(material, glow);
    }
    return glowingMaterials.get(material);
  }

  function cord(parent, from, to) {
    const direction = to.clone().sub(from);
    const thread = new THREE.Mesh(stemGeometry, hookMaterial);
    thread.name = "short-hanging-thread";
    thread.position.copy(from).addScaledVector(direction, 0.5);
    thread.scale.y = direction.length();
    thread.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(thread);
  }
  function hangLetter(anchor, slot, standalone = false) {
    const attachment = slot.getLetterMount(letterSize.x * letterScale, letterSize.y * letterScale, standalone);
    const mount = new THREE.Group();
    mount.name = "letter-branch-contact";
    mount.position.copy(attachment.point).sub(slot.point);
    mount.rotation.set(-attachment.lean, attachment.angle, 0, "YXZ");
    const letter = letterAsset.clone(true);
    letter.scale.multiplyScalar(letterScale);
    letter.position.set(
      -(letterBounds.min.x + letterBounds.max.x) * letterScale / 2,
      -0.045 - letterBounds.max.y * letterScale,
      attachment.clearance - letterBounds.min.z * letterScale
    );
    const tie = new THREE.Vector3(0, -0.045, letter.position.z);
    cord(mount, new THREE.Vector3(), tie);
    mount.add(letter);
    anchor.add(mount);
    let rim;
    if (rimAsset) {
      rim = new THREE.Mesh(rimAsset.geometry, rimAsset.idle);
      rim.position.copy(letter.position);
      rim.scale.setScalar(letterScale);
      rim.visible = false;
      mount.add(rim);
    }
    return { letter, rim };
  }

  function setDecorations(list = []) {
    ornaments.clear();
    const occupied = new Map();
    for (const item of list) {
      const s = byId.get(item.slot);
      if (!s || !Object.hasOwn(christmasOrnaments, item.type)) continue;
      const anchor = new THREE.Group();
      anchor.position.copy(s.point);
      const hasLetter = typeof item.message === "string" && Boolean(item.message.trim());
      if (item.type === "letter") {
        ornaments.add(anchor);
        const { letter, rim } = hangLetter(anchor, s, true);
        const center = letter.getWorldPosition(new THREE.Vector3());
        occupied.set(item.slot, { center, modelCenter: center, model: letter, hasLetter, letter, rim });
        continue;
      }
      const source = library[item.type];
      if (!source) continue;
      const height = christmasOrnaments[item.type].height;
      const obj = source.clone(true),
        box = new THREE.Box3().setFromObject(obj),
        size = box.getSize(new THREE.Vector3());
      const scale = height / size.y;
      const mount = new THREE.Group();
      mount.name = "ornament-branch-contact";
      mount.rotation.set(-s.lean, s.angle, 0, "YXZ");
      mount.scale.setScalar(ornamentScale);
      anchor.add(mount);
      obj.scale.multiplyScalar(scale);
      obj.position.set(
        (-(box.min.x + box.max.x) * scale) / 2,
        -box.max.y * scale - 0.055,
        (-(box.min.z + box.max.z) * scale) / 2 + 0.035
      );
      mount.add(obj);
      const hook = new THREE.Mesh(hookGeometry, hookMaterial);
      hook.position.set(0, -0.027, 0.035);
      mount.add(hook);
      cord(mount, new THREE.Vector3(), new THREE.Vector3(0, -0.025, 0.035));
      ornaments.add(anchor);
      const { letter, rim } = hasLetter ? hangLetter(anchor, s) : {};
      const modelCenter = mount.localToWorld(new THREE.Vector3(0, -0.055 - height / 2, 0.035));
      const center = letter ? letter.getWorldPosition(new THREE.Vector3()) : modelCenter;
      occupied.set(item.slot, { center, modelCenter, model: obj, hasLetter, letter, rim });
    }
    return occupied;
  }

  return {
    animateLights(seconds) {
      if (stringLightMaterial) {
        stringLightMaterial.emissiveIntensity = stringLightIntensity * (.78 + Math.sin(seconds * 1.55) * .2);
      }
      const flicker = 0.84 + Math.sin(seconds * 2.6) * 0.16;
      for (const [material, intensity] of bulbs) {
        material.emissiveIntensity = intensity * flicker;
      }
    },
    setDecorations,
    setOrnamentHighlight(ornament, highlighted) {
      if (ornament.model === ornament.letter || Boolean(ornament.highlighted) === highlighted) return;
      ornament.highlighted = highlighted;
      ornament.model.traverse((node) => {
        if (!node.isMesh) return;
        if (!originalMaterials.has(node)) originalMaterials.set(node, node.material);
        const material = originalMaterials.get(node);
        node.material = !highlighted ? material : Array.isArray(material) ? material.map(glowMaterial) : glowMaterial(material);
      });
    },
    setLetterRim(ornament, visible, highlighted) {
      if (!ornament.rim) return;
      ornament.rim.visible = visible;
      ornament.rim.material = highlighted ? rimAsset.active : rimAsset.idle;
    },
    dispose() {
      ornaments.clear();
      ornaments.removeFromParent();
      stemGeometry.dispose();
      hookGeometry.dispose();
      hookMaterial.dispose();
      for (const material of glowingMaterials.values()) material.dispose();
      if (rimAsset) {
        rimAsset.geometry.dispose();
        rimAsset.idle.map.dispose();
        rimAsset.idle.dispose();
        rimAsset.active.dispose();
      }
      const letterResources = new Set();
      letterAsset.traverse((node) => {
        if (!node.isMesh) return;
        letterResources.add(node.geometry);
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
          letterResources.add(material);
          if (material.map) letterResources.add(material.map);
        }
      });
      for (const resource of letterResources) resource.dispose();
    }
  };
}
