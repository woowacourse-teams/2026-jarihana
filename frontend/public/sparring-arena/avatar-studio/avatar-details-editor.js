import { EQUIPMENT_COLORS, activeEquipmentColors, equipmentSwatches } from '../src/equipment-colors.js';
import { activeHairColors, HAIR_COLORS } from '../src/hair-colors.js';
import { HAIR_DESIGN_DEFAULTS, supportsHairDesignField, normalizeHairDesign, toStudioAvatarAppearance, avatarDetailsFromStudio, hasDrawnBrows, SHIRT_PRINTS, normalizeShirtPrint, PIN_ACCENT, WING_COLORS, PIN_KINDS, ANCHORS, COLOR_FIELDS, CHEEK_SHAPES, DEFAULT_FACE, DEFAULT_LEG_PATTERN, DEFAULT_SCAR, EYE_SHAPES, FACE_COVERAGES, FACE_PRESETS, ITEM_KINDS, LEG_PATTERNS, MAX_BRUSH_POINTS, MAX_STROKES, MOUTH_SHAPES, NOSE_SHAPES, OUTFIT_SHAPES, PATTERNS, SHIRT_STRIPES, SIZED_MOTIFS } from '../src/avatar-details.js';
import { AVATAR_PALETTE } from '../src/avatar-appearance.js';
import { drawFace } from '../src/studio-face.js';

import { faceNames, cheekNames, eyeNames, hairDesignNames, hairPercent, mouthNames, noseNames, colorNames, outfitNames, legPatternNames, patternNames, kindNames, anchorNames } from './avatar-details-labels.js';

const defaultAnchors = {'sliding-player':'groundSide','wing-pair':'back','swept-arcs':'back','animal-staff':'leftHand',crest:'head', tuft:'head', 'pointed-hat':'head', 'fan-rim':'head', bun:'head', cape:'back', flower:'head', sprout:'head', 'single-leaf':'head', 'ear-pair':'head', 'button-ears':'head','bear-ears':'head', 'pointed-ears':'head', 'wide-hat':'head', 'ribbed-brim-hat':'head','straw-hat':'head','rounded-cat-ears':'head','lightning-pin':'hairRight',hammer:'rightHand', ball:'ground', instrument:'leftHand', rod:'rightHand', charm:'chest','lanyard-badge':'chest', lightning:'head', book:'rightHand', 'toy-blaster':'rightHand','spade-pin':'hairRight','flower-pin':'hairRight','round-pin':'hairRight','bow-pin':'hairCenter'};
const basePalette = {skin:'skin',hands:'skin',feet:'skin',hair:'hairColor',top:'outfit',bottom:'outfit',sleeves:'outfit',shoes:'shoeColor',hat:'hatColor',bag:'bagColor'};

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

function select(text, value, pairs, change) {
  const el = node('select');
  el.setAttribute('aria-label',text);
  el.dataset.phCaptureAttributeAction = 'avatar_detail_option_change';
  for (const [id,title] of pairs) {
    const option = node('option',title);
    option.value = id;
    el.append(option);
  }
  el.value = value;
  el.addEventListener('change', () => change(el.value));
  return label(text,el);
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
  return label(text,el);
}

function pairs(values, names) { return values.map(value => [value,names[value] ?? value]); }

export function mountAvatarDetails(container, appearance, onChange) {
  const candidate = toStudioAvatarAppearance(appearance);
  const notice = node('p','','muted');
  notice.setAttribute('role','status');
  const notify = msg => { notice.textContent = msg; };
  const edited = () => {
    try {
      onChange(avatarDetailsFromStudio(candidate));
      notify('');
    } catch (error) {
      notify(error.message);
    }
  };
  const grid = node('div','','avatar-detail-panel');
  const facePanel = node('div','','face-editor');
  const more = node('div','','edit-more');
  const tools = node('div','','edit-controls');
  const canvas = node('canvas','','paint');
  canvas.width = 360;
  canvas.height = 360;
  canvas.setAttribute('aria-label','아바타 얼굴 그리기');
  canvas.dataset.phCaptureAttributeAction = 'avatar_detail_draw_face';
  const context = canvas.getContext('2d');
  function details(title, child, open = false) {
    const el = node('details');
    el.open = open;
    const summary = node('summary',title);
    summary.dataset.phCaptureAttributeAction = 'avatar_detail_section_toggle';
    el.append(summary,child);
    more.append(el);
    return el;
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
  const selectors = ['eyelid','mouth','eyeSize'].map((key, index) => input(
    ['눈꺼풀','입꼬리','눈 크기'][index], 'range', candidate.face?.[key] ?? DEFAULT_FACE[key],
    value => { face()[key] = value; updateFace(); }, {min:key === 'eyeSize' ? '.6' : '0',max:key === 'eyeSize' ? '1.5' : '1',step:'.01'},
  ));
  const ink = input('표정 선 색','color',candidate.face?.ink ?? DEFAULT_FACE.ink,value => {
    face().ink = value; syncFaceControls(); updateFace();
  });
  function chooseFacePart(key,label,choices,names,fallback) {
    return select(label,candidate.face?.[key] ?? fallback,pairs(choices,names),value => {
      face()[key] = value;
      syncFaceControls();
      updateFace();
    });
  }
  const eyeShape = chooseFacePart('eyeShape','눈 모양',EYE_SHAPES,eyeNames,'auto');
  const underEyeShadow = input('눈 밑 그늘','range',candidate.face?.underEyeShadow ?? 0,value => {
    face().underEyeShadow = value; updateFace();
  },{min:'0',max:'1',step:'.05'});
  const mouthShape = chooseFacePart('mouthShape','입 모양',MOUTH_SHAPES,mouthNames,'auto');
  const noseShape = chooseFacePart('noseShape','코 모양',NOSE_SHAPES,noseNames,'none');
  const cheeks = chooseFacePart('cheeks','볼터치',CHEEK_SHAPES,cheekNames,'auto');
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
  const coverage = select('얼굴 칠 범위',candidate.face?.coverage ?? DEFAULT_FACE.coverage,
    pairs(FACE_COVERAGES,{front:'얼굴 앞쪽',head:'머리 전체'}),
    value => {face().coverage = value;updateFace();});
  function syncFaceControls() {
    coverage.lastChild.value = candidate.face?.coverage ?? DEFAULT_FACE.coverage;
    coverage.hidden = candidate.face?.preset !== 'flag';
    mode.lastChild.value = candidate.face?.preset ?? '';
    const keys = ['eyelid','mouth','eyeSize'];
    selectors.forEach((entry,index) => { entry.lastChild.value = candidate.face?.[keys[index]] ?? DEFAULT_FACE[keys[index]]; });
    ink.lastChild.value = candidate.face?.ink ?? DEFAULT_FACE.ink;
    browColor.lastChild.value = candidate.face?.browColor ?? ink.lastChild.value;
    browThickness.lastChild.value = candidate.face?.browThickness ?? 1;
    browWidth.lastChild.value = candidate.face?.browWidth ?? 1;
    browWidth.hidden = browThickness.hidden = browColor.hidden = resetBrowColor.hidden = !hasDrawnBrows(candidate.face);
    resetBrowColor.disabled = !candidate.face?.browColor;
    const visibleFace = Boolean(candidate.face);
    for (const [control,key,fallback] of [[eyeShape,'eyeShape','auto'],[mouthShape,'mouthShape','auto'],[noseShape,'noseShape','none'],[cheeks,'cheeks','auto']]) {
      control.lastChild.value = candidate.face?.[key] ?? fallback;
      control.lastChild.disabled = !visibleFace;
    }
    for (const control of faceSliders.querySelectorAll('input')) control.disabled = !visibleFace;
    mouthColor.lastChild.value = candidate.face?.mouthColor ?? candidate.face?.ink ?? DEFAULT_FACE.ink;
    mouthDimensions.forEach((control,index) => { control.lastChild.value = candidate.face?.[index ? 'mouthHeight' : 'mouthWidth'] ?? 1; });
    eyeColors.forEach((control,index) => {
      control.hidden = !['pupil-rings','oval-lidded'].includes(candidate.face?.eyeShape);
      control.lastChild.value = candidate.face?.[index ? 'pupilColor' : 'eyeRimColor'] ?? candidate.face?.ink ?? DEFAULT_FACE.ink;
    });
    const roundOpen = candidate.face?.preset === 'round' && !candidate.face.mouthShape && candidate.face.mouth > .54;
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
  const mode = select('표정 방식',candidate.face?.preset ?? '',[['','기존 입체 얼굴'],...pairs(FACE_PRESETS,faceNames)], value => {
    if (value) {
      const current = face();
      current.preset = value;
      for (const key of ['eyeShape','browColor','browThickness','browWidth','underEyeShadow','eyeRimColor','pupilColor','mouthShape','mouthWidth','mouthHeight','mouthColor','mouthFill','noseShape','cheeks','cheekColor','cheekSize','muzzleColor']) delete current[key];
    }
    else { candidate.face = null; redo = []; }
    syncFaceControls();
    updateFace();
  });
  faceSliders.append(eyeShape,...eyeColors,browThickness,browWidth,browColor,resetBrowColor,underEyeShadow,mouthShape,...mouthDimensions,mouthFill,noseShape,cheeks,cheekColor,cheekSize,muzzleColor,...selectors,ink,mouthColor,resetMouthColor);
  syncFaceControls();
  tools.append(input('붓 색','color',brush,value => {brush = value;}),input('굵기','range',width,value => {width = value;},{min:'.002',max:'.12',step:'.001'}),erase,undoButton,redoButton);
  const facePreview = node('div', '', 'edit-face-preview');
  facePreview.append(canvas, tools);
  facePanel.append(mode, coverage, faceSliders, facePreview);
  const scarFields = node('div','','edit-controls');
  function renderScarControls() {
    const scar = candidate.scar;
    scarFields.replaceChildren(select('흉터 모양',scar?.style ?? '',[['','없음'],['stitched','봉합 자국'],['slash','사선 흉터']],value => {
      if (value) candidate.scar = {...DEFAULT_SCAR,...candidate.scar,style:value};
      else delete candidate.scar;
      renderScarControls(); updateFace();
    }));
    if (!scar) return;
    scarFields.append(select('흉터 위치',scar.side,[['left','정면에서 왼쪽 뺨'],['right','정면에서 오른쪽 뺨']],value => {scar.side = value;updateFace();}),
      input('흉터 크기','range',scar.size,value => {scar.size = value;updateFace();},{min:'.4',max:'1.6',step:'.05'}),
      input('흉터 색','color',scar.color,value => {scar.color = value;updateFace();}));
  }
  renderScarControls();
  details('흉터',scarFields,Boolean(candidate.scar));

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

  const hairPanel = node('div','','edit-more');
  const hairControls = node('div','','edit-controls');
  const resetHair = button('원래 머리 디자인으로 복원',()=>{
    delete candidate.hairDesign;
    syncHairDesign();edited();
  });
  const hairSliders = Object.entries(hairDesignNames).map(([key,title])=>{
    const control = input(title,'range',0,value=>{
      const design=normalizeHairDesign({...candidate.hairDesign,[key]:value / 100});
      if (design) candidate.hairDesign=design;
      else delete candidate.hairDesign;
      syncHairDesign();edited();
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
    resetHair.disabled=!candidate.hairDesign;
  }
  syncHairDesign();
  hairControls.append(...hairSliders.map(({control})=>control),resetHair);
  hairPanel.append(hairControls);
  details('머리 디자인',hairPanel,Boolean(candidate.hairDesign));

  const baseFields = node('div','','edit-controls');
  baseFields.append(select('귀 노출 (정면 기준)',candidate.earExposure ?? 'auto',[
    ['auto','머리 모양 기본값'],['both','양쪽 귀 보이기'],['left','왼쪽 귀만 보이기'],
    ['right','오른쪽 귀만 보이기'],['hidden','양쪽 귀 가리기'],
  ],value => {
    if (value === 'auto') delete candidate.earExposure;
    else candidate.earExposure = value;
    edited();
  }));
  details('귀 노출',baseFields,Boolean(candidate.earExposure));

  const clothes = node('div','','edit-controls');
  const pattern = select('상의 무늬',candidate.outfit.pattern,pairs(PATTERNS,patternNames),value => {candidate.outfit.pattern = value; paintPatternDetails(); edited();});
  const patternColor = input('상의 무늬 색','color',candidate.outfit.patternColor,value => {candidate.outfit.patternColor = value;edited();});
  const patternDetails = node('div','','edit-controls');
  function paintPatternDetails() {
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
        },{min:'.08',max:'.75',step:'.01'}),
        select('소매 줄무늬',candidate.outfit.sleevePattern ? 'on' : 'off',[['off','단색 소매'],['on','상의 줄무늬 이어 그리기']],value => {
          candidate.outfit.sleevePattern = value === 'on'; paintPatternDetails(); edited();
        }));
      if (candidate.outfit.sleevePattern) patternDetails.append(select('소매 줄 배치',candidate.outfit.sleeveLayout ?? 'match',
        [['match','몸판 무늬 이어 그리기'],['upper-bands','위팔에 가는 세 줄']],value => {
          if (value === 'match') delete candidate.outfit.sleeveLayout;
          else candidate.outfit.sleeveLayout = value;
          edited();
        }),select('무늬를 넣을 소매',candidate.outfit.sleeveSide ?? 'both',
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
    if (isBadge) patternDetails.append(select('문양 글자',candidate.outfit.letter ?? 'S',
      [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(value => [value,value]),value => {candidate.outfit.letter = value;edited();}));
  }
  paintPatternDetails();
  const printFields = node('div','','edit-controls');
  function paintPrint() {
    const print = candidate.outfit.print;
    printFields.replaceChildren(select('상의 프린트', print?.kind ?? 'none',
      [['none','없음'],...Object.entries(SHIRT_PRINTS)], kind => {
        if (kind === 'none') delete candidate.outfit.print;
        else candidate.outfit.print = normalizeShirtPrint({kind});
        paintPrint(); edited();
      }));
    if (!print) return;
    printFields.append(input('프린트 크기','range',print.size ?? 1,value => { print.size = value; edited(); },{min:'.5',max:'1.6',step:'.05'}),
      select('프린트 위치',print.position ?? 'center',[['left','정면 왼쪽'],['center','가운데'],['right','정면 오른쪽']],value => { print.position = value; edited(); }));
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
  const trimFields = node('div','','edit-controls');
  function paintTrims() {
    trimFields.replaceChildren();
    for (const [key,label] of [['cuffColor','소맷단'],['hemTrimColor','상의 밑단'],['pocketColor','바지 앞주머니'],['trouserCuffColor','바짓단 선']]) {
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
  paintTrims();
  const openingFields = node('div','','edit-controls');
  function paintOpening() {
    const opening = candidate.outfit.frontOpening ?? 'none';
    openingFields.replaceChildren(select('앞 여밈',opening,[['none','없음'],['zip','가운데 지퍼'],['open','열린 겉옷'],['buttons','일자 단추']],value => {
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
    collarFields.replaceChildren(select('목깃',kind,[['none','없음'],['crew','둥근 목둘레'],['v','브이넥'],['sweetheart','하트 목선'],['pointed','뾰족한 셔츠 깃'],['spread','열린 셔츠 칼라'],['crossed','교차 깃'],['tie','셔츠 깃과 넥타이']],value => {
      candidate.outfit.neckline = value;
      paintCollar(); edited();
    }));
    if (kind === 'none') return;
    if (['crew','v','sweetheart','pointed','spread'].includes(kind)) {
      collarFields.append(input('목선 폭','range',candidate.outfit.necklineWidth ?? 1,value => {candidate.outfit.necklineWidth = value; edited();},{min:'.55',max:'1.2',step:'.05'}),
        input('목선 깊이','range',candidate.outfit.necklineDepth ?? 1,value => {candidate.outfit.necklineDepth = value; edited();},{min:'.35',max:'1.4',step:'.05'}),
        button(candidate.outfit.neckInsetColor ? '목 안쪽 배색 빼기' : '목 안쪽 배색 넣기',() => {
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
  const beltFields = node('div','','edit-controls');
  function paintBelt() {
    const color = candidate.outfit.beltColor;
    beltFields.replaceChildren(button(color ? '허리띠 빼기' : '허리띠 달기',() => {
      if (color) delete candidate.outfit.beltColor;
      else candidate.outfit.beltColor = '#312c29';
      paintBelt(); edited();
    }));
    if (color) beltFields.append(select('허리띠 형태',candidate.outfit.beltStyle ?? 'buckle',[['buckle','버클'],['sash','천 매듭']],value => {
      candidate.outfit.beltStyle = value; edited();
    }));
    if (color) beltFields.append(input('허리띠 색','color',color,value => {candidate.outfit.beltColor = value; edited();}));
  }
  paintBelt();
  const legFields = node('div','','edit-controls');
  function paintLegFields() {
    const art = candidate.outfit.legPattern;
    const type = select('하의 무늬',art?.type ?? 'none',pairs(['none',...LEG_PATTERNS],legPatternNames),value => {
      if (value === 'none') delete candidate.outfit.legPattern;
      else candidate.outfit.legPattern = {...DEFAULT_LEG_PATTERN,...art,type:value};
      paintLegFields(); edited();
    });
    legFields.replaceChildren(type);
    if (!art) return;
    const update = key => value => { art[key] = value; edited(); };
    legFields.append(select('무늬 위치',art.side,[['both','양쪽 다리'],['left','정면에서 왼쪽'],['right','정면에서 오른쪽']],update('side')),
      input('하의 무늬 색','color',art.color,update('color')),
      input('줄 개수','range',art.count,update('count'),{min:'2',max:'9',step:'1'}),
      input('줄 두께','range',art.width,update('width'),{min:'.08',max:'.72',step:'.01'}));
  }
  paintLegFields();
  const length = input('치맛단 길이','range',candidate.outfit.hemLength ?? 1,value => {candidate.outfit.hemLength = value;edited();},
    {min:'.8',max:'1.65',step:'.01'});
  const optionalCut = key => value => {
    if (value) candidate.outfit[key] = value; else delete candidate.outfit[key];
    edited();
  };
  const sleeves = select('소매 길이',candidate.outfit.sleeveLength ?? '',[['','옷 기본 길이'],['sleeveless','민소매'],['short','반팔'],['elbow','팔꿈치 길이'],['long','긴팔']],optionalCut('sleeveLength'));
  const shorts = select('반바지 길이',candidate.outfit.shortsLength ?? '',[['','기본 길이'],['short','짧게'],['knee','무릎까지']],optionalCut('shortsLength'));
  const dressCut = select('드레스 재단',candidate.outfit.dressCut ?? '',[['','기본 치마'],['a-line','A라인 원피스'],['pleated','주름 원피스']],optionalCut('dressCut'));
  const syncLength = () => {
    length.hidden = !['dress','skirt'].includes(candidate.outfit.shape);
    dressCut.hidden = candidate.outfit.shape !== 'dress';
    shorts.hidden = candidate.outfit.shape !== 'shorts';
  };
  clothes.append(
    select('의상 형태',candidate.outfit.shape,pairs(OUTFIT_SHAPES,outfitNames),value => {candidate.outfit.shape = value;syncLength();edited();}),
    sleeves, shorts, dressCut, length, pattern, patternColor, patternDetails, printFields, trimFields, collarFields, openingFields, beltFields, legFields,
    ...[['topGrain','상의'],['bottomGrain','하의']].map(([key,label]) => input(label + ' 연필 채색 농도','range',candidate.outfit[key] ?? 0,
      value => {candidate.outfit[key] = value; edited();},{min:'0',max:'1',step:'.05'})),
  );
  syncLength();
  const colors = node('div','','edit-controls');
  function paintColors() {
    colors.replaceChildren(...COLOR_FIELDS.map(key => {
      const name = basePalette[key];
      const fallback = AVATAR_PALETTE[name][candidate.base[name]] ?? '#ddd9d2';
      const labelNode = input(colorNames[key],'color',candidate.colors[key] ?? fallback,value => {
        candidate.colors[key] = value;
        paintEquipmentColors();
        if (key === 'hair') paintHairColors();
        paint();
        edited();
      });
      labelNode.append(button('기본값',() => {delete candidate.colors[key];paintColors();paintEquipmentColors();paintHairColors();paint();edited();}));
      return labelNode;
    }));
  }
  paintColors();
  details('의상',clothes,Boolean(appearance.details?.outfit));
  const finish = node('div','','edit-controls');
  const tone = input('전신 농담 강도','range',candidate.bodyFinish?.variation || .5,value => {
    candidate.bodyFinish = {variation:value}; edited();
  },{min:'.05',max:'1',step:'.05'});
  const finishMode = select('얼굴·몸·동물 귀 재질',candidate.bodyFinish ? (candidate.bodyFinish.variation ? 'soft' : 'matte') : 'separate',
    [['separate','부분별 기본 재질'],['matte','무광 단색'],['soft','무광 · 옅은 농담']],value => {
      if (value === 'separate') delete candidate.bodyFinish;
      else candidate.bodyFinish = {variation:value === 'matte' ? 0 : Number(tone.lastChild.value)};
      tone.hidden = value !== 'soft';
      edited();
    });
  tone.hidden = !candidate.bodyFinish?.variation;
  finish.append(finishMode,tone);
  details('전신 재질',finish,Boolean(candidate.bodyFinish));
  details('부분별 색',colors);
  const hairFields = node('div','','edit-controls');
  function paintHairColors() {
    const inherited = candidate.colors.hair ?? AVATAR_PALETTE.hairColor[candidate.base.hairColor];
    const keys = activeHairColors(candidate.base.hair);
    hairFields.replaceChildren(...keys.map(key => {
      const control = input(HAIR_COLORS[key] + ' 색','color',candidate.colors[key] ?? inherited,value => {
        candidate.colors[key] = value; edited();
      });
      control.append(button('기본 머리색',() => { delete candidate.colors[key]; paintHairColors(); edited(); }));
      return control;
    }));
    if (!keys.length) hairFields.append(node('p','머리 모양을 고르면 구역별로 색을 바꿀 수 있습니다.'));
  }
  paintHairColors();
  details('머리 구역별 색',hairFields);
  const equipmentFields = node('div','','edit-controls');
  function paintEquipmentColors() {
    const swatches = equipmentSwatches(candidate.base, candidate.colors);
    equipmentFields.replaceChildren(...activeEquipmentColors(candidate.base).map(key => {
      const control = input(EQUIPMENT_COLORS[key],'color',swatches[key],value => { candidate.colors[key] = value; edited(); });
      control.append(button('기본값',() => { delete candidate.colors[key]; paintEquipmentColors(); edited(); }));
      return control;
    }));
  }
  paintEquipmentColors();
  details('착용한 소품의 부분별 색',equipmentFields);

  const itemFields = node('div','','edit-items');
  const itemTools = node('div','','edit-controls');
  let kind = 'cape';
  const choices = select('새 소품',kind,pairs(ITEM_KINDS,kindNames),value => {kind = value;});
  function addItem(template) {
    const anchor = ANCHORS.find(key => key === template.anchor && !candidate.items.some(item => item.anchor === key));
    if (!anchor) { notify(anchorNames[template.anchor] + '에 이미 소품이 있습니다. 기존 소품을 옮기거나 빼 주세요.'); return; }
    candidate.items.push({...template,id:crypto.randomUUID()});
    notify('');
    paintItems();
    edited();
  }
  const add = button('소품 추가',() => {
    const preferred = defaultAnchors[kind];
    const anchor = PIN_KINDS.includes(kind)
      ? [preferred,'hairRight','hairLeft','hairCenter'].find(key => !candidate.items.some(item => item.anchor === key)) ?? preferred
      : preferred;
    const color = {'wing-pair':WING_COLORS.base,'pointed-ears':'#242326','ribbed-brim-hat':'#844a2f','straw-hat':'#d2a869','rounded-cat-ears':'#242326',hammer:'#ad6f58'}[kind] ?? '#a6586f';
    addItem({kind,anchor,color,size:1,length:1});
  }, 'avatar_detail_item_add');
  function paintItems() {
    itemFields.replaceChildren(...candidate.items.map((item,index) => {
      const row = node('div','','edit-row');
      const positions = ANCHORS.filter(key => key === item.anchor || !candidate.items.some(entry => entry.anchor === key));
      row.append(node('b',kindNames[item.kind]),select('위치',item.anchor,pairs(positions,anchorNames),value => {
        item.anchor = value;
        paintItems();
        edited();
      }),input('색','color',item.color,value => {item.color = value;edited();}),
      ...['size','length'].map((key,i) => input(i ? '길이' : '크기','range',item[key],value => {item[key] = value;edited();},{min:'.4',max:'1.8',step:'.01'})),
      button('빼기',() => {candidate.items.splice(index,1);paintItems();edited();}, 'avatar_detail_item_remove'));
      if (PIN_KINDS.includes(item.kind) || item.kind === 'rod') row.append(input(item.kind === 'rod' ? '막대 끝 색' : '핀 보조 색','color',item.accentColor ?? PIN_ACCENT,value => {
        item.accentColor = value; edited();
      }));
      if (item.kind === 'wing-pair') row.append(input('깃털 선 색','color',item.accentColor ?? WING_COLORS.feathers,value => {
        item.accentColor = value; edited();
      }));
      if (item.kind === 'button-ears') row.append(select('둥근 귀 위치',item.earPlacement ?? 'crown',[['crown','머리 위 양옆'],['cheeks','볼 양옆']],value => {
        if (value === 'cheeks') item.earPlacement = value;
        else delete item.earPlacement;
        edited();
      }));
      if (item.kind === 'pointed-hat') row.append(select('뾰족 모자 형태',item.hatStyle ?? 'ribbed',[['ribbed','세로 골과 챙'],['plain-cone','무지 고깔']],value => {
        if (value === 'ribbed') delete item.hatStyle;
        else item.hatStyle = value;
        edited();
      }));
      if (item.kind === 'cape') row.append(select('망토 형태',item.cut ?? 'draped',[['draped','등으로 늘어뜨리기'],['spread','어깨 양옆으로 펼치기'],['train','길게 흐르는 뒷자락']],value => {
        if (value === 'draped') delete item.cut;
        else item.cut = value;
        edited();
      }));
      if (item.kind === 'cape') row.append(select('망토 무늬',item.motif || 'none',[['none','없음'],['snow','눈송이 세 개']],value => {
        if (value === 'none') delete item.motif;
        else item.motif = value;
        edited();
      }));
      return row;
    }));
  }
  itemTools.append(choices,add);
  const itemPanel = node('div');
  itemPanel.append(itemFields,itemTools);
  details('소품',itemPanel);
  paintItems();
  paint();
  const expression = node('details', '', 'edit-expression');
  const expressionSummary = node('summary', '표정과 얼굴 그리기');
  expressionSummary.dataset.phCaptureAttributeAction = 'avatar_detail_face_toggle';
  expression.append(expressionSummary, facePanel);
  expression.open = Boolean(candidate.face);
  grid.append(expression, more, notice);
  container.replaceChildren(grid);
}
