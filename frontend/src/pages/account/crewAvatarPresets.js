import { AVATAR_PRESETS, avatarAppearanceKey } from "../../../public/sparring-arena/src/avatar-appearance.js";
import portraitFiles from "./avatar-preset-portraits.json";
import crewAvatars from "./crew-avatar-appearances.json";

export const PERSONAL_PRESET_LABEL = "나를 위해 만든 캐릭터";

export const avatarPresetCatalog = [
  ...AVATAR_PRESETS,
  ...crewAvatars.map(({ name, appearance }, index) => ({
    id: `crew-look-${index + 1}`, name, appearance, showName: true
  }))
].map(preset => ({
  ...preset,
  lookKey: avatarAppearanceKey(preset.appearance),
  portraitFile: portraitFiles[preset.name]
}));

const vivibing = avatarPresetCatalog.find(({ name }) => name === "크루 비비빙");
// V66 stored a different shirt inscription for this same character (B06).
const vivibingPreviousKey = vivibing && avatarAppearanceKey({
  ...vivibing.appearance,
  details: {
    ...vivibing.appearance.details,
    outfit: { ...vivibing.appearance.details.outfit, shirtText: "Lee" }
  }
});

export function resolveSignupAvatarPreset(appearance) {
  if (!appearance) return null;
  const lookKey = avatarAppearanceKey(appearance);
  const knownPreset = avatarPresetCatalog.find(preset => preset.lookKey === lookKey);
  if (knownPreset) return knownPreset;
  if (lookKey === vivibingPreviousKey) return vivibing;
  return { id: "crew-personal", name: PERSONAL_PRESET_LABEL, appearance, lookKey, showName: true };
}
