import { ITEM_KINDS, PIN_KINDS, WING_COLORS } from '../src/avatar-details.js';

const defaultAnchors = {'sliding-player':'groundSide','wing-pair':'back','swept-arcs':'back','animal-staff':'leftHand',crest:'head', tuft:'head', 'pointed-hat':'head', 'fan-rim':'head', bun:'head', cape:'back', flower:'head', sprout:'head', 'single-leaf':'head', 'ear-pair':'head', 'button-ears':'head','bear-ears':'head','pointed-ears':'head','wide-hat':'head','ribbed-brim-hat':'head','straw-hat':'head','rounded-cat-ears':'head','lightning-pin':'hairRight',hammer:'rightHand', ball:'ground', instrument:'leftHand', rod:'rightHand', charm:'chest','lanyard-badge':'chest', lightning:'head', book:'rightHand', 'toy-blaster':'rightHand','spade-pin':'hairRight','flower-pin':'hairRight','round-pin':'hairRight','bow-pin':'hairCenter'};

const headPartVariants = {
  'single-leaf': [
    { size: .7, length: 1 },
    { name: '작은 한 잎 새싹', size: .43, length: .52 },
  ],
  'pointed-hat': [
    { size: 1.18, length: .86 },
    { name: '무지 고깔', size: 1.04, length: 1.1, hatStyle: 'plain-cone' },
  ],
  'bow-pin': [{ size: 1.01 }],
  'lightning-pin': [{ size: .97 }],
  tuft: [{ size: 1.15 }],
};

export const partItems = {
  hat: [
    'sprout', 'single-leaf', 'pointed-hat', 'wide-hat', 'ribbed-brim-hat', 'straw-hat', 'crest', 'fan-rim', 'flower', 'lightning',
    'ear-pair', 'button-ears', 'bear-ears', 'pointed-ears', 'rounded-cat-ears', ...PIN_KINDS,
  ],
  hair: ['tuft', 'bun'],
  handheld: ITEM_KINDS.filter(kind => ['leftHand','rightHand'].includes(defaultAnchors[kind])),
};
export const itemSections = [
  { category: 'hat', native: 'hat', kinds: partItems.hat },
  { category: 'hair', native: 'hair', kinds: partItems.hair },
  { category: 'handheld', native: 'handheld', kinds: partItems.handheld },
  { category: 'handheld', list: 'handheld', kinds: ITEM_KINDS.filter(kind => ['ground','groundSide'].includes(defaultAnchors[kind])) },
  { category: 'outfit', title: '옷 장식', kinds: ['charm', 'lanyard-badge'], empty: true },
  { category: 'backwear', title: '망토·날개', kinds: ['cape', 'wing-pair', 'swept-arcs'], empty: true },
];

export function isHeadPart(kind) {
  return partItems.hat.includes(kind) || partItems.hair.includes(kind);
}

export function hasStockHat(hat, items = []) {
  return hat !== 'none' && !items.some(item => partItems.hat.includes(item.kind));
}

export function attachmentChoices(kind) {
  return (headPartVariants[kind] ?? [{}]).map(variant => ({ kind, size: 1, length: 1, ...variant }));
}

export function matchingAttachmentChoice(item, choices) {
  const variants = choices.filter(choice => choice.kind === item.kind && choice.hatStyle === item.hatStyle);
  if (variants.length < 2) return variants[0];
  const distance = choice => (choice.size - item.size) ** 2 + (choice.length - item.length) ** 2;
  return variants.reduce((closest, choice) => distance(choice) < distance(closest) ? choice : closest);
}

export function attachmentChoice({kind, size, length, hatStyle}, id) {
  const anchor = defaultAnchors[kind];
  const color = {
    'wing-pair': WING_COLORS.base, 'pointed-ears': '#242326', 'ribbed-brim-hat': '#844a2f',
    'straw-hat': '#d2a869', 'rounded-cat-ears': '#242326', hammer: '#ad6f58',
    sprout: '#64914f', 'single-leaf': '#64914f',
  }[kind] ?? '#a6586f';
  return {kind,anchor,color,size,length,id,...(hatStyle && {hatStyle})};
}
