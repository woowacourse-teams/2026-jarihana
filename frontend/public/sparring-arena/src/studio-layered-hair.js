import * as THREE from 'three';

// Profile dimensions are in head coordinates. Vary the hairline and the hem
// independently so the side locks grow out of the crown instead of intersecting it.
const sweptBobFringe = {fringe:1.18, temple:1.60, part:-.12, lift:.05, sweep:.28, tips:.022, grain:.005, rolledHem:true};
const profiles = {
  levelFringe:    {fringe:1.27, temple:1.56},
  texturedBowl:   {fringe:1.20, temple:1.62, tips:.085, grain:.009},
  lightSidePart:  {fringe:1.29, part:.34, lift:.31, sweep:.24, grain:.006},
  roundedSidePart:{fringe:1.52, temple:1.64, part:-.12, lift:.65, sweep:.40, archReach:.72, nape:.11, volume:.018},
  deepSweepPart:  {fringe:1.61, temple:1.64, lift:.87, centerCurtains:true, nape:.055, volume:.026},
  layeredLeaf:    {fringe:1.44, part:.07, lift:.44, sweep:.20, tips:.045, grain:.009, nape:.25, side:.07, flare:.025},
  archedLeaf:     {fringe:1.50, part:.07, lift:.46, sweep:.15, archReach:.59, grain:.007, nape:.25, side:.07, flare:.025},
  tousledCrop:    {fringe:1.22, temple:1.65, tips:.13, curl:.018, grain:.008, volume:.018},
  fullCurls:      {fringe:1.14, temple:1.70, tips:.12, curl:.028, grain:.011, volume:.027},
  roundedPageboy:  {fringe:1.18, temple:1.6, tips:.012, grain:.003, flare:.024, turn:.034, volume:.018, bluntHem:true},
  softPageboy:    {...sweptBobFringe, flare:.042, turn:.085, volume:.026},
  aLineBob:       {...sweptBobFringe, volume:.012, hemSpread:.064},
  jawBob:         {fringe:1.28, temple:1.62, tips:.034, side:.26, nape:.305, flare:.027, turn:.014},
  panelFringe:    {fringe:1.26, temple:1.61, tips:.08, grain:.007},
  eyeVeil:        {fringe:1.45, temple:1.68, tips:.115, grain:.010},
  liftedSidePart: {fringe:1.51, part:.30, lift:.59, sweep:.36, tips:.045, grain:.011, volume:.008},
  featheredSide:  {fringe:1.47, part:.21, lift:.46, sweep:.36, tips:.065, grain:.008, nape:.13, side:.11, flare:.058},
  highSideSweep:  {fringe:1.26, part:-.45, lift:.52, sweep:-.48, tips:.07, grain:.012, nape:.17, side:.10, flare:.032, crest:.040},
  bluntLob:       {fringe:1.28, temple:1.67, tips:.065, grain:.004, side:.42, nape:.44, flare:.012, turn:.024},
  airyLong:       {fringe:1.41, part:.08, lift:.46, sweep:.16, tips:.06, grain:.008, side:.60, nape:.65, hemWave:.024},
  longPart:       {fringe:1.32, part:-.04, lift:.53, sweep:.27, grain:.008, side:.65, nape:.70, hemWave:.035},
  wispyLob:       {fringe:1.00, temple:1.61, tips:.40, grain:.005, side:.33, nape:.43, hemWave:.018},
  sideDrape:      {fringe:1.34, part:.25, lift:.48, sweep:.28, grain:.007, side:.52, nape:.48, drape:.24, hemWave:.022},
  tuckedLong:     {fringe:1.25, temple:1.62, tips:.085, grain:.006, side:.58, nape:.62, tucked:true, hemWave:.024},
};

export const sculptedHairIds = Object.keys(profiles);
export const hairShapeName = id => 'avatar' + id[0].toUpperCase() + id.slice(1);

const {smoothstep, lerp, clamp} = THREE.MathUtils;
const bell = (x,width) => Math.exp(-((x/width)**2));

export function sculptLayeredHair(id, hemCurl = 0, {bobLength = 0, lowerVolume = 0, jawWrap = 0} = {}) {
  const style = profiles[id];
  const columns = 120, rows = 32;
  // The upper hemisphere follows the outer surface and the lower hemisphere
  // returns along the inside. Their shared equator closes the visible hem.
  const geometry = new THREE.SphereGeometry(1,columns,rows*2);
  geometry.userData.fringeGrid = {columns,edgeRow:rows};
  const {position,uv} = geometry.attributes;
  for (let i=0;i<position.count;i++) {
    const u = uv.getX(i), v = 1-uv.getY(i);
    const a = (u-.25)*Math.PI*2;
    const s = Math.sin(a), f = Math.cos(a);
    const t = v < .5 ? v*2 : (1-v)*2;
    const inner = v>.5 ? 1 : 0;
    const front = smoothstep(f,.16,.69);
    const back = smoothstep(-f,0,.8);
    const part = style.part ?? 0;
    const comb = 21*a + 2.4*Math.sin(3*a+.26) + 2.7*(1-t);
    const peak = (.5+.5*Math.cos(comb))**2;
    // Each curtain turns outward from a rounded part and levels off over the eyebrow.
    const partDistance = Math.abs(s-part);
    const partFalloff = style.centerCurtains
      ? 1 - Math.sin(Math.abs(s)**.66 * Math.PI / 2)
      : style.archReach
      ? 1-smoothstep(partDistance,0,style.archReach)
      : bell(s-part,.29);
    const split = (style.lift ?? 0)*partFalloff;
    const hairline = style.fringe - split + (style.sweep ?? 0)*(part-s)*.40 + (style.tips ?? 0)*peak;
    // A swept leaf lifts again at the outer brow before it turns behind the ear.
    const turnAtTemple = style.archReach
      ? .26*smoothstep(Math.abs(s),.46,.91)*smoothstep(f,-.16,.30) : 0;
    const rim = lerp((style.temple ?? 1.68)+.30*back,hairline,front)-turnAtTemple;
    const theta = t*rim;
    const fall = smoothstep(t,.55,1);
    const outerTemple = style.drape ? .60-.18*s : .59;
    // A blunt bob keeps the fringe broad, then drops almost vertically past
    // the temples. Widen the lower sides slightly for a bell-shaped outline.
    const sideWeight = style.rolledHem ? 1-smoothstep(f,.46,.845)
      : style.bluntHem ? 1-smoothstep(f,.60,.75) : style.tucked ? 1-smoothstep(f,-.08,.31) : 1-smoothstep(f,outerTemple,.88);
    const nape = (style.nape ?? 0)*back;
    let length = lerp((style.side ?? 0)*sideWeight,nape,back);
    if (style.drape) length -= style.drape * s * sideWeight;
    length += (style.hemWave ?? 0)*Math.sin(7*a+.25)*sideWeight;
    if (style.bluntHem || style.rolledHem) {
      // The rolled edge rises gently into the cheeks; the blunt cut sits level at the jaw.
      const hemDepth = style.rolledHem ? .276-.044*Math.abs(s)**3-.012*s : .288-.042*Math.abs(s)**5;
      length = sideWeight*(.029+.343*Math.cos(rim)+hemDepth);
    }
    const sinTheta = Math.sin(theta);
    const low = smoothstep(t,.68,1);
    const radius = sinTheta*(1+(style.volume ?? 0));
    // Vary the strand direction with the part, leaving the crown joined.
    const swept = a + (style.sweep ?? 0)*(1-t)*.60;
    const flow = style.archReach ? front*.86*Math.tanh((s-part)*3)*smoothstep(t,.10,.94) : 0;
    const strand = swept-flow;
    const combing = Math.cos(21*strand + 2.4*Math.sin(3*strand) + 2.7*(1-t));
    const curl = style.curl ?? 0;
    const waves = Math.cos(11*a+3.2*Math.sin(6*theta-2*a)+3*t)
      + .34*Math.cos(15*t+2.3*Math.sin(5*a+4*t));
    const texture = sinTheta**1.4 * ((style.grain ?? 0)*combing + curl*waves);
    const flare = ((style.flare ?? 0)*Math.sin(t*Math.PI*.72)-(style.turn ?? 0)*low)*sideWeight;
    const inset = inner*.020*Math.min(1, (1-t)*11);
    // Follow the head's rounded-square temples even when the fringe reaches the eyes.
    const xs = Math.sign(s)*Math.abs(s)**.90;
    const zs = Math.sign(f)*Math.abs(f)**.90;
    let x = xs*(.367*radius + texture + flare - inset);
    let z = zs*(.332*radius + texture*.85 - inset);
    const overEar = smoothstep(Math.abs(s),.70,.98) * low;
    if (style.tucked) {
      z -= .074*overEar;
      x *= 1-.07*overEar;
    }
    if (style.centerCurtains) z -= .023*overEar;
    // At shoulder height the front and rear layers separate around the sleeve.
    const hemSplit = .18*bell(f+.08,.29)*smoothstep(length,.34,.60);
    const lower = Math.min(length-hemSplit,.72);
    const strandFlow = Math.sin(4*a + 2.1*t) * lower * .032;
    if (!style.centerCurtains) x += strandFlow * fall;
    if (style.archReach) x += Math.sign(s)*turnAtTemple*.068*fall;
    if (style.bluntHem || style.rolledHem) {
      if (style.hemSpread) {
        // Let the side and back panels open from the temples, then round just the tips.
        const spread = style.hemSpread*(smoothstep(t,.54,.96)-.10*smoothstep(t,.91,1))*sideWeight;
        x += xs*spread;
        z += zs*spread*.45;
      } else {
        x += xs*sideWeight*(.024*Math.sin(fall*Math.PI)-.014*low);
      }
      z -= Math.max(0,f)*.043*low*sideWeight;
    }
    if (style.drape) x -= style.drape*.12*fall*sideWeight;
    let y = .029 + .343*Math.cos(theta) - fall*lower
      + (curl*waves*sinTheta - inset)*clamp(Math.cos(theta),0,1)
      + (style.volume ?? 0)*Math.cos(theta)
      + (style.crest ?? 0)*bell(s+.45,.31)*Math.sin(Math.PI*t)*front;
    if (style.centerCurtains) {
      // Two smooth crown lobes meet in a shallow center dip on the same mesh.
      const crown = .038*bell(Math.abs(x)-.138,.104) - .007*bell(x,.044);
      y += crown*smoothstep(y,.18,.37)*smoothstep(z,-.06,.08);
    }
    if ((bobLength || lowerVolume) && sideWeight > 0 && y < .045) {
      // Round the hair beside the jaw, rolling back toward the narrower tips.
      const belowTemple = smoothstep(-y,-.045,.16)*sideWeight;
      const fullness = lowerVolume*belowTemple*(1-.45*smoothstep(-y,.155,.27));
      x += xs*.077*fullness;
      z += zs*.073*fullness;
      // More length at the nape leaves a dark curtain behind and below the chin.
      y -= bobLength*belowTemple*fall*(.135+.085*back);
    }
    const shoulder = smoothstep(-y,.26,.47)*sideWeight*Math.abs(s)**3;
    x += Math.sign(s)*.060*shoulder;
    z += .095*Math.tanh(f*5)*shoulder;
    if (hemCurl > 0 && t > .86 && sideWeight > 0 && y < -.12) {
      // Bend just the last stretch of each side and nape panel into a circular arc.
      // Both faces of the folded shell use the same arc and meet at the same rim.
      const progress = (t-.86)/.14;
      const angle = 1.85*hemCurl;
      const radius = .098/Math.max(angle,1e-8);
      const turn = angle*progress;
      const lowPanel = sideWeight*(1-smoothstep(y,-.20,-.12));
      const jawBlend = jawWrap * smoothstep(f,-.52,.25) * (1-smoothstep(f,.54,.89));
      const inward = radius*(1-Math.cos(turn))*lowPanel*(1-.68*jawBlend);
      x -= xs*inward;
      z -= zs*inward;
      const cheekCorner = .024*smoothstep(f,.05,.65)*hemCurl*progress**2;
      y += (radius*(turn-Math.sin(turn)) + cheekCorner)*lowPanel;
    }
    if (jawWrap > 0) {
      // Turn the lower side panels toward the neck so the nape reads as one continuous cut.
      const sidePanel = smoothstep(f,-.94,.04)*(1-smoothstep(f,.26,.83));
      const underJaw = smoothstep(-y,.09,.35)*smoothstep(t,.49,.97);
      const wrap = jawWrap*sidePanel*underJaw;
      x *= 1-.40*wrap;
      z += .147*wrap;
      // Start the inward turn above the hem so the side flows into it without a corner.
      const frontSide = jawWrap * smoothstep(f,-.51,.22) * (1-smoothstep(f,.58,.91));
      const roll = frontSide * smoothstep(-y,-.065,.28) * smoothstep(t,.42,1);
      x *= 1-.28*roll;
      z -= .15*roll;
      const frontHem = jawWrap * smoothstep(f,-.35,.25) * (1-smoothstep(f,.58,.92))
        * smoothstep(-y,.08,.25) * smoothstep(t,.58,1);
      y += .033*frontHem + .04*wrap*smoothstep(f,.08,.55)*smoothstep(t,.80,1);
    }
    if (style.tucked) {
      // The nape swings forward again below the visible ear.
      const belowEar = 1-smoothstep(y,-.40,-.16);
      z += .15*belowEar*sideWeight*Math.abs(s);
      x *= 1-.115*belowEar*sideWeight;
    }
    // Lowering the hem early makes temples pass through the cheek unless their
    // radius follows the face at its final height, especially on long cuts.
    const scalp = Math.max(0,1-Math.abs(y/.325)**(2/.92))**.45;
    const radiusAtHeight = (Math.abs(x/.353)**(2/.90)+Math.abs(z/.308)**(2/.90))**.45;
    const clearance = Math.max(1,scalp*(inner ? 1.018 : 1.050)/Math.max(.0001,radiusAtHeight));
    position.setXYZ(i,x*clearance,y,z*clearance);
  }
  geometry.computeVertexNormals();
  const normals=geometry.attributes.normal;
  const n=new THREE.Vector3();
  for (let row=0;row<=rows*2;row++) {
    const first=row*(columns+1),last=first+columns;
    n.set(normals.getX(first)+normals.getX(last),normals.getY(first)+normals.getY(last),
      normals.getZ(first)+normals.getZ(last)).normalize();
    normals.setXYZ(first,n.x,n.y,n.z);
    normals.setXYZ(last,n.x,n.y,n.z);
  }
  return geometry;
}
