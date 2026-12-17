import { dressGeometry, coverallGeometry, fitDressMaterial } from './studio-tailoring.js';
import { effectiveSleeveLength, toStudioAvatarAppearance } from './avatar-details.js';
import { equipmentSwatches, isBarefoot } from './equipment-colors.js';
import { createAvatarInstanceBatch } from './avatar-instance-batch.js';
import { AVATAR_PARTS } from './avatar-part-definitions.js';
import * as THREE from 'three';
import { characterVariant } from './character-motion.js';
import { createFringeParts, hasHairDesign, keepsOriginalHair } from './studio-fringe.js';
import { tuckHairBehindEars } from './studio-ear-exposure.js';
import { studioMaterial } from './studio-materials.js';
import { AVATAR_PALETTE, readAvatarAppearance } from './avatar-appearance.js';
import { createCharacterSculpt, bendLimbMaterial, sculptSurface } from './character-sculpt.js';
import { createAvatarBrandSculpt, createAvatarHairShapes, segmentHair } from './avatar-brand-sculpt.js';
import { HAIR_COLORS } from './hair-colors.js';
import { createAvatarAccessories, fittedHair } from './avatar-accessories.js';
import { createAvatarBagShapes } from './avatar-bags.js';
import { createAvatarHandheldShapes } from './avatar-handheld.js';
import { createFabricTexture } from './studio-fabric.js';
import { createStudioItems, headwearCoversHair } from './studio-items.js';
import { coversHeadWithFlag, createStudioSurfaces, FLAG_PAINT_COLORS } from './studio-surfaces.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const THIGH = 0.31, SHIN = 0.32;

function createBodyShapes(tailored) {
  const sphere = new THREE.SphereGeometry(1, 24, 18);
  const rounded = new THREE.BoxGeometry(2, 2, 2, 8, 8, 8);
  const corner = new THREE.Vector3(), normal = new THREE.Vector3();
  const vertices = rounded.attributes.position, normals = rounded.attributes.normal;
  for (let index = 0; index < vertices.count; index++) {
    normal.fromBufferAttribute(vertices, index);
    corner.set(clamp(normal.x, -0.62, 0.62), clamp(normal.y, -0.62, 0.62), clamp(normal.z, -0.62, 0.62));
    normal.sub(corner).normalize();
    corner.addScaledVector(normal, 0.38);
    vertices.setXYZ(index, corner.x, corner.y, corner.z);
    normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
  const soft = new THREE.SphereGeometry(1, 32, 24);
  for (let index = 0; index < soft.attributes.position.count; index++) {
    corner.fromBufferAttribute(soft.attributes.position, index);
    corner.set(...corner.toArray().map(value => Math.sign(value) * Math.abs(value) ** 0.84));
    soft.attributes.position.setXYZ(index, corner.x, corner.y, corner.z);
    normal.set(...corner.toArray().map(value => Math.sign(value) * Math.abs(value) ** (2 / 0.84 - 1))).normalize();
    soft.attributes.normal.setXYZ(index, normal.x, normal.y, normal.z);
  }
  const collar = new THREE.TorusGeometry(1, 0.17, 10, 96);
  for (let i = 0; i < collar.attributes.position.count; i++) {
    const angle = collar.attributes.uv.getX(i) * Math.PI * 2;
    corner.fromBufferAttribute(collar.attributes.position, i);
    const rib = 1 + 0.009 * Math.cos(angle * 48);
    collar.attributes.position.setXYZ(i, corner.x * rib, corner.y * rib, corner.z);
  }
  collar.computeVertexNormals();
  const sculpt = createCharacterSculpt();
  const bagSculpt = createAvatarBagShapes();
  const itemSculpt = createAvatarHandheldShapes();
  const skirtShape = tailored ? new THREE.LatheGeometry([
    [0, -0.39], [0.44, -0.39], [0.46, -0.36], [0.399, -0.18], [0.345, -0.01], [0.318, 0.11], [0, 0.11],
  ].map(point => new THREE.Vector2(...point)), 40) : null;
  const tailoredShapes = tailored ? { fittedDress:dressGeometry(false), pleatedDress:dressGeometry(true), coverallBody:coverallGeometry() } : {};
  const mouthPoints = Array.from({ length: 9 }, (_, i) => {
    const x = (i / 8 - 0.5) * 0.15, y = -0.116 + 0.026 * (x / 0.075) ** 2;
    const z = 0.292 * (1 - Math.abs(x / 0.33) ** (2 / 0.87) - Math.abs(y / 0.32) ** (2 / 0.88)) ** 0.44 + 0.009;
    return new THREE.Vector3(x, y, z);
  });
  const smile = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPoints), 20, 0.0065, 8, false);
  const flatMouth = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPoints.map(point => {
    const y = -0.105;
    const z = 0.292 * (1 - Math.abs(point.x / 0.33) ** (2 / 0.87) - Math.abs(y / 0.32) ** (2 / 0.88)) ** 0.44 + 0.009;
    return new THREE.Vector3(point.x, y, z);
  })), 20, 0.0065, 8, false);
  const eyebrow = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.043, 0, 0), new THREE.Vector3(0, 0.012, 0.003), new THREE.Vector3(0.043, 0, 0),
  ]), 12, 0.009, 8, false);
  const strapCurve = new THREE.CatmullRomCurve3([
    [0, 0.49, -0.21], [0, 0.61, -0.10], [0, 0.60, 0.06],
    [0, 0.47, 0.187], [-0.015, 0.28, 0.237], [-0.032, 0.12, 0.239], [-0.015, 0.025, 0.16],
  ].map(point => new THREE.Vector3(...point)));
  const strap = new THREE.TubeGeometry(strapCurve, 24, 0.034, 8, false);
  for (let index = 0; index < strap.attributes.position.count; index++) {
    corner.fromBufferAttribute(strap.attributes.position, index);
    const center = strapCurve.getPointAt(strap.attributes.uv.getX(index));
    strap.attributes.position.setXYZ(index, corner.x * 1.45, corner.y, center.z + (corner.z - center.z) * 0.45);
  }
  strap.computeVertexNormals();
  const roundGlasses = new THREE.TorusGeometry(0.077, 0.010, 8, 32);
  const thickRoundGlasses = new THREE.TorusGeometry(.080, .021, 12, 40);
  const squareGlasses = new THREE.TorusGeometry(0.077, 0.010, 8, 32);
  const squarePositions = squareGlasses.attributes.position;
  for (let i = 0; i < squarePositions.count; i++) {
    const angle = squareGlasses.attributes.uv.getX(i) * Math.PI * 2;
    const radius = 0.077 / (Math.cos(angle) ** 4 + Math.sin(angle) ** 4) ** 0.25;
    const ring = (squareGlasses.attributes.uv.getY(i) * Math.PI * 2);
    squarePositions.setXYZ(i, (radius + Math.cos(ring) * 0.010) * Math.cos(angle),
      (radius + Math.cos(ring) * 0.010) * Math.sin(angle), Math.sin(ring) * 0.010);
  }
  squareGlasses.computeVertexNormals();
  return { sphere, rounded, soft, collar, smile, flatMouth, eyebrow, strap, roundGlasses, thickRoundGlasses, squareGlasses,
    ...sculpt, ...bagSculpt, ...itemSculpt, avatarSweater: sculpt.sweater, ...tailoredShapes, skirtShape };
}

// All figures on a bench use the same immutable surfaces.
export function createStaticStudioResources() {
  const shapes = { ...createBodyShapes(true), ...createAvatarBrandSculpt([]), ...createAvatarAccessories({}) };
  const geometries = new Set(Object.values(shapes));
  const fabricTexture = createFabricTexture();
  const clothing = new Map();
  const hair = new Map();
  return {
    shapes, geometries, fabricTexture, clothing,
    hairShape(name, fitted) {
      if (!hair.has(name)) {
        const geometry = createAvatarHairShapes([name])[name];
        hair.set(name, geometry);
        geometries.add(geometry);
      }
      if (!fitted) return hair.get(name);
      const key = `${name}WithHat`;
      if (!hair.has(key)) {
        const geometry = fittedHair(hair.get(name));
        hair.set(key, geometry);
        geometries.add(geometry);
      }
      return hair.get(key);
    },
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      clothing.forEach(surface => surface.texture.dispose());
      fabricTexture.dispose();
    },
  };
}

function hairUnderHat(appearance, studio) {
  return Boolean(appearance && (AVATAR_PARTS.hat[appearance.hat].traits.coversUpperHair || headwearCoversHair(studio?.items)));
}

function characterShapes(hairIds, tailored, staticResources, fixedStudio) {
  const hairShapes = new Set(hairIds.map(id => AVATAR_PARTS.hair[id].traits.shape).filter(Boolean));
  if (staticResources) {
    const shapes = { ...staticResources.shapes };
    const fitted = hairUnderHat(fixedStudio.base, fixedStudio);
    for (const name of hairShapes) {
      shapes[name] = staticResources.hairShape(name, false);
      if (fitted) shapes[`${name}WithHat`] = staticResources.hairShape(name, true);
    }
    return shapes;
  }
  const avatar = createAvatarBrandSculpt(hairShapes);
  return { ...createBodyShapes(tailored), ...avatar, ...createAvatarAccessories(avatar) };
}

function createCharacterBatch(scene, capacity, {
  lightweight, hairIds, customOnly = false, studioSurfaces = null, prepareMaterial, staticParts, staticResources, fixedStudio, fixedPose = false,
}) {
  const corner = new THREE.Vector3();
  const shapes = characterShapes(hairIds, Boolean(studioSurfaces), staticResources, fixedStudio);
  const bodyFinish = studioSurfaces?.bodyFinish;
  const sharedBodyParts = new Set(['complexion','skin','ear','studioLeftEar','studioRightEar','studioLeftEarInner','studioRightEarInner',
    'studioDress','studioYoke','studioTop','studioLeftSleeve','studioRightSleeve','studioCuff','studioHem','studioHand','studioFoot','pants','studioLeftLeg','studioRightLeg',
    'footwear','studioShoeTrim','studioShoeDetail','knit','charcoal']);
  const studioItems = studioSurfaces ? createStudioItems(scene, bodyFinish, prepareMaterial) : null;
  const colors = {
    skin: 0xffc894, ear: 0xe9a774, hair: 0x353330, avatarHair: 0x353330, face: 0x24201e,
    eyeGlint: 0xfff8ee, mouthInner: 0xc36c63, glassesFrame: 0x24201e,
    sweater: 0xbdbbb9, knit: 0xb0aeac, blue: 0x406387, navy: 0x26394e,
    black: 0x2c2d2f, charcoal: 0x27282a, mint: 0x24b6b0, white: 0xf6f5f1, sole: 0xdeddd9,
    pants: 0x302e2c, footwear: 0xf6f5f1, hat: 0x292726, hatTrim: 0x22201f, studioHatBrim: 0x292726, studioShoeDetail: 0xdeddd9, lenses: 0x243840,
    bag: 0x292726, bagTrim: 0x22201f, bagHardware: 0xc6c8c6, bagWebbing: 0x312b30, bagLeaf: 0x58804c,
    itemPaper: 0xf1e8d9, itemInk: 0x303437, itemCoffee: 0x684330, itemCover: 0xb56c5a,
    ...(studioSurfaces ? { studioDress: 0xffffff, studioYoke: 0xffffff, studioTop: 0xbdbbb9, studioLeftSleeve: 0xbdbbb9, studioRightSleeve: 0xbdbbb9, studioCuff: 0xb0aeac, studioHem: 0xb0aeac, studioHand: 0xffc894,
      studioLeftLeg: 0x302e2c, studioRightLeg: 0x302e2c, studioFoot: 0xffc894, studioShoeTrim: 0xdeddd9,
      studioLeftEar: 0xffc894, studioRightEar: 0xffc894,
      studioLeftEarInner: 0xe9a774, studioRightEarInner: 0xe9a774 } : {}),
    itemMetal: 0xb5bdc5, itemScreen: 0x243e47, itemGlass: 0xd4e5e3, itemIce: 0xdce9e7, itemAccent: 0x64bdb4,
  };
  const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
    lightweight ? new THREE.MeshLambertMaterial({ color }) : studioMaterial({ color, roughness: ['face', 'glassesFrame'].includes(name) ? 0.4 : name === 'hair' ? 0.85 : 0.93,
      clearcoat: 0, envMapIntensity: name === 'hair' ? 0.35 : 0.22 }),
  ]));
  for (const [name, material] of Object.entries(materials)) {
    if (['face', 'glassesFrame', 'mint', 'white', 'sole', 'studioShoeTrim', 'ear', 'studioLeftEarInner', 'studioRightEarInner', 'footwear', 'lenses', 'bagHardware', 'avatarHair', 'eyeGlint', 'mouthInner'].includes(name) || name.startsWith('item')) continue;
    material.userData.surface = ['skin', 'hair', 'studioLeftEar', 'studioRightEar'].includes(name)
      ? (name === 'hair' ? 'hair' : 'skin') : ['knit', 'charcoal', 'hatTrim'].includes(name) ? 'rib' : 'fabric';
    if (!lightweight) sculptSurface(material, material.userData.surface,sharedBodyParts.has(name) && bodyFinish?.variation);
  }
  materials.complexion = materials.skin.clone();
  Object.assign(materials.itemGlass, { transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  if (!lightweight) Object.assign(materials.lenses, { roughness: 0.24, clearcoat: 0.45, envMapIntensity: 0.6 });
  if (!lightweight) {
    // The editable hair has broad sculpted locks; fine grain should not cut noisy stripes into them.
    Object.assign(materials.avatarHair, { roughness: 0.54, envMapIntensity: 0.42 });
    sculptSurface(materials.avatarHair, 'skin');
    Object.assign(materials.itemMetal, { metalness: 0.35, roughness: 0.38, envMapIntensity: 0.5 });
    Object.assign(materials.itemGlass, { roughness: 0.18, clearcoat: 0.5 });
    Object.assign(materials.bagHardware, { metalness: 0.45, roughness: 0.4 });
  }
  const tuckedSides = {value:new THREE.Vector2()};
  const hairDepth = studioSurfaces && tuckHairBehindEars(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}),tuckedSides);
  const hairDistance = studioSurfaces && tuckHairBehindEars(new THREE.MeshDistanceMaterial(),tuckedSides);
  if (studioSurfaces) tuckHairBehindEars(materials.avatarHair,tuckedSides);
  materials.complexion.vertexColors = true;
  if (!lightweight) sculptSurface(materials.complexion, 'skin',bodyFinish?.variation);
  const fitDress = studioSurfaces && fitDressMaterial(materials.studioDress, studioSurfaces);
  if (studioSurfaces) {
    studioSurfaces.material(materials.complexion, 'face');
    studioSurfaces.material(materials.studioTop, 'outfit');
  }
  // Material color is white; each instance carries its own original or custom color.
  // This avoids one member's skin/clothes leaking into another slot.
  for (const material of Object.values(materials)) material.color.set(0xffffff);
  const customOffset = customOnly ? 0 : 2;
  const rigCount = customOffset + hairIds.length;
  const faceShapes = [...new Set(Object.values(AVATAR_PARTS.face).map(part => part.traits.shape ?? 'avatarFace'))];
  const buckets = new Map();

  function joint(parent, position) {
    const node = new THREE.Object3D();
    node.position.set(...position);
    parent.add(node);
    return node;
  }

  function part(parent, variant, material, position, scale, rotation = [0, 0, 0], shape = 'sphere') {
    const node = joint(parent, position);
    node.scale.set(...scale);
    node.rotation.set(...rotation);
    const key = `${material}:${shape}`;
    if (!buckets.has(key)) buckets.set(key, { geometry: shapes[shape], shape, material: Object.hasOwn(HAIR_COLORS,material) ? materials.avatarHair : materials[material], materialName: material, parts: Array.from({ length: rigCount }, () => []) });
    buckets.get(key).parts[variant].push(node);
    return node;
  }

  function buildChoices(slot, parent, variant, extra = {}) {
    const choices = fixedStudio ? [AVATAR_PARTS[slot][fixedStudio.base[slot]]] : Object.values(AVATAR_PARTS[slot]);
    return Object.fromEntries(choices.filter(definition => definition?.build).map(definition =>
      [definition.id, definition.build({ parent, variant, part, joint, traits: definition.traits, ...extra })]));
  }

  const rigs = Array.from({ length: rigCount }, (_, variant) => {
    const custom = variant >= customOffset;
    const hair = hairIds[variant - customOffset];
    const root = new THREE.Object3D();
    const torso = joint(root, [0, 0.78, 0]);
    torso.scale.x = 0.94;
    const tailored = custom && studioSurfaces;
    const clothes = tailored ? 'studioTop' : variant === 0 ? 'sweater' : 'black';
    const trousers = custom ? 'pants' : variant === 0 ? 'blue' : 'black';
    const rib = variant === 0 ? 'knit' : 'charcoal';
    const hipFabric = part(torso, variant, trousers, [0, -0.015, -0.005], [0.29, 0.065, 0.17], [0, 0, 0], 'soft');
    const bodice = part(torso, variant, clothes, [0, 0.32, 0], custom ? [0.35, 0.31, 0.245] : [0.345, 0.33, 0.235], [0, 0, 0], custom ? 'avatarSweater' : 'sweater');
    const hem = part(torso, variant, tailored ? 'studioHem' : rib, [0, 0.012, 0], [0.312, 0.036, 0.206], [0, 0, 0], 'soft');
    const skirt = tailored ? part(torso, variant, 'pants', [0, 0, 0], [1, 1, 0.66], [0, 0, 0], 'skirtShape') : null;
    const bodicePart = (material,shape,scale) => tailored ? part(torso,variant,material,[0,.32,0],scale,[0,0,0],shape) : null;
    const dresses = tailored ? ['fittedDress','pleatedDress'].map(shape => bodicePart('studioDress',shape,[.35,.31,.245])) : [];
    const yoke = bodicePart('studioYoke','avatarSweater',[.255,.105,.165]);
    if (yoke) yoke.position.y = .525;
    const coverall = bodicePart('studioTop','coverallBody',[.35,.31,.245]);
    part(torso, variant, 'skin', [0, 0.652, 0], [0.117, 0.095, 0.108]);
    const collarRing = part(torso, variant, rib, [0, 0.638, 0], [0.147, 0.13, 0.175], [Math.PI / 2, 0, 0], 'collar');

    const head = joint(torso, [0, custom ? 0.91 : 0.95, 0]);
    head.scale.set(0.87, 0.86, 0.97);
    const faces = Object.fromEntries((custom ? faceShapes : ['face']).map(shape =>
      [shape, part(head, variant, 'complexion', [0, 0, 0], [0.33, 0.32, 0.292], [0, 0, 0], shape)]));
    const ears = [], eyes = [], eyebrows = [];
    const hairTraits = custom ? AVATAR_PARTS.hair[hair].traits : null;
    for (const sign of [-1, 1]) {
      if (tailored || !hairTraits?.coversEars) {
        const side = sign < 0 ? 'left' : 'right';
        const material = sign < 0 ? 'studioLeftEar' : 'studioRightEar';
        const ear = joint(head,[sign * .327,-.034,.015]);
        part(ear,variant,tailored ? material : 'skin',[0,0,0],custom ? [.075,.087,.063] : [.067,.081,.063]);
        const inner = part(ear,variant,tailored ? material+'Inner' : 'ear',[sign * .019,.002,.047],[.031,.045,.011]);
        ears.push({ear,inner,side,sign});
      }
      const eye = part(head, variant, 'face', [sign * 0.111, custom ? 0.025 : 0.018, custom ? 0.287 : 0.284], [0.026, 0.041, 0.019]);
      eyes.push(eye);
      if (custom) part(eye, variant, 'eyeGlint', [-0.28, 0.33, 0.91], [0.17, 0.12, 0.10]);
      eyebrows.push({ sign, node: part(head, variant, 'face', [sign * 0.112, 0.126, 0.265], [1, 1, 1], [0, 0, sign * -0.08], 'eyebrow') });
    }
    const nose = part(head, variant, 'skin', [0, -0.049, 0.296], [0.039, 0.042, 0.052]);
    const mouths = { smile: part(head, variant, 'face', [0, 0, 0], [1, 1, 1], [0, 0, 0], custom ? 'avatarSmile' : 'smile') };
    if (custom) {
      mouths.flat = part(head, variant, 'face', [0, 0, 0], [1, 1, 1], [0, 0, 0], 'flatMouth');
      mouths.open = part(head, variant, 'face', [0, -0.105, 0.287], [0.037, 0.045, 0.016]);
      part(mouths.open, variant, 'mouthInner', [0, -0.40, 0.89], [0.63, 0.28, 0.15]);
    }
    const openMouth = custom ? null : part(head, variant, 'face', [0, -0.105, 0.29], [0, 0, 0]);
    const hairShape = custom ? hairTraits.shape : variant === 0 ? 'crewHair' : 'coachHair';
    const hairNodes = {};
    if (hairShape && tailored) {
      hairNodes.normal = joint(head,[0,0,0]);
      hairNodes.fitted = joint(head,[0,0,0]);
      const singleColor = fixedStudio && !fixedStudio.hairDesign &&
        !Object.keys(HAIR_COLORS).some(key => fixedStudio.colors?.[key]);
      hairNodes.sections = singleColor
        ? [{ key: 'hairCrown', normal: shapes[hairShape], fitted: shapes[`${hairShape}WithHat`] }]
        : segmentHair(hair,shapes[hairShape],shapes[`${hairShape}WithHat`]);
      for (const {key,normal,fitted} of hairNodes.sections) {
        for (const [view,geometry] of Object.entries({normal,fitted})) {
          if (!geometry) continue;
          const shape = `${hairShape}-${key}-${view}`;
          shapes[shape] = geometry;
          part(hairNodes[view],variant,key,[0,0,0],[1,1,1],[0,0,0],shape);
        }
      }
    } else if (hairShape) {
      hairNodes.normal = part(head, variant, custom ? 'avatarHair' : 'hair', [0, 0, 0], [1, 1, 1], [0, 0, 0], hairShape);
      if (custom) hairNodes.fitted = part(head, variant, 'avatarHair', [0, 0, 0], [1, 1, 1], [0, 0, 0], `${hairShape}WithHat`);
    }
    const hats = custom ? buildChoices('hat', head, variant, { tailored }) : {};
    const glasses = custom ? buildChoices('glasses', head, variant) : {};
    if (!custom && variant === 0) {
      part(torso, variant, 'navy', [0, 0.29, -0.245], [0.29, 0.30, 0.145], [0, 0, 0], 'soft');
      part(torso, variant, 'navy', [0, 0.15, -0.385], [0.23, 0.14, 0.04], [0, 0, 0], 'soft');
      for (const sign of [-1, 1]) {
        part(torso, variant, 'navy', [sign * 0.228, 0, 0], [1, 1, 1], [0, 0, 0], 'strap');
        part(torso, variant, 'charcoal', [sign * 0.228 - 0.02, 0.225, 0.26], [0.037, 0.026, 0.012], [0, 0, 0], 'rounded');
      }
    } else if (!custom) {
      part(torso, variant, 'mint', [0, 0.02, 0], [1, 1, 1], [0, 0, 0], 'lanyard');
      part(torso, variant, 'mint', [0, 0.238, 0.246], [0.021, 0.035, 0.015], [0, 0, 0], 'rounded');
      part(torso, variant, 'mint', [0, 0.145, 0.255], [0.077, 0.101, 0.018], [0, 0, 0], 'rounded');
      part(torso, variant, 'white', [0, 0.145, 0.276], [0.061, 0.075, 0.008], [0, 0, 0], 'rounded');
    }

    const arms = [-1, 1].map(sign => {
      const shoulder = joint(torso, [sign * 0.30, 0.49, 0]);
      const sleeveMaterial = sign < 0 ? 'studioLeftSleeve' : 'studioRightSleeve';
      const fabric = part(shoulder, variant, tailored ? sleeveMaterial : clothes, [0, 0, 0], [1, 1, 1], [0, 0, 0], 'sleeve');
      const elbow = joint(shoulder, [0, -0.24, 0]);
      fabric.userData.bendJoint = elbow;
      const cuff = part(elbow, variant, tailored ? 'studioCuff' : rib, [0, -0.20, 0], [0.108, 0.034, 0.109], [0, 0, 0], 'soft');
      const handColor = tailored ? 'studioHand' : 'skin';
      part(elbow, variant, handColor, [0, -0.283, 0.009], custom ? [0.096, 0.108, 0.070] : [0.082, 0.103, 0.056]);
      const fingers = [-0.048, -0.016, 0.016, 0.048].map(offset =>
        part(elbow, variant, handColor, [offset, -0.357 + Math.abs(offset) * 0.32, 0.029], custom ? [0.024, 0.046, 0.031] : [0.020, 0.046, 0.025]));
      const thumb = part(elbow, variant, handColor, [-sign * 0.068, -0.282, 0.042], [0.029, 0.057, 0.030], [0, 0, -sign * 0.4]);
      return { sign, shoulder, elbow, fingers, thumb, cuff };
    });
    const legs = [-1, 1].map(sign => {
      const hip = joint(root, [sign * 0.18, 0.74, 0]);
      const legMaterial = sign < 0 ? 'studioLeftLeg' : 'studioRightLeg';
      const fabric = part(hip, variant, tailored ? legMaterial : trousers, [0, 0, 0], [1, 1, 1], [0, 0, 0], 'trouser');
      const knee = joint(hip, [0, -THIGH, 0]);
      fabric.userData.bendJoint = knee;
      const ankle = joint(knee, [0, -SHIN, 0]);
      const shoes = custom ? buildChoices('shoes', ankle, variant, {
        shoeTrim: tailored ? 'studioShoeTrim' : 'sole',
        shoeDetail: tailored ? 'studioShoeDetail' : 'sole',
      }) : {};
      const foot = tailored ? part(ankle, variant, 'studioFoot', [0, -0.032, 0.043], [0.135, 0.073, 0.179], [0, 0, 0], 'soft') : null;
      if (!custom) {
        part(ankle, variant, 'sole', [0, -0.075, 0.065], [0.158, 0.03, 0.23], [0, 0, 0], 'rounded');
        part(ankle, variant, 'white', [0, -0.012, 0.064], [0.156, 0.076, 0.222]);
        part(ankle, variant, 'white', [0, 0.042, 0.01], [0.085, 0.042, 0.095]);
        for (const z of [0.015, 0.052, 0.089]) {
          part(ankle, variant, 'sole', [0, 0.065 - z * 0.13, z], [0.07, 0.009, 0.011]);
        }
      }
      return { sign, hip, knee, ankle, shoes, foot };
    });
    const bags = custom ? buildChoices('bag', torso, variant, { hairTraits }) : {};
    const palm = joint(arms[1].elbow, [0, -0.30, 0.075]);
    const items = custom ? buildChoices('handheld', palm, variant) : {};
    return { root, torso, bodice, hem, hipFabric, skirt, dresses, yoke, coverall, collarRing, head, faces, ears, eyes, eyebrows, nose, mouths, mouth: mouths.smile, openMouth, glasses, arms, legs, hairNodes, hats, bags, palm, items };
  });

  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const hands = Array.from({ length: capacity }, () => ({ leftHand: new THREE.Vector3(), rightHand: new THREE.Vector3() }));
  const meshes = [];
  for (const bucket of buckets.values()) {
    bucket.stride = Math.max(...bucket.parts.map(parts => parts.length));
    const count = capacity * bucket.stride;
    const pivot = bucket.shape === 'sleeve' ? -0.24 : bucket.shape === 'trouser' ? -THIGH : null;
    const geometry = pivot === null ? bucket.geometry : staticResources ? new THREE.BufferGeometry() : bucket.geometry.clone();
    if (pivot !== null && staticResources) {
      // The bend is per instance, but every sleeve/trouser uses the same vertices.
      geometry.setIndex(bucket.geometry.index);
      for (const [name, attribute] of Object.entries(bucket.geometry.attributes)) geometry.setAttribute(name, attribute);
    }
    const finish = sharedBodyParts.has(bucket.materialName) ? bodyFinish : null;
    const material = pivot === null ? bucket.material
      : bendLimbMaterial(lightweight ? bucket.material.clone() : sculptSurface(bucket.material.clone(), bucket.material.userData.surface,finish?.variation), pivot);
    const limbSurface = {studioLeftSleeve:'leftSleeve',studioRightSleeve:'rightSleeve',studioLeftLeg:'leftLeg',studioRightLeg:'rightLeg'}[bucket.materialName];
    const clothSurface = bucket.materialName === 'studioTop' ? 'outfit' : limbSurface;
    const clothKey = staticParts && clothSurface && studioSurfaces.exhibitClothKey(clothSurface, fixedStudio.outfit);
    if (studioSurfaces && limbSurface && clothKey !== 'plain') studioSurfaces.material(material, limbSurface);
    finish?.material(material);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    // Painted heads and flat marks have extra uniforms. Keep their own materials.
    const face = staticParts && bucket.materialName === 'complexion' &&
      !coversHeadWithFlag(fixedStudio.face) && fixedStudio.face?.eyeShape !== 'p-mark';
    if (staticParts && finish && (face || clothKey || ['sphere', 'soft', 'rounded', 'collar'].includes(bucket.shape))) {
      if (face) mesh.userData.faceTexture = studioSurfaces.faceTexture;
      const key = [face ? 'face' : clothKey, bucket.shape, finish.variation.value].join(':');
      if (!staticParts.has(key)) staticParts.set(key, []);
      staticParts.get(key).push(mesh);
    }
    if (pivot !== null) {
      if (staticParts || fixedPose) {
        // A sphere centered on the hinge encloses both the bent and straight poses.
        geometry.computeBoundingSphere();
        const sphere = geometry.boundingSphere;
        sphere.radius += Math.hypot(sphere.center.y - pivot, sphere.center.z);
        sphere.center.set(0, pivot, 0);
      }
      bucket.bends = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('limbBend', bucket.bends);
      mesh.customDepthMaterial = bendLimbMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), pivot);
      mesh.customDistanceMaterial = bendLimbMaterial(new THREE.MeshDistanceMaterial(), pivot);
    }
    if (studioSurfaces && Object.hasOwn(HAIR_COLORS,bucket.materialName)) {
      mesh.customDepthMaterial = hairDepth;
      mesh.customDistanceMaterial = hairDistance;
    }
    prepareMaterial(material);
    mesh.userData.avatarMaterial = bucket.materialName;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = fixedPose;
    mesh.castShadow = true;
    mesh.receiveShadow = !lightweight && (['sweater', 'sleeve', 'trouser', 'strap'].includes(bucket.shape)
      || bucket.shape.startsWith('avatar') && !bucket.materialName.startsWith('item'));
    for (let index = 0; index < mesh.count; index++) mesh.setMatrixAt(index, zero);
    mesh.count = 0;
    mesh.instanceMatrix.needsUpdate = true;
    bucket.mesh = mesh;
    bucket.batch = createAvatarInstanceBatch(mesh, bucket.bends, bucket.stride);
    mesh.visible = false;
    meshes.push(mesh);
    scene.add(mesh);
  }

  // Edited surfaces are owned by a preview slot. Other characters and the stock
  // mesh library can keep using the same cut without inheriting its edits.
  const designedHair = new Map();
  function releaseFringe(index) {
    const current = designedHair.get(index);
    if (!current) return;
    for (const mesh of current.meshes) {
      meshes.splice(meshes.indexOf(mesh),1);
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    designedHair.delete(index);
  }

  function drawFringe(index, studio, rig, palette, hat) {
    const design = studio?.hairDesign;
    if (!studioSurfaces || !hasHairDesign(studio?.base.hair,design)) { releaseFringe(index); return; }
    const style = studio.base.hair;
    const key = [style,hat,design.arc,design.sideBlend,design.tipRoundness,design.length ?? 0,
      design.hemCurl ?? 0,design.bobLength ?? 0,design.lowerVolume ?? 0,design.jawWrap ?? 0].join('/');
    if (designedHair.get(index)?.key !== key) {
      releaseFringe(index);
      const shape = AVATAR_PARTS.hair[style].traits.shape;
      const parts = createFringeParts(style,shapes[shape],rig.hairNodes.sections,design,hat);
      prepareMaterial(materials.avatarHair);
      const edited = parts.map(({key:region,geometry})=>{
        const mesh = new THREE.InstancedMesh(geometry,materials.avatarHair,1);
        mesh.userData.avatarMaterial = region;
        mesh.customDepthMaterial = hairDepth;
        mesh.customDistanceMaterial = hairDistance;
        mesh.frustumCulled = fixedPose;
        mesh.castShadow = true;
        mesh.receiveShadow = !lightweight;
        scene.add(mesh);
        meshes.push(mesh);
        return mesh;
      });
      designedHair.set(index,{key,meshes:edited});
    }
    for (const mesh of designedHair.get(index).meshes) {
      mesh.setMatrixAt(0,rig.head.matrixWorld);
      mesh.setColorAt(0,color.set(palette[mesh.userData.avatarMaterial]));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  const selections = Array(capacity).fill(null);
  function hide(index) {
    releaseFringe(index);
    for (const bucket of selections[index]?.batches.keys() ?? []) bucket.batch.hide(index);
    selections[index] = null;
  }

  function isSelected(node) {
    for (let current = node; current; current = current.parent) {
      if (!current.visible || current.scale.x === 0 || current.scale.y === 0 || current.scale.z === 0) return false;
    }
    return true;
  }
  function updateSelectedMatrices(node) {
    if (!node.visible || node.parent && (node.scale.x === 0 || node.scale.y === 0 || node.scale.z === 0)) return;
    node.updateMatrix();
    if (node.parent) node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
    else node.matrixWorld.copy(node.matrix);
    for (const child of node.children) updateSelectedMatrices(child);
  }

  const capsuleOffset = new THREE.Vector3();
  const color = new THREE.Color();
  function appearanceColors(appearance, studio) {
    if (!appearance) return { ...colors, complexion: colors.skin };
    const paint = studio?.colors;
    const skin = paint?.skin ?? AVATAR_PALETTE.skin[appearance.skin];
    const clothes = paint?.top ?? AVATAR_PALETTE.outfit[appearance.outfit];
    const hair = paint?.hair ?? AVATAR_PALETTE.hairColor[appearance.hairColor];
    const sleeves = paint?.sleeves ?? clothes;
    const bottom = paint?.bottom ?? (['coverall', 'dress'].includes(studio?.outfit?.shape) ? clothes : colors.pants);
    const hat = paint?.hat ?? AVATAR_PALETTE.hatColor[appearance.hatColor];
    const bag = paint?.bag ?? AVATAR_PALETTE.bagColor[appearance.bagColor];
    const equipment = studio ? equipmentSwatches(appearance, paint) : null;
    const legacyBagTrim = new THREE.Color(bag).multiplyScalar(0.8);
    const flag = coversHeadWithFlag(studio?.face);
    const earShade = !flag && studio?.earExposure && !studio.bodyFinish ? .70 : .82;
    const leftEar = flag ? FLAG_PAINT_COLORS[0] : skin;
    const rightEar = flag ? FLAG_PAINT_COLORS[2] : skin;
    return { ...colors, skin, complexion: skin, ear: new THREE.Color(skin).multiplyScalar(0.82),
      studioLeftEar: leftEar, studioRightEar: rightEar,
      studioLeftEarInner: new THREE.Color(leftEar).multiplyScalar(earShade), studioRightEarInner: new THREE.Color(rightEar).multiplyScalar(earShade),
      hair, avatarHair: hair, ...Object.fromEntries(Object.keys(HAIR_COLORS).map(key => [key,paint?.[key] ?? hair])),
      black: clothes, sweater: clothes, studioTop: clothes, studioDress: 0xffffff, studioYoke: sleeves, studioLeftSleeve: sleeves, studioRightSleeve: sleeves,
      studioHem: studio?.outfit?.hemTrimColor ?? new THREE.Color(clothes).multiplyScalar(0.86),
      studioCuff: studio?.outfit?.cuffColor ?? new THREE.Color(sleeves).multiplyScalar(0.86), studioHand: paint?.hands ?? skin, studioFoot: paint?.feet ?? skin,
      studioShoeTrim: equipment?.shoeSole, studioShoeDetail: equipment?.shoeLaces,
      glassesFrame: equipment?.glassesFrame ?? colors.glassesFrame, lenses: equipment?.glassesLens ?? colors.lenses,
      pants: bottom, studioLeftLeg: bottom, studioRightLeg: bottom, footwear: paint?.shoes ?? AVATAR_PALETTE.shoeColor[appearance.shoeColor],
      hat, hatTrim: new THREE.Color(hat).multiplyScalar(0.82), studioHatBrim: equipment?.hatBrim, bag, bagTrim: equipment?.bagTrim ?? legacyBagTrim,
      bagWebbing: equipment?.bagStrap ?? legacyBagTrim, bagHardware: equipment?.bagMetal ?? colors.bagHardware, bagLeaf: equipment?.bagLeaf ?? colors.bagLeaf,
      charcoal: new THREE.Color(clothes).multiplyScalar(0.86), knit: new THREE.Color(clothes).multiplyScalar(0.86) };
  }
  const hangPivot = new THREE.Vector3(), rotatedHangPivot = new THREE.Vector3(), lastHead = new THREE.Vector3();
  const hangRotation = new THREE.Quaternion(), hangAxis = new THREE.Vector3(0, 0, 1);
  function draw(index, post, position, size, pose, yaw, capsuleRotation, headTop, appearance, appearanceKey, studio) {
    const variant = appearance ? customOffset + hairIds.indexOf(appearance.hair) : characterVariant(post);
    const rig = rigs[variant];
    const customFringe = Boolean(studioSurfaces && hasHairDesign(appearance?.hair, studio?.hairDesign));
    const underHat = hairUnderHat(appearance, studio);
    const reaction = !appearance || pose.hanging || pose.released;
    const anger = reaction ? clamp(pose.anger ?? 0, 0, 1) : 0;
    const surprise = reaction ? clamp(pose.surprise ?? 0, 0, 1) : 0;
    const mouthOpen = reaction ? clamp(pose.mouthOpen ?? 0, 0, 1) : 0;
    const reactionMouth = Boolean(appearance && mouthOpen > 0);
    if (appearance) {
      for (const [kind, group] of Object.entries(rig.items)) group.scale.setScalar(appearance.handheld === kind ? 1 : 0);
      for (const [kind, group] of Object.entries(rig.bags)) group.scale.setScalar(appearance.bag === kind ? 1 : 0);
      for (const [kind, group] of Object.entries(rig.hats)) group.visible = appearance.hat === kind;
      if (rig.hairNodes.normal) {
        const showBase = !customFringe || keepsOriginalHair(appearance.hair);
        rig.hairNodes.normal.scale.setScalar(showBase && !underHat ? 1 : 0);
        rig.hairNodes.fitted.scale.setScalar(showBase && underHat ? 1 : 0);
      }
      const bareFeet = isBarefoot(studio?.colors);
      for (const leg of rig.legs) {
        for (const [kind, shoe] of Object.entries(leg.shoes)) shoe.scale.setScalar(!bareFeet && appearance.shoes === kind ? 1 : 0);
        if (leg.foot) leg.foot.visible = bareFeet;
      }
      if (rig.skirt) {
        const shape = studio?.outfit?.shape;
        const shortSleeve = effectiveSleeveLength(studio?.outfit) !== 'long';
        const cut = shape === 'dress' && studio.outfit.dressCut;
        rig.dresses[0].visible = cut === 'a-line';
        rig.dresses[1].visible = cut === 'pleated';
        rig.yoke.visible = Boolean(cut);
        rig.coverall.visible = shape === 'coverall';
        rig.bodice.visible = !cut && !rig.coverall.visible;
        rig.collarRing.visible = !cut && !rig.coverall.visible;
        if (cut) fitDress(studio, pose.seated ?? 0, AVATAR_PALETTE.outfit[appearance.outfit]);
        rig.skirt.visible = !cut && ['skirt', 'dress'].includes(shape);
        rig.skirt.position.y = -0.14 * (pose.seated ?? 0);
        rig.skirt.rotation.x = -0.69 * (pose.seated ?? 0);
        rig.skirt.scale.y = (shape === 'skirt' ? 0.73 : 1) * (studio?.outfit?.hemLength ?? 1);
        rig.hipFabric.visible = !cut && !rig.coverall.visible && !rig.skirt.visible;
        rig.hem.visible = !cut && !rig.skirt.visible && shape !== 'coverall' && (shape !== 'tee' || Boolean(studio.outfit.hemTrimColor));
        rig.bodice.scale.set(shape === 'jacket' ? 0.373 : 0.35, shape === 'coverall' ? 0.326 : 0.31, shape === 'jacket' ? 0.259 : 0.245);
        for (const arm of rig.arms) arm.cuff.visible = !shortSleeve;
        const replaceEars = studio?.items?.some(item => item.kind === 'button-ears' && item.anchor === 'head');
        const exposure = studio?.earExposure ?? 'auto';
        const hairTraits = AVATAR_PARTS.hair[appearance.hair].traits;
        const hasSideLocks = hairTraits.coversEars || ['bob','long','flowing'].includes(appearance.hair);
        const tuckDepth = hairTraits.earTuck ?? 1;
        tuckedSides.value.set(hasSideLocks && ['left','both'].includes(exposure) ? tuckDepth : 0,hasSideLocks && ['right','both'].includes(exposure) ? tuckDepth : 0);
        for (const {ear,inner,side,sign} of rig.ears) {
          const exposed = exposure === 'both' || exposure === side;
          ear.visible = !replaceEars && (exposed || exposure === 'auto' && !hairTraits.coversEars);
          const tuck = exposed && hasSideLocks;
          // Keep the lobe joined to the temple while showing it in front of the side lock.
          // Lightly exposed ears sit in the front edge of the side panel.
          const partlyCovered = tuck && tuckDepth < 1 ? 1-tuckDepth : 0;
          ear.scale.setScalar(1-.45*partlyCovered);
          ear.position.set(sign * (tuck ? .320-.032*partlyCovered : .327),-.034,tuck ? .114+.080*partlyCovered : .015);
          ear.rotation.y = tuck ? sign * .52 : 0;
          inner.position.set(sign * (tuck ? .028 : .019),.002,tuck ? .055 : .047);
          inner.rotation.y = tuck ? sign * .4 : 0;
        }
        const drawn = Boolean(studio?.face);
        for (const eye of rig.eyes) eye.visible = !drawn;
        for (const { node } of rig.eyebrows) node.visible = !drawn;
        rig.nose.visible = !drawn;
        for (const mouth of Object.values(rig.mouths)) mouth.visible = !drawn;
      }
      const faceTraits = AVATAR_PARTS.face[appearance.face].traits;
      rig.head.scale.set(...faceTraits.scale);
      for (const [shape, node] of Object.entries(rig.faces)) node.visible = shape === (faceTraits.shape ?? 'avatarFace');
      for (const eye of rig.eyes) eye.scale.set(...AVATAR_PARTS.eyes[appearance.eyes].traits.scale);
      for (const { node } of rig.eyebrows) node.scale.set(...AVATAR_PARTS.eyebrows[appearance.eyebrows].traits.scale);
      rig.nose.scale.set(...AVATAR_PARTS.nose[appearance.nose].traits.scale);
      for (const [kind, mouth] of Object.entries(rig.mouths)) {
        if (!mouth.userData.originalScale) mouth.userData.originalScale = mouth.scale.clone();
        mouth.scale.copy(mouth.userData.originalScale).multiplyScalar((reactionMouth ? 'open' : appearance.mouth) === kind ? 1 : 0);
        if (kind === 'open' && reactionMouth) {
          mouth.scale.set(0.085 * (1 - surprise * 0.22) * mouthOpen, 0.09 * (1 - surprise * 0.26) * mouthOpen, 0.018 * mouthOpen);
        }
      }
      for (const [kind, group] of Object.entries(rig.glasses)) group.scale.setScalar(appearance.glasses === kind ? 1 : 0);
    }
    const scale = size * (pose.scale ?? 1) * (pose.shrink ?? 1);
    const seated = clamp(pose.seated ?? 0, 0, 1);
    const lap = clamp(pose.lap ?? 0, 0, 1);
    const stride = clamp(pose.stride ?? 0, -1, 1) * (1 - seated);
    const hangBlend = pose.hanging ? clamp(pose.hangBlend ?? 1, 0, 1) : 0;
    const crouch = clamp(pose.crouch ?? (pose.stage === 'packed' || pose.stage === 'bracing' ? 0.9 : 0), 0, 1) * (1 - seated);
    const time = pose.time ?? 0;
    const talk = pose.speaking ? Math.sin(time * 7) : 0;
    const gaitSettle = Math.abs(stride) * 0.04;
    capsuleOffset.set(0, (pose.lift ?? 0) * size, 0);
    rig.root.rotation.set(pose.fallPitch ?? 0, yaw, pose.fallRoll ?? 0, 'YXZ');
    if (capsuleRotation) {
      capsuleOffset.applyQuaternion(capsuleRotation);
      rig.root.quaternion.premultiply(capsuleRotation);
    }
    rig.root.position.copy(position).add(capsuleOffset);
    rig.root.scale.setScalar(scale);
    if (pose.hanging) {
      hangRotation.setFromAxisAngle(hangAxis, (pose.hangAngle ?? 0) * hangBlend);
      rig.root.quaternion.premultiply(hangRotation);
    }
    rig.torso.position.y = 0.78 - crouch * 0.14 - gaitSettle - seated * 0.20 - lap * .045;
    rig.torso.rotation.set(crouch * 0.15 + (pose.forwardLean ?? 0), stride * 0.04 + (pose.torsoTwist ?? 0), pose.lean ?? 0);
    rig.head.rotation.set((pose.head ?? 0) + talk * 0.035, talk * 0.04, (pose.headRoll ?? 0) - stride * 0.025);
    for (const { sign, node } of rig.eyebrows) {
      node.rotation.z = sign * (-0.08 + anger * 0.5 - surprise * 0.12);
      node.position.y = 0.126 - anger * 0.015 + surprise * 0.05;
    }
    for (const eye of rig.eyes) {
      eye.scale.x = (appearance ? eye.scale.x : 0.026) * (1 + surprise * 0.2);
      eye.scale.y = (appearance ? eye.scale.y : 0.041) * (1 - anger * 0.6 + surprise * 0.4);
    }
    if (!appearance) {
      rig.mouth.scale.set(1 - mouthOpen * 0.5, (1 - anger * 2) * (1 - mouthOpen), 1);
      rig.mouth.position.y = -0.105 * (1 - rig.mouth.scale.y);
      rig.mouth.visible = surprise === 0 || mouthOpen === 0;
      rig.openMouth.scale.set(0.085 * (1 - surprise * 0.22) * mouthOpen,
        0.09 * (1 - surprise * 0.26) * mouthOpen, 0.018 * mouthOpen);
      rig.openMouth.visible = mouthOpen > 0;
    }

    for (const { sign, hip, knee, ankle } of rig.legs) {
      const travel = stride * sign;
      const lift = Math.max(0, travel) * (0.07 + (pose.stepLift ?? 0));
      const down = THIGH + SHIN - crouch * 0.14 - gaitSettle - lift;
      const forward = travel * 0.19 + crouch * 0.10 + sign * (pose.lunge ?? 0) * 0.3;
      const reach = clamp(Math.hypot(down, forward), 0.1, THIGH + SHIN - 0.001);
      const hipBend = Math.acos(clamp((THIGH * THIGH + reach * reach - SHIN * SHIN) / (2 * THIGH * reach), -1, 1));
      hip.position.y = 0.74 - crouch * 0.14 - gaitSettle;
      hip.rotation.x = -Math.atan2(forward, down) - hipBend;
      knee.rotation.x = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - reach * reach) / (2 * THIGH * SHIN), -1, 1));
      if (seated > 0) {
        const footHeight = hip.position.y - THIGH * Math.cos(hip.rotation.x) - SHIN * Math.cos(hip.rotation.x + knee.rotation.x);
        hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, -1.35, seated);
        knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, 1.35, seated);
        hip.position.y = THIGH * Math.cos(hip.rotation.x) + SHIN * Math.cos(hip.rotation.x + knee.rotation.x)
          + THREE.MathUtils.lerp(footHeight, 0.11, seated);
      }
      const kick = clamp((sign < 0 ? pose.leftKick : pose.rightKick) ?? 0, 0, 1) * (1 - seated);
      hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, -1.65, kick);
      knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, 0.18, kick);
      if (pose.hanging && pose.airRun !== undefined) {
        const pedal = clamp(pose.airRun, -1, 1) * sign;
        hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, -.15 - pedal * .95, hangBlend);
        knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, .55 + Math.max(0, -pedal) * 1.25, hangBlend);
      }
      hip.rotation.z = sign * lap * .36;
      ankle.rotation.z = -hip.rotation.z;
      ankle.rotation.x = -hip.rotation.x - knee.rotation.x + .22 * hangBlend;
    }
    for (const { sign, shoulder, elbow, fingers, thumb } of rig.arms) {
      const holdsWith = appearance && AVATAR_PARTS.handheld[appearance.handheld].traits.holdsWith;
      const carrying = holdsWith && sign > 0;
      const tray = carrying && holdsWith === 'tray';
      const arm = sign < 0 ? pose.leftArm : pose.rightArm;
      const bend = sign < 0 ? pose.leftElbow : pose.rightElbow;
      const spread = sign < 0 ? pose.leftSpread : pose.rightSpread;
      const gesture = pose.speaking && sign > 0 && arm === undefined ? 1 : 0;
      shoulder.rotation.set(arm ?? (carrying ? -0.18 : stride * sign * 0.48 - gesture * (0.6 + talk * 0.12)), 0,
        spread ?? (tray ? 0.22 : carrying ? -sign * 0.18 : sign * (0.10 + gesture * 0.16 + crouch * 0.04)));
      elbow.rotation.x = bend ?? (tray ? -1.35 : carrying ? -1.10 : -0.12 - crouch * 0.42 - gesture * (0.45 + talk * 0.16) - Math.abs(pose.wave ?? 0));
      elbow.rotation.z = -sign * lap * .98;
      const grip = clamp((sign < 0 ? pose.leftGrip : pose.rightGrip) ?? 0, 0, 1);
      const point = clamp((sign < 0 ? pose.leftPoint : pose.rightPoint) ?? 0, 0, 1);
      fingers.forEach((finger, index) => {
        const curl = grip * (index === (sign < 0 ? 3 : 0) ? 1 - point : 1);
        finger.position.y = -0.357 + Math.abs(finger.position.x) * 0.32 + curl * 0.065;
        finger.position.z = 0.029 + curl * 0.045;
        finger.scale.y = 0.046 - curl * 0.018;
        finger.rotation.x = -curl * 1.3;
      });
      thumb.position.x = -sign * (0.068 - grip * 0.024);
      thumb.position.z = 0.042 + grip * 0.03;
      thumb.rotation.z = -sign * (0.4 + grip * 0.65);
    }
    rig.palm.quaternion.copy(rig.arms[1].shoulder.quaternion).multiply(rig.arms[1].elbow.quaternion).invert();
    updateSelectedMatrices(rig.root);
    if (pose.hanging) {
      // Keep the animated crown in the hand even while ducking or throwing a punch.
      hangPivot.set(0, (2.08 - 0.78 - 0.95) / 0.86, 0).applyMatrix4(rig.head.matrixWorld);
      rotatedHangPivot.copy(position).y += 2.08 * scale;
      rig.root.position.addScaledVector(rotatedHangPivot.sub(hangPivot), hangBlend);
      updateSelectedMatrices(rig.root);
    }
    scene.updateWorldMatrix(true, false);
    for (const { sign, elbow } of rig.arms) {
      hands[index][sign < 0 ? 'leftHand' : 'rightHand'].set(0, -0.31, 0.02)
        .applyMatrix4(elbow.matrixWorld).applyMatrix4(scene.matrixWorld);
    }
    lastHead.setFromMatrixPosition(rig.head.matrixWorld);
    if (headTop && appearance) {
      const hat = AVATAR_PARTS.hat[appearance.hat].traits;
      const hairShape = AVATAR_PARTS.hair[appearance.hair].traits.shape;
      const faceShape = AVATAR_PARTS.face[appearance.face].traits.shape ?? 'avatarFace';
      const surface = shapes[hat.crown] ?? shapes[hairShape] ?? shapes[faceShape];
      if (!surface.boundingBox) surface.computeBoundingBox();
      let height = surface.boundingBox.max.y * (surface === shapes[faceShape] ? rig.faces[faceShape].scale.y : 1);
      if (hat.decoration) height = Math.max(height, hat.decoration.position[1] + hat.decoration.scale[1]);
      if (hat.crown) height = corner.set(0, height, 0).applyMatrix4(rig.hats[appearance.hat].matrix).y;
      for (const item of studio?.items ?? []) {
        if (item.anchor === 'head') height = Math.max(height, .35 + .18 * item.size * item.length);
      }
      headTop.set(0, height, 0).applyMatrix4(rig.head.matrixWorld).applyMatrix4(scene.matrixWorld);
    }
    const selectionKey = `${variant}:${customFringe}:${appearanceKey}:${scale === 0}:${appearance ? reactionMouth : [anger, surprise, mouthOpen].join(':')}`;
    let selection = selections[index];
    if (selection?.key !== selectionKey) {
      const batches = new Map();
      for (const bucket of buckets.values()) {
        const parts = bucket.parts[variant].map((node, partIndex) => ({ node, partIndex })).filter(({ node }) => isSelected(node));
        if (parts.length) batches.set(bucket, parts);
      }
      for (const bucket of selection?.batches.keys() ?? []) if (!batches.has(bucket)) bucket.batch.hide(index);
      selection = { key: selectionKey, batches, palette: appearanceColors(appearance, studio) };
      selections[index] = selection;
    }
    drawFringe(index,studio,rig,selection.palette,underHat);
    if (studioItems && appearance) {
      const shape = AVATAR_PARTS.hair[appearance.hair].traits.shape;
      const showBase = !customFringe || keepsOriginalHair(appearance.hair);
      const hair = shape && showBase ? shapes[underHat ? `${shape}WithHat` : shape] : undefined;
      studioItems.update(studio?.items, rig, hair, designedHair.get(index)?.meshes);
    }
    for (const [bucket, parts] of selection.batches) {
      bucket.batch.update(index, parts, color.set(selection.palette[bucket.materialName]));
    }
    return hands[index];
  }

  function dispose() {
    for (const index of designedHair.keys()) releaseFringe(index);
    const geometries = new Set(Object.values(shapes).filter(Boolean));
    const ownedMaterials = new Set([...Object.values(materials), ...[hairDepth, hairDistance].filter(Boolean)]);
    for (const mesh of meshes) {
      geometries.add(mesh.geometry);
      for (const material of [mesh.material, mesh.customDepthMaterial, mesh.customDistanceMaterial].filter(Boolean)) ownedMaterials.add(material);
      mesh.removeFromParent(); mesh.dispose();
    }
    studioItems?.dispose();
    for (const geometry of geometries) {
      if (!staticResources?.geometries.has(geometry)) geometry.dispose();
    }
    ownedMaterials.forEach(material => material.dispose());
  }

  function finishExhibit() {
    // Fixed figures never pose again. Release the joints, unselected variants and part lookups.
    rigs.length = 0;
    selections.length = 0;
    buckets.clear();
    for (let i = meshes.length - 1; i >= 0; i--) {
      const mesh = meshes[i];
      if (!mesh.count) {
        mesh.removeFromParent();
        meshes.splice(i, 1);
      } else if (staticParts || !mesh.geometry.hasAttribute('limbBend')) {
        mesh.frustumCulled = true;
      }
    }
  }

  return { draw, hide, pickMeshes: meshes, dispose, finishExhibit,
    headPosition(target) { return target.copy(lastHead); },
    showStudioItems(value) { studioItems?.setVisible(value); } };
}

const STOCK_HAIR_IDS = ['curly', 'parted', 'bob', 'long', 'flowing', 'bald'];
const FITTED_HATS = new Set(['sideCap', 'lowBeanie']);

export function createStaticStudioCharacter(scene, studio, position, size, pose, textureScale, staticParts, staticResources) {
  const appearance = studio.base;
  const surfaces = createStudioSurfaces({
    textureScale, fabricTexture: staticResources?.fabricTexture, clothing: staticResources?.clothing,
  });
  surfaces.update(studio);
  const model = createCharacterBatch(scene, 1, {
    lightweight: true, hairIds: [appearance.hair], customOnly: true,
    studioSurfaces: surfaces, prepareMaterial: () => {}, staticParts, staticResources, fixedStudio: studio,
  });
  model.draw(0, null, position, size, pose, 0, null, null, appearance, '', studio);
  model.finishExhibit();
  return () => { model.dispose(); surfaces.dispose(); };
}

export function createWalkingCharacters(scene, capacity, { lightweight = false, fixedPose = false, prepareMaterial = () => {} } = {}) {
  const stock = createCharacterBatch(scene, capacity, { lightweight, fixedPose, hairIds: STOCK_HAIR_IDS, prepareMaterial });
  const detailedGroup = new THREE.Group();
  scene.add(detailedGroup);
  const slots = Array.from({ length: capacity }, () => ({}));
  let last = stock;
  let fixedResources;

  function readSlot(slot, input) {
    if (slot.input === input) return;
    slot.input = input;
    slot.appearance = readAvatarAppearance(input);
    slot.key = slot.appearance ? JSON.stringify(slot.appearance) : '';
  }

  function release(slot) {
    if (!slot.detail) return;
    slot.detail.model.dispose();
    slot.detail.surfaces?.dispose();
    slot.detail.group.removeFromParent();
    slot.detail = null;
  }

  function getDetail(slot) {
    const { appearance, key } = slot;
    const hasSurfaces = Boolean(appearance.details);
    const fixed = fixedPose && hasSurfaces;
    if (slot.detail?.hair !== appearance.hair || Boolean(slot.detail.surfaces) !== hasSurfaces ||
        (fixed && slot.detail.key !== key)) {
      release(slot);
      const group = new THREE.Group();
      // The yard roster owns its immutable shapes and clothing just like a display bench.
      if (fixed) fixedResources ??= createStaticStudioResources();
      const surfaces = hasSurfaces ? createStudioSurfaces(fixedResources) : null;
      const studio = hasSurfaces ? toStudioAvatarAppearance(appearance) : undefined;
      surfaces?.update(studio);
      const model = createCharacterBatch(group, 1, {
        lightweight, fixedPose, hairIds: [appearance.hair], customOnly: true, studioSurfaces: surfaces, prepareMaterial,
        staticResources: fixed ? fixedResources : undefined,
        fixedStudio: fixed ? studio : undefined,
      });
      detailedGroup.add(group);
      slot.detail = { hair: appearance.hair, group, surfaces, model, key, studio };
    }
    const detail = slot.detail;
    if (detail.surfaces && detail.key !== key) {
      detail.studio = toStudioAvatarAppearance(appearance);
      detail.surfaces.update(detail.studio);
      detail.key = key;
    }
    return detail;
  }

  return {
    draw(index, post, position, size, pose, yaw = 0, capsuleRotation = null, headTop = null) {
      const slot = slots[index];
      readSlot(slot, post?.appearance);
      const { appearance, key } = slot;
      if (appearance && (appearance.details || !STOCK_HAIR_IDS.includes(appearance.hair) || FITTED_HATS.has(appearance.hat))) {
        stock.hide(index);
        const detail = getDetail(slot);
        detail.group.visible = true;
        last = detail.model;
        return detail.model.draw(0, post, position, size, pose, yaw, capsuleRotation, headTop, appearance, key, detail.studio);
      }
      if (slot.detail?.group.visible) slot.detail.group.visible = false;
      last = stock;
      return stock.draw(index, post, position, size, pose, yaw, capsuleRotation, headTop, appearance, key);
    },
    hide(index) {
      stock.hide(index);
      const slot = slots[index];
      if (slot.detail) {
        slot.detail.model.hide(0);
        slot.detail.group.visible = false;
      }
    },
    get pickMeshes() {
      return [...stock.pickMeshes, ...slots.flatMap(slot => slot.detail?.group.visible ? slot.detail.model.pickMeshes : [])];
    },
    headPosition(target) { return last.headPosition(target); },
    showStudioItems(value) { last.showStudioItems(value); },
    dispose() {
      for (const slot of slots) release(slot);
      detailedGroup.removeFromParent();
      fixedResources?.dispose();
      stock.dispose();
    },
  };
}
