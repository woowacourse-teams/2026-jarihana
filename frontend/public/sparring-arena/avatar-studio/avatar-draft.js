import { AVATAR_OPTIONS, AVATAR_PRESETS, avatarAppearanceKey, readAvatarAppearance } from '../src/avatar-appearance.js';

export const colorOverrides = Object.freeze({
  skin: ['skin', 'hands', 'feet'],
  hairColor: ['hair'],
  outfit: ['top', 'bottom', 'sleeves'],
  shoeColor: ['shoes'],
  hatColor: ['hat'],
  bagColor: ['bag'],
});

export function appearanceWithPart(appearance, key, value) {
  const next = { ...appearance, [key]: value };
  if (!appearance.details) return next;

  const details = { ...appearance.details };
  if (key === 'hair' && value !== appearance.hair) delete details.hairDesign;
  if (details.colors && colorOverrides[key]) {
    const colors = { ...details.colors };
    for (const color of colorOverrides[key]) delete colors[color];
    details.colors = colors;
  }
  return { ...next, details };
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
      if (!Object.hasOwn(current, key) || !AVATAR_OPTIONS[key]?.includes(value)) return false;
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
