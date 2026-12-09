import { AVATAR_PALETTE } from './avatar-appearance.js';

export const EQUIPMENT_COLORS = {
  bagStrap: '가방 끈', bagTrim: '가방 덮개·테두리', bagMetal: '가방 금속 장식', bagLeaf: '포도 가방 잎',
  hatBrim: '모자 챙·띠', shoeSole: '신발 밑창', shoeLaces: '신발 끈·등 장식',
  glassesFrame: '안경테', glassesLens: '선글라스 렌즈',
};

export function isBarefoot(colors = {}) {
  return Boolean(colors.feet && !colors.shoes);
}

export function activeEquipmentColors(base, colors = base.details?.colors ?? {}) {
  const fields = isBarefoot(colors) ? [] : ['shoeSole', 'shoeLaces'];
  if (base.glasses !== 'none') fields.push('glassesFrame');
  if (base.glasses === 'sunglasses') fields.push('glassesLens');
  if (base.hat !== 'none') fields.push('hatBrim');
  if (base.bag !== 'none') {
    fields.push('bagStrap', 'bagTrim', base.bag === 'berryPouch' ? 'bagLeaf' : 'bagMetal');
  }
  return fields;
}

// The existing materials darken trim in linear light. Use the same inherited swatch in the editor.
function shade(hex, factor) {
  const channels = hex.slice(1).match(/../g).map(pair => {
    const srgb = parseInt(pair, 16) / 255;
    const linear = (srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4) * factor;
    return Math.round(255 * (linear <= .0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - .055)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

export function equipmentSwatches(base, colors = {}) {
  const bag = colors.bag ?? AVATAR_PALETTE.bagColor[base.bagColor];
  const hat = colors.hat ?? AVATAR_PALETTE.hatColor[base.hatColor];
  const pouch = ['hipPouch','berryPouch'].includes(base.bag);
  return {
    bagStrap: colors.bagStrap ?? (pouch ? '#312b30' : shade(bag,.8)),
    bagTrim: colors.bagTrim ?? shade(bag,.8), bagMetal: colors.bagMetal ?? '#c6c8c6', bagLeaf: colors.bagLeaf ?? '#58804c',
    hatBrim: colors.hatBrim ?? (['beanie','lowBeanie','beret'].includes(base.hat) ? shade(hat,.82) : hat),
    shoeSole: colors.shoeSole ?? colors.feet ?? '#deddd9', shoeLaces: colors.shoeLaces ?? colors.feet ?? '#deddd9',
    glassesFrame: colors.glassesFrame ?? '#24201e', glassesLens: colors.glassesLens ?? '#243840',
  };
}
