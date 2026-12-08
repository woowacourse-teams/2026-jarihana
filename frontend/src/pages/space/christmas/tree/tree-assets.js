import { christmasOrnaments } from "../../../../features/group-space/christmasOrnaments.js";

const base = "/game-assets/christmas";
const modelTypes = Object.keys(christmasOrnaments).filter((type) => type !== "letter");
export const letterSprite = `${base}/7soul1-document-02.png`;

export const models = {
  tree: `${base}/tree.glb`,
  ...Object.fromEntries(modelTypes.map((type) => [type, `${base}/${type}.glb`]))
};
export const thumbs = {
  ...Object.fromEntries(modelTypes.map((type) => [type, `${base}/${type}-thumb.png`])),
  letter: letterSprite
};
