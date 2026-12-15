import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { findChristmasDiscoveryPlacement, findSnowmanWinner } from "../../../features/group-space/christmasPlacement.js";
import { disposeObject } from "../roomModels";
import { models } from "./tree/tree-assets";
import { makeSlots, createTreeDecorations } from "./tree/tree-ornaments";
import { createTreeSnowGlow } from "./tree/tree-snow-glow";
import { createChristmasNoticeBoard, NOTICE_BOARD_SIZE } from "./christmasNoticeBoard";
import { createChristmasTreeSign } from "./christmasTreeSign";
import { createChristmasGiftGlow } from "./christmasGiftGlow";
import { highlightRadius, indexProximityHighlights } from "../proximityHighlights.js";
import { drawSnowmanDetails } from "./christmasSnowmanDetails";
import { createChristmasFireworks } from "./christmasFireworks";
import { CHRISTMAS_GIFT_IGNITION_MS } from "../roomPlayTiming.js";

const COLORS = { red: "#b73847", blue: "#287ac5", green: "#408661", yellow: "#eabd51", purple: "#8970b8" };
const LABELS = { tree: "트리 꾸미기", gift: "선물 상자 찾기", snowman: "눈사람 확인하기", screen: "이벤트 현황 보기" };
const ACTIONS = { tree: "christmas_tree_open", gift: "christmas_gift_find", snowman: "christmas_snowman_check", screen: "christmas_progress_open" };
const LETTER_REACH = 24;
const LEGACY_HIGHLIGHTS = {
  "christmas:tree": 8.4, "christmas:gift": 4.2, "christmas:snowman": 4.2, "christmas:notice-board": 5.6
};
const GIFT_LID_OPEN_ANGLE = -Math.PI * .62;
const GIFT_LID_MOTION_MS = 260;
const SNOWMAN_PATCH_SIZE = 40;
const SNOWMAN_DETAIL_DISTANCE = 48;

function addMesh(parent, geometry, material, x, y, z, scale) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

// Each gift keeps its own hit target and animated lid. Join the four identical
// sides once so every box shares the same wall and ribbon geometry.
function giftSides(width, height, depth, offset) {
  const front = new THREE.BoxGeometry(width, height, depth).translate(0, 0, offset);
  const sides = [front, ...[1, 2, 3].map(turn => front.clone().rotateY(turn * Math.PI / 2))];
  const geometry = mergeGeometries(sides);
  for (const side of sides) side.dispose();
  return geometry;
}

function batchSnowmanParts(group, { paint, simplifiedShapes, star } = {}) {
  const batches = new Map();
  group.traverse((part) => {
    if (!part.isMesh) return;
    const geometry = simplifiedShapes ? simplifiedShapes.get(part.geometry) : part.geometry;
    if (!geometry || (simplifiedShapes && Math.max(part.scale.x, part.scale.y, part.scale.z) <= .2)) return;
    const material = part.geometry === star ? part.material : paint ?? part.material;
    const key = geometry.uuid + material.uuid;
    if (!batches.has(key)) batches.set(key, { geometry, material, parts: [] });
    batches.get(key).parts.push(part);
  });
  const instances = new THREE.Group();
  for (const { geometry, material, parts } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
    parts.forEach((part, index) => {
      mesh.setMatrixAt(index, part.matrixWorld);
      if (material === paint) mesh.setColorAt(index, part.material.color);
    });
    instances.add(mesh);
  }
  return instances;
}

function createSnowmen(placements, huntModels, compact) {
  const group = new THREE.Group();
  group.name = "christmas-snowmen";
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 12);
  const cone = new THREE.ConeGeometry(1, 1, 10);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const shapes = { sphere, cylinder, cone, box };
  const star = new THREE.Shape();
  for (let point = 0; point < 10; point += 1) {
    const angle = Math.PI / 2 + point * Math.PI / 5;
    const radius = point % 2 ? .08 : .18;
    if (point === 0) star.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else star.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  star.closePath();
  const starGeometry = new THREE.ShapeGeometry(star);
  const starMaterial = new THREE.MeshStandardMaterial({ color: "#efc565", emissive: "#a56b12", emissiveIntensity: .3, side: THREE.DoubleSide });
  const materials = new Map();
  function material(color) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    return materials.get(color);
  }
  for (const placement of placements) {
    const snowman = new THREE.Group();
    snowman.position.set(placement.x, placement.y, placement.z);
    snowman.rotation.y = placement.rotation ?? 0;
    const tall = placement.body === "tall";
    const scarf = COLORS[placement.scarf] ?? placement.scarf ?? COLORS.blue;
    const hatColor = placement.hatColor ?? COLORS.red;
    const white = material("#edf6fa"), dark = material("#25363e");
    if (placement.body === "compact") snowman.scale.set(1.05, .76, 1.05);
    if (placement.body === "wide") snowman.scale.set(1.22, .92, 1.16);
    if (placement.body === "stacked") {
      addMesh(snowman, sphere, white, 0, .22, 0, [.50, .25, .44]);
      addMesh(snowman, sphere, white, 0, .59, 0, [.36, .35, .34]);
    } else {
      addMesh(snowman, sphere, white, 0, .47, 0, [.45, tall ? .55 : .45, .42]);
    }
    addMesh(snowman, sphere, white, 0, 1.04, 0, [.30, .29, .29]);
    if (!placement.expression) {
      for (const x of [-.10, .10]) addMesh(snowman, sphere, dark, x, 1.10, .266, [.026, .03, .025]);
    }
    const nose = addMesh(snowman, cone, material("#e78d42"), 0, 1.03, .33, [.045, .20, .045]);
    nose.rotation.x = Math.PI / 2;
    const buttonDepth = placement.body === "stacked" ? .32 : .40;
    for (const y of [.40, .59, .73]) addMesh(snowman, sphere, dark, 0, y, buttonDepth, [.034, .034, .025]);
    addMesh(snowman, cylinder, material(scarf), 0, .83, 0, [.30, .10, .30]);
    addMesh(snowman, cylinder, material(scarf), .16, .63, .34, [.075, .36, .045]);
    if (placement.hat === "earmuffs") {
      for (const x of [-.31, .31]) addMesh(snowman, sphere, material(hatColor), x, 1.08, 0, [.10, .14, .12]);
      addMesh(snowman, cylinder, material(hatColor), 0, 1.30, 0, [.33, .055, .12]);
    } else if (placement.hat === "top") {
      addMesh(snowman, cylinder, material(hatColor), 0, 1.30, 0, [.36, .05, .33]);
      addMesh(snowman, cylinder, material(hatColor), 0, 1.45, 0, [.22, .27, .22]);
    } else if (placement.hat === "beanie") {
      addMesh(snowman, sphere, material(hatColor), 0, 1.28, 0, [.31, .19, .29]);
      addMesh(snowman, sphere, white, 0, 1.47, 0, [.08, .08, .08]);
    } else if (placement.hat === "pointed") {
      addMesh(snowman, cone, material(hatColor), 0, 1.46, 0, [.29, .44, .28]).rotation.z = -.23;
      addMesh(snowman, cylinder, white, 0, 1.26, 0, [.30, .075, .29]);
      addMesh(snowman, sphere, white, .052, 1.69, 0, [.065, .065, .065]);
    } else if (placement.hat === "beret") {
      addMesh(snowman, sphere, material(hatColor), 0, 1.32, 0, [.35, .105, .30]).rotation.z = .22;
      addMesh(snowman, cylinder, material(hatColor), -.06, 1.42, 0, [.035, .07, .035]).rotation.z = .25;
    } else if (placement.hat === "bucket") {
      addMesh(snowman, cylinder, material(hatColor), 0, 1.39, 0, [.25, .27, .25]).rotation.z = -.22;
      addMesh(snowman, cylinder, material("#4d5259"), -.025, 1.27, 0, [.27, .042, .27]).rotation.z = -.22;
    } else if (placement.hat === "helmet") {
      addMesh(snowman, sphere, material(hatColor), 0, 1.31, 0, [.32, .17, .31]);
      addMesh(snowman, cylinder, material(hatColor), 0, 1.29, .075, [.32, .065, .33]);
      addMesh(snowman, box, dark, 0, 1.35, .297, [.115, .075, .038]);
    } else if (placement.hat === "chef") {
      addMesh(snowman, cylinder, white, 0, 1.34, 0, [.25, .20, .24]);
      for (const x of [-.17, 0, .17]) addMesh(snowman, sphere, white, x, 1.49, .015, [.135, .125, .23]);
    } else if (placement.hat === "visor") {
      addMesh(snowman, sphere, material(hatColor), 0, 1.29, 0, [.31, .13, .29]);
      addMesh(snowman, sphere, material(hatColor), 0, 1.27, .24, [.28, .038, .20]);
    } else if (placement.hat === "goggles") {
      addMesh(snowman, sphere, material(hatColor), 0, 1.31, 0, [.31, .16, .29]);
      addMesh(snowman, box, dark, 0, 1.327, .278, [.43, .13, .065]);
      for (const x of [-.102, .102]) addMesh(snowman, sphere, material("#66bdc8"), x, 1.327, .321, [.087, .050, .027]);
    }
    for (const side of [-1, 1]) {
      const arm = addMesh(snowman, cylinder, material("#755544"), side * .50, .73, 0, [.035, .42, .035]);
      arm.rotation.z = side * -.85;
    }
    if (placement.prop === "star") {
      addMesh(snowman, starGeometry, starMaterial, .67, 1.01, .07);
    } else if (placement.prop === "cane") {
      addMesh(snowman, cylinder, material(COLORS.red), .66, .72, .06, [.045, .62, .045]);
      addMesh(snowman, sphere, white, .66, 1.05, .06, [.10, .09, .06]);
    } else if (placement.prop === "lantern") {
      addMesh(snowman, box, material("#f6bd60"), .66, .66, .08, [.16, .20, .16]);
      addMesh(snowman, box, dark, .66, .55, .08, [.21, .045, .21]);
      addMesh(snowman, box, dark, .66, .77, .08, [.21, .045, .21]);
      addMesh(snowman, cylinder, dark, .66, .81, .08, [.026, .08, .026]);
    } else if (placement.prop === "broom") {
      addMesh(snowman, cylinder, material("#755544"), .70, .72, .07, [.027, .73, .027]).rotation.z = -.17;
      addMesh(snowman, cone, material("#c3934d"), .63, .30, .07, [.14, .28, .09]).rotation.z = -.17;
    } else if (placement.prop === "present") {
      addMesh(snowman, box, material(scarf), .62, .77, .12, [.29, .24, .27]);
      addMesh(snowman, box, material(hatColor), .62, .77, .12, [.06, .25, .28]);
      addMesh(snowman, box, material(hatColor), .62, .77, .12, [.30, .25, .055]);
    }
    drawSnowmanDetails(placement, (shape, color, x, y, z, width, height, depth, tilt = 0, pitch = 0) => {
      const mesh = addMesh(snowman, shapes[shape], material(color), x, y, z, [width, height, depth]);
      mesh.rotation.set(pitch, 0, tilt);
    });
    group.add(snowman);
    huntModels.set(`christmas:snowman:${placement.id}`, snowman);
  }
  group.updateMatrixWorld(true);
  if (!placements.length) return group;

  const patches = new Map();
  for (const snowman of [...group.children]) {
    const x = Math.floor(snowman.position.x / SNOWMAN_PATCH_SIZE);
    const z = Math.floor(snowman.position.z / SNOWMAN_PATCH_SIZE);
    const key = `${x},${z}`;
    if (!patches.has(key)) patches.set(key, { x, z, models: new THREE.Group() });
    patches.get(key).models.add(snowman);
  }
  const paint = material("#ffffff");
  const simplifiedShapes = compact && new Map([
    [sphere, new THREE.SphereGeometry(1, 6, 4)],
    [cylinder, new THREE.CylinderGeometry(1, 1, 1, 6)],
    [cone, new THREE.ConeGeometry(1, 1, 5)],
    [box, box]
  ]);
  for (const { x, z, models } of patches.values()) {
    const near = batchSnowmanParts(models, { paint, star: starGeometry });
    if (!simplifiedShapes) {
      group.add(near);
      continue;
    }
    const lod = new THREE.LOD();
    lod.position.set((x + .5) * SNOWMAN_PATCH_SIZE, 0, (z + .5) * SNOWMAN_PATCH_SIZE);
    const far = batchSnowmanParts(models, { paint, simplifiedShapes });
    // Move the distance origin to the tile center while keeping world-space placements.
    near.position.copy(lod.position).negate();
    far.position.copy(near.position);
    lod.addLevel(near, 0);
    lod.addLevel(far, SNOWMAN_DETAIL_DISTANCE, .15);
    group.add(lod);
  }
  return group;
}

function interaction(kind, placement, width, height) {
  return { id: `christmas:${kind}:${placement.id ?? kind}`, christmasKind: kind, christmasId: placement.id ?? kind,
    feature: "christmas", action: ACTIONS[kind], name: LABELS[kind], label: LABELS[kind],
    x: placement.x, z: placement.z, width, depth: width, floor: placement.y,
    minY: placement.y, maxY: placement.y + height };
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d");
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "#fff"); glow.addColorStop(.2, "#fffd"); glow.addColorStop(1, "#fff0");
  context.fillStyle = glow; context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function drawScoreboard(context, state, giftCount, wanted, winners, readOnly) {
  context.fillStyle = "#163d37"; context.fillRect(0, 0, 1280, 720);
  context.strokeStyle = "#e2bd71"; context.lineWidth = 5; context.strokeRect(30, 30, 1220, 660);
  context.fillStyle = "#f5dfac"; context.font = "700 56px sans-serif";
  context.fillText("우리 모임의 크리스마스", 70, 116);
  context.fillStyle = "#fff9e8"; context.font = "600 32px sans-serif";
  if (readOnly) {
    context.fillText("모임원만 이벤트에 참여할 수 있어요.", 74, 190);
    return;
  }
  context.fillText("숨겨진 선물 찾기", 74, 190);
  const ranking = state?.giftRanking ?? [];
  if (!state) context.fillText("현황을 불러오는 중이에요", 74, 270);
  else if (!ranking.length) context.fillText("첫 선물을 찾아보세요!", 74, 270);
  for (const [index, entry] of ranking.slice(0, 5).entries()) {
    context.font = "500 30px sans-serif";
    context.fillText(`${entry.rank}  ${entry.nickname}`, 74, 256 + index * 58, 590);
    context.fillStyle = "#f5dfac"; context.fillText(`${entry.count} / ${giftCount}`, 690, 256 + index * 58);
    context.fillStyle = "#fff9e8";
  }
  context.font = "600 28px sans-serif";
  context.fillStyle = "#f5dfac"; context.fillText("수배 눈사람", 890, 190);
  context.font = "500 24px sans-serif";
  const hints = wanted.length === 1 ? wanted[0].wantedPoster.clues : [];
  for (const [index, hint] of hints.entries()) context.fillText(hint, 890, 252 + index * 45, 300);
  context.fillStyle = "#fff9e8";
  const summary = wanted.length > 1 ? `${winners.length} / ${wanted.length}마리 발견`
    : winners.length ? `${winners[0].nickname} 님 발견!` : "최초 발견자를 기다려요";
  context.fillText(summary, 890, wanted.length > 1 ? 252 : 433, 300);
  context.font = "500 24px sans-serif";
  context.fillText("트리는 누구나 꾸밀 수 있어요 · 가까이 와서 E로 현황 보기", 74, 641);
}

export function createChristmasWorld(scene, configuration, onReady, { compact = false } = {}) {
  const group = new THREE.Group();
  group.name = "christmas-event";
  scene.add(group);
  const board = configuration.noticeBoard;
  const wanted = configuration.wantedSnowmen;
  const giftCount = configuration.gifts.length;
  const noticeBoard = board && createChristmasNoticeBoard(board);
  const boardSin = Math.abs(Math.sin(board?.rotation ?? 0));
  const boardCos = Math.abs(Math.cos(board?.rotation ?? 0));
  const noticeTarget = board && {
    ...interaction("screen", { ...board, id: "notice-board" }, NOTICE_BOARD_SIZE.width, NOTICE_BOARD_SIZE.top),
    name: "크리스마스 현황판",
    label: "크리스마스 현황판 보기",
    minY: board.y + NOTICE_BOARD_SIZE.bottom,
    depth: boardSin * NOTICE_BOARD_SIZE.width + boardCos * NOTICE_BOARD_SIZE.depth,
    width: boardCos * NOTICE_BOARD_SIZE.width + boardSin * NOTICE_BOARD_SIZE.depth,
    customHighlight: true
  };
  if (noticeBoard) group.add(noticeBoard.group);
  const treeSign = configuration.treeSign && createChristmasTreeSign(configuration.treeSign);
  if (treeSign) group.add(treeSign.group);
  const huntModels = new Map();
  const giftTargets = configuration.gifts.map(placement => ({ ...interaction("gift", placement, .65, .75), customHighlight: true }));
  const snowmanTargets = configuration.snowmen.map(placement => ({ ...interaction("snowman", placement, 1.15, 1.65), customHighlight: true }));
  const snowmen = createSnowmen(configuration.snowmen, huntModels, compact);
  group.add(snowmen);
  const giftLids = new Map();
  const openingGifts = new Map();
  const openedGiftIds = new Set();
  let foundGiftIds = new Set();
  let readOnly = false;
  const baseGeometry = new THREE.BoxGeometry(.52, .07, .52);
  const wallGeometry = giftSides(.52, .34, .045, .2375);
  const lidGeometry = new THREE.BoxGeometry(.56, .08, .56);
  const giftMaterial = new THREE.MeshStandardMaterial({ color: "#b73847", roughness: .55 });
  const insideMaterial = new THREE.MeshStandardMaterial({ color: "#792939", roughness: .8 });
  const ribbonGeometry = mergeGeometries([new THREE.BoxGeometry(.1, .01, .57), new THREE.BoxGeometry(.57, .01, .1)]);
  const sideRibbonGeometry = giftSides(.1, .41, .01, .264);
  const ribbonMaterial = new THREE.MeshStandardMaterial({ color: "#f3dca2", roughness: .45 });
  for (const placement of configuration.gifts) {
    const gift = new THREE.Group();
    gift.name = placement.id;
    gift.position.set(placement.x, placement.y, placement.z);
    gift.rotation.y = placement.rotation ?? 0;
    addMesh(gift, baseGeometry, insideMaterial, 0, .035, 0);
    addMesh(gift, wallGeometry, giftMaterial, 0, .24, 0);
    addMesh(gift, sideRibbonGeometry, ribbonMaterial, 0, .205, 0);
    const lid = new THREE.Group();
    lid.name = "gift-lid";
    lid.position.set(0, .41, -.27);
    addMesh(lid, lidGeometry, giftMaterial, 0, .04, .27);
    addMesh(lid, ribbonGeometry, ribbonMaterial, 0, .083, .27);
    gift.add(lid);
    group.add(gift);
    giftLids.set(placement.id, lid);
    huntModels.set(`christmas:gift:${placement.id}`, gift);
  }
  const tree = new THREE.Group();
  tree.name = "christmas-tree";
  tree.rotation.y = configuration.tree.rotation ?? 0;
  tree.position.set(configuration.tree.x, configuration.tree.y, configuration.tree.z);
  group.add(tree);
  const placeholder = new THREE.Group();
  const foliage = new THREE.MeshStandardMaterial({ color: "#236347", roughness: 1 });
  for (let tier = 0; tier < 4; tier += 1) {
    addMesh(placeholder, new THREE.ConeGeometry(2.2 - tier * .48, 3.3, 12), foliage, 0, 2.4 + tier * 1.65, 0);
  }
  tree.add(placeholder);
  const treeTarget = { ...interaction("tree", configuration.tree, 3.8, configuration.tree.height ?? 10), customHighlight: true };
  const rules = configuration.proximityHighlights ?? LEGACY_HIGHLIGHTS;
  function highlight(target, object, key, available) {
    return { id: target.id, x: target.x, y: target.floor, z: target.z, object,
      radius: highlightRadius(rules, key), available };
  }
  const nearbyHighlights = indexProximityHighlights([
    highlight(treeTarget, tree, "christmas:tree"),
    ...giftTargets.map(target => highlight(target, huntModels.get(target.id), "christmas:gift", () => unopenedGift(target))),
    ...snowmanTargets.map(target => highlight(target, huntModels.get(target.id), "christmas:snowman")),
    ...(noticeTarget ? [highlight(noticeTarget, noticeBoard.group, "christmas:notice-board")] : [])
  ]);
  let disposed = false, decorations, lastOrnaments, state;
  const treeMeshes = [];
  const letters = new Map();
  const letterRay = new THREE.Raycaster(undefined, undefined, 0, LETTER_REACH);
  let highlightedLetter;

  function updateDecorations() {
    letters.clear();
    highlightedLetter = undefined;
    const records = state?.ornaments ?? [];
    const occupied = decorations.setDecorations(records);
    for (const record of records) {
      const ornament = occupied.get(record.slot);
      if (!ornament?.hasLetter || !ornament.letter) continue;
      decorations.setLetterRim(ornament, true, false);
      letters.set(record.slot, {
        ornament,
        target: {
          id: `christmas:letter:${record.slot}`, christmasKind: "letter", christmasId: record.slot,
          feature: "christmas", action: "christmas_yard_letter_open", label: `${record.author} 님의 편지 읽기`,
          customHighlight: true
        }
      });
    }
    lastOrnaments = state?.ornaments;
  }

  function letterAt(ray) {
    if (readOnly || !letters.size) return null;
    letterRay.ray.copy(ray);
    let nearest = null;
    for (const { target, ornament } of letters.values()) {
      const hit = letterRay.intersectObject(ornament.letter, true)[0];
      if (!hit || (nearest && hit.distance >= nearest.distance)) continue;
      const decoration = ornament.model !== ornament.letter && letterRay.intersectObject(ornament.model, true)[0];
      if (!decoration || hit.distance <= decoration.distance) nearest = { target, distance: hit.distance };
    }
    if (!nearest) return null;
    const foliage = letterRay.intersectObjects(treeMeshes, false)[0];
    return foliage && foliage.distance < nearest.distance ? null : nearest;
  }
  const loadedAssets = new THREE.Group();
  const loader = new GLTFLoader();
  // Keep successful partial loads owned until all assets finish, including after disposal.
  Promise.all(Object.entries(models).map(async ([name, url]) => {
    const { scene: model } = await loader.loadAsync(url);
    if (disposed) { disposeObject(model); return [name, null]; }
    loadedAssets.add(model);
    return [name, model];
  })).then((entries) => {
    if (disposed) return;
    const library = Object.fromEntries(entries);
    const model = library.tree;
    const slots = makeSlots(model);
    model.traverse((node) => { if (node.isMesh) treeMeshes.push(node); });
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const height = configuration.tree.height ?? 10;
    model.scale.setScalar(height / size.y);
    const width = Math.max(size.x, size.z) * model.scale.x;
    const body = model.getObjectByName("tree-body-with-cream-garland")?.material;
    if (body) {
      body.emissiveMap = body.map;
      body.emissive.set("#fff0d6");
      body.emissiveIntensity = .32;
    }
    const bulbs = model.getObjectByName("tree-string-lights")?.material;
    if (bulbs) bulbs.emissiveIntensity *= .64;
    const topper = model.getObjectByName("tree-topper-star")?.material;
    if (topper) topper.emissiveIntensity *= .72;

    const fill = new THREE.PointLight("#ffdda9", 12, height * 1.12, 1.5);
    fill.position.set(-width * .28, height * .52, width * .62);
    tree.add(fill);
    const glow = createTreeSnowGlow(halo, width * 1.85);
    glow.position.y = .028;
    tree.add(glow);
    decorations = createTreeDecorations(model, slots, library, { highlightLetters: true });
    disposeObject(placeholder);
    tree.add(model);
    updateDecorations();
    if (configuration.treeGifts?.length) {
      const source = library.gift;
      const bounds = new THREE.Box3().setFromObject(source);
      const center = bounds.getCenter(new THREE.Vector3());
      for (const { x, y, z, rotation, height } of configuration.treeGifts) {
        const gift = new THREE.Group();
        gift.name = "christmas-tree-present";
        gift.position.set(x, y, z);
        gift.rotation.y = rotation;
        const model = source.clone(true);
        const scale = height / (bounds.max.y - bounds.min.y);
        model.scale.multiplyScalar(scale);
        model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
        gift.add(model);
        group.add(gift);
      }
      source.removeFromParent();
    }
    onReady();
  }).catch(() => { if (!disposed) onReady(); });

  const halo = glowTexture();
  let giftGlow;
  const fireworks = createChristmasFireworks(group);
  const snowHeight = 16;
  const snowSpan = 48;
  const snowHeights = new Float32Array(560);
  const flakes = new Float32Array(snowHeights.length * 3);
  const random = (index) => {
    const value = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
    return value - Math.floor(value);
  };
  for (let index = 0; index < snowHeights.length; index += 1) {
    const seed = index * 3;
    snowHeights[index] = random(seed + 1) * snowHeight;
    flakes.set([(random(seed) - .5) * snowSpan, snowHeights[index], (random(seed + 2) - .5) * snowSpan], seed);
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute("position", new THREE.Float32BufferAttribute(flakes, 3));
  const snow = new THREE.Points(snowGeometry, new THREE.PointsMaterial({ map: halo, color: "#fff8ea", size: .075, transparent: true, opacity: .7, depthWrite: false }));
  snow.name = "christmas-snow";
  snow.frustumCulled = false;
  group.add(snow);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousTime;
  let screen, originalMaterial, screenMaterial, screenTexture, screenCanvas;
  let screenTarget;
  function snowmanWinners() {
    return wanted.flatMap(({ id }) => {
      const winner = findSnowmanWinner(state, id);
      return winner ? [winner] : [];
    });
  }

  function detachScreen() {
    if (screen && screen.material === screenMaterial) screen.material = originalMaterial;
    screenMaterial?.dispose(); screenTexture?.dispose();
    screen = originalMaterial = screenMaterial = screenTexture = screenCanvas = screenTarget = undefined;
  }
  function attachScreen(shell) {
    const next = shell?.getObjectByName("presentation-screen");
    if (next === screen) return;
    detachScreen();
    if (!next) return;
    screen = next; originalMaterial = screen.material;
    screenCanvas = document.createElement("canvas"); screenCanvas.width = 1280; screenCanvas.height = 720;
    screenTexture = new THREE.CanvasTexture(screenCanvas); screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenMaterial = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
    screen.material = screenMaterial;
    screen.updateWorldMatrix(true, false);
    const bounds = new THREE.Box3().setFromObject(screen);
    const center = bounds.getCenter(new THREE.Vector3());
    const front = new THREE.Vector3(0, 0, 1).transformDirection(screen.matrixWorld);
    center.addScaledVector(front, .25);
    screenTarget = interaction("screen", { x: center.x, y: Math.max(0, bounds.min.y - .1), z: center.z },
      Math.max(.35, bounds.max.x - bounds.min.x), bounds.max.y - bounds.min.y + .2);
    screenTarget.depth = Math.max(.35, bounds.max.z - bounds.min.z);
    screenTarget.floor = 0;
    drawScoreboard(screenCanvas.getContext("2d"), state, giftCount, wanted, snowmanWinners(), readOnly); screenTexture.needsUpdate = true;
  }
  function setState(next, guest = false, sharedGiftIds = []) {
    readOnly = guest;
    treeSign?.update(readOnly);
    state = readOnly ? undefined : next;
    if (readOnly && giftGlow) giftGlow.group.visible = false;
    foundGiftIds = new Set(state?.myGiftIds ?? []);
    for (const id of sharedGiftIds) openedGiftIds.add(id);
    for (const id of foundGiftIds) openedGiftIds.add(id);
    for (const entry of state?.giftRanking ?? []) {
      for (const id of entry.giftIds ?? []) openedGiftIds.add(id);
    }
    const winners = snowmanWinners();
    noticeBoard?.update({ found: foundGiftIds.size, total: giftCount,
      winner: wanted.length === 1 ? winners[0]?.nickname : undefined,
      wantedCount: wanted.length, wantedFound: winners.length, loading: !state, readOnly });
    for (const [id, lid] of giftLids) {
      if (!openingGifts.has(id)) lid.rotation.x = openedGiftIds.has(id) ? GIFT_LID_OPEN_ANGLE : 0;
    }
    if (decorations && lastOrnaments !== state?.ornaments) updateDecorations();
    if (screenCanvas) { drawScoreboard(screenCanvas.getContext("2d"), state, giftCount, wanted, winners, readOnly); screenTexture.needsUpdate = true; }
  }
  function unopenedGift(target) {
    return Boolean(state && !foundGiftIds.has(target.christmasId));
  }
  function targets() {
    if (readOnly) return [];
    return [treeTarget,
      ...giftTargets.filter(unopenedGift),
      ...snowmanTargets,
      ...(noticeTarget ? [noticeTarget] : []),
      ...(screenTarget ? [screenTarget] : [])];
  }
  return {
    group, setState, attachScreen, detachScreen, targets, letterAt,
    nearbyHighlights: position => readOnly ? undefined : nearbyHighlights(position),
    playGiftGlow(id) {
      if (readOnly) return;
      const gift = giftLids.get(id)?.parent;
      if (!gift) return;
      giftGlow ??= createChristmasGiftGlow(halo);
      giftGlow.play(gift);
    },
    giftGlowActive: () => Boolean(giftGlow?.group.visible),
    effectsActive: () => Boolean(giftGlow?.group.visible) || openingGifts.size > 0 || fireworks.active(),
    fireworkTarget: fireworks.target,
    playFirework(id) {
      const placement = findChristmasDiscoveryPlacement(configuration, id);
      if (!placement) return;
      const lid = giftLids.get(id);
      if (lid && !openedGiftIds.has(id)) {
        openedGiftIds.add(id);
        openingGifts.set(id, { fromAngle: lid.rotation.x });
      }
      fireworks.launch(placement, reducedMotion, lid ? CHRISTMAS_GIFT_IGNITION_MS : 0);
    },
    setTarget(target) {
      const next = !readOnly && target?.christmasKind === "letter" ? letters.get(target.christmasId)?.ornament : undefined;
      if (next === highlightedLetter) return;
      if (highlightedLetter) decorations.setLetterRim(highlightedLetter, true, false);
      if (next) decorations.setLetterRim(next, true, true);
      highlightedLetter = next;
    },
    animate(time, camera, building) {
      giftGlow?.animate(time, reducedMotion);
      for (const [id, opening] of openingGifts) {
        opening.start ??= time;
        const age = time - opening.start;
        const lid = giftLids.get(id);
        const open = reducedMotion ? 1 : Math.min(1, age / GIFT_LID_MOTION_MS);
        lid.rotation.x = THREE.MathUtils.lerp(opening.fromAngle, GIFT_LID_OPEN_ANGLE, 1 - (1 - open) ** 2);
        if (open === 1) openingGifts.delete(id);
      }
      fireworks.animate(time);
      const { x: cameraX, z: cameraZ } = camera.position;
      const snowMinX = cameraX - snowSpan / 2;
      const snowMinZ = cameraZ - snowSpan / 2;
      const delta = reducedMotion ? 0 : Math.min(.08, Math.max(0, (time - (previousTime ?? time)) / 1000));
      previousTime = time;
      const roofY = building.height + .3;
      const positions = snowGeometry.attributes.position;
      for (let index = 0; index < positions.count; index += 1) {
        const y = snowHeights[index] - delta * (.42 + index % 5 * .06);
        snowHeights[index] = y < 0 ? y + snowHeight : y;
        // Keep flakes in world space and recycle only those outside the camera's snow volume.
        const previousX = positions.getX(index);
        const previousZ = positions.getZ(index);
        const x = previousX - snowSpan * Math.floor((previousX - snowMinX) / snowSpan);
        const z = previousZ - snowSpan * Math.floor((previousZ - snowMinZ) / snowSpan);
        const underRoof = x >= building.minX && x <= building.maxX && z >= building.minZ && z <= building.maxZ;
        // Flakes over the building fall to the roof and wrap back above it.
        const height = snowHeights[index];
        positions.setXYZ(index, x, underRoof && height < roofY ? height + snowHeight : height, z);
      }
      positions.needsUpdate = true;
      if (reducedMotion) return false;
      decorations?.animateLights(time / 1000);
      return true;
    },
    dispose() {
      disposed = true;
      detachScreen();
      decorations?.dispose();
      fireworks.dispose();
      disposeObject(group); disposeObject(loadedAssets);
    }
  };
}
