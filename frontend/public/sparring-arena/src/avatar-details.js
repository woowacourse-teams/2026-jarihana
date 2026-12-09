import { EQUIPMENT_COLORS } from './equipment-colors.js';
import { HAIR_COLORS } from './hair-colors.js';
import { AVATAR_OPTIONS, readAvatarParts } from './avatar-appearance.js';
import { supportsHemCurl } from './avatar-part-definitions.js';

export const FACE_PRESETS = ['fizz', 'simple', 'wink', 'closed', 'round', 'stern', 'browed', 'arched-brows', 'soft-brows', 'swept-brows', 'block-brows', 'one-eye', 'rings', 'blank', 'flag', 'muzzle', 'bear-muzzle'];
const PRESET_BROWS = ['arched-brows','soft-brows','swept-brows','block-brows','browed','stern'];
export const BROW_SHAPES = ['auto','none',...PRESET_BROWS];

export function resolvedBrowShape(face) {
  if (!face) return 'none';
  if (face.browShape && face.browShape !== 'auto') return face.browShape;
  if (['none','p-mark'].includes(face.eyeShape)) return 'none';
  if (face.preset === 'one-eye' && ['bold','glint'].includes(face.eyeShape)) return 'single-arc';
  return PRESET_BROWS.includes(face.preset) ? face.preset : 'none';
}
export const EYE_SHAPES = ['auto','none','dots','round-dots','close-set','vertical','narrow','arched','chevron','bar','loop','bold','glint','uneven','shaded','shaded-solid','vertical-rings','open-rings','pupil-rings','p-mark','lash-arc','slant-wink','double-lash-arc','lash-open','double-lash-open','level-lidded','soft-lidded','fine-liner','sharp-pupils','horizontal-dots','inward-squint','oval-lidded'];
export const MOUTH_SHAPES = ['auto','none','smile','tilted-smile','w','v','grin','open','outlined','slant','straight','frown','dot','crescent','notch','thick-slant','broad-smile','upturned-smile','filled-v','cup-smile','filled-crescent','notched-smile','loop-smile','bold-frown','corner-grin','tongue-corner'];
export const CHEEK_SHAPES = ['auto','none','dots','hatching','blush-hatching'];
export const NOSE_SHAPES = ['none','dot','tiny-dot','angle','curve','long','wedge'];
export const DEFAULT_SCAR = {style:'stitched',side:'left',size:1,color:'#44352f'};
export const EAR_EXPOSURES = ['auto','left','right','both','hidden'];
export const HAIR_DESIGN_DEFAULTS = Object.freeze({arc:0,sideBlend:0,tipRoundness:0,length:0,hemCurl:0,bobLength:0,lowerVolume:0,jawWrap:0});
const BOB_DESIGN_FIELDS = ['hemCurl','bobLength','lowerVolume','jawWrap'];
export function supportsHairDesignField(hair, field) {
  return !BOB_DESIGN_FIELDS.includes(field) || supportsHemCurl(hair);
}
export const FACE_COVERAGES = ['front','head'];
export const COLOR_FIELDS = ['skin', 'hands', 'feet', 'hair', 'top', 'bottom', 'sleeves', 'shoes', 'hat', 'bag'];
export const OUTFIT_SHAPES = ['default', 'tee', 'shorts', 'skirt', 'dress', 'coverall', 'jacket'];
export const SLEEVE_LENGTHS = ['short','elbow','long','sleeveless'];
export const effectiveSleeveLength = outfit => outfit?.sleeveLength ?? (['tee','dress'].includes(outfit?.shape) ? 'short' : 'long');
export const LEG_PATTERNS = ['loops','diagonal','reverse','horizontal','vertical'];
export const DEFAULT_LEG_PATTERN = {type:'diagonal',color:'#ffffff',side:'both',count:4,width:.3};
export const SHIRT_STRIPES = ['horizontal','vertical','diagonal','rising-diagonal','plaid'];
export const SHIRT_PRINTS = {text:'가슴 글씨',chalkak:'찰칵팀 로고',rilog:'리로그 R 로고',jersey:'축구 유니폼 이름·번호'};
export const SIZED_MOTIFS = ['lettering','oval','patches','band','focus-ring','focus-spots','center-marks','letter-badge','jersey7','emblem','lanyard'];
export const PATTERNS = ['lettering','none', 'loops', 'center-marks', 'double-breasted', 'diagonal', 'rising-diagonal', 'vertical', 'horizontal', 'plaid', 'dots', 'bib', 'cardigan', 'snow', 'jersey7', 'emblem', 'collar', 'oval', 'band', 'lanyard', 'focus-ring', 'focus-spots', 'patches', 'zip-collar', 'letter-badge', 'crew-neck'];
export const PIN_KINDS = ['spade-pin','lightning-pin','flower-pin','bow-pin','round-pin'];
export const WING_COLORS = {base:'#dce9ed',feathers:'#9cbbc9'};
export const PIN_ACCENT = '#f4d89d';
export const ITEM_KINDS = ['crest', 'tuft', 'pointed-hat', 'fan-rim', 'bun', 'cape', 'flower', 'sprout', 'single-leaf', 'ear-pair', 'button-ears', 'bear-ears', 'pointed-ears', 'wide-hat', 'ribbed-brim-hat', 'straw-hat', 'rounded-cat-ears', 'hammer', 'sliding-player', 'ball', 'instrument', 'rod', 'charm', 'lanyard-badge', 'lightning', 'book', 'toy-blaster', 'swept-arcs', 'wing-pair', 'animal-staff', ...PIN_KINDS];
export const ANCHORS = ['head', 'hairLeft', 'hairCenter', 'hairRight', 'back', 'chest', 'leftHand', 'rightHand', 'ground', 'groundSide'];
export const POSES = ['idle', 'wave', 'tilted-wave', 'sit', 'lap', 'lean', 'side', 'inverted'];
export const DEFAULT_FACE = {preset: 'simple', coverage: 'front', eyelid: .33, mouth: .5, eyeSize: 1, ink: '#282526', strokes: []};
export const MAX_STROKES = 80;
export const MAX_BRUSH_POINTS = 2_048;
const MAX_POINTS = 240;

function invalid(message) { throw Object.assign(new Error(message), {statusCode: 400}); }

function object(value, fallback, keys, label) {
  if (value === undefined) return fallback;
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).some(key => !keys.includes(key))) invalid(label + ' 값을 확인해 주세요.');
  return value;
}

function choice(value, options, fallback, name) {
  if (value === undefined) return fallback;
  if (!options.includes(value)) invalid(name + ' 값을 확인해 주세요.');
  return value;
}

function hex(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) invalid('색은 여섯 자리 HEX 값으로 지정해 주세요.');
  return value.toLowerCase();
}

function range(value, min, max, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (!Number.isFinite(value) || value < min || value > max) invalid('수정 값의 범위를 확인해 주세요.');
  return Math.round(value * 10000) / 10000;
}

function list(value, max, min = 0) {
  if (value === undefined && min === 0) return [];
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid('편집 요소의 개수를 확인해 주세요.');
  return value;
}

function normalizeStroke(stroke) {
  object(stroke, null, ['color', 'width', 'points', 'erase'], '브러시');
  const points = list(stroke.points, MAX_POINTS, 1).map(point => {
    if (!Array.isArray(point) || point.length !== 2) invalid('브러시 위치를 확인해 주세요.');
    return point.map(position => range(position, 0, 1));
  });
  if (stroke.erase !== undefined && typeof stroke.erase !== 'boolean') invalid('지우기 설정을 확인해 주세요.');
  return {color:hex(stroke.color, '#282526'), width:range(stroke.width, .002, .12, .014), points, erase:stroke.erase === true};
}

export function normalizeItem(item) {
  object(item, null, ['id','kind','anchor','color','size','length','motif','accentColor','cut','earPlacement','hatStyle'], '아이템');
  const hatStyle = choice(item.hatStyle, item.kind === 'pointed-hat' ? ['ribbed','plain-cone'] : ['ribbed'], 'ribbed', '뾰족 모자 형태');
  const earPlacement = choice(item.earPlacement, item.kind === 'button-ears' ? ['crown','cheeks'] : ['crown'], 'crown', '둥근 귀 위치');
  if (item.accentColor !== undefined && !PIN_KINDS.includes(item.kind) && !['rod','wing-pair'].includes(item.kind)) invalid('소품의 보조 색을 확인해 주세요.');
  const cut = choice(item.cut, item.kind === 'cape' ? ['draped','spread','train'] : ['draped'], 'draped', '망토 모양');
  const motif = choice(item.motif, item.kind === 'cape' ? ['none','snow'] : ['none'], 'none', '소품 무늬');
  if (typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(item.id)) invalid('아이템 ID를 확인해 주세요.');
  return {
    id:item.id,
    kind:choice(item.kind, ITEM_KINDS, 'charm', '아이템'),
    anchor:choice(item.anchor, ANCHORS, 'chest', '장착 위치'),
    color:hex(item.color, '#4f6274'),
    size:range(item.size, .4, 1.8, 1),
    length:range(item.length, .4, 1.8, 1),
    ...(motif !== 'none' && {motif}),
    ...(earPlacement === 'cheeks' && {earPlacement}),
    ...(hatStyle === 'plain-cone' && {hatStyle}),
    ...(cut !== 'draped' && {cut}),
    ...(item.accentColor !== undefined && {accentColor:hex(item.accentColor)}),
  };
}

export function normalizeShirtPrint(value) {
  if (value == null) return undefined;
  object(value, null, ['kind','size','position','color','text','number','playerName'], '상의 프린트');
  const kind = choice(value.kind,Object.keys(SHIRT_PRINTS),null,'상의 프린트 종류');
  if (!kind) invalid('상의 프린트를 골라 주세요.');
  const position = choice(value.position,['left','center','right'],'center','프린트 위치');
  const result = {kind, size:range(value.size,.5,1.6,1), position};
  if (kind === 'text' || kind === 'jersey') {
    result.color = hex(value.color,'#25232a');
    if (kind === 'text') {
      const content = value.text ?? 'S';
      if (typeof content !== 'string' || !/^[가-힣A-Za-z0-9 .-]{1,12}$/.test(content.trim())) invalid('프린트 글씨는 1~12자로 입력해 주세요.');
      result.text = content.trim();
    } else {
      const number = value.number ?? '7', name = value.playerName ?? 'RONALDO';
      if (typeof number !== 'string' || !/^\d{1,2}$/.test(number)) invalid('등번호는 숫자 한두 자리로 입력해 주세요.');
      if (typeof name !== 'string' || !/^[가-힣A-Za-z0-9 .-]{1,12}$/.test(name.trim())) invalid('유니폼 이름은 1~12자로 입력해 주세요.');
      result.number = number; result.playerName = name.trim();
    }
  }
  return result;
}

export function normalizeHairDesign(value) {
  if (value == null) return undefined;
  const keys = Object.keys(HAIR_DESIGN_DEFAULTS);
  object(value, null, keys, '머리 디자인');
  const design = Object.fromEntries(keys.map(key => [key,range(value[key],0,1,0)]));
  // Optional controls at zero share the fingerprint of the original cut.
  for (const key of ['length', ...BOB_DESIGN_FIELDS]) {
    if (!design[key]) delete design[key];
  }
  return Object.values(design).some(value => value > 0) ? design : undefined;
}

export function normalizeAppearance(value) {
  object(value, null, ['base','colors','bodyFinish','face','earExposure','hairDesign','scar','outfit','items','pose'], '외형');
  if (!value?.base || value.base.version !== 1) invalid('기존 아바타의 외형 버전을 확인해 주세요.');
  object(value.base, null, ['version', ...Object.keys(AVATAR_OPTIONS)], '기본 파츠');
  for (const [key, options] of Object.entries(AVATAR_OPTIONS)) choice(value.base[key], options, null, key);
  const colors = object(value.colors, {}, [...COLOR_FIELDS,...Object.keys(EQUIPMENT_COLORS),...Object.keys(HAIR_COLORS)], '색');
  const outfit = object(value.outfit, {}, ['print','openingWidth','shape','dressCut','sleeveLength','shortsLength','pattern','patternColor','motifScale','bandSlope','cuffColor','cuffWidth','hemTrimColor','liningColor','pocketColor','hemLength','topGrain','bottomGrain','sleeveInk','sleeveLayout','sleeveSide','legPattern','accentColor','letter','beltColor','sleevePattern','stripeCount','stripeWidth','shirtText','beltStyle','trouserCuffColor','neckline','necklineWidth','necklineDepth','neckInsetColor','buttonColor','buttonCount','collarColor','collarTrim','frontOpening','openingColor'], '의상');
  const opening = choice(outfit.frontOpening,['none','zip','open','buttons'],'none','앞 여밈');
  const beltStyle = choice(outfit.beltStyle,['buckle','sash'],'buckle','허리띠 형태');
  if (outfit.shirtText != null && (typeof outfit.shirtText !== 'string' || !/^[가-힣A-Za-z0-9 .-]{1,12}$/.test(outfit.shirtText.trim()))) invalid('가슴 글씨는 한글·영문·숫자 등 1~12자로 입력해 주세요.');
  const neckline = choice(outfit.neckline,['none','crew','v','sweetheart','pointed','spread','crossed','tie'],'none','목깃');
  const cutNeck = ['crew','v','sweetheart','pointed','spread'].includes(neckline);
  if (opening === 'buttons' && outfit.buttonCount != null && !Number.isInteger(outfit.buttonCount)) invalid('단추 개수는 정수로 지정해 주세요.');
  if (outfit.letter != null && (typeof outfit.letter !== 'string' || !/^[A-Z0-9]$/.test(outfit.letter))) invalid('문양의 글자는 영문 대문자나 숫자 한 자로 지정해 주세요.');
  const legPattern = outfit.legPattern == null ? null : object(outfit.legPattern, null, Object.keys(DEFAULT_LEG_PATTERN), '하의 무늬');
  if (outfit.sleevePattern !== undefined && typeof outfit.sleevePattern !== 'boolean') invalid('소매 무늬 여부를 확인해 주세요.');
  const face = value.face === null ? null : object(value.face, null, [...Object.keys(DEFAULT_FACE),'eyeShape','underEyeShadow','browShape','browColor','browThickness','browWidth','pupilColor','eyeRimColor','mouthShape','mouthColor','mouthFill','mouthWidth','mouthHeight','noseShape','cheeks','cheekColor','cheekSize','muzzleColor'], '얼굴');
  const strokes = list(face?.strokes, MAX_STROKES).map(normalizeStroke);
  if (strokes.reduce((total, stroke) => total + stroke.points.length, 0) > MAX_BRUSH_POINTS) {
    invalid('얼굴 그림의 점은 2,048개까지 그릴 수 있습니다.');
  }
  const browShape = choice(face?.browShape,BROW_SHAPES,'auto','눈썹 모양');
  const browThickness = range(face?.browThickness,1,1.8,1);
  const browWidth = range(face?.browWidth,.65,1.5,1);
  const eyeShape = choice(face?.eyeShape,EYE_SHAPES,'auto','눈 모양');
  const mouthShape = choice(face?.mouthShape,MOUTH_SHAPES,'auto','입 모양');
  const noseShape = choice(face?.noseShape,NOSE_SHAPES,'none','코 모양');
  const cheeks = choice(face?.cheeks,CHEEK_SHAPES,'auto','볼터치');
  const bodyFinish = value.bodyFinish == null ? null : object(value.bodyFinish,null,['variation'],'전신 재질');
  const earExposure = choice(value.earExposure,EAR_EXPOSURES,'auto','귀 노출');
  const hairDesign = normalizeHairDesign(value.hairDesign);
  if (hairDesign && Object.keys(hairDesign).some(key => !supportsHairDesignField(value.base.hair,key))) {
    invalid('이 머리 모양에는 단발 길이, 중하단 볼륨, 끝 말림을 적용할 수 없습니다.');
  }
  const scar = value.scar == null ? null : object(value.scar,null,Object.keys(DEFAULT_SCAR),'흉터');
  const coverage = choice(face?.coverage, FACE_COVERAGES, DEFAULT_FACE.coverage, '얼굴 칠 범위');
  const hemLength = range(outfit.hemLength, .8, 1.65, 1);
  const items = list(value.items, 10).map(normalizeItem);
  if (new Set(items.map(item => item.id)).size !== items.length) invalid('아이템 ID가 중복됐습니다.');
  if (new Set(items.map(item => item.anchor)).size !== items.length) invalid('같은 위치에 아이템을 하나만 착용할 수 있습니다.');
  return {
    base:readAvatarParts(value.base),
    ...(hairDesign && {hairDesign}),
    ...(earExposure !== 'auto' && {earExposure}),
    colors:Object.fromEntries(Object.entries(colors).sort(([left], [right]) => left.localeCompare(right)).map(([name,color]) => [name,hex(color)])),
    ...(bodyFinish && {bodyFinish:{variation:range(bodyFinish.variation,0,1,0)}}),
    face:face && {
      preset:choice(face.preset, FACE_PRESETS, DEFAULT_FACE.preset, '표정'),
      ...(coverage !== 'front' && {coverage}),
      eyelid:range(face.eyelid, 0, 1, DEFAULT_FACE.eyelid),
      mouth:range(face.mouth, 0, 1, DEFAULT_FACE.mouth),
      eyeSize:range(face.eyeSize, .6, 1.5, DEFAULT_FACE.eyeSize),
      ink:hex(face.ink, DEFAULT_FACE.ink),
      ...(browShape !== 'auto' && {browShape}),
      ...(face.browColor != null && {browColor:hex(face.browColor)}),
      ...(browThickness !== 1 && {browThickness}),
      ...(browWidth !== 1 && {browWidth}),
      ...(eyeShape !== 'auto' && {eyeShape}),
      ...(face.underEyeShadow != null && face.underEyeShadow !== 0 && {underEyeShadow:range(face.underEyeShadow,0,1)}),
      ...(mouthShape !== 'auto' && {mouthShape}),
      ...(noseShape !== 'none' && {noseShape}),
      ...(face.eyeRimColor != null && {eyeRimColor:hex(face.eyeRimColor)}),
      ...(face.pupilColor != null && {pupilColor:hex(face.pupilColor)}),
      ...(face.mouthFill != null && {mouthFill:hex(face.mouthFill)}),
      ...(face.mouthWidth != null && face.mouthWidth !== 1 && {mouthWidth:range(face.mouthWidth,.45,1.6)}),
      ...(face.mouthHeight != null && face.mouthHeight !== 1 && {mouthHeight:range(face.mouthHeight,.4,1.6)}),
      ...(face.mouthColor != null && {mouthColor:hex(face.mouthColor)}),
      ...(cheeks !== 'auto' && {cheeks}),
      ...(face.cheekColor != null && {cheekColor:hex(face.cheekColor)}),
      ...(face.cheekSize != null && face.cheekSize !== 1 && {cheekSize:range(face.cheekSize,.5,2.3)}),
      ...(face.muzzleColor != null && {muzzleColor:hex(face.muzzleColor)}),
      strokes,
    },
    ...(scar && {scar:{
      style:choice(scar.style,['stitched','slash'],DEFAULT_SCAR.style,'흉터 모양'),
      side:choice(scar.side,['left','right'],DEFAULT_SCAR.side,'흉터 위치'),
      size:range(scar.size,.4,1.6,DEFAULT_SCAR.size),
      color:hex(scar.color,DEFAULT_SCAR.color),
    }}),
    outfit:{
      ...(outfit.print != null && {print:normalizeShirtPrint(outfit.print)}),
      ...(opening === 'open' && outfit.openingWidth != null && {openingWidth:range(outfit.openingWidth,.65,1.85)}),
      ...(outfit.shortsLength && {shortsLength:choice(outfit.shortsLength,['short','knee'],'short','반바지 길이')}),
      ...(outfit.sleeveLength && {sleeveLength:choice(outfit.sleeveLength,SLEEVE_LENGTHS,'long','소매 길이')}),
      ...(outfit.dressCut && {dressCut:choice(outfit.dressCut,['a-line','pleated'],'a-line','드레스 재단')}),
      shape:choice(outfit.shape, OUTFIT_SHAPES, 'default', '의상 형태'),
      pattern:choice(outfit.pattern, PATTERNS, 'none', '도안'), patternColor:hex(outfit.patternColor, '#ffffff'),
      ...(outfit.pattern === 'lettering' && {shirtText:outfit.shirtText?.trim() || 'ABC'}),
      ...(outfit.beltColor && beltStyle === 'sash' && {beltStyle}),
      ...(outfit.trouserCuffColor && {trouserCuffColor:hex(outfit.trouserCuffColor)}),
      ...(neckline !== 'none' && {neckline}),
      ...(neckline !== 'none' && outfit.collarColor != null && {collarColor:hex(outfit.collarColor)}),
      ...(['pointed','spread','crossed','tie'].includes(neckline) && outfit.collarTrim != null && {collarTrim:hex(outfit.collarTrim)}),
      ...(outfit.stripeWidth != null && SHIRT_STRIPES.includes(outfit.pattern) && {stripeWidth:range(outfit.stripeWidth,.08,.75)}),
      ...(opening !== 'none' && {frontOpening:opening}),
      ...(opening !== 'none' && outfit.openingColor != null && {openingColor:hex(outfit.openingColor)}),
      ...(cutNeck && outfit.necklineWidth != null && {necklineWidth:range(outfit.necklineWidth,.55,1.2)}),
      ...(cutNeck && outfit.necklineDepth != null && {necklineDepth:range(outfit.necklineDepth,.35,1.4)}),
      ...(cutNeck && outfit.neckInsetColor != null && {neckInsetColor:hex(outfit.neckInsetColor)}),
      ...(opening === 'buttons' && outfit.buttonColor != null && {buttonColor:hex(outfit.buttonColor)}),
      ...(opening === 'buttons' && outfit.buttonCount != null && {buttonCount:range(outfit.buttonCount,2,8)}),
      ...(opening === 'open' && outfit.liningColor != null && {liningColor:hex(outfit.liningColor)}),
      ...(outfit.cuffColor != null && {cuffColor:hex(outfit.cuffColor)}),
      ...(outfit.cuffColor != null && outfit.cuffWidth != null && {cuffWidth:range(outfit.cuffWidth,.04,.24)}),
      ...(outfit.hemTrimColor != null && {hemTrimColor:hex(outfit.hemTrimColor)}),
      ...(outfit.pocketColor != null && {pocketColor:hex(outfit.pocketColor)}),
      ...(outfit.motifScale != null && SIZED_MOTIFS.includes(outfit.pattern) && {motifScale:range(outfit.motifScale,.55,1.6)}),
      ...(outfit.bandSlope != null && outfit.pattern === 'band' && {bandSlope:range(outfit.bandSlope,-.6,.6)}),
      ...(outfit.beltColor !== undefined && {beltColor:hex(outfit.beltColor)}),
      ...(outfit.topGrain != null && outfit.topGrain !== 0 && {topGrain:range(outfit.topGrain,0,1)}),
      ...(outfit.bottomGrain != null && outfit.bottomGrain !== 0 && {bottomGrain:range(outfit.bottomGrain,0,1)}),
      ...(outfit.sleevePattern && SHIRT_STRIPES.includes(outfit.pattern) && {sleevePattern:true,
        ...(outfit.sleeveSide != null && outfit.sleeveSide !== 'both' && {sleeveSide:choice(outfit.sleeveSide,['left','right'],'left','소매 무늬 위치')}),
        ...(outfit.sleeveInk != null && {sleeveInk:hex(outfit.sleeveInk)}),
        ...(outfit.sleeveLayout != null && {sleeveLayout:choice(outfit.sleeveLayout,['upper-bands'],'upper-bands','소매 윗줄')}),
      }),
      ...(outfit.stripeCount != null && SHIRT_STRIPES.includes(outfit.pattern) && {stripeCount:range(outfit.stripeCount,2,12)}),
      ...(outfit.accentColor && {accentColor:hex(outfit.accentColor)}),
      ...(outfit.letter && {letter:outfit.letter}),
      ...(hemLength !== 1 && {hemLength}),
      ...(legPattern && {legPattern:{
        type:choice(legPattern.type, LEG_PATTERNS, DEFAULT_LEG_PATTERN.type, '하의 무늬'),
        color:hex(legPattern.color, DEFAULT_LEG_PATTERN.color),
        side:choice(legPattern.side, ['both','left','right'], DEFAULT_LEG_PATTERN.side, '무늬 위치'),
        count:range(legPattern.count, 2, 9, DEFAULT_LEG_PATTERN.count),
        width:range(legPattern.width, .08, .72, DEFAULT_LEG_PATTERN.width),
      }}),
    },
    items,
    pose:choice(value.pose, POSES, 'idle', '자세'),
  };
}

const DETAIL_FIELDS = ['colors', 'bodyFinish', 'face', 'earExposure', 'hairDesign', 'scar', 'outfit', 'items'];

function compactDetails({ colors, bodyFinish, face, earExposure, hairDesign, scar, outfit, items }) {
  const details = {
    ...(Object.keys(colors).length && { colors }),
    ...(bodyFinish && { bodyFinish }),
    ...(face && { face }),
    ...(earExposure && { earExposure }),
    ...(hairDesign && { hairDesign }),
    ...(scar && { scar }),
  };
  const { shape, pattern, patternColor, ...tailoring } = outfit;
  if (shape !== 'default' || pattern !== 'none' || Object.keys(tailoring).length) {
    details.outfit = { shape, pattern, ...tailoring, ...(pattern !== 'none' && { patternColor }) };
  }
  if (items.length) details.items = items;
  return Object.keys(details).length ? details : undefined;
}

export function validateAvatarDetails(base, details) {
  if (details === undefined) return undefined;
  object(details, null, DETAIL_FIELDS, '아바타 상세 설정');
  return compactDetails(normalizeAppearance({ base, ...details }));
}

export function avatarDetailsFromStudio(value) {
  const appearance = normalizeAppearance(value);
  const details = compactDetails(appearance);
  return { ...appearance.base, ...(details && { details }) };
}

export function toStudioAvatarAppearance(value) {
  const base = readAvatarParts(value);
  if (!base) return null;
  try {
    return normalizeAppearance({ base, ...validateAvatarDetails(base, value.details) });
  } catch {
    return normalizeAppearance({ base });
  }
}
