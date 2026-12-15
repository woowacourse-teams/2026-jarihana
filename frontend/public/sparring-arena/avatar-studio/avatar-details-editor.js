import { EQUIPMENT_COLORS, activeEquipmentColors, equipmentSwatches, isBarefoot } from '../src/equipment-colors.js';
import { activeHairColors, HAIR_COLORS } from '../src/hair-colors.js';
import { HAIR_DESIGN_DEFAULTS, supportsHairDesignField, normalizeHairDesign, toStudioAvatarAppearance, avatarDetailsFromStudio, resolvedBrowShape, BROW_SHAPES, effectiveSleeveLength, SHIRT_PRINTS, normalizeShirtPrint, PIN_ACCENT, WING_COLORS, ANCHORS, CHEEK_SHAPES, DEFAULT_FACE, DEFAULT_LEG_PATTERN, DEFAULT_SCAR, EYE_SHAPES, FACE_COVERAGES, FACE_PRESETS, LEG_PATTERNS, MAX_BRUSH_POINTS, MAX_STROKES, MOUTH_SHAPES, NOSE_SHAPES, OUTFIT_SHAPES, PATTERNS, SHIRT_STRIPES, SIZED_MOTIFS } from '../src/avatar-details.js';
import { AVATAR_PALETTE } from '../src/avatar-appearance.js';
import { drawFace } from '../src/studio-face.js';
import { drawOutfit } from '../src/studio-outfit-pattern.js';
import { hasFringeDesign } from '../src/studio-fringe.js';
import { attachmentChoice, attachmentChoices, hasStockHat, isHeadPart, itemSections, matchingAttachmentChoice, partItems } from './avatar-item-options.js';
import { isBottomShape, selectedGarment, withGarment } from './avatar-draft.js';
import { createEditorIcon } from './avatar-editor-icons.js';
import { facePartPreview } from './avatar-face-preview.js';

import { faceNames, cheekNames, eyeNames, browNames, hairDesignNames, hairPercent, mouthNames, noseNames, colorNames, outfitNames, legPatternNames, patternNames, kindNames, anchorNames, pinColorNames } from './avatar-details-labels.js';

const primaryColors = { skin:'skin', hair:'hairColor', shoes:'shoeColor', hat:'hatColor', bag:'bagColor' };
const basePalette = { hands:'skin', feet:'skin', top:'outfit', bottom:'outfit', sleeves:'outfit' };
const colorsByCategory = {
  face: ['hands'], outfit: ['top', 'sleeves'], bottom: ['bottom'], shoes: ['feet'],
};
const equipmentByCategory = {
  glasses: ['glassesFrame', 'glassesLens'], shoes: ['shoeSole', 'shoeLaces'], hat: ['hatBrim'],
  bag: ['bagStrap', 'bagTrim', 'bagMetal', 'bagLeaf'],
};
const fixedEyelidShapes = [
  'p-mark','sharp-pupils','round-dots','inward-squint','lash-arc','double-lash-arc',
  'uneven','shaded','shaded-solid','pupil-rings','open-rings','loop',
];
const fixedEyelidPresets = ['bear-muzzle','one-eye','rings'];
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function button(text, action, actionId = 'avatar_detail_reset') {
  const el = node('button',text);
  el.dataset.phCaptureAttributeAction = actionId;
  el.type = 'button';
  el.addEventListener('click',action);
  return el;
}

function label(text, control) {
  const el = node('label',text);
  el.append(control);
  return el;
}

function colorControl(control, resetText, reset) {
  const row = node('div','','edit-color');
  const resetButton = button(resetText,reset);
  resetButton.setAttribute('aria-label',control.firstChild.textContent + ' · ' + resetText);
  row.append(control,resetButton);
  return row;
}

const patternPreviews = new Map();
function patternPreview(pattern) {
  if (!patternPreviews.has(pattern)) {
    const canvas = node('canvas');
    canvas.width = canvas.height = 80;
    drawOutfit(canvas.getContext('2d'), { pattern, patternColor: '#fff8e8', accentColor: '#f2b666' });
    patternPreviews.set(pattern, canvas.toDataURL());
  }
  return patternPreviews.get(pattern);
}

let optionGroupId = 0;
function optionCards(title, selected, options, change, preview) {
  const cards = node('div', '', 'detail-options');
  if (options.every(([, text]) => text.length === 1)) cards.classList.add('detail-options--letters');
  const name = 'avatar-option-' + ++optionGroupId;
  for (const [value, text] of options) {
    const radio = node('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = value;
    radio.checked = value === selected;
    radio.dataset.phCaptureAttributeAction = 'avatar_detail_option_change';
    const card = node('label', '', 'detail-choice');
    card.append(radio);
    if (value === 'blank') {
      card.append(createEditorIcon('draw'));
    } else if (preview) {
      const image = node('img');
      image.alt = '';
      const src = preview(value);
      if (src) image.src = src;
      card.append(image);
    }
    card.append(node('span', text));
    cards.append(card);
    radio.addEventListener('change', () => {
      // Conditional settings may rebuild their own group. Keep keyboard navigation in it.
      const panel = cards.closest('.part-panel');
      const focused = document.activeElement === radio;
      const index = focused ? [...panel.querySelectorAll('.detail-options')].indexOf(cards) : -1;
      change(value);
      if (focused && !radio.isConnected) {
        panel.querySelectorAll('.detail-options')[index]?.querySelector(':checked')?.focus({preventScroll:true});
      }
    });
  }
  const group = fieldGroup(title, cards);
  group.classList.add('detail-choice-group');
  return group;
}

function markOption(group, value) {
  for (const radio of group.elements) radio.checked = radio.value === value;
}

function input(text, type, value, change, attributes = {}) {
  const el = node('input');
  Object.assign(el,{type, ...attributes, value});
  el.dataset.phCaptureAttributeAction = {
    text: 'avatar_detail_print_text_change', color: 'avatar_detail_color_change', range: 'avatar_detail_value_change',
  }[type];
  if (type === 'text') {
    el.setAttribute('data-ph-private', '');
    el.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        el.blur();
      }
    });
  }
  if (change) el.addEventListener('change',() => change(type === 'range' ? el.valueAsNumber : el.value));
  const field = label(text,el);
  if (type === 'color') {
    field.className = 'part-color-field';
    field.firstChild.replaceWith(node('span',text));
  }
  return field;
}

function pairs(values, names) { return values.map(value => [value,names[value] ?? value]); }

function fieldGroup(title, controls) {
  const group = node('fieldset','','part-group');
  group.append(node('legend',title),controls);
  return group;
}

export function mountAvatarDetails(containers, appearance, { choiceLists, createChoice, onChange }) {
  const candidate = toStudioAvatarAppearance(appearance);
  const grids = new Map();
  const previews = new Map();
  for (const list of choiceLists.values()) {
    for (const card of list.querySelectorAll('[data-extra-part], .part-color-field')) card.remove();
  }
  for (const [category,{pickerExtras,selected,notice}] of containers) {
    grids.set(category,node('div','','avatar-detail-panel'));
    pickerExtras.replaceChildren();
    selected.replaceChildren();
    notice.textContent = '';
  }
  const notify = msg => { for (const {notice} of containers.values()) notice.textContent = msg; };
  const edited = () => {
    try {
      onChange(avatarDetailsFromStudio(candidate));
      notify('');
    } catch (error) {
      notify(error.message);
    }
  };
  const facePanel = node('div','','face-editor');
  const tools = node('div','','edit-controls');
  const canvas = node('canvas','','paint');
  canvas.width = 360;
  canvas.height = 360;
  canvas.setAttribute('aria-label','아바타 얼굴 그리기');
  canvas.dataset.phCaptureAttributeAction = 'avatar_detail_draw_face';
  const context = canvas.getContext('2d');
  function details(category, title, child, open = false, action = 'avatar_detail_section_toggle') {
    const el = node('details');
    el.open = open;
    const summary = node('summary',title);
    summary.dataset.phCaptureAttributeAction = action;
    el.append(summary,child);
    grids.get(category).append(el);
    return el;
  }
  function section(category, title, child, parent = grids.get(category)) {
    const group = fieldGroup(title,child);
    parent.append(group);
    return group;
  }
  function previewCard(category, choice, look, framing) {
    const card = createChoice(choice);
    if (!card.querySelector('img')) return card;
    if (!previews.has(category)) previews.set(category,[]);
    previews.get(category).push({button:card,look,framing});
    return card;
  }

  let stroke = null, brush = '#282526', width = .018, erasing = false;
  let redo = [];
  const paint = () => {
    canvas.style.setProperty('--skin', candidate.colors.skin ?? AVATAR_PALETTE.skin[candidate.base.skin]);
    const track = candidate.face;
    if (context) drawFace(context, stroke ? {...(track ?? {...DEFAULT_FACE, preset:'blank'}), strokes:[...(track?.strokes ?? []),stroke]} : track, {scar:candidate.scar});
    undoButton.disabled = !track?.strokes.length;
    redoButton.disabled = !redo.length;
  };
  const face = () => candidate.face ??= {...DEFAULT_FACE, preset:'blank', strokes:[]};
  const updateFace = () => { paint(); edited(); };
  const undoButton = button('획 되돌리기', () => { redo.push(face().strokes.pop()); updateFace(); }, 'avatar_detail_stroke_undo');
  const redoButton = button('획 다시 적용', () => { face().strokes.push(redo.pop()); updateFace(); }, 'avatar_detail_stroke_redo');
  const erase = button('지우개', () => {
    erasing = !erasing;
    erase.setAttribute('aria-pressed', String(erasing));
  }, 'avatar_detail_eraser_toggle');
  erase.setAttribute('aria-pressed', 'false');
  const faceSliders = node('div','','edit-controls');
  const facePartSections = [];
  const selectors = ['eyelid','mouth','eyeSize'].map((key, index) => input(
    ['눈꺼풀','입꼬리','눈 크기'][index], 'range', candidate.face?.[key] ?? DEFAULT_FACE[key],
    value => {
      face()[key] = value;
      if (key === 'mouth') syncFaceControls();
      updateFace();
    }, {min:key === 'eyeSize' ? '.6' : '0',max:key === 'eyeSize' ? '1.5' : '1',step:'.01'},
  ));
  const ink = input('표정 선 색','color',candidate.face?.ink ?? DEFAULT_FACE.ink,value => {
    face().ink = value; syncFaceControls(); updateFace();
  });
  function faceOptionCards(category, title, key, options, selectedValue, change) {
    const choices = node('div','','part-options');
    const cards = options.map(([value, name]) => {
      const card = createChoice({
        value, name, group: title, action: 'avatar_detail_option_change', select: () => change(value),
      });
      choices.append(card);
      const fallback = value === 'auto' ? createEditorIcon('reset') : null;
      return { value, card, image: card.querySelector('img'), fallback };
    });
    const group = section(category, title, choices, containers.get(category).pickerExtras);
    return (hasDefault = true) => {
      group.hidden = key !== 'scar' && !candidate.face;
      if (group.hidden) return;
      const selected = selectedValue();
      for (const { value, card, image, fallback } of cards) {
        card.setAttribute('aria-pressed', String(selected === value));
        if (fallback) {
          const preview = hasDefault ? image : fallback;
          if (preview !== card.firstElementChild) card.firstElementChild.replaceWith(preview);
          if (!hasDefault) continue;
        }
        if (!context || !image) continue;
        const src = facePartPreview(key, value, candidate.face);
        if (image.getAttribute('src') !== src) image.src = src;
      }
    };
  }
  function chooseFacePart(category, key, title, values, names, fallback) {
    return faceOptionCards(category, title, key, pairs(values, names), () => candidate.face?.[key] ?? fallback, value => {
      face()[key] = value;
      syncFaceControls();
      updateFace();
    });
  }
  const syncBrowCards = chooseFacePart('eyebrows','browShape','눈썹 모양',BROW_SHAPES,browNames,'auto');
  const syncEyeCards = chooseFacePart('eyes','eyeShape','눈 모양',EYE_SHAPES,eyeNames,'auto');
  const underEyeShadow = input('눈 밑 그늘','range',candidate.face?.underEyeShadow ?? 0,value => {
    face().underEyeShadow = value; updateFace();
  },{min:'0',max:'1',step:'.05'});
  const syncMouthCards = chooseFacePart('mouth','mouthShape','입 모양',MOUTH_SHAPES,mouthNames,'auto');
  const syncNoseCards = chooseFacePart('nose','noseShape','코 모양',NOSE_SHAPES,noseNames,'none');
  const cheeks = optionCards('볼터치',candidate.face?.cheeks ?? 'auto',pairs(CHEEK_SHAPES,cheekNames),value => {
    face().cheeks = value;
    syncFaceControls();
    updateFace();
  });
  const cheekColor = input('볼터치 색','color',candidate.face?.cheekColor ?? '#ec8b9f',value => {
    face().cheekColor = value; updateFace();
  });
  const cheekSize = input('볼터치 크기','range',candidate.face?.cheekSize ?? 1,value => {
    face().cheekSize = value; updateFace();
  },{min:'.5',max:'2.3',step:'.05'});
  const muzzleColor = input('주둥이 색','color',candidate.face?.muzzleColor ?? '#fff2d4',value => {
    face().muzzleColor = value; updateFace();
  });
  const mouthDimensions = [['mouthWidth','입 너비',.45],['mouthHeight','입 높이',.4]].map(([key,label,min]) =>
    input(label,'range',candidate.face?.[key] ?? 1,value => { face()[key] = value; updateFace(); },{min,max:1.6,step:.01}));
  const eyeColors = [['eyeRimColor','눈곽 색'],['pupilColor','동공 색']].map(([key,label]) =>
    input(label,'color',candidate.face?.[key] ?? candidate.face?.ink ?? DEFAULT_FACE.ink,value => { face()[key] = value; updateFace(); }));
  const browColor = input('눈썹 색','color',candidate.face?.browColor ?? candidate.face?.ink ?? DEFAULT_FACE.ink,value => {
    face().browColor = value; syncFaceControls(); updateFace();
  });
  const browThickness = input('눈썹 두께','range',candidate.face?.browThickness ?? 1,value => {
    face().browThickness = value; updateFace();
  },{min:1,max:1.8,step:.01});
  const browWidth = input('눈썹 길이','range',candidate.face?.browWidth ?? 1,value => {
    face().browWidth = value; updateFace();
  },{min:.65,max:1.5,step:.01});
  const resetBrowColor = button('눈썹 색을 표정 선 색에 맞추기',() => {
    delete face().browColor; syncFaceControls(); updateFace();
  });
  const mouthFill = input('입 안쪽 색','color',candidate.face?.mouthFill ?? '#fff8ee',value => {face().mouthFill = value; updateFace();});
  const mouthColor = input('입 색','color',candidate.face?.mouthColor ?? candidate.face?.ink ?? DEFAULT_FACE.ink,value => {
    face().mouthColor = value; updateFace();
  });
  const resetMouthColor = button('입 색을 표정 선 색에 맞추기',() => {
    delete face().mouthColor; syncFaceControls(); updateFace();
  });
  const coverage = optionCards('얼굴 칠 범위',candidate.face?.coverage ?? DEFAULT_FACE.coverage,
    pairs(FACE_COVERAGES,{front:'얼굴 앞쪽',head:'머리 전체'}),
    value => {face().coverage = value;updateFace();});
  function syncFaceControls() {
    markOption(coverage, candidate.face?.coverage ?? DEFAULT_FACE.coverage);
    coverage.hidden = candidate.face?.preset !== 'flag';
    markOption(mode, candidate.face?.preset ?? '');
    const keys = ['eyelid','mouth','eyeSize'];
    selectors.forEach((entry,index) => { entry.lastChild.value = candidate.face?.[keys[index]] ?? DEFAULT_FACE[keys[index]]; });
    ink.lastChild.value = candidate.face?.ink ?? DEFAULT_FACE.ink;
    browColor.lastChild.value = candidate.face?.browColor ?? ink.lastChild.value;
    browThickness.lastChild.value = candidate.face?.browThickness ?? 1;
    browWidth.lastChild.value = candidate.face?.browWidth ?? 1;
    resetBrowColor.disabled = !candidate.face?.browColor;
    const visibleFace = Boolean(candidate.face);
    for (const section of facePartSections) section.hidden = !visibleFace;
    browSection.hidden = resolvedBrowShape(candidate.face) === 'none';
    faceSliders.hidden = !visibleFace;
    markOption(cheeks, candidate.face?.cheeks ?? 'auto');
    for (const control of faceSliders.querySelectorAll('input')) control.disabled = !visibleFace;
    const { preset, eyeShape: selectedEye = 'auto', mouthShape: selectedMouth = 'auto', noseShape: selectedNose } = candidate.face ?? {};
    const defaultEyes = preset !== 'blank';
    const defaultMouth = !['blank','flag','one-eye'].includes(preset);
    syncBrowCards(resolvedBrowShape({...candidate.face, browShape:'auto'}) !== 'none');
    syncEyeCards(defaultEyes);
    syncNoseCards();
    syncMouthCards(defaultMouth);
    const noEyes = selectedEye === 'none' || (selectedEye === 'auto' && !defaultEyes);
    const noMouth = selectedMouth === 'none' || (selectedMouth === 'auto' && !defaultMouth);
    eyelid.hidden = noEyes || fixedEyelidShapes.includes(selectedEye)
      || (selectedEye === 'auto' && fixedEyelidPresets.includes(preset));
    eyeSize.hidden = noEyes;
    underEyeShadow.hidden = noEyes || selectedEye === 'p-mark' || (selectedEye === 'auto' && preset === 'fizz');
    mouthCurve.hidden = noMouth || selectedMouth === 'bold-frown' || (selectedMouth === 'auto' && preset === 'muzzle');
    mouthColor.hidden = resetMouthColor.hidden = noMouth;
    ink.hidden = noEyes && noMouth && browSection.hidden && (!selectedNose || selectedNose === 'none') && !['muzzle','bear-muzzle'].includes(preset);
    mouthColor.lastChild.value = candidate.face?.mouthColor ?? candidate.face?.ink ?? DEFAULT_FACE.ink;
    mouthDimensions.forEach((control,index) => {
      control.hidden = noMouth;
      control.lastChild.value = candidate.face?.[index ? 'mouthHeight' : 'mouthWidth'] ?? 1;
    });
    eyeColors.forEach((control,index) => {
      control.hidden = !['pupil-rings','oval-lidded'].includes(candidate.face?.eyeShape);
      control.lastChild.value = candidate.face?.[index ? 'pupilColor' : 'eyeRimColor'] ?? candidate.face?.ink ?? DEFAULT_FACE.ink;
    });
    const roundOpen = preset === 'round' && selectedMouth === 'auto' && candidate.face.mouth > .54;
    const tongueCorner = candidate.face?.mouthShape === 'tongue-corner';
    mouthFill.hidden = !roundOpen && !tongueCorner && !['outlined','open','loop-smile','corner-grin'].includes(candidate.face?.mouthShape);
    mouthFill.lastChild.value = candidate.face?.mouthFill ?? (tongueCorner ? '#f1a0a8' : roundOpen || candidate.face?.mouthShape === 'open' ? '#ee869e' : '#fff8ee');
    cheekColor.lastChild.value = candidate.face?.cheekColor ?? '#ec8b9f';
    cheekColor.hidden = !['dots','hatching','blush-hatching'].includes(candidate.face?.cheeks);
    underEyeShadow.lastChild.value = candidate.face?.underEyeShadow ?? 0;
    cheekSize.lastChild.value = candidate.face?.cheekSize ?? 1;
    cheekSize.hidden = cheekColor.hidden;
    muzzleColor.lastChild.value = candidate.face?.muzzleColor ?? '#fff2d4';
    muzzleColor.hidden = !['muzzle','bear-muzzle'].includes(candidate.face?.preset);
    resetMouthColor.disabled = !candidate.face?.mouthColor;
  }
  const mode = optionCards('표정 방식',candidate.face?.preset ?? '',[['','기존 입체 얼굴'],...pairs(FACE_PRESETS,faceNames)], value => {
    if (value) {
      const current = face();
      current.preset = value;
      for (const key of ['eyeShape','browShape','browColor','browThickness','browWidth','underEyeShadow','eyeRimColor','pupilColor','mouthShape','mouthWidth','mouthHeight','mouthColor','mouthFill','noseShape','cheeks','cheekColor','cheekSize','muzzleColor']) delete current[key];
    }
    else { candidate.face = null; redo = []; }
    syncFaceControls();
    updateFace();
  }, context ? value => value && facePartPreview('preset', value) : null);
  if (context) {
    const button = mode.querySelector('.detail-choice');
    previews.set('face', [{button, look: () => avatarDetailsFromStudio({...candidate, face: null}), framing: 'face'}]);
  }
  const [eyelid, mouthCurve, eyeSize] = selectors;
  function facePart(category, title, controls) {
    const fields = node('div','','edit-controls');
    fields.append(...controls);
    const group = section(category,title,fields);
    facePartSections.push(group);
    return group;
  }
  facePart('eyes','2D 눈',[eyelid,eyeSize,underEyeShadow,...eyeColors]);
  const browSection = facePart('eyebrows','2D 눈썹',[browThickness,browWidth,browColor,resetBrowColor]);
  facePart('mouth','2D 입',[mouthCurve,...mouthDimensions,mouthColor,resetMouthColor,mouthFill]);
  faceSliders.append(ink,cheeks,cheekColor,cheekSize,muzzleColor);
  syncFaceControls();
  tools.append(input('붓 색','color',brush,value => {brush = value;}),input('굵기','range',width,value => {width = value;},{min:'.002',max:'.12',step:'.001'}),erase,undoButton,redoButton);
  const facePreview = node('div', '', 'edit-face-preview');
  facePreview.append(canvas, tools);
  facePanel.append(mode, coverage, faceSliders);
  section('face','표정',facePanel);
  details('face','직접 그리기',facePreview,Boolean(candidate.face?.strokes.length),'avatar_detail_face_toggle');
  const scarFields = node('div','','edit-controls');
  const scarSettings = section('face','흉터 설정',scarFields,containers.get('face').selected);
  const syncScarCards = faceOptionCards('face','흉터 모양','scar',
    [['','없음'],['stitched','봉합 자국'],['slash','사선 흉터']], () => candidate.scar?.style ?? '', value => {
      if (value) candidate.scar = {...DEFAULT_SCAR,...candidate.scar,style:value};
      else delete candidate.scar;
      syncScarCards();
      renderScarControls();
      updateFace();
    });
  function renderScarControls() {
    const scar = candidate.scar;
    scarSettings.hidden = !scar;
    scarFields.replaceChildren();
    if (!scar) return;
    scarFields.append(optionCards('흉터 위치',scar.side,[['left','정면에서 왼쪽 뺨'],['right','정면에서 오른쪽 뺨']],value => {scar.side = value;updateFace();}),
      input('흉터 크기','range',scar.size,value => {scar.size = value;updateFace();},{min:'.4',max:'1.6',step:'.05'}),
      input('흉터 색','color',scar.color,value => {scar.color = value;updateFace();}));
  }
  syncScarCards();
  renderScarControls();

  const coordinates = event => {
    const box = canvas.getBoundingClientRect();
    const clamp = value => Math.max(0,Math.min(1,value));
    return [clamp((event.clientX-box.left)/box.width),clamp((event.clientY-box.top)/box.height)];
  };
  let pointsRemaining = 0;
  canvas.addEventListener('pointerdown',event => {
    if (event.button !== 0 || stroke) return;
    const strokes = candidate.face?.strokes ?? [];
    pointsRemaining = MAX_BRUSH_POINTS - strokes.reduce((total, entry) => total + entry.points.length, 0);
    if (strokes.length >= MAX_STROKES || pointsRemaining < 1) {
      notify('그리기 한도에 도달했습니다. 일부 획을 되돌린 뒤 추가할 수 있습니다.');
      return;
    }
    notify('');
    stroke = {color:brush,width,points:[coordinates(event)],erase:erasing};
    canvas.setPointerCapture(event.pointerId);
    paint();
  });
  canvas.addEventListener('pointermove',event => {
    if (!stroke || !canvas.hasPointerCapture(event.pointerId) || stroke.points.length >= Math.min(240, pointsRemaining)) return;
    const p = coordinates(event), last = stroke.points.at(-1);
    if (Math.hypot(p[0]-last[0],p[1]-last[1]) >= .002) {stroke.points.push(p);paint();}
  });
  canvas.addEventListener('pointerup',event => {
    if (!stroke || !canvas.hasPointerCapture(event.pointerId)) return;
    face().strokes.push(stroke);
    syncFaceControls();
    stroke = null;
    redo = [];
    updateFace();
  });
  canvas.addEventListener('lostpointercapture',() => { if (stroke) { stroke = null; paint(); } });

  const hairControls = node('div','','edit-controls');
  const resetHair = button('원래 머리 디자인으로 복원',()=>{
    delete candidate.hairDesign;
    syncHairDesign();paintHairColors();edited();
  });
  const hairSliders = Object.entries(hairDesignNames).map(([key,title])=>{
    const control = input(title,'range',0,value=>{
      const design=normalizeHairDesign({...candidate.hairDesign,[key]:value / 100});
      if (design) candidate.hairDesign=design;
      else delete candidate.hairDesign;
      syncHairDesign();paintHairColors();edited();
    },{min:0,max:100,step:1});
    const slider=control.lastChild, output=node('span');
    slider.setAttribute('aria-label',title);
    output.className='hair-slider-value';
    control.append(output);
    return {key,control,slider,output};
  });
  function syncHairDesign() {
    for (const {key,control,slider,output} of hairSliders) {
      control.hidden = !supportsHairDesignField(candidate.base.hair,key);
      const value=candidate.hairDesign?.[key] ?? HAIR_DESIGN_DEFAULTS[key];
      slider.value=Math.round(value*100);
      slider.setAttribute('aria-valuetext',hairPercent(value));
      output.textContent=hairPercent(value);
    }
    const addedHair = candidate.items.some(item => partItems.hair.includes(item.kind));
    hairDesignGroup.hidden = addedHair && !hasFringeDesign(candidate.hairDesign);
    resetHair.disabled=!candidate.hairDesign;
  }
  hairControls.append(...hairSliders.map(({control})=>control),resetHair);
  const hairDesignGroup = section('hair','머리 디자인',hairControls);
  syncHairDesign();

  const baseFields = node('div','','edit-controls');
  baseFields.append(optionCards('귀 노출 (정면 기준)',candidate.earExposure ?? 'auto',[
    ['auto','머리 모양 기본값'],['both','양쪽 귀 보이기'],['left','왼쪽 귀만 보이기'],
    ['right','오른쪽 귀만 보이기'],['hidden','양쪽 귀 가리기'],
  ],value => {
    if (value === 'auto') delete candidate.earExposure;
    else candidate.earExposure = value;
    edited();
  }));
  const earGroup = section('hair','귀',baseFields);

  const tops = node('div','','edit-controls');
  const bottoms = node('div','','edit-controls');
  const topPattern = optionCards('상의 무늬', candidate.outfit.pattern, pairs(PATTERNS, patternNames), value => {
    candidate.outfit.pattern = value;
    paintPatternDetails();
    edited();
  }, context && patternPreview);
  const patternColor = input('상의 무늬 색','color',candidate.outfit.patternColor,value => {candidate.outfit.patternColor = value;edited();});
  const patternDetails = node('div','','edit-controls');
  function paintPatternDetails() {
    patternColor.hidden = candidate.outfit.pattern === 'none';
    patternDetails.replaceChildren();
    if (SIZED_MOTIFS.includes(candidate.outfit.pattern)) {
      patternDetails.append(input('앞면 문양 크기','range',candidate.outfit.motifScale ?? 1,value => {
        candidate.outfit.motifScale = value; edited();
      },{min:'.55',max:'1.6',step:'.05'}));
    }
    if (candidate.outfit.pattern === 'band') {
      patternDetails.append(input('가슴 띠 기울기','range',candidate.outfit.bandSlope ?? 0,value => {
        candidate.outfit.bandSlope = value; edited();
      },{min:'-.6',max:'.6',step:'.05'}));
    }
    if (candidate.outfit.pattern === 'lettering') {
      const field = input('가슴 글씨','text',candidate.outfit.shirtText ?? 'ABC',null,{maxLength:12});
      field.lastChild.addEventListener('change',event => {
        const value = event.target.value.trim();
        if (!/^[가-힣A-Za-z0-9 .-]{1,12}$/.test(value)) {
          event.target.value = candidate.outfit.shirtText ?? 'ABC';
          return;
        }
        candidate.outfit.shirtText = value; edited();
      });
      patternDetails.append(field);
    }
    const isBadge = candidate.outfit.pattern === 'letter-badge';
    if (SHIRT_STRIPES.includes(candidate.outfit.pattern)) {
      patternDetails.append(input(candidate.outfit.pattern === 'plaid' ? '가로 줄 색' : '번갈아 그릴 줄 색','color',candidate.outfit.accentColor ?? candidate.outfit.patternColor,
        value => {candidate.outfit.accentColor = value; edited();}),
        button('줄 색 하나로',() => {delete candidate.outfit.accentColor; paintPatternDetails(); edited();}),
        input('상의 줄 개수','range',candidate.outfit.stripeCount ?? 7.4,value => {
          candidate.outfit.stripeCount = value; edited();
        },{min:'2',max:'12',step:'.1'}),
        input('상의 줄 두께','range',candidate.outfit.stripeWidth ?? .35,value => {
          candidate.outfit.stripeWidth = value; edited();
        },{min:'.08',max:'.75',step:'.01'}));
      if (effectiveSleeveLength(candidate.outfit) === 'sleeveless') return;
      patternDetails.append(optionCards('소매 줄무늬',candidate.outfit.sleevePattern ? 'on' : 'off',[['off','단색 소매'],['on','상의 줄무늬 이어 그리기']],value => {
          candidate.outfit.sleevePattern = value === 'on'; paintPatternDetails(); edited();
        }));
      if (candidate.outfit.sleevePattern) patternDetails.append(optionCards('소매 줄 배치',candidate.outfit.sleeveLayout ?? 'match',
        [['match','몸판 무늬 이어 그리기'],['upper-bands','위팔에 가는 세 줄']],value => {
          if (value === 'match') delete candidate.outfit.sleeveLayout;
          else candidate.outfit.sleeveLayout = value;
          edited();
        }),optionCards('무늬를 넣을 소매',candidate.outfit.sleeveSide ?? 'both',
          [['both','양쪽 소매'],['left','정면에서 왼쪽'],['right','정면에서 오른쪽']],value => {
            if (value === 'both') delete candidate.outfit.sleeveSide;
            else candidate.outfit.sleeveSide = value;
            edited();
          }),input('소매 줄 색','color',candidate.outfit.sleeveInk ?? candidate.outfit.patternColor,
        value => {candidate.outfit.sleeveInk = value; edited();}), button('상의와 같은 줄 색',() => {
          delete candidate.outfit.sleeveInk; paintPatternDetails(); edited();
        }));
      return;
    }
    if (candidate.outfit.pattern === 'patches') {
      patternDetails.append(input('아래쪽 얼룩 색','color',candidate.outfit.accentColor ?? candidate.outfit.patternColor,
        value => {candidate.outfit.accentColor = value; edited();}));
      return;
    }
    if (!isBadge && candidate.outfit.pattern !== 'zip-collar') return;
    patternDetails.append(input(isBadge ? '문양 글자 색' : '지퍼 색','color',candidate.outfit.accentColor ?? (isBadge ? '#f4c257' : '#292726'),
      value => {candidate.outfit.accentColor = value; edited();}));
    if (isBadge) patternDetails.append(optionCards('문양 글자',candidate.outfit.letter ?? 'S',
      [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(value => [value,value]),value => {candidate.outfit.letter = value;edited();}));
  }
  const printFields = node('div','','edit-controls');
  function paintPrint() {
    const print = candidate.outfit.print;
    printFields.replaceChildren(optionCards('상의 프린트', print?.kind ?? 'none',
      [['none','없음'],...Object.entries(SHIRT_PRINTS)], kind => {
        if (kind === 'none') delete candidate.outfit.print;
        else candidate.outfit.print = normalizeShirtPrint({kind});
        paintPrint(); edited();
      }));
    if (!print) return;
    printFields.append(input('프린트 크기','range',print.size ?? 1,value => { print.size = value; edited(); },{min:'.5',max:'1.6',step:'.05'}),
      optionCards('프린트 위치',print.position ?? 'center',[['left','정면 왼쪽'],['center','가운데'],['right','정면 오른쪽']],value => { print.position = value; edited(); }));
    if (!['jersey','text'].includes(print.kind)) return;
    printFields.append(input('프린트 색','color',print.color ?? '#25232a',value => { print.color = value; edited(); }));
    const fields = print.kind === 'jersey' ? [['playerName','등 이름'],['number','등번호']] : [['text','프린트 글씨']];
    for (const [key,title] of fields) {
      const field = input(title,'text',print[key],null,{maxLength:key === 'number' ? 2 : 12});
      field.lastChild.addEventListener('change',e => {
        const value = e.target.value.trim();
        try { normalizeShirtPrint({...print,[key]:value}); }
        catch (error) { e.target.value=print[key]; notify(error.message); return; }
        print[key]=value; edited();
      });
      printFields.append(field);
    }
  }
  paintPrint();
  const topTrims = node('div','','edit-controls');
  const bottomTrims = node('div','','edit-controls');
  function paintTrims() {
    topTrims.replaceChildren();
    bottomTrims.replaceChildren();
    for (const [key,label] of [['cuffColor','소맷단'],['hemTrimColor','상의 밑단'],['pocketColor','바지 앞주머니'],['trouserCuffColor','바짓단 선']]) {
      const shape = candidate.outfit.shape;
      if (key === 'cuffColor' && effectiveSleeveLength(candidate.outfit) === 'sleeveless') continue;
      if (key === 'hemTrimColor' && ['skirt','dress','coverall'].includes(shape)) continue;
      if (key === 'pocketColor' && ['skirt','dress'].includes(shape)) continue;
      if (key === 'trouserCuffColor' && ['shorts','skirt','dress'].includes(shape)) continue;
      const trimFields = ['pocketColor', 'trouserCuffColor'].includes(key) ? bottomTrims : topTrims;
      const current = candidate.outfit[key];
      trimFields.append(button(label + (current ? ' 배색 빼기' : ' 배색 넣기'),() => {
        if (current) delete candidate.outfit[key];
        else candidate.outfit[key] = '#383334';
        paintTrims(); edited();
      }));
      if (current && key === 'cuffColor') trimFields.append(input('소맷단 너비','range',candidate.outfit.cuffWidth ?? .065,value => {candidate.outfit.cuffWidth = value; edited();},{min:'.04',max:'.24',step:'.01'}));
      if (current) trimFields.append(input(label + ' 색','color',current,value => {candidate.outfit[key] = value; edited();}));
    }
  }
  const openingFields = node('div','','edit-controls');
  function paintOpening() {
    const opening = candidate.outfit.frontOpening ?? 'none';
    openingFields.replaceChildren(optionCards('앞 여밈',opening,[['none','없음'],['zip','가운데 지퍼'],['open','열린 겉옷'],['buttons','일자 단추']],value => {
      if (value === 'none') {delete candidate.outfit.frontOpening; delete candidate.outfit.openingColor;}
      else candidate.outfit.frontOpening = value;
      paintOpening(); edited();
    }));
    if (opening === 'open') openingFields.append(input('겉옷 열린 폭','range',candidate.outfit.openingWidth ?? 1,value => {
      candidate.outfit.openingWidth = value; edited();
    },{min:'.65',max:'1.85',step:'.05'}));
    if (opening === 'buttons') openingFields.append(
      input('단추 색','color',candidate.outfit.buttonColor ?? candidate.outfit.openingColor ?? '#322e2a',value => {candidate.outfit.buttonColor = value; edited();}),
      input('단추 개수','range',candidate.outfit.buttonCount ?? 3,value => {candidate.outfit.buttonCount = value; edited();},{min:'2',max:'8',step:'1'}));
    if (opening === 'open') openingFields.append(input('안쪽 옷 색','color',candidate.outfit.liningColor ?? '#fff6df',value => {
      candidate.outfit.liningColor = value; edited();
    }));
    if (opening !== 'none') openingFields.append(input('여밈선 색','color',candidate.outfit.openingColor ?? '#322e2a',value => {
      candidate.outfit.openingColor = value; edited();
    }));
  }
  paintOpening();
  const collarFields = node('div','','edit-controls');
  function paintCollar() {
    const kind = candidate.outfit.neckline ?? 'none';
    collarFields.replaceChildren(optionCards('목깃',kind,[['none','없음'],['crew','둥근 목둘레'],['v','브이넥'],['sweetheart','하트 목선'],['pointed','뾰족한 셔츠 깃'],['spread','열린 셔츠 칼라'],['crossed','교차 깃'],['tie','셔츠 깃과 넥타이']],value => {
      candidate.outfit.neckline = value;
      paintCollar(); edited();
    }));
    if (kind === 'none') return;
    if (['crew','v','sweetheart','pointed','spread'].includes(kind)) {
      if (kind !== 'pointed' || candidate.outfit.neckInsetColor) {
        collarFields.append(input('목선 폭','range',candidate.outfit.necklineWidth ?? 1,value => {candidate.outfit.necklineWidth = value; edited();},{min:'.55',max:'1.2',step:'.05'}),
          input('목선 깊이','range',candidate.outfit.necklineDepth ?? 1,value => {candidate.outfit.necklineDepth = value; edited();},{min:'.35',max:'1.4',step:'.05'}));
      }
      collarFields.append(button(candidate.outfit.neckInsetColor ? '목 안쪽 배색 빼기' : '목 안쪽 배색 넣기',() => {
          if (candidate.outfit.neckInsetColor) delete candidate.outfit.neckInsetColor;
          else candidate.outfit.neckInsetColor = candidate.colors.skin ?? '#f1dfcb';
          paintCollar(); edited();
        }));
      if (candidate.outfit.neckInsetColor) collarFields.append(input('목 안쪽 색','color',candidate.outfit.neckInsetColor,value => {candidate.outfit.neckInsetColor = value; edited();}));
    }
    collarFields.append(input(kind === 'tie' ? '넥타이 색' : '목깃 색','color',candidate.outfit.collarColor ?? '#f5eee4',value => {
      candidate.outfit.collarColor = value; edited();
    }));
    if (['pointed','spread','crossed','tie'].includes(kind)) collarFields.append(input('깃 테두리 색','color',candidate.outfit.collarTrim ?? '#544740',value => {
      candidate.outfit.collarTrim = value; edited();
    }));
  }
  paintCollar();
  const legFields = node('div','','edit-controls');
  const legPatterns = pairs(['none', ...LEG_PATTERNS], legPatternNames);
  const bottomPattern = optionCards('하의 무늬', candidate.outfit.legPattern?.type ?? 'none', legPatterns, value => {
    if (value === 'none') delete candidate.outfit.legPattern;
    else candidate.outfit.legPattern = {...DEFAULT_LEG_PATTERN, ...candidate.outfit.legPattern, type: value};
    paintLegFields();
    edited();
  }, context && (value => patternPreview({ diagonal: 'rising-diagonal', reverse: 'diagonal' }[value] ?? value)));
  function paintLegFields() {
    const art = candidate.outfit.legPattern;
    legFields.replaceChildren();
    if (!art) return;
    const update = key => value => { art[key] = value; edited(); };
    legFields.append(optionCards('무늬 위치',art.side,[['both','양쪽 다리'],['left','정면에서 왼쪽'],['right','정면에서 오른쪽']],update('side')),
      input('하의 무늬 색','color',art.color,update('color')),
      input('줄 개수','range',art.count,update('count'),{min:'2',max:'9',step:'1'}),
      input('줄 두께','range',art.width,update('width'),{min:'.08',max:'.72',step:'.01'}));
  }
  paintLegFields();
  const length = input('치맛단 길이','range',candidate.outfit.hemLength ?? 1,value => {candidate.outfit.hemLength = value;edited();},
    {min:'.8',max:'1.65',step:'.01'});
  const optionalCut = key => value => {
    if (value) candidate.outfit[key] = value; else delete candidate.outfit[key];
    garmentChanged();
  };
  const sleeves = optionCards('소매 길이',candidate.outfit.sleeveLength ?? '',[['','옷 기본 길이'],['sleeveless','민소매'],['short','반팔'],['elbow','팔꿈치 길이'],['long','긴팔']],optionalCut('sleeveLength'));
  const shorts = optionCards('반바지 길이',candidate.outfit.shortsLength ?? '',[['','기본 길이'],['short','짧게'],['knee','무릎까지']],optionalCut('shortsLength'));
  const dressCut = optionCards('드레스 재단',candidate.outfit.dressCut ?? '',[['','기본 치마'],['a-line','A라인 원피스'],['pleated','주름 원피스']],optionalCut('dressCut'));

  function garmentCards(category, title, options) {
    const { pickerExtras, settings } = containers.get(category);
    const choices = node('div', '', 'part-options part-options--outfit');
    const framing = category === 'belt' ? 'belt' : 'outfit';
    const cards = options.map(([value, name]) => {
      const outfit = () => withGarment(candidate.outfit, category, value);
      const select = () => {
        const next = outfit();
        if (next === candidate.outfit) return;
        candidate.outfit = next;
        garmentChanged();
        settings.scrollTop = 0;
      };
      const look = () => avatarDetailsFromStudio({...candidate, outfit: outfit()});
      const card = previewCard(category, {
        value, name, group: title, action: 'avatar_detail_option_change', select,
      }, look, framing);
      choices.append(card);
      return [value, card];
    });
    section(category, title, choices, pickerExtras);
    return () => {
      const selected = selectedGarment(candidate.outfit, category);
      for (const [value, card] of cards) card.setAttribute('aria-pressed', String(value === selected));
    };
  }

  const syncTop = garmentCards('outfit', '상의 모양', pairs(OUTFIT_SHAPES.filter(shape => !isBottomShape(shape)), outfitNames));
  const syncBottom = garmentCards('bottom', '하의 모양', [
    ['default', '긴바지'], ...pairs(OUTFIT_SHAPES.filter(isBottomShape), outfitNames),
  ]);
  const syncBelt = garmentCards('belt', '허리띠 형태', [['none','없음'],['buckle','버클'],['sash','천 매듭']]);
  const beltColor = input('허리띠 색', 'color', candidate.outfit.beltColor ?? '#312c29', value => {
    candidate.outfit.beltColor = value;
    edited();
  });
  const beltSettings = section('belt', '허리띠 배색', beltColor);
  const topNote = node('p', '재킷, 긴 드레스, 전신복은 하의도 함께 바뀌어요.', 'outfit-note');
  const bottomNote = node('p', '하의를 바꾸면 상의가 기본 모양으로 돌아가요.', 'outfit-note');
  containers.get('outfit').pickerExtras.append(topNote);
  containers.get('bottom').pickerExtras.append(bottomNote);
  function garmentChanged() {
    syncGarments();
    paintPartColors();
    edited();
  }
  function syncGarments() {
    const shape = candidate.outfit.shape;
    const skirt = ['dress','skirt'].includes(shape);
    length.hidden = !skirt;
    dressCut.hidden = shape !== 'dress';
    shorts.hidden = shape !== 'shorts';
    bottomPattern.hidden = skirt;
    legFields.hidden = skirt;
    bottomGrain.hidden = skirt && !(shape === 'dress' && candidate.outfit.dressCut);
    paintTrims();
    paintPatternDetails();
    markOption(sleeves, candidate.outfit.sleeveLength ?? '');
    syncTop();
    syncBottom();
    syncBelt();
    beltSettings.hidden = !candidate.outfit.beltColor;
    beltColor.lastChild.value = candidate.outfit.beltColor ?? '#312c29';
    bottomNote.hidden = !['dress', 'coverall', 'jacket'].includes(shape);
  }
  const topGrain = input('상의 연필 채색 농도','range',candidate.outfit.topGrain ?? 0,
    value => {candidate.outfit.topGrain = value; edited();},{min:'0',max:'1',step:'.05'});
  const bottomGrain = input('하의 연필 채색 농도','range',candidate.outfit.bottomGrain ?? 0,
    value => {candidate.outfit.bottomGrain = value; edited();},{min:'0',max:'1',step:'.05'});
  tops.append(sleeves, patternColor, patternDetails, printFields, topTrims, collarFields, openingFields, topGrain);
  bottoms.append(shorts, dressCut, length, legFields, bottomTrims, bottomGrain);
  syncGarments();
  const colorGroups = Object.entries(colorsByCategory).map(([category, keys]) => {
    const fields = node('div','','edit-controls');
    const group = section(category,'부분별 색',fields);
    return {fields,keys,group};
  });
  function paintColors() {
    for (const [key,field] of Object.entries(primaryColors)) {
      const choices = choiceLists.get(field);
      choices.querySelector('.part-color-field')?.remove();
      const hairItem = key === 'hair' && candidate.items.find(item => partItems.hair.includes(item.kind));
      const value = hairItem?.color ?? candidate.colors[key] ?? AVATAR_PALETTE[field][candidate.base[field]];
      choices.append(input('직접 선택','color',value,next => {
        if (hairItem) hairItem.color = next;
        else candidate.colors[key] = next;
        if (key === 'skin') paintPartColors();
        paintEquipmentColors();
        if (key === 'hair') paintHairColors();
        paint();
        edited();
      }));
    }
    paintPartColors();
  }
  function paintPartColors() {
    for (const {fields,keys,group} of colorGroups) {
      const available = keys.filter(key => (
        (key !== 'feet' || isBarefoot(candidate.colors))
        && (key !== 'sleeves' || effectiveSleeveLength(candidate.outfit) !== 'sleeveless')
      ));
      fields.replaceChildren(...available.map(key => {
        const name = basePalette[key];
        const base = AVATAR_PALETTE[name][candidate.base[name]];
        const top = candidate.colors.top ?? base;
        let fallback = base;
        if (name === 'skin') fallback = candidate.colors.skin ?? base;
        if (key === 'sleeves') fallback = top;
        if (key === 'bottom') fallback = ['coverall','dress'].includes(candidate.outfit.shape) ? top : '#302e2c';
        const labelNode = input(colorNames[key],'color',candidate.colors[key] ?? fallback,value => {
          candidate.colors[key] = value;
          if (key === 'top') paintPartColors();
          edited();
        });
        return colorControl(labelNode,'기본값',() => {
          if (key === 'feet') candidate.colors.feet = fallback;
          else delete candidate.colors[key];
          paintPartColors();
          edited();
        });
      }));
      group.hidden = available.length === 0;
    }
  }
  section('outfit', '상의 무늬와 마감', tops);
  section('bottom', '하의 무늬와 마감', bottoms);
  const finish = node('div','','edit-controls');
  const tone = input('전신 농담 강도','range',candidate.bodyFinish?.variation || .5,value => {
    candidate.bodyFinish = {variation:value}; edited();
  },{min:'.05',max:'1',step:'.05'});
  const finishMode = optionCards('얼굴·몸·동물 귀 재질',candidate.bodyFinish ? (candidate.bodyFinish.variation ? 'soft' : 'matte') : 'separate',
    [['separate','부분별 기본 재질'],['matte','무광 단색'],['soft','무광 · 옅은 농담']],value => {
      if (value === 'separate') delete candidate.bodyFinish;
      else candidate.bodyFinish = {variation:value === 'matte' ? 0 : Number(tone.lastChild.value)};
      tone.hidden = value !== 'soft';
      edited();
    });
  tone.hidden = !candidate.bodyFinish?.variation;
  finish.append(finishMode,tone);
  section('face','전신 재질',finish);
  const hairFields = node('div','','edit-controls');
  const hairColorGroup = section('hair','머리 구역별 색',hairFields);
  function paintHairColors() {
    const inherited = candidate.colors.hair ?? AVATAR_PALETTE.hairColor[candidate.base.hairColor];
    const keys = [...activeHairColors(candidate.base.hair)];
    if (hasFringeDesign(candidate.hairDesign) && !keys.includes('hairFront')) keys.push('hairFront');
    hairFields.replaceChildren(...keys.map(key => {
      const control = input(HAIR_COLORS[key] + ' 색','color',candidate.colors[key] ?? inherited,value => {
        candidate.colors[key] = value; edited();
      });
      return colorControl(control,'기본 머리색',() => { delete candidate.colors[key]; paintHairColors(); edited(); });
    }));
    hairColorGroup.hidden = !keys.length;
  }
  paintHairColors();
  const equipmentGroups = Object.entries(equipmentByCategory).map(([category, keys]) => {
    const fields = node('div','','edit-controls');
    const group = section(category,'장식 색',fields);
    return {fields,keys,group,category};
  });
  function paintEquipmentColors() {
    const swatches = equipmentSwatches(candidate.base, candidate.colors);
    const available = activeEquipmentColors(candidate.base,candidate.colors);
    for (const {fields,keys,group,category} of equipmentGroups) {
      fields.replaceChildren(...keys.filter(key => available.includes(key)).map(key => {
        const control = input(EQUIPMENT_COLORS[key],'color',swatches[key],value => { candidate.colors[key] = value; edited(); });
        return colorControl(control,'기본값',() => { delete candidate.colors[key]; paintEquipmentColors(); edited(); });
      }));
      group.hidden = !fields.childElementCount || (category === 'hat' && !hasStockHat(candidate.base.hat,candidate.items));
    }
  }
  paintColors();
  paintEquipmentColors();

  const itemGroups = itemSections.map(({category,title,kinds,native,list,empty}) => {
    const fields = node('div','','edit-items');
    const cards = new Map();
    const mainChoices = native || list;
    const choices = mainChoices ? choiceLists.get(mainChoices) : node('div','','part-options');
    if (category === 'backwear') choices.classList.add('part-options--backwear');
    const exclusive = Boolean(native || empty);
    const options = (empty ? ['',...kinds] : kinds).flatMap(attachmentChoices);
    for (const option of options) {
      const {kind} = option;
      const card = previewCard(category, {
        value: kind, name: option.name ?? kindNames[kind],
        group: {hat:'모자 모양', hair:'머리 모양', handheld:'손에 드는 물건'}[native],
        action: kind ? 'avatar_detail_item_add' : 'avatar_detail_item_remove',
        select: () => chooseItem(option,{category,kinds,native,exclusive,options}),
      }, () => {
        const stored = candidate.items.find(item => matchingAttachmentChoice(item,options) === option);
        const items = [stored ?? partChoice(option,native,'preview-part')];
        if (native === 'hair') return avatarDetailsFromStudio({
          ...candidate, base: {...candidate.base,hair:'bald',hat:'none'}, hairDesign: undefined, items,
        });
        return avatarDetailsFromStudio({...candidate,items});
      }, native === 'hair' ? 'face' : 'attachment');
      card.dataset.extraPart = kind;
      const removeHint = kind ? node('span','× 빼기','part-remove-hint') : null;
      if (removeHint) {
        removeHint.setAttribute('aria-hidden','true');
        card.append(removeHint);
      }
      cards.set(option,{card,removeHint});
      choices.append(card);
    }
    const {pickerExtras,selected} = containers.get(category);
    if (!mainChoices) section(category,title,choices,pickerExtras);
    selected.append(fields);
    return {fields,kinds,cards,options};
  });
  containers.get('outfit').pickerExtras.append(topPattern);
  containers.get('bottom').pickerExtras.append(bottomPattern);
  function partChoice(option,native,id) {
    const item = attachmentChoice(option,id);
    if (native === 'hair') item.color = candidate.colors.hair ?? AVATAR_PALETTE.hairColor[candidate.base.hairColor];
    return item;
  }
  function chooseItem(option,{category,kinds,native,exclusive,options}) {
    const {kind} = option;
    const matches = item => matchingAttachmentChoice(item,options) === option;
    const baseBook = kind === 'book' && candidate.base.handheld === 'book';
    if (baseBook || candidate.items.some(matches)) {
      candidate.items = candidate.items.filter(item => !matches(item));
      if (baseBook) candidate.base.handheld = 'none';
      refreshItems();
      return;
    }
    const items = candidate.items.filter(item => exclusive ? !kinds.includes(item.kind) : item.kind !== kind);
    if (kind) {
      const previous = candidate.items.find(item => item.kind === kind);
      const item = partChoice(option,native,previous?.id ?? crypto.randomUUID());
      if (previous) item.color = previous.color;
      if (category === 'outfit') {
        const worn = candidate.items.find(entry => kinds.includes(entry.kind));
        if (worn) item.anchor = worn.anchor;
      }
      if (items.some(entry => entry.anchor === item.anchor)) {
        notify(anchorNames[item.anchor] + '에 이미 소품이 있습니다. 기존 소품을 옮기거나 빼 주세요.');
        return;
      }
      items.push(item);
    }
    candidate.items = items;
    if (native === 'hair') {
      candidate.base.hair = 'bald';
      delete candidate.hairDesign;
      syncHairDesign();
      paintHairColors();
    } else if (native) candidate.base[native] = 'none';
    refreshItems();
    containers.get(category).settings.scrollTop = 0;
  }
  function paintItems() {
    earGroup.hidden = candidate.items.some(item => item.kind === 'button-ears' && item.anchor === 'head');
    for (const {fields,kinds,cards,options} of itemGroups) {
      const selected = candidate.items.filter(item => kinds.includes(item.kind));
      const activeOptions = new Set();
      fields.replaceChildren(...selected.flatMap(item => {
        const option = matchingAttachmentChoice(item,options);
        activeOptions.add(option);
        return partItems.hair.includes(item.kind) ? [] : [renderItem(item,option?.name ?? kindNames[item.kind])];
      }));
      fields.hidden = !fields.childElementCount;
      for (const [option,{card,removeHint}] of cards) {
        const {kind} = option;
        const selectedChoice = kind
          ? activeOptions.has(option) || (kind === 'book' && candidate.base.handheld === 'book')
          : !selected.length;
        card.setAttribute('aria-pressed',String(selectedChoice));
        if (removeHint) {
          removeHint.hidden = !selectedChoice;
          card.dataset.phCaptureAttributeAction = selectedChoice ? 'avatar_detail_item_remove' : 'avatar_detail_item_add';
          if (selectedChoice) card.setAttribute('aria-description','다시 누르면 장착을 해제합니다.');
          else card.removeAttribute('aria-description');
        }
      }
    }
  }
  function refreshItems() {
    syncHairDesign();
    paintItems();
    paintColors();
    paintEquipmentColors();
    edited();
  }
  function renderItem(item,name) {
    const row = node('div','','edit-controls');
    const pinColors = pinColorNames[item.kind];
    const fixed = isHeadPart(item.kind);
    if (!fixed) {
      const positions = ANCHORS.filter(key => key === item.anchor || !candidate.items.some(entry => entry.anchor === key));
      row.append(optionCards('위치',item.anchor,pairs(positions,anchorNames),value => {
        item.anchor = value;
        paintItems();
        edited();
      }));
    }
    row.append(input(pinColors?.[0] ?? '색','color',item.color,value => {item.color = value;edited();}));
    if (!fixed) {
      for (const [key,label] of [['size','크기'],['length','길이']]) {
        row.append(input(label,'range',item[key],value => {item[key] = value;edited();},{min:'.4',max:'1.8',step:'.01'}));
      }
    }
    if (pinColors || item.kind === 'rod') row.append(input(pinColors?.[1] ?? '막대 끝 색','color',item.accentColor ?? PIN_ACCENT,value => {
      item.accentColor = value; edited();
    }));
    if (item.kind === 'wing-pair') row.append(input('깃털 선 색','color',item.accentColor ?? WING_COLORS.feathers,value => {
      item.accentColor = value; edited();
    }));
    if (item.kind === 'button-ears') row.append(optionCards('둥근 귀 위치',item.earPlacement ?? 'crown',[['crown','머리 위 양옆'],['cheeks','볼 양옆']],value => {
      if (value === 'cheeks') item.earPlacement = value;
      else delete item.earPlacement;
      edited();
    }));
    if (item.kind === 'cape') row.append(optionCards('망토 형태',item.cut ?? 'draped',[['draped','등으로 늘어뜨리기'],['spread','어깨 양옆으로 펼치기'],['train','길게 흐르는 뒷자락']],value => {
      if (value === 'draped') delete item.cut;
      else item.cut = value;
      edited();
    }));
    if (item.kind === 'cape') row.append(optionCards('망토 무늬',item.motif || 'none',[['none','없음'],['snow','눈송이 세 개']],value => {
      if (value === 'none') delete item.motif;
      else item.motif = value;
      edited();
    }));
    return fieldGroup(name,row);
  }
  paintItems();
  paint();
  for (const [category, {detail}] of containers) detail.replaceChildren(grids.get(category));
  return category => previews.get(category) ?? [];
}
