import * as THREE from 'three';
import { studioMaterial } from './studio-materials.js';
import { PIN_ACCENT, PIN_KINDS, WING_COLORS } from './avatar-details.js';
import { createLanyardGeometry } from './character-sculpt.js';

const SLOTS = {
  head: { offset: [0, 0.33, 0.04], joint: rig => rig.head },
  hairLeft: { offset: [-.198,.182,.207], tilt:[-.33,-.49,-.12], joint:rig => rig.head },
  hairCenter: { offset: [0,.282,.169], tilt:[-.55,0,0], joint:rig => rig.head },
  hairRight: { offset: [.198,.182,.207], tilt:[-.33,.49,.12], joint:rig => rig.head },
  back: { offset: [0, 0.58, -0.24], joint: rig => rig.torso },
  chest: { offset: [0, 0.45, 0.235], joint: rig => rig.torso },
  leftHand: { offset: [0, -0.30, 0.04], joint: rig => rig.arms[0].elbow },
  rightHand: { offset: [0, -0.30, 0.04], joint: rig => rig.arms[1].elbow },
  ground: { offset: [0.55, 0.14, 0.20], joint: rig => rig.root },
  groundSide: { offset: [1.30, 0.14, .04], joint: rig => rig.root },
};
const PIN_CONTACT_POINTS = [[0, 0], [-.045, 0], [.045, 0], [0, .035], [0, -.035]];

function mesh(parent, material, geometry, position = [0, 0, 0], rotation = 0) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(...position);
  part.rotation.z = rotation;
  part.castShadow = true;
  parent.add(part);
  return part;
}

function ellipsoid(parent, material, position, scale, tilt = 0) {
  const part = mesh(parent, material, new THREE.SphereGeometry(1, 24, 16), position, tilt);
  part.scale.set(...scale);
  return part;
}

function raisedShape(parent, material, points, depth = 0.027, position) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  for (const point of points.slice(1)) shape.lineTo(...point);
  shape.closePath();
  return mesh(parent, material, new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.007, bevelSegments: 2,
  }), position);
}

function curvedStem(parent, material, points, radius) {
  const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  return mesh(parent, material, new THREE.TubeGeometry(path, 20, radius, 10, false));
}

function lanyardBadge(group, {main, white}) {
  const [x,y,z] = SLOTS.chest.offset;
  mesh(group,main,createLanyardGeometry(),[-x,.02-y,-z]);
  ellipsoid(group,main,[0,.238-y,.246-z],[.021,.035,.015]);
  raisedShape(group,main,[[-.068,-.072],[.068,-.072],[.068,.072],[-.068,.072]],.018,[0,.145-y,.250-z]);
  raisedShape(group,white,[[-.051,-.065],[.051,-.065],[.051,.065],[-.051,.065]],.003,[0,.145-y,.273-z]);
}

function wingPair(group, { main, accent }) {
  for (const side of [-1,1]) {
    const wing = new THREE.Group();
    wing.position.set(.075*side,-.11,0);
    wing.scale.x = side;
    wing.rotation.y = side*.27;
    group.add(wing);

    const shape = new THREE.Shape();
    shape.moveTo(0,0);
    shape.bezierCurveTo(.18,.08,.24,.35,.27,.53);
    shape.bezierCurveTo(.29,.67,.36,.77,.465,.76);
    shape.bezierCurveTo(.488,.61,.45,.42,.394,.30);
    shape.bezierCurveTo(.32,.13,.16,-.035,0,0);
    mesh(wing,main,new THREE.ExtrudeGeometry(shape,{
      steps:1,curveSegments:20,depth:.030,bevelEnabled:true,bevelSize:.009,bevelThickness:.009,bevelSegments:3,
    }));
    // The central quill and its vanes continue around both faces of each wing.
    for (const z of [-.011,.041]) {
      curvedStem(wing,accent,[[.089,.032,z],[.277,.243,z],[.348,.471,z],[.428,.703,z]],.005);
      for (const [x,y,endX,endY] of [[.293,.30,.40,.38],[.332,.43,.44,.506],[.367,.555,.45,.617]]) {
        curvedStem(wing,accent,[[x,y,z],[(x+endX)/2,(y+endY)/2+.014,z],[endX,endY,z]],.004);
      }
    }
  }
}

function sweptArcs(group, { main }) {
  for (const sign of [-1,1]) {
    curvedStem(group,main,[[sign*.11,.020,.28],[sign*.31,.090,.36],[sign*.44,.235,.39],[sign*.52,.47,.38]],.021);
    ellipsoid(group,main,[sign*.52,.47,.38],[.021,.021,.021]);
  }
}

function animalStaff(group, { main, ink, cream }, item) {
  const sign = item.anchor === 'rightHand' ? 1 : -1;
  const x = t => sign*t*2.6;
  curvedStem(group,main,[[0,-.11,.06],[x(.045),.13,.07],[x(.11),.48,.075],[x(.16),.89,.078]],.020);
  const y = .94;
  for (const s of [-1,1]) {
    ellipsoid(group,main,[x(.16)+s*.077,y+.076,.08],[.037,.063,.027],-s*.24);
  }
  ellipsoid(group,main,[x(.16),y,.08],[.111,.094,.057]);
  for (const s of [-1,1]) ellipsoid(group,ink,[x(.16)+s*.045,y+.009,.129],[.011,.014,.007]);
  ellipsoid(group,cream,[x(.16),y-.032,.133],[.045,.028,.008]);
  ellipsoid(group,ink,[x(.16),y-.021,.142],[.014,.010,.005]);
}

function tuft(group, { main }) {
  for (const [x, y, tilt, width] of [[-0.10, 0.12, 0.29, 0.049], [0, 0.16, -0.05, 0.052], [0.095, 0.135, -0.32, 0.048]]) {
    ellipsoid(group, main, [x, y, -0.023], [width, y + 0.044, 0.054], tilt);
  }
}

function crest(group, materials) {
  tuft(group, materials);
  const { accent } = materials;
  const ribbon = new THREE.Group();
  ribbon.position.set(0.095, 0.022, 0.043);
  ribbon.rotation.z = -0.19;
  group.add(ribbon);
  for (const sign of [-1, 1]) {
    ellipsoid(ribbon, accent, [sign * 0.054, 0.016, 0], [0.070, 0.039, 0.032], sign * 0.32);
    raisedShape(ribbon, accent, [[0, 0.008], [sign * 0.09, -0.054], [sign * 0.046, -0.067], [sign * 0.014, -0.028]], 0.015);
  }
  ellipsoid(ribbon, accent, [0, 0.007, 0.027], [0.029, 0.03, 0.026]);
}

function cape(group, { main, shadow }, item) {
  const width = 28, height = 28;
  const cloth = new THREE.PlaneGeometry(1, 1, width, height);
  const pos = cloth.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = 2 * pos.getX(i), v = 0.5 - pos.getY(i);
    const flare = 0.21 + Math.pow(v, 0.62) * 0.26;
    const sweep = Math.sin(v * Math.PI / 2) * 0.26;
    if (item.cut === 'train') {
      const reach = .20 + .45*Math.pow(v,.70);
      pos.setXYZ(i,u*reach,-v*(.98-.075*u*u),-.10-.24*v-.035*Math.cos(4*Math.PI*u)*v);
    } else if (item.cut === 'spread') {
      const reach = Math.abs(u);
      pos.setXYZ(i, u * .80, .20 * reach * reach - v * (.40 * (1 - reach) + .018),
        -.075 * v - .045 * Math.cos(u * Math.PI * 3) * (1 - reach));
    } else pos.setXYZ(i, u * flare, -v * (0.87 - 0.12 * u * u), -sweep - 0.034 * Math.cos(u * Math.PI * 3) * (0.2 + v));
  }
  cloth.computeVertexNormals();
  main.side = THREE.DoubleSide;
  main.roughness = 0.96;
  if (item.motif === 'snow') {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = item.cut === 'train' ? '#194781' : '#4774c1'; ctx.lineCap = 'round';
    const flakes = item.cut === 'train' ? [[159,108,36],[191,45,19],[218,104,17]] : [[78,92,19],[155,128,29],[105,178,15]];
    for (const [x,y,r] of flakes) {
      ctx.save();
      ctx.translate(x,y);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.lineWidth = item.cut === 'train' ? 4.5 : 2.8;
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,-r);
        ctx.moveTo(-r * .24,-r * .68); ctx.lineTo(0,-r * .48); ctx.lineTo(r * .24,-r * .68); ctx.stroke();
      }
      ctx.restore();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    main.map = map;
    main.addEventListener('dispose', () => map.dispose());
  }
  mesh(group, main, cloth);
  curvedStem(group, shadow, [[-0.21, 0, 0], [-0.10, -0.04, -0.015], [0.11, -0.04, -0.015], [0.21, 0, 0]], 0.024);
}

function flower(group, { main, gold, green }) {
  group.position.x += 0.20;
  curvedStem(group, green, [[0, -0.04, 0], [0.03, 0.045, 0.04], [0.065, 0.14, 0.09]], 0.014);
  for (let i = 0; i < 5; i++) {
    const angle = i / 5 * Math.PI * 2;
    ellipsoid(group, main, [0.063 + Math.sin(angle) * 0.068, 0.152 + Math.cos(angle) * 0.068, 0.085], [0.032, 0.058, 0.025], -angle);
  }
  ellipsoid(group, gold, [0.063, 0.152, 0.104], [0.044, 0.043, 0.026]);
}

function spadePin(group, {main,accent}) {
  const outline = new THREE.Shape();
  outline.moveTo(0,.1);
  outline.bezierCurveTo(-.019,.072,-.087,.026,-.085,-.014);
  outline.bezierCurveTo(-.08,-.059,-.034,-.061,-.012,-.032);
  outline.quadraticCurveTo(-.013,-.062,-.028,-.084);
  outline.lineTo(.028,-.084);
  outline.quadraticCurveTo(.013,-.062,.012,-.032);
  outline.bezierCurveTo(.034,-.061,.080,-.059,.085,-.014);
  outline.bezierCurveTo(.087,.026,.019,.072,0,.1);
  const rim = mesh(group,accent,new THREE.ExtrudeGeometry(outline,{
    depth:.013,bevelEnabled:true,bevelSegments:2,bevelThickness:.004,bevelSize:.003,curveSegments:16,
  }),[0,0,.021]);
  const front = mesh(rim,main,new THREE.ShapeGeometry(outline,16),[0,0,.018]);
  front.scale.set(.94,.95,1);
}

function lightningPin(group, {main,accent}) {
  const bolt = new THREE.Shape();
  bolt.moveTo(.009,.070);
  bolt.quadraticCurveTo(.017,.080,.027,.076);
  bolt.lineTo(.040,.071);
  bolt.quadraticCurveTo(.051,.067,.046,.055);
  bolt.lineTo(.030,.021);
  bolt.quadraticCurveTo(.027,.015,.034,.016);
  bolt.lineTo(.052,.018);
  bolt.quadraticCurveTo(.070,.020,.059,.004);
  bolt.lineTo(-.018,-.068);
  bolt.quadraticCurveTo(-.025,-.077,-.034,-.073);
  bolt.lineTo(-.044,-.068);
  bolt.quadraticCurveTo(-.053,-.064,-.048,-.053);
  bolt.lineTo(-.028,-.018);
  bolt.quadraticCurveTo(-.024,-.011,-.031,-.012);
  bolt.lineTo(-.047,-.014);
  bolt.quadraticCurveTo(-.063,-.016,-.057,-.001);
  bolt.lineTo(.009,.070);
  const rim = mesh(group,accent,new THREE.ExtrudeGeometry(bolt,{
    depth:.009,curveSegments:8,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:3,
  }),[0,0,.018]);
  const face = mesh(rim,main,new THREE.ShapeGeometry(bolt,8),[0,0,.0125]);
  face.scale.set(.94,.95,1);
}

function flowerPin(group, {main,accent}) {
  for (let i=0; i<5; i++) {
    const angle = i * 2 * Math.PI / 5;
    ellipsoid(group,main,[Math.sin(angle)*.045,Math.cos(angle)*.045,.025],[.034,.051,.017],-angle);
  }
  ellipsoid(group,accent,[0,0,.044],[.028,.028,.015]);
}

function bowPin(group, {main,accent}) {
  for (const side of [-1,1]) {
    raisedShape(group,accent,[[0,0],[side*.088,.055],[side*.091,-.054]],.018);
    raisedShape(group,main,[[side*.012,0],[side*.075,.038],[side*.077,-.037]],.010,[0,0,.019]);
  }
  ellipsoid(group,accent,[0,0,.025],[.019,.024,.018]);
}

function roundPin(group, {main,accent}) {
  ellipsoid(group,accent,[0,0,.013],[.082,.082,.018]);
  ellipsoid(group,main,[0,0,.026],[.069,.069,.017]);
}

function sprout(group, { main, shadow }, item) {
  if (item.kind === 'single-leaf') {
    curvedStem(group, shadow, [[0,-.02,0],[.012,.06,.01],[.026,.145,.015]],.013);
    ellipsoid(group,main,[.029,.155,.017],[.051,.118,.022],-.17);
    return;
  }
  curvedStem(group, shadow, [[0, -0.02, 0], [0.005, 0.08, 0.02], [0.024, 0.20, 0.029]], 0.021);
  ellipsoid(group, main, [-0.066, 0.169, 0.019], [0.109, 0.046, 0.026], -0.52);
  ellipsoid(group, main, [0.085, 0.23, 0.016], [0.102, 0.047, 0.025], 0.62);
}

function ears(group, { main, blush }) {
  for (const sign of [-1, 1]) {
    ellipsoid(group, main, [sign * 0.236, -0.012, -0.008], [0.077, 0.127, 0.054], -sign * 0.25);
    ellipsoid(group, blush, [sign * 0.238, 0.012, 0.038], [0.045, 0.078, 0.017], -sign * 0.25);
  }
}

function buttonEars(group, {main, shadow}, item) {
  for (const side of [-1,1]) {
    if (item.earPlacement === 'cheeks') {
      ellipsoid(group,main,[side*.326,-.381,-.004],[.055,.072,.053],side*.09);
    } else {
      ellipsoid(group,main,[side*.237,-.100,.005],[.063,.063,.046]);
      ellipsoid(group,shadow,[side*.239,-.099,.041],[.029,.031,.012]);
    }
  }
}

function bearEars(group, {main, shadow}) {
  for (const side of [-1,1]) {
    ellipsoid(group,main,[side*.219,-.074,.035],[.098,.095,.068]);
    ellipsoid(group,shadow,[side*.220,-.069,.081],[.059,.056,.024]);
  }
}

function pointedEars(group, { main, cream }) {
  for (const sign of [-1,1]) {
    const outer = [[.13,-.035],[.325,-.065],[.358,.155],[.317,.164]].map(([x,y]) => [x*sign,y]);
    const ear = raisedShape(group,main,outer,.068,[0,-.006,.04]);
    ear.rotation.x = -.19;
    const inner = [[.218,.025],[.296,-.004],[.314,.096]].map(([x,y]) => [x*sign,y]);
    raisedShape(ear,cream,inner,.003,[0,0,.073]);
  }
}

function roundedCatEars(group, {main,cream}) {
  for (const side of [-1,1]) {
    const ear = new THREE.Group();
    ear.position.set(side*.243,-.030,.005);
    ear.rotation.z = -side*.15;
    group.add(ear);
    const shape = new THREE.Shape();
    shape.moveTo(-.070,-.030);
    shape.bezierCurveTo(-.077,.030,-.059,.122,-.022,.129);
    shape.bezierCurveTo(.038,.140,.074,.065,.075,-.020);
    shape.bezierCurveTo(.056,-.055,-.049,-.057,-.070,-.030);
    const shell = mesh(ear,main,new THREE.ExtrudeGeometry(shape,{
      depth:.040,bevelEnabled:true,bevelThickness:.014,bevelSize:.012,bevelSegments:4,curveSegments:18,
    }));
    const inner = mesh(shell,cream,new THREE.ShapeGeometry(shape),[0,.019,.056]);
    inner.scale.set(.44,.52,1);
  }
}

function strawHat(group,{main,shadow}) {
  group.position.y -= .11;
  group.rotation.z = -.045;
  // Lathe the crown and brim together. The brim rises slightly at the edge.
  const profile = [[.001,.195],[.105,.181],[.185,.129],[.248,.070],[.281,-.010],
    [.305,-.055],[.352,-.074],[.407,-.079],[.460,-.058],[.468,-.065],[.465,-.077],
    [.409,-.098],[.346,-.092],[.288,-.067],[.001,-.060]];
  const weave = document.createElement('canvas'); weave.width=256; weave.height=128;
  const ctx = weave.getContext('2d');
  ctx.fillStyle='#fff6df'; ctx.fillRect(0,0,256,128);
  for (let row=0;row<16;row++) {
    ctx.strokeStyle='#b69563'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(0,row*8); ctx.lineTo(256,row*8); ctx.stroke();
    for (let x=(row%2)*8-16;x<256;x+=16) {
      ctx.strokeStyle='#d6b780'; ctx.lineWidth=1.4; ctx.beginPath();
      ctx.moveTo(x,row*8+1); ctx.lineTo(x+8,row*8+7); ctx.stroke();
    }
  }
  const map=new THREE.CanvasTexture(weave);
  map.wrapS=THREE.RepeatWrapping; map.repeat.set(5,1.5); map.wrapT=THREE.RepeatWrapping; map.colorSpace=THREE.SRGBColorSpace;
  main.map=map; main.side=THREE.DoubleSide; main.roughness=.98;
  main.addEventListener('dispose',()=>map.dispose());
  const shell=mesh(group,main,new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),64));
  shell.scale.z=.94;
  shadow.color.multiplyScalar(.66);
  const band=mesh(group,shadow,new THREE.CylinderGeometry(.287,.308,.046,64,1,true),[0,-.023,0]);
  band.scale.z=.945;
}

function wideHat(group, { main, shadow }) {
  const brim = mesh(group, main, new THREE.CylinderGeometry(0.40, 0.44, 0.043, 48));
  brim.scale.z = 0.9;
  ellipsoid(group, main, [0, 0.059, 0], [0.284, 0.126, 0.25]);
  const trim = mesh(group, shadow, new THREE.CylinderGeometry(0.271, 0.280, 0.059, 42), [0, 0.045, 0]);
  trim.scale.z = 0.89;
}

function ribbedBrimHat(group, { main, shadow, cream }) {
  group.position.y -= .12;
  const brim = ellipsoid(group,main,[0,-.024,-.015],[.495,.027,.253]);
  brim.rotation.x = -.035;
  const crown = mesh(group, main, new THREE.LatheGeometry([
    [.001,-.064],[.310,-.064],[.316,-.043],[.310,.055],[.280,.098],
    [.218,.145],[.134,.176],[.045,.19],[.001,.192],
  ].map(p => new THREE.Vector2(...p)),48));
  crown.scale.z = .93;
  const band = mesh(group, cream, new THREE.CylinderGeometry(.311,.321,.12,48),[0,-.003,0]);
  band.scale.z = .96;
  for (const y of [-.064,.057]) {
    const radius = y < 0 ? .322 : .312;
    const trim = mesh(group,shadow,new THREE.TorusGeometry(radius,.009,8,64),[0,y,0]);
    trim.rotation.x = Math.PI/2;
    trim.scale.y = .96;
  }
  for (let i = 0; i < 10; i++) {
    const angle = (i + .5) * Math.PI / 5;
    curvedStem(group,main,[[.321*Math.sin(angle),-.054,.308*Math.cos(angle)],
      [.316*Math.sin(angle),0,.304*Math.cos(angle)],[.312*Math.sin(angle),.049,.300*Math.cos(angle)]],.016);
  }
}

function pointedHat(group, { main, shadow, cream }, item) {
  if (item.hatStyle === 'plain-cone') {
    const height = .43;
    const shape = new THREE.ConeGeometry(.165,height,36);
    const vertices = shape.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const rise = vertices.getY(i)/height+.5;
      vertices.setX(i,vertices.getX(i)+.076*rise);
    }
    shape.computeVertexNormals();
    mesh(group,main,shape,[0,height/2-.052,0]);
    return;
  }
  group.position.y -= .035;
  const profile = [[0, 0], [0.266, 0], [0.27, 0.054], [0.24, 0.127], [0.175, 0.232], [0.080, 0.315], [0.015, 0.355], [0, 0.36]];
  const hat = mesh(group, main, new THREE.LatheGeometry(profile.map(point => new THREE.Vector2(...point)), 36), [0, -0.046, 0]);
  hat.scale.z = 0.91;
  const brim = mesh(group, shadow, new THREE.CylinderGeometry(0.267, 0.27, 0.042, 36), [0, -0.025, 0]);
  brim.scale.z = 0.92;
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    // Start at the top binding. Continuing beneath it leaves detached pale
    // stitch tips showing through the solid cuff.
    const points = [[.252,.096],...profile.slice(3,7)].map(([r,y]) => [(r+.003)*Math.sin(angle),y-.046,(r*.91+.004)*Math.cos(angle)]);
    curvedStem(group, cream, points, .009);
  }
  const band = mesh(group,main,new THREE.CylinderGeometry(.267,.275,.023,48),[0,.033,0]);
  band.scale.z = .934;
}

// The bottom of the crown meets a different latitude as the user resizes the
// hat. Use the same superellipsoid as the studio face, in head-local space.
// A brim may extend past the head; its outside radius is not its opening.
const HAT_OPENINGS = {
  'pointed-hat': [.266,-.046], 'plain-cone':[.165,-.052],
  'straw-hat':[.305,-.055], 'wide-hat':[.279,-.020], 'ribbed-brim-hat':[.312,-.064],
};
function headwearOpening(item) {
  if (item.anchor === 'head') return HAT_OPENINGS[item.hatStyle === 'plain-cone' ? 'plain-cone' : item.kind];
}

export function headwearCoversHair(items) {
  return Boolean(items?.some(item => {
    const opening = headwearOpening(item);
    return opening && opening[0] * item.size >= .23;
  }));
}

function seatHeadwear(group,item) {
  const opening=headwearOpening(item);
  if (!opening) return;
  const [radius,edge]=opening;
  const x=Math.min(.935,radius*item.size/.33);
  const contact=.32*(1-x**(2/.90))**(.92/2);
  // Allow for the upper shell's taper and the diagonal of the rounded scalp;
  // the small party cone sits flush on top with its base embedded slightly.
  const tiltClearance=Math.abs(Math.sin(group.rotation.z))*radius*item.size;
  group.position.y=contact+(item.hatStyle==='plain-cone' ? -.006 : .026)+tiltClearance-edge*group.scale.y;
  group.position.z=0;
}

function fanRim(group, {main, ink}) {
  // An arched headdress has its own silhouette even when viewed against a pale head.
  group.position.y -= .050;
  group.position.z += .041;
  const point = (rx,ry,a) => [rx * Math.cos(a), -.22 + ry * Math.sin(a)];
  const arc = (rx,ry) => Array.from({length:41},(_,i) => point(rx,ry,i * Math.PI / 40));
  const outer = arc(.412,.36), inner = arc(.292,.212);
  raisedShape(group,main,[...outer,...inner.slice().reverse()],.053,[0,0,.076]);
  for (const edge of [outer,inner]) curvedStem(group,ink,edge.map(([x,y]) => [x,y,.139]),.009);
  for (let i=0; i<=8; i++) {
    const a = i * Math.PI/8;
    const [x,y] = point(.294,.218,a), [ex,ey] = point(.407,.350,a);
    curvedStem(group,ink,[[x,y,.14],[(x+ex)/2,(y+ey)/2,.141],[ex,ey,.14]],.009);
  }
}

function bun(group, { main, shadow }) {
  group.position.x -= 0.215;
  group.position.z -= 0.105;
  ellipsoid(group, main, [0, 0, 0], [0.146, 0.133, 0.117], 0.25);
  ellipsoid(group, shadow, [0.053, -0.084, 0.038], [0.08, 0.065, 0.074], 0.56);
  ellipsoid(group, main, [-0.077, 0.036, 0.037], [0.062, 0.076, 0.078], 0.66);
}

function slidingPlayer(group, {main, skin, hair, trousers, boots, ink}, item) {
  // In a tackle the leading boot reaches the ball while the upper body leans away.
  if (['ground','groundSide'].includes(item.anchor)) group.position.y = .17*item.size*item.length;
  const upper = new THREE.Group();
  upper.rotation.z = -.53;
  group.add(upper);
  ellipsoid(upper, main, [0,.18,0], [.126,.204,.102]);
  for (const side of [-1,1]) {
    ellipsoid(upper, main, [side*.142,.283,0], [.10,.058,.065],side*.05);
    ellipsoid(upper, skin, [side*.245,.279,.012], [.086,.045,.044],side*.06);
  }
  const skull = new THREE.Group();
  skull.position.set(0,.485,0); skull.rotation.z = .34; upper.add(skull);
  ellipsoid(skull, skin, [0,0,0], [.167,.17,.147]);
  for (const side of [-1,1]) {
    ellipsoid(skull,skin,[side*.162,-.012,0],[.026,.033,.027]);
    ellipsoid(skull,ink,[side*.054,-.002,.141],[.012,.018,.006]);
  }
  const crown = mesh(skull,hair,new THREE.SphereGeometry(1,32,18,0,Math.PI*2,0,1.23),[0,-.003,-.002]);
  crown.scale.set(.17,.179,.151);
  curvedStem(skull,ink,[[-.038,-.049,.14],[0,-.065,.144],[.036,-.047,.14]],.009);
  for (const side of [-1,1]) {
    const leg = new THREE.Group(); leg.position.set(side*.052,-.015,side*.065); group.add(leg);
    ellipsoid(leg,trousers,[-.105,-.045,0],[.155,.070,.058],.37);
    ellipsoid(leg,trousers,[-.254,-.083,.012],[.12,.054,.055],.14);
    ellipsoid(leg,boots,[-.362,-.085,.024],[.057,.072,.068],-.19);
  }
}

function ball(group, { main, ink }, item) {
  const radius = .164;
  if (item.anchor === 'ground') {
    group.position.y = radius * item.size * item.length;
    group.position.x = .33 + radius * item.size;
  }
  mesh(group, main, new THREE.SphereGeometry(radius, 48, 32));
  const sides = new THREE.IcosahedronGeometry(1, 0);
  const vertices = sides.attributes.position;
  const unique = new Map();
  for (let i = 0; i < vertices.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(vertices, i).normalize();
    unique.set(p.toArray().map(x => x.toFixed(3)).join(','), p);
  }
  // Project each pentagon onto the curved surface so its center stays visible.
  const directions = [...unique.values()], panel = new THREE.BufferGeometry(), points = [];
  for (const normal of directions) {
    const vertical = Math.abs(normal.y) > .9 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0);
    const tangent = new THREE.Vector3().crossVectors(vertical,normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal,tangent);
    const corners = directions.filter(p => p !== normal && normal.dot(p) > .4)
      .sort((a,b) => Math.atan2(a.dot(up),a.dot(tangent)) - Math.atan2(b.dot(up),b.dot(tangent)))
      .map(neighbor => normal.clone().lerp(neighbor,1/3).normalize());
    for (let i=0; i<5; i++) {
      const a = corners[i], b = corners[(i+1)%5];
      const project = (u,v) => normal.clone().multiplyScalar(1-u-v).addScaledVector(a,u).addScaledVector(b,v)
        .normalize().multiplyScalar(radius + .001);
      const steps=3;
      for (let u=0; u<steps; u++) for (let v=0; v<steps-u; v++) {
        const at = (x,y) => project(x/steps,y/steps).toArray();
        points.push(...at(u,v),...at(u+1,v),...at(u,v+1));
        if (u+v+1<steps) points.push(...at(u+1,v),...at(u+1,v+1),...at(u,v+1));
      }
    }
  }
  panel.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  panel.computeVertexNormals();
  mesh(group,ink,panel);
  sides.dispose();
}

function instrument(group, { main, ink, cream }, item) {
  group.rotation.z = item.anchor === 'leftHand' ? 1.04 : -1.04;
  ellipsoid(group, ink, [0,-.025,.035], [.158,.187,.064]);
  ellipsoid(group, main, [0,-.025,.07], [.144,.173,.045]);
  ellipsoid(group, ink, [0,.09,.035], [.116,.128,.056]);
  ellipsoid(group, main, [0,.09,.067], [.105,.12,.045]);
  mesh(group,ink,new THREE.BoxGeometry(.066,.337,.047),[0,.244,.083]);
  ellipsoid(group,ink,[0,.424,.084],[.049,.068,.026]);
  ellipsoid(group,cream,[0,.43,.109],[.018,.035,.008]);
  mesh(group,ink,new THREE.BoxGeometry(.118,.023,.017),[0,-.091,.118]);
  for (const x of [-.026,0,.026]) {
    mesh(group,cream,new THREE.BoxGeometry(.007,.476,.007),[x,.138,.123]);
  }
}

function hammer(group,{main,steel,shadow},item) {
  const outward = item.anchor === 'leftHand' ? -1 : 1;
  group.rotation.set(.42, 0, -outward*.71);
  mesh(group,main,new THREE.CapsuleGeometry(.028,.43,5,16),[0,.14,0]);
  mesh(group,shadow,new THREE.CapsuleGeometry(.033,.086,5,16),[0,-.047,0]);
  // Flat striking faces and a narrower neck keep the head legible in profile.
  const head = mesh(group,steel,new THREE.LatheGeometry([
    [.001,-.161],[.066,-.161],[.074,-.150],[.074,-.106],[.054,-.084],
    [.054,.072],[.068,.099],[.068,.146],[.057,.155],[.001,.155],
  ].map(point=>new THREE.Vector2(...point)),16),[0,.370,0]);
  head.rotation.z=Math.PI/2;
  head.rotation.y=-outward*.18;
}

function rod(group, { main, shadow, accent }, item, pairedWithInstrument) {
  if (pairedWithInstrument) {
    group.position.z += .095;
    group.rotation.z = item.anchor === 'leftHand' ? .49 : -.49;
  } else {
    const side = item.anchor === 'leftHand' ? -1 : 1;
    group.position.x += side * .062;
    group.position.z += .085;
    group.rotation.z = -side * .80;
  }
  const stick = mesh(group, main, new THREE.CapsuleGeometry(0.022, 0.43, 5, 12), [0, 0.14, 0]);
  stick.rotation.x = 0.16;
  const handle = mesh(group, shadow, new THREE.CapsuleGeometry(0.028, 0.084, 5, 12), [0.001, -0.022, 0.023]);
  handle.rotation.x = 0.16;
  if (item.accentColor) ellipsoid(group,accent,[0,.321,.029],[.034,.082,.034]);
}

function charm(group, { main, shadow }) {
  curvedStem(group, shadow, [[-0.083, 0.11, 0.004], [-0.025, 0.02, 0.05], [0.052, -0.061, 0.064]], 0.015);
  const berries = [[0.011, -0.065], [0.053, -0.063], [0.087, -0.072], [0.027, -0.104], [0.071, -0.109], [0.046, -0.145]];
  for (const [x, y] of berries) ellipsoid(group, main, [x, y, 0.079], [0.026, 0.027, 0.022]);
}

function lightning(group, { main }) {
  raisedShape(group, main, [[0.016, 0.27], [-0.09, 0.066], [0.008, 0.081], [-0.036, -0.09], [0.097, 0.122], [0.018, 0.106], [0.071, 0.27]], 0.040);
}

function toyBlaster(group, { main, ink }) {
  const silhouette = [[-0.074, -0.066], [0.019, -0.073], [0.055, 0.013], [0.230, 0.013],
    [0.245, 0.034], [0.237, 0.116], [-0.033, 0.116], [-0.068, 0.086], [-0.041, 0.037]];
  const prop = raisedShape(group, ink, silhouette, 0.054, [0, 0, 0.025]);
  prop.rotation.z = -0.56;
  const panel = [[-0.037, 0.069], [-0.018, 0.092], [0.212, 0.092], [0.215, 0.045], [0.009, 0.045]];
  for (const z of [-0.013, 0.056]) raisedShape(prop, main, panel, 0.005, [0, 0, z]);
}

function book(group, { main, cream, shadow }) {
  group.rotation.z = -0.20;
  mesh(group, cream, new THREE.BoxGeometry(0.207, 0.262, 0.052), [-0.02, -0.036, 0.020]);
  for (const z of [-0.012, 0.052]) mesh(group, main, new THREE.BoxGeometry(0.235, 0.286, 0.015), [-0.027, -0.036, z]);
  mesh(group, shadow, new THREE.BoxGeometry(0.024, 0.288, 0.080), [-0.14, -0.036, 0.020]);
}

const SHAPES = {
  crest, tuft, 'pointed-hat': pointedHat, bun, cape, flower, sprout, 'single-leaf':sprout, 'ear-pair': ears, 'button-ears':buttonEars, 'bear-ears':bearEars, 'wide-hat': wideHat,
  'sliding-player':slidingPlayer, ball, instrument, rod, charm, lightning, book, 'toy-blaster': toyBlaster,
  'spade-pin':spadePin,'lightning-pin':lightningPin, 'flower-pin':flowerPin, 'bow-pin':bowPin, 'round-pin':roundPin,
  'swept-arcs':sweptArcs, 'wing-pair':wingPair, 'animal-staff':animalStaff,
  'lanyard-badge':lanyardBadge,
  'rounded-cat-ears':roundedCatEars,'straw-hat':strawHat,hammer,
  'pointed-ears':pointedEars, 'ribbed-brim-hat':ribbedBrimHat, 'fan-rim':fanRim,
};

export function createStudioItems(scene, bodyFinish, prepareMaterial) {
  const active = new Map();
  const grip = new THREE.Vector3();
  const pinRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const itemMount = new THREE.Group();
  scene.add(itemMount);
  let current, currentHair, currentEditedHair, hairSurface;
  function remove(entry) {
    entry.mount.removeFromParent();
    entry.mount.traverse(object => { object.geometry?.dispose(); });
    for (const material of Object.values(entry.materials)) material.dispose();
  }
  function seatPin(group, item, hair, editedHair, material) {
    let depth = SLOTS[item.anchor].offset[2];
    for (const geometry of [hair, ...(editedHair ?? []).map(mesh => mesh.geometry)]) {
      if (!geometry) continue;
      hairSurface ??= new THREE.Mesh(geometry, material);
      hairSurface.geometry = geometry;
      hairSurface.material = material;
      for (const [x, y] of PIN_CONTACT_POINTS) {
        pinRay.ray.origin.set(group.position.x + x * group.scale.x, group.position.y + y * group.scale.y, .8);
        const [hit] = pinRay.intersectObject(hairSurface, false);
        if (hit) depth = Math.max(depth, hit.point.z - .006);
      }
    }
    // Keep the pin's fixed spot on the head and seat it on the front of the hair.
    group.position.z = depth;
  }
  return {
    update(items, rig, hair, editedHair) {
      const hairChanged = hair !== currentHair || editedHair !== currentEditedHair;
      if (items !== current || hairChanged) {
        const previous = active;
        const visible = new Set();
        current = items;
        currentHair = hair;
        currentEditedHair = editedHair;
        for (const item of items ?? []) {
          if (!Object.hasOwn(SLOTS, item.anchor) || !Object.hasOwn(SHAPES, item.kind)) continue;
          const oppositeHand = {leftHand:'rightHand',rightHand:'leftHand'}[item.anchor];
          const pairedWithInstrument = item.kind === 'rod' && oppositeHand && items.some(other => other.kind === 'instrument' && other.anchor === oppositeHand);
          const key = JSON.stringify([item,Boolean(pairedWithInstrument)]);
          visible.add(key);
          const pin = PIN_KINDS.includes(item.kind) && item.anchor.startsWith('hair');
          const existing = previous.get(key);
          if (existing) {
            if (pin && hairChanged) seatPin(existing.group, item, hair, editedHair, existing.materials.main);
            continue;
          }
          const mount = new THREE.Group(), group = new THREE.Group();
          const { offset,tilt } = SLOTS[item.anchor];
          const torsoAlignedGrip = (item.kind === 'instrument' || item.kind === 'hammer') && Boolean(oppositeHand);
          if (torsoAlignedGrip) group.position.set(0,0,item.kind === 'hammer' ? .045 : .085);
          else group.position.set(...offset);
          if (tilt) group.rotation.set(...tilt);
          group.scale.set(item.size, item.size * item.length, item.size);
          const main = new THREE.Color(item.color);
          const defaultAccent = item.kind === 'wing-pair' ? WING_COLORS.feathers : PIN_KINDS.includes(item.kind) ? PIN_ACCENT : '#cf343f';
          const colors = { main, shadow: main.clone().multiplyScalar(0.60), accent: item.accentColor ?? defaultAccent, blush: '#ecaaa6', gold: '#e9b04d',
            green: '#598c61', ink: '#242124', cream: '#f8e9d8' };
          if (item.kind === 'hammer') colors.steel = '#73818e';
          if (item.kind === 'lanyard-badge') colors.white = '#f6f5f1';
          if (item.kind === 'sliding-player') Object.assign(colors, {
            skin:'#efd1b6', hair:'#514b4c', trousers:'#a9bac5', boots:'#985852',
          });
          const materials = Object.fromEntries(Object.entries(colors).map(([name, value]) => [
            name, studioMaterial({ color: value, roughness: 0.82, clearcoat: 0 }),
          ]));
          if (['button-ears','bear-ears','ear-pair','pointed-ears','rounded-cat-ears'].includes(item.kind)) {
            for (const material of Object.values(materials)) bodyFinish?.material(material);
          }
          for (const material of Object.values(materials)) prepareMaterial(material);
          mount.matrixAutoUpdate = false;
          mount.add(group);
          SHAPES[item.kind](group, materials, item, pairedWithInstrument);
          seatHeadwear(group,item);
          if (pin) seatPin(group, item, hair, editedHair, materials.main);
          active.set(key, { mount, group, materials, slot: SLOTS[item.anchor], torsoAlignedGrip });
          itemMount.add(mount);
        }
        for (const [key, entry] of previous) {
          if (!visible.has(key)) { remove(entry); active.delete(key); }
        }
      }
      for (const { mount, slot, torsoAlignedGrip } of active.values()) {
        const joint = slot.joint(rig).matrixWorld;
        if (torsoAlignedGrip) {
          grip.set(...slot.offset).applyMatrix4(joint);
          mount.matrix.copy(rig.torso.matrixWorld).setPosition(grip);
        } else mount.matrix.copy(joint);
        mount.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      for (const entry of active.values()) remove(entry);
      active.clear();
      itemMount.removeFromParent();
    },
    setVisible(value) { itemMount.visible = value; },
  };
}
