// Stable ids, labels, traits and geometry recipes share one registry.
const define = (label, traits = {}, build = null) => ({ label, traits: Object.freeze(traits), build });
const HAT_SEAT_OFFSET = -.078;
const definitions = {
  hair: {
    levelFringe: define('반듯한 일자 앞머리', {shape:'avatarLevelFringe'}),
    texturedBowl: define('잔결이 보이는 둥근 앞머리', {shape:'avatarTexturedBowl'}),
    lightSidePart: define('가볍게 빗어 넘긴 짧은 가르마', {shape:'avatarLightSidePart'}),
    roundedSidePart: define('양옆으로 둥글게 내려오는 짧은 가르마', {shape:'avatarRoundedSidePart'}),
    deepSweepPart: define('둥근 5:5 가르마', {shape:'avatarDeepSweepPart'}),
    layeredLeaf: define('앞을 가른 레이어드 리프컷', {shape:'avatarLayeredLeaf', longBack:true}),
    archedLeaf: define('양옆으로 둥글게 흐르는 리프컷', {shape:'avatarArchedLeaf', longBack:true}),
    tousledCrop: define('부스스한 숏 웨이브', {shape:'avatarTousledCrop'}),
    fullCurls: define('전체에 굴곡진 짧은 곱슬', {shape:'avatarFullCurls'}),
    roundedPageboy: define('넓은 일자 앞머리와 둥근 턱선 단발', {shape:'avatarRoundedPageboy', longBack:true, coversEars:true, earTuck:.08, hemCurl:true}),
    softPageboy: define('옆으로 살짝 흐르는 둥근 단발', {shape:'avatarSoftPageboy', longBack:true, coversEars:true, earTuck:.08, hemCurl:true}),
    aLineBob: define('아래로 퍼지는 단발', {shape:'avatarALineBob', longBack:true, coversEars:true, earTuck:.08, hemCurl:true}),
    jawBob: define('턱선 일자 단발', {shape:'avatarJawBob', coversEars:true}),
    panelFringe: define('세로 배색 내린 앞머리', {shape:'avatarPanelFringe'}),
    eyeVeil: define('눈에 걸치는 내린 앞머리', {shape:'avatarEyeVeil'}),
    liftedSidePart: define('반깐 가일컷', {shape:'avatarLiftedSidePart'}),
    highSideSweep: define('한쪽에서 높게 갈라 넘긴 짧은 머리', {shape:'avatarHighSideSweep'}),
    featheredSide: define('옆으로 뻗는 가르마 숏컷', {shape:'avatarFeatheredSide'}),
    bluntLob: define('앞머리와 이어진 둥근 중단발', {shape:'avatarBluntLob', longBack:true, coversEars:true}),
    airyLong: define('가벼운 앞머리 긴 생머리', {shape:'avatarAiryLong', longBack:true, coversEars:true}),
    longPart: define('길게 흐르는 가르마 생머리', {shape:'avatarLongPart', longBack:true, coversEars:true}),
    wispyLob: define('가는 앞머리와 목덜미 단발', {shape:'avatarWispyLob', longBack:true, coversEars:true}),
    sideDrape: define('한쪽 어깨에 내린 긴 머리', {shape:'avatarSideDrape', longBack:true, coversEars:true}),
    tuckedLong: define('귀 뒤로 넘긴 긴 생머리', {shape:'avatarTuckedLong', longBack:true}),
    curly: define("곱슬머리", {"shape": "avatarCurly", "longBack": false}, null),
    parted: define("가르마", {"shape": "avatarParted", "longBack": false}, null),
    bob: define("단발머리", {"shape": "avatarBob", "longBack": false}, null),
    long: define("긴 생머리", {"shape": "avatarLong", "longBack": true}, null),
    flowing: define("긴 웨이브", {"shape": "avatarFlowing", "longBack": true}, null),
    curtain: define("옆으로 넘긴 어깨 머리", {"shape": "avatarCurtain", "longBack": true, "coversEars": true}, null),
    tuckedLob: define("턱선을 감싸는 옆가르마 단발", { shape: 'avatarTuckedLob', longBack: true, coversEars: true }),
    leafCut: define("목덜미가 보이는 리프컷", { shape: 'avatarLeafCut', longBack: true }),
    bluntTuckedBob: define("귀 뒤로 넘긴 일자 앞머리 단발", {shape:'avatarBluntTuckedBob', longBack:true}),
    panelCrop: define("세로 배색 짧은 머리", {shape:'avatarPanelCrop'}),
    earTuckedBob: define("귀 뒤로 넘긴 단발", { shape: 'avatarEarTuckedBob', longBack: true }),
    framedPart: define("낮은 가르마 어깨 머리", { shape: 'avatarFramedPart', longBack: true, coversEars: true }),
    sweptBob: define("옆으로 넘긴 둥근 단발", { shape: 'avatarSweptBob', coversEars: true }),
    twoStrands: define("정수리 두 가닥", { shape: 'avatarTwoStrands' }),
    threeStrands: define("정수리 세 가닥", { shape: 'avatarThreeStrands' }),
    sparseRadialStrands: define("한 올씩 뻗은 짧은 머리", { shape: 'avatarSparseRadialStrands' }),
    loopCurls: define("고리 곱슬", { shape: 'avatarLoopCurls' }),
    tightCurls: define("촘촘한 고리 곱슬", { shape: 'avatarTightCurls' }),
    wisps: define("가는 앞머리", { shape: 'avatarWisps' }),
    templeWisps: define("관자까지 이어진 가는 앞머리", {shape:'avatarTempleWisps'}),
    outlinedBun: define("가는 앞머리와 고리 묶음", { shape: 'avatarOutlinedBun' }),
    highSideKnot: define("둥근 앞머리와 높은 옆묶음", { shape: 'avatarHighSideKnot' }),
    crop: define("짧게 친 머리", { shape: 'avatarCrop' }),
    brushUp: define("짧게 세운 머리", { shape: 'avatarBrushUp' }),
    splitFringe: define("두 갈래 일자 앞머리", { shape: 'avatarSplitFringe' }),
    softCenterFringe: define("중앙만 살짝 갈라진 내린 앞머리", { shape: 'avatarSoftCenterFringe' }),
    featherCrop: define("가늘게 갈라진 짧은 머리", { shape: 'avatarFeatherCrop' }),
    scallopedCrop: define("둥근 물결 앞머리", { shape: 'avatarScallopedCrop' }),
    bowl: define("둥근 바가지머리", { shape: 'avatarBowl' }),
    choppy: define("짧은 갈래 앞머리", { shape: 'avatarChoppy' }),
    sweeping: define("한쪽 눈을 덮는 앞머리", { shape: 'avatarSweeping' }),
    sideCrop: define("짧은 사선 앞머리", { shape: 'avatarSideCrop' }),
    centerCrop: define("가운데를 가른 짧은 머리", { shape: 'avatarCenterCrop' }),
    sideLoop: define("옆 고리 묶음", {shape:'avatarSideLoop'}),
    sideBun: define("옆으로 묶은 머리", { shape: 'avatarSideBun' }),
    topBun: define("올림머리", { shape: 'avatarTopBun' }),
    bluntLong: define("일자 앞머리 긴 생머리", { shape: 'avatarBluntLong', longBack: true, coversEars: true }),
    bald: define("민머리", {"shape": null, "longBack": false}, null),
  },
  skin: {
    pearl: define("밝은 피부", {}, null),
    warm: define("따뜻한 피부", {}, null),
    tan: define("갈색 피부", {}, null),
    deep: define("짙은 피부", {}, null),
  },
  hairColor: {
    ink: define("검정", {}, null),
    chestnut: define("밤색", {}, null),
    copper: define("구릿빛", {}, null),
    silver: define("은빛", {}, null),
  },
  face: {
    round: define("동그란 얼굴", {"scale": [1.16, 1.13, 1.1]}, null),
    oval: define("타원형 얼굴", {"scale": [1.07, 1.22, 1.1]}, null),
    wide: define("넓은 얼굴", {"scale": [1.27, 1.08, 1.1]}, null),
    mascot: define('크고 둥근 마스코트 머리', {scale:[1.48,1.23,1.18]}, null),
    softTaper: define('짧고 둥근 턱선', {scale:[1.27,1.08,1.1], shape:'avatarSoftTaperFace'}, null),
  },
  eyes: {
    round: define("동그란 눈", {"scale": [0.033, 0.052, 0.024]}, null),
    slim: define("가는 눈", {"scale": [0.039, 0.025, 0.023]}, null),
    dot: define("작은 눈", {"scale": [0.028, 0.033, 0.023]}, null),
  },
  eyebrows: {
    arched: define("아치형 눈썹", {"scale": [1, 1, 1]}, null),
    straight: define("일자 눈썹", {"scale": [1, 0.13, 1]}, null),
    bold: define("짙은 눈썹", {"scale": [1.14, 1.5, 1.4]}, null),
  },
  nose: {
    round: define("둥근 코", {"scale": [0.047, 0.047, 0.058]}, null),
    small: define("작은 코", {"scale": [0.033, 0.034, 0.041]}, null),
    wide: define("넓은 코", {"scale": [0.06, 0.039, 0.048]}, null),
  },
  mouth: {
    smile: define("미소", {}, null),
    flat: define("일자 입", {}, null),
    open: define("동그란 입", {}, null),
  },
  glasses: {
    none: define("안경 없음", {}, null),
    round: define("둥근 안경", {"frame": "roundGlasses", "width": 1, "tinted": false}, buildGlasses),
    slimOval: define("납작한 타원 안경", {frame:'roundGlasses',width:1.07,height:.40,wrap:true,tinted:false}, buildGlasses),
    uprightRound: define("도톰한 세로 타원 안경", {frame:'thickRoundGlasses',width:.80,height:1.06,tinted:false}, buildGlasses),
    thickRound: define("굵은 원형 안경", {frame:'thickRoundGlasses',width:1.05,tinted:false}, buildGlasses),
    square: define("네모 안경", {"frame": "squareGlasses", "width": 1, "tinted": false}, buildGlasses),
    sunglasses: define("선글라스", {"frame": "squareGlasses", "width": 1.12, "tinted": true}, buildGlasses),
  },
  outfit: {
    mint: define("민트", {}, null),
    coral: define("코랄", {}, null),
    cream: define("크림", {}, null),
    navy: define("네이비", {}, null),
    lilac: define("라일락", {}, null),
    ochre: define("머스터드", {}, null),
  },
  shoes: {
    loafer: define('배색 발등 로퍼', {loafer:true}, buildShoe),
    panelSlipOn: define('세로 배색 슬립온', {centerPanel:true}, buildShoe),
    stripedSlipOn: define("사선 띠 슬립온", {striped:true}, buildShoe),
    sneakers: define("운동화", {}, buildShoe),
    slipOn: define("슬립온", {"slipOn": true}, buildShoe),
    highTop: define("하이탑", {"highTop": true}, buildShoe),
  },
  shoeColor: {
    white: define("흰색", {}, null),
    ink: define("검정", {}, null),
    mint: define("민트", {}, null),
    coral: define("코랄", {}, null),
  },
  hat: {
    none: define("모자 없음", {}, null),
    cap: define("캡", { coversUpperHair: true, crown: 'avatarCapCrown', trim: 'avatarCapBrim', trimMaterial: 'hat', seatOffset: HAT_SEAT_OFFSET, decoration: { position: [0, .49, -.025], scale: [.035, .018, .035] } }, buildHat),
    sideCap: define("옆챙 캡", { coversUpperHair: true, crown: 'avatarCapCrown', trim: 'avatarCapBrim', trimMaterial: 'hat', seatOffset: HAT_SEAT_OFFSET, brimTurn: 1.22 }, buildHat),
    bucket: define("버킷햇", { coversUpperHair: true, crown: 'avatarBucketCrown', trim: 'avatarBucketBrim', trimMaterial: 'hat', seatOffset: -.024, heightScale: .845 }, buildHat),
    beanie: define("비니", { coversUpperHair: true, crown: 'avatarBeanieCrown', trim: 'avatarBeanieCuff', trimMaterial: 'hatTrim', seatOffset: HAT_SEAT_OFFSET }, buildHat),
    lowBeanie: define("낮게 눌러쓴 비니", { coversUpperHair: true, crown: 'avatarLowBeanieCrown', trim: 'avatarLowBeanieCuff', trimMaterial: 'hatTrim', seatOffset: -.018 }, buildHat),
    beret: define("베레모", { coversUpperHair: true, crown: 'avatarBeretCrown', trim: 'avatarBeretBand', trimMaterial: 'hatTrim', seatOffset: -.039, heightScale: .89, sideTilt: -.085, decoration: { position: [.035, .535, -.025], scale: [.022, .045, .022] } }, buildHat),
  },
  hatColor: {
    ink: define("검정", {}, null),
    cream: define("크림", {}, null),
    mint: define("민트", {}, null),
    coral: define("코랄", {}, null),
    navy: define("네이비", {}, null),
  },
  bag: {
    none: define("가방 없음", {}, null),
    backpack: define("백팩", {}, buildBackpack),
    crossbody: define("크로스백", {}, buildCrossbody),
    hipPouch: define("작은 크로스백", {}, buildHipPouch),
    berryPouch: define("포도송이 크로스백", { berry: true }, buildHipPouch),
    shoulder: define("숄더백", {}, buildShoulder),
  },
  bagColor: {
    ink: define("검정", {}, null),
    cream: define("크림", {}, null),
    mint: define("민트", {}, null),
    coral: define("코랄", {}, null),
    navy: define("네이비", {}, null),
  },
  handheld: {
    none: define("빈손", {}, null),
    hotCoffee: define("따뜻한 커피", {"holdsWith": "grip"}, buildHotCoffee),
    icedCoffee: define("차가운 커피", {"holdsWith": "grip"}, buildIcedCoffee),
    book: define("책", {"holdsWith": "grip"}, buildBook),
    laptop: define("노트북", {"holdsWith": "tray"}, buildLaptop),
    phone: define("휴대폰", {"holdsWith": "grip"}, buildPhone),
  },
};
export const AVATAR_PARTS = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([slot, parts]) =>
  [slot, Object.freeze(Object.fromEntries(Object.entries(parts).map(([id, definition]) =>
    [id, Object.freeze({ slot, id, ...definition })]))) ])));

export function supportsHemCurl(hairId) {
  return AVATAR_PARTS.hair[hairId]?.traits?.hemCurl === true;
}

function buildBackpack({ parent, variant, part, joint, hairTraits }) {
  const backpack = joint(parent, [0, 0, 0]);
  const longHair = hairTraits.longBack, back = longHair ? -0.55 : -0.38;
  part(backpack, variant, 'bag', [0, 0.29, back], [0.28, 0.29, 0.13], [0, 0, 0], 'soft');
  part(backpack, variant, 'bagTrim', [0, 0.15, back - 0.13], [0.22, 0.12, 0.04], [0, 0, 0], 'soft');
  part(backpack, variant, 'bagHardware', [0, 0.24, back - 0.17], [0.17, 0.007, 0.008], [0, 0, 0], 'rounded');
  part(backpack, variant, 'bagHardware', [0.12, 0.22, back - 0.181], [0.012, 0.026, 0.005], [0, 0, -0.12], 'rounded');
  for (const sign of [-1, 1]) {
    part(backpack, variant, 'bagWebbing', [sign * 0.228, 0, 0], [1, 1, 1], [0, 0, 0], longHair ? 'avatarBackpackLongStrap' : 'avatarBackpackStrap');
    part(backpack, variant, 'bagHardware', [sign * 0.228, 0.20, 0.25], [0.028, 0.02, 0.008], [0, 0, 0], 'rounded');
  }
  return backpack;
}

function buildCrossbody({ parent, variant, part, joint }) {
  const crossbody = joint(parent, [0, 0, 0]);
  part(crossbody, variant, 'bagWebbing', [0, 0, 0], [1, 1, 1], [0, 0, 0], 'avatarCrossbodyStrap');
  part(crossbody, variant, 'bag', [0.12, 0.04, 0.32], [0.21, 0.13, 0.08], [0, 0, -0.12], 'soft');
  part(crossbody, variant, 'bagTrim', [0.12, 0.08, 0.39], [0.185, 0.075, 0.014], [0, 0, -0.12], 'soft');
  part(crossbody, variant, 'bagHardware', [0.12, 0.02, 0.408], [0.028, 0.025, 0.006], [0, 0, -0.12], 'rounded');
  return crossbody;
}

function buildHipPouch({ parent, variant, part, joint, traits }) {
  const carrier = joint(parent, [0, 0, 0]);
  part(carrier, variant, 'bagWebbing', [0, 0, 0], [1, 1, 1], [0, 0, 0], 'avatarHipPouchStrap');
  const pouch = joint(carrier, [0.285, -0.067, 0.223]);
  pouch.rotation.set(0, 0.22, -0.12);
  if (traits.berry) {
    part(pouch, variant, 'bagTrim', [0, 0, 0], [0.082, 0.093, 0.039], [0, 0, -0.06], 'soft');
    for (const [x, y] of [[-0.052, 0.025], [0, 0.035], [0.052, 0.02], [-0.027, -0.024], [0.028, -0.025], [0, -0.068]]) {
      part(pouch, variant, 'bag', [x, y, 0.029], [0.036, 0.036, 0.034]);
    }
    part(pouch, variant, 'bagLeaf', [-0.034, 0.081, 0.034], [0.050, 0.021, 0.012], [0, 0, -0.43]);
    part(pouch, variant, 'bagLeaf', [0.014, 0.088, 0.02], [0.012, 0.030, 0.013], [0, 0, -0.22]);
  } else {
    part(pouch, variant, 'bag', [0, 0, 0], [0.108, 0.087, 0.042], [0, 0, 0], 'soft');
    part(pouch, variant, 'bagTrim', [0, 0.030, 0.039], [0.100, 0.045, 0.014], [0, 0, 0], 'soft');
    part(pouch, variant, 'bagHardware', [0, 0, 0.052], [0.015, 0.016, 0.007], [0, 0, 0], 'rounded');
  }
  return carrier;
}

function buildShoulder({ parent, variant, part, joint }) {
  const shoulder = joint(parent, [0, 0, 0]);
  part(shoulder, variant, 'bagWebbing', [0, 0, 0], [1, 1, 1], [0, 0, 0], 'avatarShoulderStrap');
  part(shoulder, variant, 'bag', [0.42, -0.10, -0.21], [0.12, 0.20, 0.09], [0, 0, -0.05], 'soft');
  part(shoulder, variant, 'bagTrim', [0.42, 0.025, -0.12], [0.105, 0.06, 0.016], [0, 0, -0.05], 'soft');
  part(shoulder, variant, 'bagHardware', [0.42, 0, -0.101], [0.027, 0.021, 0.006], [0, 0, 0], 'rounded');
  return shoulder;
}

function buildHotCoffee({ parent, variant, part, joint }) {
  const hotCoffee = joint(parent, [0, 0, 0]);
  part(hotCoffee, variant, 'itemPaper', [0, 0.02, 0.05], [1, 1, 1], [0, 0, 0], 'avatarHotCup');
  part(hotCoffee, variant, 'itemCoffee', [0, 0.01, 0.05], [1, 1, 1], [0, 0, 0], 'avatarCupSleeve');
  part(hotCoffee, variant, 'itemInk', [0, 0.109, 0.05], [1, 1, 1], [0, 0, 0], 'avatarHotLid');
  part(hotCoffee, variant, 'itemCoffee', [0, 0.130, 0.087], [0.016, 0.0015, 0.006], [0, 0, 0], 'rounded');
  return hotCoffee;
}

function buildIcedCoffee({ parent, variant, part, joint }) {
  const icedCoffee = joint(parent, [0, 0, 0]);
  part(icedCoffee, variant, 'itemGlass', [0, 0.04, 0.05], [1, 1, 1], [0, 0, 0], 'avatarColdCup');
  part(icedCoffee, variant, 'itemCoffee', [0, 0.025, 0.05], [1, 1, 1], [0, 0, 0], 'avatarCoffeeFill');
  part(icedCoffee, variant, 'itemGlass', [0, 0.151, 0.05], [1, 1, 1], [0, 0, 0], 'avatarColdLid');
  for (const [x, z] of [[-0.021, 0.037], [0.019, 0.071], [0.024, 0.028]]) {
    part(icedCoffee, variant, 'itemIce', [x, 0.113, z], [0.017, 0.018, 0.017], [0.2, x * 8, 0.3], 'rounded');
  }
  part(icedCoffee, variant, 'itemAccent', [0, 0, 0], [1, 1, 1], [0, 0, 0], 'avatarStraw');
  return icedCoffee;
}

function buildBook({ parent, variant, part, joint }) {
  const book = joint(parent, [0, 0.025, 0.045]); book.rotation.y = -0.2;
  part(book, variant, 'itemPaper', [0, 0, 0], [0.073, 0.102, 0.016], [0, 0, 0], 'rounded');
  for (const z of [-0.022, 0.022]) part(book, variant, 'itemCover', [0, 0, z], [0.080, 0.11, 0.005], [0, 0, 0], 'rounded');
  part(book, variant, 'itemCover', [-0.077, 0, 0], [0.008, 0.11, 0.023], [0, 0, 0], 'rounded');
  part(book, variant, 'itemPaper', [0, 0.035, 0.029], [0.045, 0.007, 0.002], [0, 0, 0], 'rounded');
  part(book, variant, 'itemPaper', [-0.012, 0.012, 0.029], [0.033, 0.003, 0.002], [0, 0, 0], 'rounded');
  for (const z of [-0.009, 0, 0.009]) part(book, variant, 'sole', [0.073, 0, z], [0.0015, 0.096, 0.001], [0, 0, 0], 'rounded');
  return book;
}

function buildPhone({ parent, variant, part, joint }) {
  const phone = joint(parent, [0, 0.025, 0.055]);
  part(phone, variant, 'itemInk', [0, 0, 0], [0.046, 0.088, 0.011], [0, 0, 0], 'rounded');
  part(phone, variant, 'itemScreen', [0, 0, 0.012], [0.039, 0.075, 0.003], [0, 0, 0], 'rounded');
  part(phone, variant, 'itemPaper', [0, 0.077, 0.012], [0.012, 0.002, 0.002], [0, 0, 0], 'rounded');
  part(phone, variant, 'itemMetal', [-0.022, 0.059, -0.012], [0.016, 0.019, 0.003], [0, 0, 0], 'rounded');
  for (const y of [0.05, 0.067]) part(phone, variant, 'itemScreen', [-0.022, y, -0.016], [0.006, 0.006, 0.002]);
  for (const y of [0.02, -0.005, -0.030]) part(phone, variant, 'itemAccent', [-0.005, y, 0.016], [0.022, 0.005, 0.001], [0, 0, 0], 'rounded');
  return phone;
}

function buildLaptop({ parent, variant, part, joint }) {
  // Rest the base on one palm; the outward lid hides the keyboard from the front.
  const laptop = joint(parent, [0, 0, 0]);
  part(laptop, variant, 'itemMetal', [0, 0.035, 0], [0.23, 0.012, 0.15], [0, 0, 0], 'rounded');
  part(laptop, variant, 'itemInk', [0, 0.049, 0.04], [0.19, 0.002, 0.07], [0, 0, 0], 'rounded');
  part(laptop, variant, 'itemMetal', [0, 0.185, 0.135], [0.23, 0.14, 0.01], [0.18, 0, 0], 'rounded');
  part(laptop, variant, 'itemScreen', [0, 0.185, 0.122], [0.207, 0.118, 0.003], [0.18, 0, 0], 'rounded');
  part(laptop, variant, 'itemAccent', [0, 0.185, 0.149], [0.026, 0.026, 0.003]);
  part(laptop, variant, 'itemInk', [0, 0.049, -0.085], [0.062, 0.002, 0.037], [0, 0, 0], 'rounded');
  return laptop;
}

function buildShoe({ parent, variant, part, joint, traits, shoeTrim = 'sole', shoeDetail = shoeTrim }) {
  const shoe = joint(parent, [0, 0, 0]);
  part(shoe, variant, shoeTrim, [0, -0.075, 0.065], [0.158, 0.03, 0.23], [0, 0, 0], 'rounded');
  if (traits.centerPanel) {
    part(shoe, variant, 'footwear', [0,-.014,.068], [.163,.073,.231], [0,0,0], 'soft');
    part(shoe, variant, shoeDetail, [0,-.007,.087], [.070,.077,.219], [0,0,0], 'soft');
  } else if (traits.loafer) {
    part(shoe, variant, 'footwear', [0,-.019,.072], [.166,.073,.227], [0,0,0], 'soft');
    part(shoe, variant, shoeDetail, [0,.039,.163], [.120,.035,.088], [.14,0,0], 'soft');
  } else if (traits.striped) {
    part(shoe, variant, 'footwear', [0,-.015,.068], [.164,.086,.231], [0,0,0], 'soft');
    const toe = 0.285;
    for (const x of [-.085,0,.085]) {
      part(shoe,variant,shoeDetail,[x,-.015,toe-.019*Math.abs(x)/.085], [.016,.056,.017], [-.30,0,-.40], 'rounded');
    }
  } else if (traits.slipOn) {
    part(shoe, variant, 'footwear', [0, -0.012, 0.068], [0.163, 0.073, 0.231], [0, 0, 0], 'soft');
    part(shoe, variant, 'footwear', [0, 0.032, 0.08], [0.115, 0.026, 0.095], [0, 0, 0], 'soft');
    part(shoe, variant, shoeDetail, [0, 0.051, 0.104], [0.106, 0.008, 0.013]);
  } else {
    // Sneakers retain the existing shoe silhouette and detailing.
    part(shoe, variant, 'footwear', [0, -0.001, 0.064], [0.167, 0.087, 0.235]);
    part(shoe, variant, 'footwear', [0, 0.042, 0.01], [0.085, 0.042, 0.095]);
    if (traits.highTop) {
      part(shoe, variant, 'footwear', [0, 0.074, -0.005], [0.16, 0.115, 0.15], [0, 0, 0], 'soft');
      part(shoe, variant, 'footwear', [0, 0.084, 0.148], [0.09, 0.073, 0.04], [-0.12, 0, 0], 'soft');
      for (const y of [0.09, 0.13]) part(shoe, variant, shoeDetail, [0, y, 0.186], [0.075, 0.009, 0.011]);
    }
    for (const z of [0.015, 0.052, 0.089]) {
      part(shoe, variant, shoeDetail, [0, 0.065 - z * 0.13, z], [0.07, 0.009, 0.011]);
    }
  }
  return shoe;
}

function buildHat({ parent, variant, part, joint, traits, tailored }) {
  // Seat crown, brim and top trim together in both render paths.
  const group = joint(parent, [0, traits.seatOffset, .017]);
  group.scale.set(.832, traits.heightScale ?? .975, .856);
  group.rotation.set(-.065, 0, traits.sideTilt ?? 0);
  part(group, variant, 'hat', [0, 0, 0], [1, 1, 1], [0, 0, 0], traits.crown);
  part(group, variant, tailored ? 'studioHatBrim' : traits.trimMaterial, [0, 0, 0], [1, 1, 1], [0, traits.brimTurn ?? 0, 0], traits.trim);
  if (traits.decoration) part(group, variant, 'hatTrim', traits.decoration.position, traits.decoration.scale);
  return group;
}

function buildGlasses({ parent, variant, part, joint, traits }) {
  const group = joint(parent, [0, 0, 0]);
  for (const sign of [-1, 1]) {
    part(group, variant, 'glassesFrame', [sign * 0.111, 0.021, 0.324], [traits.width, traits.height ?? 0.88, 1], [0, 0, 0], traits.frame);
    if (traits.wrap) {
      // Carry the wire from the outer lens across the temple, then back to the ear.
      part(group,variant,'glassesFrame',[sign*.264,.022,.269],[.005,.005,.093],[0,-sign*.898,0],'rounded');
      part(group,variant,'glassesFrame',[sign*.342,.024,.148],[.005,.005,.068],[0,-sign*.11,0],'rounded');
    } else part(group, variant, 'glassesFrame', [sign * 0.202, 0.025, 0.19], [0.008, 0.008, 0.14], [0, sign * -0.10, 0], 'rounded');
    if (traits.tinted) {
      part(group, variant, 'lenses', [sign * 0.111, 0.021, 0.332], [0.076, 0.053, 0.009], [0, 0, 0], 'rounded');
      part(group, variant, 'sole', [sign * 0.111 - 0.02, 0.043, 0.343], [0.025, 0.003, 0.002], [0, 0, 0.5], 'rounded');
    }
  }
  part(group, variant, 'glassesFrame', [0, 0.026, 0.33], [0.037, 0.007, 0.008], [0, 0, 0], 'rounded');
  return group;
}
