import { drawOutfit } from './studio-outfit-pattern.js';
import * as THREE from 'three';
import { drawShirtPrint } from './studio-shirt-print.js';
import { createFabricGrain } from './studio-fabric.js';
import { createBodyFinish } from './studio-body-finish.js';
import { effectiveSleeveLength, SHIRT_STRIPES } from './avatar-details.js';
import { AVATAR_PALETTE } from './avatar-appearance.js';

import { drawFace, FLAG_PAINT_COLORS, fillPath, line, oval } from './studio-face.js';
export { drawFace, FLAG_PAINT_COLORS } from './studio-face.js';

export const coversHeadWithFlag = face => face?.coverage === 'head' && face.preset === 'flag';

// Local trouser coordinates keep the ink attached to the fabric when a knee bends.
const stripeDirections = {diagonal:[-.55,1],reverse:[.55,1],horizontal:[0,1],vertical:[1,0]};

// The collar and buttons sit on the chest even when the same fabric also wraps the sleeves.
function drawShirtDetails(ctx, cloth) {
  const {width,height} = ctx.canvas;
  ctx.clearRect(0,0,width,height);
  if (!cloth?.neckline && cloth?.frontOpening !== 'buttons' && !cloth?.print) return;
  ctx.save();
  // Two panels share a texture. The chest and back each have their own orientation.
  ctx.scale(width/2,height);
  if (cloth.print) {
    drawShirtPrint(ctx,cloth.print,'front');
    if (cloth.print.kind === 'jersey') {
      ctx.save(); ctx.translate(1,0);
      drawShirtPrint(ctx,cloth.print,'back');
      ctx.restore();
    }
  }
  const color = cloth.collarColor ?? '#f5eee4';
  const trim = cloth.collarTrim ?? '#544740';
  if (cloth.frontOpening === 'buttons') {
    const count = cloth.buttonCount ?? 3;
    const size = count > 4 ? .022 : .033;
    for (let i=0;i<count;i++) oval(ctx,.565,.34+i*.40/(count-1),size,size*1.15,cloth.buttonColor ?? cloth.openingColor ?? '#322e2a');
  }
  if (cloth.neckline === 'crew' || cloth.neckline === 'v') {
    const half = .24*(cloth.necklineWidth ?? 1), depth = cloth.necklineDepth ?? 1;
    const edge = p => {
      p.moveTo(.5-half,.08);
      if (cloth.neckline === 'crew') p.bezierCurveTo(.5-.80*half,.08+.27*depth,.5+.80*half,.08+.27*depth,.5+half,.08);
      else { p.lineTo(.5,.08+.28*depth); p.lineTo(.5+half,.08); }
    };
    if (cloth.neckInsetColor) fillPath(ctx,cloth.neckInsetColor,p => {
      edge(p); p.lineTo(.5+half,0); p.lineTo(.5-half,0);
    });
    line(ctx,color,.048,edge);
  }
  if (cloth.neckline === 'sweetheart') {
    const depth = .22*(cloth.necklineDepth ?? 1), half = .46*(cloth.necklineWidth ?? 1);
    const edge = p => {
      p.moveTo(0,.13); p.lineTo(.50-half,.13);
      p.bezierCurveTo(.50-.73*half,.02,.50-.25*half,.02,.50,depth);
      p.bezierCurveTo(.50+.25*half,.02,.50+.73*half,.02,.50+half,.13);
      p.lineTo(1,.13);
    };
    if (cloth.neckInsetColor) fillPath(ctx,cloth.neckInsetColor,p => { edge(p); p.lineTo(1,0); p.lineTo(0,0); });
    line(ctx,color,.028,edge);
  }
  if (cloth.neckline === 'spread') {
    const half = .28*(cloth.necklineWidth ?? 1), depth = .30*(cloth.necklineDepth ?? 1);
    // Both lapels descend from the neck seam to distinct tips, leaving the V open.
    fillPath(ctx,cloth.neckInsetColor ?? color,p => {
      p.moveTo(.5-half*.55,0); p.lineTo(.5+half*.55,0); p.lineTo(.5,.11+depth*.55);
    });
    for (const side of [-1,1]) {
      const lapel = p => {
        p.moveTo(.5+side*half*.40,0);
        p.lineTo(.5+side*half,.055);
        p.quadraticCurveTo(.5+side*half*.96,.15,.5+side*half*.76,.10+depth);
        p.lineTo(.5+side*half*.13,.13+depth*.24); p.closePath();
      };
      fillPath(ctx,color,lapel);
      line(ctx,trim,.014,lapel);
    }
    line(ctx,trim,.011,p => { p.moveTo(.5,.11+depth*.55); p.lineTo(.5,.13+depth); });
  }
  if (cloth.neckline === 'crossed') {
    const side = p => {
      p.moveTo(.275,.035); p.lineTo(.50,.27); p.lineTo(.275,.47); p.closePath();
      p.moveTo(.725,.035); p.lineTo(.50,.27); p.lineTo(.725,.47); p.closePath();
    };
    fillPath(ctx,color,side);
    line(ctx,trim,.048,side);
  }
  if (cloth.neckline === 'pointed' || cloth.neckline === 'tie') {
    const isTie = cloth.neckline === 'tie';
    if (!isTie && cloth.neckInsetColor) {
      const half = .23*(cloth.necklineWidth ?? 1);
      const depth = .06+.22*(cloth.necklineDepth ?? 1);
      fillPath(ctx,cloth.neckInsetColor,p => {
        p.moveTo(.5-half,0); p.lineTo(.5+half,0); p.lineTo(.5+.75*half,depth*.80);
        p.quadraticCurveTo(.5,depth,.5-.75*half,depth*.80);
      });
    }
    for (const side of [-1,1]) {
      const wing = p => {
        p.moveTo(.5+side*(isTie ? .31 : .25),isTie ? .045 : .085);
        p.lineTo(.5+side*.025,isTie ? .19 : .225);
        p.lineTo(.5+side*(isTie ? .12 : .17),isTie ? .475 : .36);
        p.closePath();
      };
      fillPath(ctx,isTie ? '#f5f1e9' : color,wing);
      line(ctx,trim,isTie ? .019 : .027,wing);
    }
    if (isTie) fillPath(ctx,color,p => {
      p.moveTo(.465,.22); p.lineTo(.535,.22); p.lineTo(.518,.31);
      p.lineTo(.545,.69); p.lineTo(.5,.76); p.lineTo(.455,.69); p.lineTo(.482,.31);
    });
  }
  ctx.restore();
}

// WebGL requires literal sampler indices. Take the UV derivatives before the
// branch so each face keeps its original mip levels, including at a distance.
function sampleExhibitFaces(faces) {
  const samples = faces.map((_, i) =>
    `case ${i}: illustration = textureGrad(studioArt[${i}], artUv, dx, dy); break;`);
  return `vec2 dx = dFdx(artUv), dy = dFdy(artUv);
    vec4 illustration = vec4(0.);
    switch (faceIndex) { ${samples.join(' ')} }`;
}

export function createStudioSurfaces({ textureScale = 1, fabricTexture, clothing } = {}) {
  const makeSurface = (width, height = width) => {
    const canvas = document.createElement('canvas');
    canvas.width = width * textureScale;
    canvas.height = height * textureScale;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { ctx, texture, key: '' };
  };
  const face = makeSurface(512);
  // Only fixed exhibits supply a cache. Editable avatars keep their own redrawable canvases.
  const sharedSurface = (width, key) => {
    const id = `${textureScale}:${width}:${key}`;
    if (!clothing.has(id)) clothing.set(id, makeSurface(width, 256));
    return clothing.get(id);
  };
  let outfit = clothing ? null : makeSurface(256);
  let shirtDetails = clothing ? null : makeSurface(512,256);
  const sleeveArt = {leftSleeve:{value:0},rightSleeve:{value:0}};
  const sleeveTint = { value:new THREE.Color() }, tintEnabled = { value:0 }, upperBands = {value:0};
  const fabric = createFabricGrain(fabricTexture);
  const bodyFinish = createBodyFinish();
  const opening = {width:{value:1}, mode:{value:0}, trim:{value:new THREE.Color()}, lining:{value:new THREE.Color('#fff6df')}};
  const belt = { sash:{value:0}, active:{value:0}, color:{value:new THREE.Color()}, buckle:{value:new THREE.Color('#c39753')} };
  const headPaint = { value: 0 };
  const flatMark = { value: 0 };
  const flagPaint = { value: FLAG_PAINT_COLORS.map(color => new THREE.Color(color)) };
  const cut = {
    sleeve: { active: { value: 0 }, position: {value:-.105}, width: 0.028 },
    leg: { active: { value: 0 }, position: {value:-.235}, width: 0.030 },
    skinColor: { value: new THREE.Color() },
  };
  const cuff = {width:{value:.065},active:{value:0},color:{value:new THREE.Color()}};
  const trouserCuff = {active:{value:0},color:{value:new THREE.Color()}};
  const pockets = {active:{value:0},color:{value:new THREE.Color()}};
  const stripes = {
    loops:{value:0},
    leftLeg:{value:0}, rightLeg:{value:0}, color:{value:new THREE.Color()},
    direction:{value:new THREE.Vector2()}, count:{value:4}, width:{value:.3},
  };
  return {
    bodyFinish, faceTexture: face.texture,
    // Fixed figures share a draw only when all non-instance paint is identical.
    exhibitClothKey(surface, cloth) {
      if (surface === 'outfit') {
        if (opening.mode.value || belt.active.value || cloth?.topGrain) return;
        return 'top:' + outfit.texture.id + ':' + shirtDetails.texture.id;
      }
      const sleeve = sleeveArt[surface];
      if (sleeve ? cuff.active.value || sleeve.value || cloth?.topGrain
        : trouserCuff.active.value || stripes[surface].value || pockets.active.value || cloth?.bottomGrain) return;
      const length = sleeve ? cut.sleeve : cut.leg;
      if (!length.active.value) return 'plain';
      return 'cut:' + length.position.value + ':' + cut.skinColor.value.toArray().join(',');
    },
    update(appearance) {
      bodyFinish.update(appearance.bodyFinish);
      const faceKey = JSON.stringify([appearance.face,appearance.scar]);
      if (face.key !== faceKey) {
        const wholeHeadFlag = coversHeadWithFlag(appearance.face);
        headPaint.value = wholeHeadFlag ? 1 : 0;
        flatMark.value = appearance.face?.eyeShape === 'p-mark' ? 1 : 0;
        drawFace(face.ctx, appearance.face, { includePaint: !wholeHeadFlag, scar:appearance.scar });
        face.texture.needsUpdate = true;
        face.key = faceKey;
      }
      const cloth = appearance.outfit;
      fabric.update(cloth);
      tintEnabled.value = cloth?.sleeveInk ? 1 : 0;
      upperBands.value = cloth?.sleeveLayout === 'upper-bands' ? 1 : 0;
      sleeveTint.value.set(cloth?.sleeveInk ?? cloth?.patternColor ?? '#ffffff');
      opening.mode.value = ['zip','buttons'].includes(cloth?.frontOpening) ? 1 : cloth?.frontOpening === 'open' ? 2 : 0;
      opening.width.value = cloth?.openingWidth ?? 1;
      opening.lining.value.set(cloth?.liningColor ?? '#fff6df');
      cuff.width.value = cloth?.cuffWidth ?? .065;
      cuff.active.value = cloth?.cuffColor ? 1 : 0;
      if (cloth?.cuffColor) cuff.color.value.set(cloth.cuffColor);
      trouserCuff.active.value = cloth?.trouserCuffColor ? 1 : 0;
      if (cloth?.trouserCuffColor) trouserCuff.color.value.set(cloth.trouserCuffColor);
      pockets.active.value = cloth?.pocketColor ? 1 : 0;
      if (cloth?.pocketColor) pockets.color.value.set(cloth.pocketColor);
      opening.trim.value.set(cloth?.openingColor ?? '#322e2a');
      const patternedSleeves = cloth?.sleevePattern && SHIRT_STRIPES.includes(cloth.pattern);
      sleeveArt.leftSleeve.value = patternedSleeves && cloth.sleeveSide !== 'right' ? 1 : 0;
      sleeveArt.rightSleeve.value = patternedSleeves && cloth.sleeveSide !== 'left' ? 1 : 0;
      belt.sash.value = cloth?.beltStyle === 'sash' ? 1 : 0;
      belt.active.value = cloth?.beltColor ? 1 : 0;
      if (cloth?.beltColor) belt.color.value.set(cloth.beltColor);
      const outfitKey = !cloth || cloth.pattern === 'none' ? 'plain' : JSON.stringify([cloth?.pattern,cloth?.patternColor,cloth?.accentColor,cloth?.motifScale,cloth?.bandSlope,cloth?.shirtText,cloth?.letter,cloth?.stripeCount,cloth?.stripeWidth]);
      if (clothing) outfit = sharedSurface(256, outfitKey);
      if (outfit.key !== outfitKey) {
        drawOutfit(outfit.ctx, appearance.outfit);
        outfit.texture.needsUpdate = true;
        outfit.key = outfitKey;
      }
      const detailKey = JSON.stringify([cloth?.print,cloth?.neckline,cloth?.necklineWidth,cloth?.necklineDepth,cloth?.neckInsetColor,cloth?.buttonColor,cloth?.buttonCount,cloth?.collarColor,cloth?.collarTrim,cloth?.frontOpening,cloth?.openingColor]);
      if (clothing) shirtDetails = sharedSurface(512, detailKey);
      if (shirtDetails.key !== detailKey) {
        drawShirtDetails(shirtDetails.ctx,cloth);
        shirtDetails.texture.needsUpdate = true;
        shirtDetails.key = detailKey;
      }
      const shape = appearance.outfit?.shape;
      const sleeve = effectiveSleeveLength(cloth);
      cut.sleeve.active.value = sleeve === 'long' ? 0 : 1;
      cut.sleeve.position.value = {short:-.105,elbow:-.245,sleeveless:.066,long:-.448}[sleeve];
      cut.leg.position.value = shape === 'shorts' && cloth.shortsLength === 'knee' ? -.365 : -.235;
      cut.leg.active.value = ['shorts', 'dress', 'skirt'].includes(shape) ? 1 : 0;
      cut.skinColor.value.set(appearance.colors?.skin ?? AVATAR_PALETTE.skin[appearance.base?.skin] ?? '#e9b383');
      const pattern = appearance.outfit?.legPattern;
      stripes.leftLeg.value = pattern && pattern.side !== 'right' ? 1 : 0;
      stripes.rightLeg.value = pattern && pattern.side !== 'left' ? 1 : 0;
      if (pattern) {
        stripes.color.value.set(pattern.color);
        stripes.loops.value = pattern.type === 'loops' ? 1 : 0;
        stripes.direction.value.set(...(stripeDirections[pattern.type] ?? [0,1]));
        stripes.count.value = pattern.count;
        stripes.width.value = pattern.width;
      }
    },
    material(material, surface, {dress=false} = {}) {
      const compile = material.onBeforeCompile;
      const cache = material.customProgramCacheKey.bind(material);
      const cacheKey = cache();
      const isLeg = surface === 'leftLeg' || surface === 'rightLeg';
      const limb = isLeg ? cut.leg : sleeveArt[surface] ? cut.sleeve : null;
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 studioPosition;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nstudioPosition = position;');
        if (limb) {
          const blend = `studioCut * (1.0 - smoothstep(studioCutAt - ${limb.width}, studioCutAt, studioPosition.y))`;
          shader.uniforms.studioCut = limb.active;
          shader.uniforms.studioCutAt = limb.position;
          shader.uniforms.studioSkinColor = cut.skinColor;
          if (!isLeg) Object.assign(shader.uniforms,{studioCuff:cuff.active,studioCuffWidth:cuff.width,studioCuffColor:cuff.color,studioSleeveArt:sleeveArt[surface],studioUpperBands:upperBands,studioSleeveTint:sleeveTint,studioTintEnabled:tintEnabled,studioArt:{value:outfit.texture}});
          if (isLeg) Object.assign(shader.uniforms, {
            studioTrouserCuff:trouserCuff.active, studioTrouserCuffColor:trouserCuff.color,
            studioLegInk:stripes[surface], studioLegColor:stripes.color, studioLegDirection:stripes.direction,
            studioLegCount:stripes.count, studioLegWidth:stripes.width, studioLoops:stripes.loops,
            studioPocket:pockets.active, studioPocketColor:pockets.color,
          });
          // The coordinates are preserved for painting while the underlying forearm or calf has a slimmer profile.
          shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float studioCut, studioCutAt;')
            .replace('#include <project_vertex>', `transformed.xz *= 1.0 - 0.23 * ${blend};\n#include <project_vertex>`);
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
            '#include <common>\nvarying vec3 studioPosition;\nuniform float studioCut, studioCutAt;\nuniform vec3 studioSkinColor;'
            + (isLeg ? '\nuniform vec3 studioTrouserCuffColor; uniform float studioTrouserCuff, studioLegInk, studioLegCount, studioLegWidth, studioLoops, studioPocket;\nuniform vec3 studioLegColor, studioPocketColor;\nuniform vec2 studioLegDirection;' : '\nuniform float studioSleeveArt, studioUpperBands, studioTintEnabled, studioCuff, studioCuffWidth; uniform vec3 studioSleeveTint, studioCuffColor;\nuniform sampler2D studioArt;'))
            .replace('#include <color_fragment>', `#include <color_fragment>
              ${isLeg ? `vec2 cloth = studioPosition.xy / vec2(0.32, 0.67);
                float phase = dot(cloth, studioLegDirection) * studioLegCount;
                float edge = max(fwidth(phase) * .5, .001);
                float dist = abs(fract(phase + .5) - .5);
                float stripe = 1.0 - smoothstep(studioLegWidth * .5 - edge, studioLegWidth * .5 + edge, dist);
                if (studioLoops > .5) {
                  vec2 cell = vec2(cloth.x*1.18,cloth.y*studioLegCount);
                  cell.x += .30 * sin(floor(cell.y)*2.7);
                  cell.y += .19*sin(studioPosition.x*15. + cell.y*.8);
                  vec2 q = fract(cell) - .5;
                  float ring = abs(length(q/vec2(.44,.39))-1.);
                  stripe = 1. - smoothstep(studioLegWidth*.52,studioLegWidth*.52+.15,ring);
                }
                diffuseColor.rgb = mix(diffuseColor.rgb, studioLegColor, stripe * studioLegInk);
                float hemLine = 1.-smoothstep(.009,.018,abs(studioPosition.y + .44));
                diffuseColor.rgb = mix(diffuseColor.rgb,studioTrouserCuffColor,studioTrouserCuff*hemLine);
                vec2 pocketUV = vec2(studioPosition.x * ${surface === 'leftLeg' ? '-1.' : '1.'}, studioPosition.y);
                float pocketLine = abs(length((pocketUV-vec2(.133,.066))/vec2(.18,.238))-1.);
                float pocketFace = smoothstep(.005,.045,studioPosition.z) * step(-.19,pocketUV.y);
                diffuseColor.rgb = mix(diffuseColor.rgb,studioPocketColor,studioPocket*pocketFace*(1.-smoothstep(.055,.09,pocketLine)));` : `
                float u = atan(studioPosition.x, studioPosition.z) / 6.2831853 + .5;
                vec4 sleeveInk = texture2D(studioArt, vec2(u, clamp(1.0 + studioPosition.y / .5, .01, .99)));
                if (studioUpperBands > .5) {
                  float bandY = -studioPosition.y;
                  float dist = min(abs(bandY - .075),min(abs(bandY - .132),abs(bandY - .189)));
                  sleeveInk = vec4(studioSleeveTint,1.0 - smoothstep(.007,.007 + max(.002,fwidth(bandY)),dist));
                }
                diffuseColor.rgb = mix(diffuseColor.rgb, mix(sleeveInk.rgb,studioSleeveTint,studioTintEnabled), sleeveInk.a * studioSleeveArt);
                float bandWidth = studioCuffWidth*.50;
                float binding = 1. - smoothstep(bandWidth,bandWidth+.008,studioPosition.y-studioCutAt);
                float wristBand = (1.-smoothstep(-.448+bandWidth,-.442+bandWidth,studioPosition.y)) * (1.-studioCut);
                diffuseColor.rgb = mix(diffuseColor.rgb,studioCuffColor,studioCuff*max(wristBand,studioCut*binding));`}
              diffuseColor.rgb = mix(diffuseColor.rgb, studioSkinColor, ${blend});`);
        } else {
          const map = surface === 'face' ? face : outfit;
          const headCoating = surface === 'face' ? `
              float edge = max(fwidth(studioPosition.x) * 0.5, 0.003);
              float centerBand = smoothstep(-0.333 - edge, -0.333 + edge, studioPosition.x);
              float rightBand = smoothstep(0.333 - edge, 0.333 + edge, studioPosition.x);
              vec3 paint = mix(studioFlagPaint[0], studioFlagPaint[1], centerBand);
              paint = mix(paint, studioFlagPaint[2], rightBand);
              diffuseColor.rgb = mix(diffuseColor.rgb, paint, studioHeadPaint);` : '';
          if (surface === 'face') {
            shader.uniforms.studioFlatMark = flatMark;
            shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>',
              '#include <tonemapping_fragment>\n if (studioFlatMark > .5) gl_FragColor.rgb = diffuseColor.rgb;');
            shader.uniforms.studioHeadPaint = headPaint;
            shader.uniforms.studioFlagPaint = flagPaint;
          }
          if (surface === 'outfit') Object.assign(shader.uniforms, {
            studioSash:belt.sash,studioBelt:belt.active,studioBeltColor:belt.color,studioBuckleColor:belt.buckle,
            studioShirtDetails:{value:shirtDetails.texture},studioOpening:opening.mode,studioOpeningWidth:opening.width,studioOpeningTrim:opening.trim,studioOpeningLining:opening.lining,
          });
          const faces = material.userData.exhibitFaces;
          if (faces) {
            shader.vertexShader = 'flat varying int faceIndex;\n' + shader.vertexShader.replace('#include <begin_vertex>',
              '#include <begin_vertex>\nfaceIndex = gl_InstanceID;');
          }
          shader.uniforms.studioArt = { value: faces ?? map.texture };
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
            '#include <common>\nvarying vec3 studioPosition;\n'
            + (faces ? 'flat varying int faceIndex; uniform sampler2D studioArt[EXHIBIT_FACES];' : 'uniform sampler2D studioArt;')
            + (surface === 'face' ? '\nuniform float studioHeadPaint, studioFlatMark;\nuniform vec3 studioFlagPaint[3];' : '\nuniform float studioBelt, studioSash;\nuniform vec3 studioBeltColor, studioBuckleColor;\nuniform sampler2D studioShirtDetails;\nuniform float studioOpening,studioOpeningWidth;\nuniform vec3 studioOpeningTrim, studioOpeningLining;'))
            .replace('#include <color_fragment>', `#include <color_fragment>
              ${headCoating}
              vec2 artUv = studioPosition.xy * 0.5 + 0.5;
              ${faces ? sampleExhibitFaces(faces) : 'vec4 illustration = texture2D(studioArt, artUv);'}
              float front = smoothstep(${surface === 'face' ? '0.025, 0.12' : '-0.06, 0.06'}, studioPosition.z);
              diffuseColor.rgb = mix(diffuseColor.rgb, illustration.rgb, illustration.a * front);
              ${surface === 'outfit' ? `float chestX = abs(studioPosition.x);
                float openingWidth = studioOpening > 1.5 ? studioOpeningWidth * mix(.19,.42,clamp(artUv.y,0.,1.)) : 0.;
                float edge = 1.0 - smoothstep(.028,.055,abs(chestX - openingWidth));
                if (studioOpening > 1.5) {
                  float inner = 1.0 - smoothstep(openingWidth-.02,openingWidth+.02,chestX);
                  diffuseColor.rgb = mix(diffuseColor.rgb,studioOpeningLining,inner * front);
                }
                diffuseColor.rgb = mix(diffuseColor.rgb,studioOpeningTrim,edge * front * step(.5,studioOpening));
                vec2 panelUv = vec2(clamp(artUv.x,.002,.998)*.5, artUv.y);
                vec4 chest = texture2D(studioShirtDetails,panelUv);
                vec4 back = texture2D(studioShirtDetails,vec2(1.-panelUv.x,panelUv.y));
                diffuseColor.rgb = mix(diffuseColor.rgb,chest.rgb,chest.a * front);
                diffuseColor.rgb = mix(diffuseColor.rgb,back.rgb,back.a * (1.-front));
                float strap = 1.0 - smoothstep(.100,.118,abs(studioPosition.y + .72));
                float buckleX = abs(studioPosition.x) - .135;
                float buckleY = abs(studioPosition.y + .72) - .09;
                float frame = 1.0 - smoothstep(.012,.026,abs(max(buckleX,buckleY)));
                float sashY = studioPosition.y + .70;
                float knot = 1.-smoothstep(.15,.18,length(vec2(studioPosition.x,1.15*sashY)));
                float tailX = abs(abs(studioPosition.x)-(.06-sashY*.8));
                float tails = (1.-smoothstep(.041,.07,tailX))*step(-.31,sashY)*step(sashY,-.035);
                strap = max(strap,studioSash * max(knot,tails) * front);
                vec3 leather = mix(studioBeltColor,studioBuckleColor,frame * front * (1.-studioSash));
                diffuseColor.rgb = mix(diffuseColor.rgb,leather,strap * studioBelt);` : ''}`);
        }
        fabric.apply(shader,dress?'dress':surface);
      };
      material.customProgramCacheKey = () => `${cacheKey}-studio-${surface}`;
    },
    dispose() {
      fabric.dispose();
      face.texture.dispose();
      if (!clothing) {
        outfit.texture.dispose();
        shirtDetails.texture.dispose();
      }
    },
  };
}
