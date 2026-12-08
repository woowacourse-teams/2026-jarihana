import { Group, Vector3 } from "three";
import presets from "./presets.json";
import { createStaticStudioCharacter } from "../../../../public/sparring-arena/src/walking-characters.js";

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

function addFigure(group, { id, x, y, z, scale }) {
  const studio = presets[id];
  const pose = poses[studio.pose] ?? {};
  const avatar = new Group();
  avatar.name = "startrack-crew-avatar";
  avatar.userData.characterId = id;
  const seated = pose.seated ? -0.45 * scale : 0;
  const tilted = { side: 0.06, slide: 0.10, inverted: 0.66, "diagonal-inverted": 0.53 }[studio.pose] ?? 0;
  const edge = pose.seated ? 0.12 : 0;
  avatar.userData.releaseExhibit = createStaticStudioCharacter(avatar, studio,
    new Vector3(x, y + seated + tilted, z + edge), scale, pose);
  avatar.traverse(mesh => {
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
  });
  group.add(avatar);
}

export async function populateStartrackCrew(group, positions, render) {
  for (let start = 0; start < positions.length; start += 7) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (group.userData.exhibitDisposed) return;
    for (const figure of positions.slice(start, start + 7)) addFigure(group, figure);
  }
  group.userData.exhibitCount = positions.length;
  render?.();
}
