import { resolvedBrowShape } from './avatar-details.js';

export const FLAG_PAINT_COLORS = ['#267d52', '#fdf9ed', '#c8414a'];

export function oval(ctx, x, y, rx, ry, color, rotation = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  ctx.fill();
}

export function fillPath(ctx, color, draw) {
  ctx.fillStyle = color;
  ctx.beginPath();
  draw(ctx);
  ctx.closePath();
  ctx.fill();
}

export function line(ctx, color, width, draw) {
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.beginPath();
  draw(ctx);
  ctx.stroke();
}

function drawFizz(ctx, {ink, eyeSize, eyelid, mouth, mouthColor}, showEyes, showMouth) {
  if (showEyes) {
    for (const side of [-1,1]) {
      ctx.save();
      ctx.translate(.5 + side * .196,.405);
      ctx.scale(eyeSize,eyeSize);
      oval(ctx,0,0,.133,.129,ink);
      ctx.beginPath(); ctx.ellipse(0,0,.12,.115,0,0,Math.PI*2); ctx.clip();
      ctx.fillStyle = '#fff7ef';
      ctx.fillRect(-.13,-.13,.26,.26);
      oval(ctx,-side*.012,.031,.062,.079,'#221825');
      oval(ctx,-side*.012-.022,.006,.014,.016,'#fffaf1');
      const lid = -.054 + eyelid * .090;
      const outer = -side * .115, inner = side * .115;
      fillPath(ctx,'#f692b2',p => {
        p.moveTo(outer,-.138); p.lineTo(inner,-.138);
        p.lineTo(inner,lid-.032); p.quadraticCurveTo(0,lid-.020,outer,lid+.031);
      });
      line(ctx,ink,.013,p => {p.moveTo(inner,lid-.032);p.quadraticCurveTo(0,lid-.020,outer,lid+.031);});
      fillPath(ctx,'#f692b2',p => {
        p.moveTo(-.125,.051);p.quadraticCurveTo(0,.119,.125,.051);p.lineTo(.13,.13);p.lineTo(-.13,.13);
      });
      line(ctx,ink,.012,p => {p.moveTo(-.125,.051);p.quadraticCurveTo(0,.119,.125,.051);});
      ctx.restore();
    }
  }
  if (!showMouth) return;

  // Teeth follow a single narrow crescent rather than filling a separate oval.
  const depth = .158 + .09 * mouth, thickness = .038 + .033 * mouth;
  const point = (angle, extraDepth) => [.5 - .327 * Math.cos(angle),.542 + (depth + extraDepth) * Math.sin(angle)];
  const rim = p => {
    p.moveTo(...point(0,0));
    for (let i=1; i<=36; i++) p.lineTo(...point(i*Math.PI/36,0));
    for (let i=35; i>=0; i--) p.lineTo(...point(i*Math.PI/36,thickness));
    p.closePath();
  };
  const outline = mouthColor ?? ink;
  fillPath(ctx,'#fff4e6',rim);
  line(ctx,outline,.018,rim);
  line(ctx,outline,.0105,p => {
    p.moveTo(...point(0,0));
    for (let i=1; i<=26; i++) p.lineTo(...point(i*Math.PI/26,i%2 ? thickness : 0));
  });
}

function drawEyes(ctx, {preset, eyeShape, ink, eyelid, eyeSize, eyeRimColor, pupilColor, underEyeShadow}) {
  if (eyeShape === 'none' || (eyeShape === 'auto' && ['blank','fizz'].includes(preset))) return;
  const bearDots = eyeShape === 'auto' && preset === 'bear-muzzle';
  const eyes = preset === 'one-eye' ? [.5] : bearDots || eyeShape === 'close-set' ? [.442,.558] : [.34,.66];
  for (const [index, x] of eyes.entries()) {
    const auto = eyeShape === 'auto';
    const closed = eyeShape === 'arched' || (auto && (preset === 'closed' || preset === 'wink' && index === 0));
    if (underEyeShadow) {
      ctx.save();
      ctx.globalAlpha = .37 * underEyeShadow;
      fillPath(ctx,'#775c65',p => {
        p.moveTo(x-.087*eyeSize,.478);
        p.quadraticCurveTo(x,.509,x+.087*eyeSize,.478);
        p.quadraticCurveTo(x,.569,x-.087*eyeSize,.478);
      });
      ctx.restore();
    }
    if (eyeShape === 'oval-lidded') {
      ctx.save();
      ctx.translate(x,.419);
      const outward = index ? 1 : -1;
      ctx.scale(outward * eyeSize,eyeSize);
      ctx.rotate(outward * .065);
      const lid = -.061 + .065 * eyelid;
      oval(ctx,0,0,.075,.111,eyeRimColor ?? ink);
      oval(ctx,0,0,.054,.09,'#fffdf2');
      oval(ctx,-.006,.009,.035,.057,pupilColor ?? ink);
      line(ctx,eyeRimColor ?? ink,.020,p => {
        p.moveTo(-.087,lid+.015);
        p.quadraticCurveTo(0,lid-.010,.085,lid);
      });
      ctx.restore();
    } else if (eyeShape === 'level-lidded') {
      ctx.save(); ctx.translate(x,.430); ctx.scale(eyeSize,eyeSize);
      const top = -.039 + .037 * eyelid;
      oval(ctx,0,(top+.078)/2,.034,(.078-top)/2,ink);
      line(ctx,ink,.022,p => {
        p.moveTo(-.078,top); p.quadraticCurveTo(0,top-.006,.078,top);
      });
      ctx.restore();
    } else if (eyeShape === 'soft-lidded' || eyeShape === 'fine-liner' || eyeShape === 'sharp-pupils') {
      // Mirror the drawing around each eye so both outer corners lift together.
      ctx.save(); ctx.translate(x,.427); ctx.scale((index ? 1 : -1)*eyeSize,eyeSize);
      if (eyeShape === 'sharp-pupils') {
        fillPath(ctx,ink,p => {
          p.moveTo(-.078,.027); p.quadraticCurveTo(.004,.005,.095,-.063);
          p.quadraticCurveTo(.079,.053,.002,.063); p.quadraticCurveTo(-.044,.062,-.078,.027);
        });
      } else {
        const liner = eyeShape === 'fine-liner';
        oval(ctx,-.003,.016,.039,(liner ? .043 : .030)-.012*eyelid,ink);
        line(ctx,ink,liner ? .021 : .017,p => {
          p.moveTo(-.057,.009); p.quadraticCurveTo(.003,-.005,.060,.003);
          p.quadraticCurveTo(.074,.003,.086,liner ? -.017 : -.002);
        });
      }
      ctx.restore();
    } else if (eyeShape === 'slant-wink') {
      if (index === 0) oval(ctx,x,.437,.039*eyeSize,(.091-.018*eyelid)*eyeSize,ink);
      else line(ctx,ink,.039*eyeSize,p => {
        p.moveTo(x-.071*eyeSize,.445); p.quadraticCurveTo(x,.437,x+.072*eyeSize,.389);
      });
    } else if (bearDots || eyeShape === 'round-dots') {
      const radius = (bearDots ? .043 : .052) * eyeSize;
      oval(ctx,x,bearDots ? .441 : .425,radius,radius,ink);
    } else if (eyeShape === 'horizontal-dots') {
      oval(ctx,x,.428,.075*eyeSize,(.057-.010*eyelid)*eyeSize,ink,index ? .16 : -.16);
    } else if (eyeShape === 'inward-squint') {
      const inward = index ? -1 : 1;
      const reach = inward * .094 * eyeSize;
      line(ctx,ink,.029*eyeSize,p => {
        p.moveTo(x-reach,.405);
        p.quadraticCurveTo(x,.388,x+reach,.432);
        p.quadraticCurveTo(x,.465,x-reach*.77,.477);
      });
    } else if (eyeShape === 'lash-open' || eyeShape === 'double-lash-open') {
      ctx.save(); ctx.translate(x,.421); ctx.scale((index ? 1 : -1)*eyeSize,eyeSize);
      oval(ctx,-.006,.016,.038,.046-.013*eyelid,ink);
      line(ctx,ink,.016,p => {
        p.moveTo(-.044,-.002); p.quadraticCurveTo(.012,-.024,.063,-.021);
        p.quadraticCurveTo(.079,-.027,.090,-.051);
        if (eyeShape === 'double-lash-open') {
          p.moveTo(.034,-.021); p.quadraticCurveTo(.046,-.038,.048,-.060);
        }
      });
      ctx.restore();
    } else if (eyeShape === 'lash-arc' || eyeShape === 'double-lash-arc') {
      const side = index ? 1 : -1;
      line(ctx,ink,.041*eyeSize,p => {
        p.moveTo(x-.078*eyeSize,.456); p.quadraticCurveTo(x,.336,x+.078*eyeSize,.456);
        p.moveTo(x+side*.054,.408); p.lineTo(x+side*.089,.368);
        if (eyeShape === 'double-lash-arc') {
          p.moveTo(x+side*.015,.398); p.lineTo(x+side*.029,.344);
        }
      });
    } else if (closed) {
      line(ctx, ink, 0.026 * eyeSize, p => {
        p.moveTo(x - 0.061 * eyeSize, 0.46);
        p.quadraticCurveTo(x, 0.352 - 0.041 * eyelid, x + 0.061 * eyeSize, 0.46);
      });
    } else if (['bar','narrow','chevron'].includes(eyeShape)) {
      const wide = (eyeShape === 'bar' ? .091 : .065) * eyeSize;
      const h = .419 + eyelid * .024;
      line(ctx, ink, (eyeShape === 'narrow' ? .028 : .054) * eyeSize, p => {
        p.moveTo(x - wide, h);
        if (eyeShape === 'chevron') p.lineTo(x, h - .065);
        p.lineTo(x + wide, h);
      });
    } else if (eyeShape === 'bold' || eyeShape === 'glint') {
      const h = .446;
      const single = eyes.length === 1;
      oval(ctx,x,h,(single ? .099 : .078)*eyeSize,((single ? .078 : .11)-.024*eyelid)*eyeSize,ink,index ? .08 : -.08);
      if (eyeShape === 'glint') {
        oval(ctx,x-(single ? .039 : .012)*eyeSize,h-(single ? .006 : .039)*eyeSize,(single ? .020 : .042)*eyeSize,.023*eyeSize,'#fff5e7',-.21);
        oval(ctx,x+(single ? .039 : .017)*eyeSize,h+(single ? .003 : .046)*eyeSize,.016*eyeSize,(single ? .021 : .010)*eyeSize,'#fff5e7');
      }
    } else if (eyeShape === 'uneven') {
      const size = eyeSize * (index ? .77 : 1.06);
      oval(ctx,x,index ? .401 : .447,.049*size,.061*size,ink,index ? .10 : -.12);
    } else if (eyeShape === 'shaded' || eyeShape === 'shaded-solid') {
      ctx.save(); ctx.translate(x,.457); ctx.scale(eyeSize,eyeSize);
      if (eyeShape === 'shaded-solid' && index === 1) ctx.scale(-1,1);
      fillPath(ctx,ink,p => {
        p.moveTo(-.094,-.033);
        const liftedLid = eyeShape === 'shaded' && index === 1;
        p.quadraticCurveTo(-.017,liftedLid ? -.052 : -.027,.083,liftedLid ? -.078 : -.046);
        p.quadraticCurveTo(.065,.057,-.005,.060);
        p.quadraticCurveTo(-.069,.043,-.094,-.033);
      });
      if (index && eyeShape === 'shaded') oval(ctx,.014,-.010,.030,.021,'#fff7ec',-.36);
      ctx.restore();
    } else if (eyeShape === 'pupil-rings') {
      const rotation = index ? .25 : -.25;
      oval(ctx,x,.427,.102*eyeSize,.075*eyeSize,eyeRimColor ?? ink,rotation);
      oval(ctx,x,.427,.066*eyeSize,.045*eyeSize,'#fff7ec',rotation);
      oval(ctx,x+(index ? -.013 : .013)*eyeSize,.421,.024*eyeSize,.034*eyeSize,pupilColor ?? ink,rotation);
    } else if (eyeShape === 'vertical-rings') {
      const rotation = index ? .08 : -.08;
      const height = (.107-.026*eyelid)*eyeSize;
      oval(ctx,x,.427,.070*eyeSize,height,ink,rotation);
      oval(ctx,x,.427,.018*eyeSize,height*.51,'#fff7ec',rotation);
    } else if (eyeShape === 'open-rings') {
      const rotation = index ? .265 : -.265;
      oval(ctx,x,.427,.092*eyeSize,.068*eyeSize,ink,rotation);
      oval(ctx,x,.427,.043*eyeSize,.038*eyeSize,'#fff7ec',rotation);
    } else if (eyeShape === 'loop') {
      line(ctx,ink,.022,p => p.ellipse(x,.463,.048*eyeSize,.086*eyeSize,0,0,Math.PI*2));
      oval(ctx,x,.481,.016*eyeSize,.027*eyeSize,ink);
    } else if (auto && preset === 'one-eye') {
      ctx.save(); ctx.translate(x,.42);ctx.scale(eyeSize,eyeSize);
      fillPath(ctx,'#fff7ec',p => {
        p.moveTo(-.139,.155); p.lineTo(-.104,-.025);
        p.bezierCurveTo(-.087,-.153,.115,-.151,.117,-.005);
        p.bezierCurveTo(.118,.078,.04,.129,-.067,.105);
      });
      oval(ctx,.003,-.008,.045,.048,ink);
      ctx.restore();
    } else if (auto && preset === 'rings') {
      oval(ctx, x, 0.414, 0.10 * eyeSize, 0.109 * eyeSize, ink);
      oval(ctx, x, 0.414, 0.072 * eyeSize, 0.075 * eyeSize, '#fff7ec');
      oval(ctx, x + 0.004, 0.414, 0.042 * eyeSize, 0.054 * eyeSize, ink);
    } else {
      const rx = eyeShape === 'vertical' ? .032 : (auto && preset === 'round' ? .065 : .045);
      const ry = eyeShape === 'vertical' ? .10 : .076;
      oval(ctx, x, .425, rx * eyeSize, (ry - eyelid * .035) * eyeSize, ink);
    }
  }
}

function drawBrows(ctx, face) {
  const shape = resolvedBrowShape(face);
  if (shape === 'none') return;
  const {preset, eyeShape, ink = '#28212b', browColor = ink, browThickness = 1, browWidth = 1, eyeSize = 1} = face;
  const centers = preset === 'one-eye' ? [.5] : eyeShape === 'close-set' ? [.442,.558] : [.34,.66];
  for (const [index, x] of centers.entries()) {
    if (shape === 'single-arc') {
      line(ctx,browColor,.034*browThickness,p => {
        const halfWidth = .109 * eyeSize * browWidth;
        p.moveTo(x-halfWidth,.340);p.quadraticCurveTo(x,.273,x+halfWidth,.340);
      });
    }
    if (shape === 'arched-brows') {
      const side = index ? browWidth : -browWidth;
      const spread = .022 * (browThickness - 1);
      fillPath(ctx,browColor,p => {
        p.moveTo(x-side*.099,.325);
        p.bezierCurveTo(x-side*.049,.266-spread,x+side*.042,.257-spread,x+side*.114,.351);
        p.quadraticCurveTo(x+side*.125,.37,x+side*.096,.36);
        p.bezierCurveTo(x+side*.042,.309+spread,x-side*.015,.295+spread,x-side*.083,.333);
      });
    }
    if (shape === 'soft-brows') {
      const side = index ? browWidth : -browWidth;
      // Opposite offsets keep the center curve and both tapered ends in place.
      const spread = .0245 * (browThickness - 1);
      fillPath(ctx,browColor,p => {
        p.moveTo(x-side*.083,.359);
        p.quadraticCurveTo(x+side*.005,.295-spread,x+side*.102,.368);
        p.quadraticCurveTo(x+side*.109,.379,x+side*.091,.379);
        p.quadraticCurveTo(x+side*.006,.332+spread,x-side*.071,.372);
        p.quadraticCurveTo(x-side*.087,.375,x-side*.083,.359);
      });
    }
    if (shape === 'swept-brows') {
      const side = index ? browWidth : -browWidth;
      line(ctx,browColor,.017*browThickness,p => {
        p.moveTo(x-side*.087,.353);
        p.bezierCurveTo(x-side*.017,.319,x+side*.041,.324,x+side*.097,.371);
      });
    }
    if (shape === 'block-brows') {
      line(ctx,browColor,.051*browThickness,p => {p.moveTo(x-.085*browWidth,.331);p.lineTo(x+.081*browWidth,.336);});
    }
    if (shape === 'stern' || shape === 'browed') {
      const side = index === 0 ? browWidth : -browWidth;
      line(ctx, browColor, (shape === 'stern' ? .034 : .024) * browThickness, p => {
        p.moveTo(x - .080 * side, .310);
        p.quadraticCurveTo(x, shape === 'stern' ? .34 : .288, x + .063 * side, shape === 'stern' ? .375 : .30);
      });
    }
  }
}

function drawMouth(ctx, {preset, mouthShape, mouth, ink, mouthColor, mouthFill}) {
  let shape = mouthShape;
  if (shape === 'auto') {
    if (['fizz','blank','flag','one-eye'].includes(preset)) return;
    shape = ['muzzle','bear-muzzle'].includes(preset) ? preset : preset === 'round' && mouth > .54 ? 'open' : preset === 'stern' ? 'frown' : 'smile';
  }
  const color = mouthColor ?? ink;
  const depth = .057 + .115 * mouth;
  if (shape === 'none') return;
  if (shape === 'tongue-corner') {
    const dip = .715 + .046 * mouth;
    const tongue = p => {
      p.moveTo(.561,dip-.010);
      p.bezierCurveTo(.520,.609,.587,.541,.621,.589);
      p.quadraticCurveTo(.649,.624,.653,dip-.040);
      p.closePath();
    };
    fillPath(ctx,mouthFill ?? '#f1a0a8',tongue);
    line(ctx,color,.022,tongue);
    line(ctx,color,.015,p => {
      p.moveTo(.606,dip-.024); p.quadraticCurveTo(.599,.626,.586,.624);
    });
    line(ctx,color,.025,p => {
      p.moveTo(.345,.646);
      p.bezierCurveTo(.434,dip+.013,.563,dip+.026,.651,dip-.042);
    });
    return;
  }
  if (shape === 'bear-muzzle') {
    const tip = .660 + .027 * mouth;
    line(ctx,color,.019,p => {
      p.moveTo(.5,.578); p.lineTo(.5,.649);
      p.moveTo(.457,tip+.045); p.lineTo(.5,.649); p.lineTo(.543,tip+.045);
    });
    return;
  }
  if (shape === 'corner-grin') {
    fillPath(ctx,color,p => {
      p.moveTo(.382,.625);
      p.quadraticCurveTo(.390,.584,.421,.616);
      p.quadraticCurveTo(.497,.669,.582,.588);
      p.quadraticCurveTo(.633,.539,.621,.618);
      p.quadraticCurveTo(.601,.758+.038*mouth,.551,.765);
      p.quadraticCurveTo(.43,.753,.382,.625);
    });
    oval(ctx,.554,.712+.012*mouth,.025,.012,mouthFill ?? '#fff8ee',-.16);
    return;
  }
  if (shape === 'notched-smile') {
    const notch = .65 + .022 * mouth;
    const bottom = .748 + .017 * mouth;
    fillPath(ctx,color,p => {
      p.moveTo(.5,notch);
      p.bezierCurveTo(.537,.612,.589,.565,.602,.619);
      p.bezierCurveTo(.615,.670,.552,bottom,.5,bottom);
      p.bezierCurveTo(.448,bottom,.385,.670,.398,.619);
      p.bezierCurveTo(.411,.565,.463,.612,.5,notch);
    });
    return;
  }
  if (shape === 'filled-crescent' || shape === 'loop-smile') {
    const outlined = shape === 'loop-smile';
    const width = outlined ? .178 : .162;
    const bottom = .754 + .036 * mouth;
    const rim = p => {
      p.moveTo(.5,.659);
      p.bezierCurveTo(.584,.659,.5+width-.021,.557,.5+width,.618);
      p.bezierCurveTo(.5+width+.025,.695,.597,bottom,.5,bottom);
      p.bezierCurveTo(.403,bottom,.5-width-.025,.695,.5-width,.618);
      p.bezierCurveTo(.5-width+.021,.557,.416,.659,.5,.659);
      p.closePath();
    };
    fillPath(ctx,outlined ? mouthFill ?? '#fff8ee' : color,rim);
    if (outlined) line(ctx,color,.041+.008*mouth,rim);
    return;
  }
  if (shape === 'bold-frown') {
    line(ctx,color,.049,p => {
      p.moveTo(.368,.681); p.quadraticCurveTo(.449,.601,.5,.601);
      p.quadraticCurveTo(.551,.601,.632,.681);
    });
    return;
  }
  if (shape === 'cup-smile') {
    const dip = .760 + .046 * mouth;
    line(ctx,color,.052+.014*mouth,p => {
      p.moveTo(.398,.626);
      p.bezierCurveTo(.419,dip,.581,dip,.602,.626);
    });
    return;
  }
  if (shape === 'upturned-smile') {
    const dip = .66 + .06 * mouth;
    fillPath(ctx,color,p => {
      p.moveTo(.5,dip);
      p.quadraticCurveTo(.556,dip,.6,dip-.019);
      p.bezierCurveTo(.573,.596,.652,.562,.675,.624);
      p.bezierCurveTo(.697,.687,.611,dip+.059,.5,dip+.059);
      p.bezierCurveTo(.389,dip+.059,.303,.687,.325,.624);
      p.bezierCurveTo(.348,.562,.427,.596,.4,dip-.019);
      p.quadraticCurveTo(.444,dip,.5,dip);
    });
    return;
  }
  if (shape === 'notch') {
    fillPath(ctx,color,p => {
      p.moveTo(.415,.622); p.quadraticCurveTo(.463,.642,.5,.622);
      p.quadraticCurveTo(.537,.642,.585,.622); p.quadraticCurveTo(.557,.676,.523,.677);
      p.quadraticCurveTo(.518,.702+.018*mouth,.5,.708+.018*mouth);
      p.quadraticCurveTo(.482,.702+.018*mouth,.477,.677); p.quadraticCurveTo(.443,.676,.415,.622);
    });
    return;
  }
  if (shape === 'muzzle') {
    line(ctx, color, .017, p => {
      p.moveTo(.5,.561); p.lineTo(.5,.618);
      p.moveTo(.383,.612); p.quadraticCurveTo(.442,.682,.5,.618);
      p.quadraticCurveTo(.558,.682,.617,.612);
    });
    return;
  }
  if (shape === 'open' || shape === 'dot') {
    const scale = shape === 'dot' ? .56 : 1;
    oval(ctx,.5,.65,.06*scale,(.026+.070*mouth)*scale,color);
    if (shape === 'open') oval(ctx,.5,.661+.02*mouth,.032,.017,mouthFill ?? '#ee869e');
    return;
  }
  if (shape === 'broad-smile') {
    const width = .151 + .057 * mouth;
    line(ctx,color,.043+.022*mouth,p => {
      const dip = .695 + .047 * mouth;
      p.moveTo(.5-width,.619); p.bezierCurveTo(.433,dip,.567,dip,.5+width,.619);
    });
    return;
  }
  if (shape === 'filled-v') {
    fillPath(ctx,color,p => {
      p.moveTo(.415,.611); p.quadraticCurveTo(.5,.632,.585,.611);
      p.quadraticCurveTo(.555,.668,.5,.681+.063*mouth); p.quadraticCurveTo(.445,.668,.415,.611);
    });
    return;
  }
  if (shape === 'crescent') {
    const width = .073 + .062 * mouth;
    line(ctx,color,.040+.052*mouth,p => {
      p.moveTo(.5-width,.64); p.quadraticCurveTo(.5,.673+.179*mouth,.5+width,.64);
    });
    return;
  }
  if (['outlined','grin'].includes(shape)) {
    const width = .185;
    const y = .623;
    const outline = p => {
      p.moveTo(.5-width,y);
      p.quadraticCurveTo(.5,y+.035,.5+width,y);
      p.bezierCurveTo(.5+width*.67,y+depth+.080,.5-width*.67,y+depth+.080,.5-width,y);
      p.closePath();
    };
    if (shape !== 'outlined') fillPath(ctx,color,outline);
    else {
      fillPath(ctx,mouthFill ?? '#fff8ee',outline);
      line(ctx,color,.029,outline);
    }
    return;
  }
  if (shape === 'thick-slant') {
    line(ctx,color,.038+.030*mouth,p => {
      p.moveTo(.381,.756); p.quadraticCurveTo(.468,.706,.611,.611);
    });
    return;
  }
  if (shape === 'v') {
    const width = .085 + .089 * mouth;
    line(ctx,color,.024 + .065 * mouth,p => {
      p.moveTo(.5-width,.597); p.lineTo(.5,.635+depth*.86); p.lineTo(.5+width,.597);
    });
    return;
  }
  if (shape === 'straight') {
    line(ctx,color,.018+.068*mouth,p => {
      if (mouth > .7) ctx.lineCap = 'butt';
      p.moveTo(.395,.634); p.lineTo(.605,.634);
    });
    return;
  }
  line(ctx, color, shape === 'slant' ? .030 : .026, p => {
    const width = shape === 'slant' ? .14 : .112;
    p.moveTo(.5-width,shape === 'slant' ? .704 : .63);
    if (shape === 'tilted-smile') {
      p.quadraticCurveTo(.49,.69+.11*mouth,.624,.607);
    } else if (shape === 'w') {
      p.quadraticCurveTo(.44,.69+.14*mouth,.50,.636);
      p.quadraticCurveTo(.56,.69+.14*mouth,.612,.63);
    } else if (shape === 'slant') {
      p.quadraticCurveTo(.491,.668 + (mouth-.5)*.06,.5+width,.613);
    } else {
      p.quadraticCurveTo(.5,shape === 'frown' ? .62-.14*mouth : .65+.21*mouth,.5+width,.63);
    }
  });
}

function drawScar(ctx, scar) {
  if (!scar) return;
  ctx.save();
  const left = scar.side === 'left';
  ctx.translate(left ? .275 : .725, .592);
  ctx.scale((left ? 1 : -1)*scar.size, scar.size);
  line(ctx,scar.color,.026,p => {
    p.moveTo(-.086,.078); p.quadraticCurveTo(-.008,.035,.088,-.074);
  });
  if (scar.style === 'stitched') {
    for (const [x,y] of [[-.050,.051],[.001,.013],[.048,-.035]]) {
      line(ctx,scar.color,.021,p => {p.moveTo(x-.022,y-.028);p.lineTo(x+.023,y+.025);});
    }
  }
  ctx.restore();
}

// A single painter owns each eye and mouth. Freehand strokes remain available for original artwork.
export function drawFace(ctx, face, {includePaint = true, scar = null} = {}) {
  const {width,height} = ctx.canvas;
  ctx.clearRect(0,0,width,height);
  if (!face && !scar) return;
  ctx.save();
  ctx.scale(width,height);
  const {preset = 'blank', ink = '#28212b', eyelid = .38, mouth = .52, eyeSize = 1, strokes = [],
    eyeShape = 'auto',eyeRimColor,pupilColor,mouthShape = 'auto',mouthColor,mouthFill,mouthWidth=1,mouthHeight=1,noseShape,cheeks,cheekColor,cheekSize = 1,muzzleColor} = face ?? {};
  if (preset === 'flag' && includePaint) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(.5,.5,.487,.488,0,0,Math.PI*2); ctx.clip();
    for (const [index,color] of FLAG_PAINT_COLORS.entries()) {
      ctx.fillStyle = color; ctx.fillRect(index/3,0,1/3,1);
    }
    ctx.restore();
  }
  if (preset === 'fizz' && eyeShape === 'auto') drawFizz(ctx,{ink,eyelid,mouth,eyeSize,mouthColor},true,false);
  if (preset === 'muzzle') {
    oval(ctx,.50,.599,.214,.155,muzzleColor ?? '#fff2d4');
    oval(ctx,.50,.544,.058,.035,ink);
  }
  if (preset === 'bear-muzzle') {
    oval(ctx,.50,.634,.125,.139,muzzleColor ?? '#fff2d4');
    fillPath(ctx,ink,p => {
      p.moveTo(.454,.560);
      p.bezierCurveTo(.453,.536,.547,.536,.546,.560);
      p.quadraticCurveTo(.539,.596,.5,.610);
      p.quadraticCurveTo(.461,.596,.454,.560);
    });
  }
  if (eyeShape === 'p-mark') {
    // Original 128px mark. Leave the counter open so the face color shows through.
    ctx.save(); ctx.translate(.5,.5); ctx.scale(eyeSize/128,eyeSize/128); ctx.translate(-64,-64);
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.moveTo(33,60);
    ctx.bezierCurveTo(33,42.9,46.9,29,64,29);
    ctx.bezierCurveTo(81.4,29,95.5,43,95.5,60.3);
    ctx.bezierCurveTo(95.5,77.6,81.5,91.5,64,91.5);
    ctx.quadraticCurveTo(57,91.5,52,89.2); ctx.lineTo(52,96.3);
    ctx.quadraticCurveTo(52,98.5,49.9,98.5); ctx.lineTo(35.1,98.5);
    ctx.quadraticCurveTo(33,98.5,33,96.3); ctx.closePath();
    ctx.moveTo(76.4,60.4); ctx.arc(64,60.4,12.4,0,Math.PI*2); ctx.fill('evenodd');
    ctx.restore();
  } else drawEyes(ctx,{preset,eyeShape,ink,eyelid,eyeSize,eyeRimColor,pupilColor,underEyeShadow:face?.underEyeShadow});
  drawBrows(ctx,face);
  ctx.save();
  if (preset === 'one-eye' && eyeShape !== 'auto') ctx.translate(0,.089);
  if (noseShape === 'wedge') fillPath(ctx,ink,p => {
    p.moveTo(.504,.476); p.quadraticCurveTo(.536,.497,.515,.535);
    p.quadraticCurveTo(.56,.532,.550,.559);
    p.quadraticCurveTo(.493,.591,.461,.552); p.quadraticCurveTo(.456,.525,.504,.476);
  });
  if (noseShape === 'dot') oval(ctx,.5,.553,.029,.026,ink);
  if (noseShape === 'tiny-dot') oval(ctx,.5,.539,.018,.016,ink);
  if (['angle','curve','long'].includes(noseShape)) {
    line(ctx,ink,preset === 'one-eye' ? .041 : .024,p => {
      p.moveTo(.501,noseShape === 'long' ? .356 : .483);
      if (noseShape === 'angle' || noseShape === 'long') {p.lineTo(.464,.572);p.lineTo(.535,.568);}
      else p.quadraticCurveTo(.444,.591,.531,.57);
    });
  }
  if (mouthWidth !== 1 || mouthHeight !== 1) {
    ctx.translate(.5,.65); ctx.scale(mouthWidth,mouthHeight); ctx.translate(-.5,-.65);
  }
  if (preset === 'fizz' && mouthShape === 'auto') drawFizz(ctx,{ink,eyelid,mouth,eyeSize,mouthColor},false,true);
  else drawMouth(ctx,{preset,mouthShape,mouth,ink,mouthColor,mouthFill});
  ctx.restore();
  if (cheeks === 'blush-hatching') {
    const tint = cheekColor ?? '#de8da1';
    for (const side of [-1,1]) {
      ctx.save();
      ctx.translate(.5+side*.247,.509); ctx.scale(side*cheekSize,cheekSize);
      ctx.save(); ctx.scale(.084,.050);
      const blush = ctx.createRadialGradient(0,0,0,0,0,1);
      blush.addColorStop(0,tint+'b3'); blush.addColorStop(.55,tint+'73'); blush.addColorStop(1,tint+'00');
      oval(ctx,0,0,1,1,blush);
      ctx.restore();
      line(ctx,tint,.013,p => {
        p.moveTo(-.023,.012); p.quadraticCurveTo(-.018,.003,-.012,-.007);
        p.moveTo(.008,.013); p.quadraticCurveTo(.018,.002,.022,-.009);
      });
      ctx.restore();
    }
  } else if (cheeks === 'hatching') {
    for (const x of [.232,.768]) {
      ctx.save(); ctx.translate(x,.537); ctx.scale(cheekSize,cheekSize);
      line(ctx,cheekColor ?? '#ec8b9f',.024,p => {
        p.moveTo(-.014,-.018); p.quadraticCurveTo(-.025,.002,-.029,.019);
        p.moveTo(.023,-.012); p.quadraticCurveTo(.016,.006,.011,.023);
      });
      ctx.restore();
    }
  } else if (cheeks === 'dots') {
    const spread = Math.max(0,cheekSize - 1) * .052;
    for (const x of [.24-spread,.76+spread]) oval(ctx,x,.56,.049*cheekSize,.044*cheekSize,cheekColor ?? '#ec8b9f');
  } else if (cheeks !== 'none' && (preset === 'closed' || preset === 'wink')) {
    for (const x of [.25,.75]) oval(ctx,x,.55,.055,.025,cheekColor ?? '#ec8b9f');
  }
  for (const stroke of strokes) {
    const { color = ink, width: weight, points, erase } = stroke;
    if (!points?.length) continue;
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    const [first, ...rest] = points;
    if (!rest.length) oval(ctx, first[0], first[1], weight / 2, weight / 2, color);
    else line(ctx, color, weight, p => {
      p.moveTo(...first); for (const point of rest) p.lineTo(...point);
    });
  }
  ctx.globalCompositeOperation = 'source-over';
  drawScar(ctx,scar);
  ctx.restore();
}
