import { AVATAR_OPTIONS, AVATAR_PALETTE, AVATAR_PRESETS, avatarAppearanceKey, readAvatarAppearance } from '../src/avatar-appearance.js';
import { isBarefoot } from '../src/equipment-colors.js';
import { partItems } from './avatar-item-options.js';

export const BARE_FEET = 'bareFeet';

export const colorOverrides = Object.freeze({
  skin: ['skin', 'hands', 'feet'],
  hairColor: ['hair'],
  outfit: ['top', 'sleeves'],
  shoeColor: ['shoes'],
  hatColor: ['hat'],
  bagColor: ['bag'],
});

export function appearanceWithPart(appearance, key, value) {
  if (key === 'shoes' && value === BARE_FEET) {
    const colors = { ...appearance.details?.colors };
    colors.feet ??= colors.skin ?? AVATAR_PALETTE.skin[appearance.skin];
    delete colors.shoes;
    return { ...appearance, details: { ...appearance.details, colors } };
  }
  const next = { ...appearance, [key]: value };
  if (!appearance.details) return next;

  const details = { ...appearance.details };
  if (key === 'hair' && value !== appearance.hair) delete details.hairDesign;
  if (details.items && Object.hasOwn(partItems,key)) {
    details.items = details.items.filter(item => !partItems[key].includes(item.kind));
  }
  if (details.items && (key === 'hatColor' || key === 'hairColor')) {
    const part = key === 'hatColor' ? 'hat' : 'hair';
    details.items = details.items.map(item => partItems[part].includes(item.kind)
      ? { ...item, color: AVATAR_PALETTE[key][value] } : item);
  }
  const bareFeet = isBarefoot(details.colors);
  if (details.colors && (colorOverrides[key] || (key === 'shoes' && bareFeet))) {
    const colors = { ...details.colors };
    for (const color of colorOverrides[key] ?? []) delete colors[color];
    if (key === 'skin' && bareFeet) colors.feet = AVATAR_PALETTE.skin[value];
    if (key === 'shoes' || key === 'shoeColor') {
      if (colors.feet) colors.shoes ??= AVATAR_PALETTE.shoeColor[next.shoeColor];
    }
    details.colors = colors;
  }
  return { ...next, details };
}

// The saved outfit has one shape for both pieces. A short sleeve can also represent a tee.
export const isBottomShape = shape => shape === 'shorts' || shape === 'skirt';

export function selectedGarment(outfit, category) {
  const { shape, sleeveLength, beltColor, beltStyle } = outfit;
  if (category === 'belt') return beltColor ? beltStyle ?? 'buckle' : 'none';
  if (category === 'bottom') {
    if (shape === 'dress') return null;
    return isBottomShape(shape) ? shape : 'default';
  }
  if (isBottomShape(shape) || shape === 'default') return sleeveLength === 'short' ? 'tee' : 'default';
  return shape;
}

export function withGarment(outfit, category, value) {
  if (value === selectedGarment(outfit, category)) return outfit;
  const next = { ...outfit };
  if (category === 'belt') {
    if (value === 'none') {
      delete next.beltColor;
      delete next.beltStyle;
    } else {
      next.beltColor ??= '#312c29';
      next.beltStyle = value;
    }
    return next;
  }
  if (category === 'bottom') {
    if (outfit.shape === 'tee') next.sleeveLength ??= 'short';
    next.shape = value;
    return next;
  }
  if (value === 'default' || value === 'tee') {
    delete next.sleeveLength;
    if (isBottomShape(outfit.shape)) {
      if (value === 'tee') next.sleeveLength = 'short';
      return next;
    }
  }
  next.shape = value;
  return next;
}

// Keep history as immutable normalized snapshots, including preset replacements.
export function createAvatarDraft(initial = AVATAR_PRESETS[0].appearance) {
  let current = readAvatarAppearance(initial) ?? readAvatarAppearance(AVATAR_PRESETS[0].appearance);
  const first = current, past = [], future = [];
  function replace(value) {
    const next = readAvatarAppearance(value);
    if (!next || avatarAppearanceKey(next) === avatarAppearanceKey(current)) return false;
    past.push(current); if (past.length > 50) past.shift();
    current = next; future.length = 0; return true;
  }
  return {
    get: () => readAvatarAppearance(current),
    replace,
    setPart(key, value) {
      if (!(key === 'shoes' && value === BARE_FEET) && !AVATAR_OPTIONS[key]?.includes(value)) return false;
      return replace(appearanceWithPart(current, key, value));
    },
    undo() { if (!past.length) return false; future.push(current); current = past.pop(); return true; },
    redo() { if (!future.length) return false; past.push(current); current = future.pop(); return true; },
    reset: () => replace(first),
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    isInitial: () => avatarAppearanceKey(current) === avatarAppearanceKey(first),
  };
}
