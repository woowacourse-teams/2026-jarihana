import { DEFAULT_FACE, DEFAULT_SCAR, resolvedBrowShape } from '../src/avatar-details.js';
import { drawFace } from '../src/studio-face.js';

// Crop the face texture around each feature so small differences are visible in the card.
const crops = {
  browShape: [.06, .04, .88, .56],
  eyeShape: [.06, .20, .88, .56],
  noseShape: [.29, .34, .42, .27],
  mouthShape: [.19, .47, .62, .40],
  scar: [.06, .46, .43, .28],
};
const previews = new Map();

export function facePartPreview(part, value, currentFace) {
  const isBrow = part === 'browShape';
  const shape = isBrow && value === 'auto' ? resolvedBrowShape({...currentFace, browShape: 'auto'}) : value;
  const preset = isBrow
    ? (currentFace?.preset === 'one-eye' ? 'one-eye' : 'blank')
    : (value === 'auto' ? currentFace?.preset : 'blank');
  const key = [part, shape, preset].join(':');
  if (previews.has(key)) return previews.get(key);

  const texture = document.createElement('canvas');
  texture.width = texture.height = 192;
  const face = part === 'preset'
    ? { ...DEFAULT_FACE, preset: value }
    : { ...DEFAULT_FACE, preset, browShape: 'none', eyeShape: 'none', noseShape: 'none', mouthShape: 'none', cheeks: 'none' };
  if (part !== 'scar' && part !== 'preset') face[part] = shape;
  const scar = part === 'scar' && value ? {...DEFAULT_SCAR, style: value} : null;
  drawFace(texture.getContext('2d'), face, {includePaint: false, scar});

  if (part === 'preset') {
    const src = texture.toDataURL();
    previews.set(key, src);
    return src;
  }

  const preview = document.createElement('canvas');
  preview.width = 128;
  preview.height = 84;
  const [x, y, width, height] = crops[part].map(fraction => fraction * texture.width);
  preview.getContext('2d').drawImage(texture, x, y, width, height, 0, 0, preview.width, preview.height);
  const src = preview.toDataURL();
  previews.set(key, src);
  return src;
}
