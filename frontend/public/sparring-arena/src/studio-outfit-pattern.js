import { SHIRT_STRIPES } from './avatar-details.js';
import { fillPath, line, oval } from './studio-face.js';

export function drawOutfit(ctx, outfit) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (!outfit || outfit.pattern === 'none') return;
  const { pattern, patternColor: color = '#fff3df' } = outfit;
  ctx.save();
  ctx.scale(width, height);
  if (outfit.motifScale && pattern !== 'band') {
    ctx.translate(.5,.55); ctx.scale(outfit.motifScale,outfit.motifScale); ctx.translate(-.5,-.55);
  }
  const stripe = (draw, weight = 0.047) => line(ctx, color, weight, draw);
  if (pattern === 'plaid') {
    const count = outfit.stripeCount ?? 6, weight = (outfit.stripeWidth ?? .22)/count;
    for (let i = 0; i < count; i++) {
      const pos = (i+.5)/count;
      line(ctx,color,weight,p => { p.moveTo(pos,0); p.lineTo(pos,1); });
      line(ctx,outfit.accentColor ?? color,weight,p => { p.moveTo(0,pos); p.lineTo(1,pos); });
    }
  } else if (SHIRT_STRIPES.includes(pattern)) {
    const slant = pattern === 'diagonal' ? .85 : pattern === 'rising-diagonal' ? -.85 : 0;
    const spacing = outfit.stripeCount ? 1 / outfit.stripeCount : .135;
    for (let i = -Math.ceil(1/spacing); i < Math.ceil(2/spacing); i++) {
      const offset = i * spacing;
      line(ctx, i % 2 ? outfit.accentColor ?? color : color, spacing * (outfit.stripeWidth ?? .047/.135), p => {
        if (pattern === 'horizontal') { p.moveTo(0, offset); p.lineTo(1, offset); }
        else { p.moveTo(offset, 0); p.lineTo(offset + slant, 1); }
      });
    }
  } else if (pattern === 'dots' || pattern === 'snow') {
    for (let row = 0; row < 7; row++) for (let col = 0; col < 8; col++) {
      const x = 0.05 + col * 0.14 + row % 2 * 0.06, y = 0.065 + row * 0.15;
      if (pattern === 'dots') oval(ctx, x, y, 0.022, 0.024, color);
      else for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) stripe(p => {
        p.moveTo(x - Math.cos(angle) * 0.044, y - Math.sin(angle) * 0.044);
        p.lineTo(x + Math.cos(angle) * 0.044, y + Math.sin(angle) * 0.044);
      }, 0.013);
    }
  } else if (pattern === 'double-breasted') {
    for (const x of [.39,.61]) {
      stripe(p => { p.moveTo(x,.02); p.lineTo(x,.97); },.069);
    }
    for (const x of [.25,.75]) for (const y of [.33,.55,.77]) oval(ctx,x,y,.044,.044,color);
  } else if (pattern === 'loops') {
    const loops = [
      [.18,.25,.19,.23,-.34],[.43,.31,.17,.20,.31],[.68,.26,.14,.19,-.27],[.86,.31,.17,.20,.36],
      [.12,.58,.16,.15,.33],[.40,.59,.14,.17,-.32],[.70,.60,.22,.15,.16],[.93,.68,.16,.14,-.26],
      [.19,.84,.21,.14,-.27],[.53,.84,.19,.16,.35],[.83,.86,.16,.16,.15]
    ];
    for (const [x,y,rx,ry,angle] of loops) {
      ctx.globalAlpha = 1.07 - .70*y;
      stripe(p => p.ellipse(x,y,rx,ry,angle,.12,2*Math.PI-.25),.039);
    }
  } else if (pattern === 'center-marks') {
    for (const [x,y,tilt] of [[.51,.30,-.2],[.47,.53,.15],[.52,.76,-.3]]) {
      oval(ctx,x,y,.060,.080,color,tilt);
      oval(ctx,x+.037,y-.024,.049,.042,color,tilt);
    }
  } else if (pattern === 'crew-neck') {
    stripe(p => {
      p.moveTo(.30,.045); p.bezierCurveTo(.31,.33,.69,.33,.70,.045);
    }, .055);
  } else if (pattern === 'zip-collar') {
    line(ctx,outfit.accentColor ?? '#292726',.038,p => { p.moveTo(.5,.22); p.lineTo(.5,1); });
    fillPath(ctx,color,p => { p.moveTo(.20,.04); p.lineTo(.80,.04); p.lineTo(.66,.24); p.lineTo(.50,.32); p.lineTo(.34,.24); });
    fillPath(ctx,'#faf6ed',p => { p.moveTo(.36,.25); p.lineTo(.50,.17); p.lineTo(.64,.25); p.lineTo(.50,.40); });
  } else if (pattern === 'lettering') {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.scale(1/256,1/256);
    ctx.font = 'italic bold 75px sans-serif';
    ctx.fillText(outfit.shirtText || 'ABC',128,119,182);
  } else if (pattern === 'letter-badge') {
    oval(ctx,.50,.51,.26,.29,color);
    ctx.fillStyle = outfit.accentColor ?? '#f4c257';
    ctx.save();
    ctx.scale(1 / 256,1 / 256);
    ctx.font = 'bold 102px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(outfit.letter ?? 'S',128,136,92);
    ctx.restore();
  } else if (pattern === 'oval') {
    oval(ctx, 0.5, 0.56, 0.19, 0.37, color);
  } else if (pattern === 'band') {
    ctx.translate(.5,.52);
    ctx.transform(1,outfit.bandSlope ?? 0,0,outfit.motifScale ?? 1,0,0);
    ctx.translate(-.5,-.52);
    fillPath(ctx, color, p => {
      p.moveTo(0, 0.35); p.quadraticCurveTo(0.5, 0.50, 1, 0.40);
      p.lineTo(1, 0.65); p.quadraticCurveTo(0.5, 0.75, 0, 0.60);
    });
  } else if (pattern === 'lanyard') {
    stripe(p => { p.moveTo(0.26, 0.06); p.lineTo(0.5, 0.59); p.lineTo(0.74, 0.06); }, .076);
    ctx.fillStyle = color;
    ctx.fillRect(0.36, 0.55, 0.28, 0.27);
  } else if (pattern === 'focus-ring' || pattern === 'focus-spots') {
    if (pattern === 'focus-ring') {
      stripe(p => { p.arc(0.50, 0.52, 0.115, 0, Math.PI * 2); }, 0.045);
    } else {
      oval(ctx,.49,.57,.082,.095,color,-.38);
      oval(ctx,.54,.52,.066,.072,color,.6);
    }
    for (const dx of [-1,1]) for (const dy of [-1,1]) {
      const x = 0.5 + dx * 0.22, y = 0.52 + dy * 0.20;
      stripe(p => { p.moveTo(x - dx * 0.065, y); p.lineTo(x, y); p.lineTo(x, y - dy * 0.07); }, 0.032);
    }
  } else if (pattern === 'patches') {
    for (const [x,y,size,tilt] of [[0.36,0.35,.083,-.3],[.68,.48,.11,.34],[.31,.70,.10,-.2],[.57,.81,.069,.2]]) {
      const ink = y >= .65 ? outfit.accentColor ?? color : color;
      oval(ctx,x,y,size,size * .88,ink,tilt);
      oval(ctx,x + .037,y - .026,size * .71,size * .98,ink,tilt + .3);
    }
  } else if (pattern === 'bib') {
    fillPath(ctx, color, p => {
      p.moveTo(0.19, 1); p.lineTo(0.24, 0.40); p.lineTo(0.28, 0.13); p.lineTo(0.34, 0.13);
      p.lineTo(0.34, 0.40); p.lineTo(0.66, 0.40); p.lineTo(0.66, 0.13); p.lineTo(0.72, 0.13);
      p.lineTo(0.76, 0.40); p.lineTo(0.81, 1);
    });
    for (const x of [0.32, 0.68]) oval(ctx, x, 0.48, 0.023, 0.029, '#e6b04f');
  } else if (pattern === 'cardigan') {
    stripe(p => { p.moveTo(0.32, 0.08); p.lineTo(0.5, 0.39); p.lineTo(0.5, 1); }, 0.036);
    stripe(p => { p.moveTo(0.68, 0.08); p.lineTo(0.50, 0.39); }, 0.036);
    for (const y of [0.51, 0.65, 0.79]) oval(ctx, 0.557, y, 0.025, 0.027, color);
  } else if (pattern === 'collar') {
    fillPath(ctx, color, p => {
      p.moveTo(0.24, 0.085); p.lineTo(0.48, 0.20); p.lineTo(0.38, 0.40); p.lineTo(0.26, 0.28);
    });
    fillPath(ctx, color, p => {
      p.moveTo(0.76, 0.085); p.lineTo(0.52, 0.20); p.lineTo(0.62, 0.40); p.lineTo(0.74, 0.28);
    });
  } else if (pattern === 'jersey7') {
    fillPath(ctx, color, p => {
      p.moveTo(0.36, 0.28); p.lineTo(0.65, 0.28); p.lineTo(0.65, 0.37);
      p.lineTo(0.50, 0.74); p.lineTo(0.40, 0.74); p.lineTo(0.55, 0.38); p.lineTo(0.36, 0.38);
    });
  } else if (pattern === 'emblem') {
    fillPath(ctx, color, p => {
      p.moveTo(0.50, 0.28); p.lineTo(0.67, 0.36); p.lineTo(0.64, 0.58);
      p.quadraticCurveTo(0.61, 0.68, 0.50, 0.76);
      p.quadraticCurveTo(0.39, 0.68, 0.36, 0.58); p.lineTo(0.33, 0.36);
    });
  }
  ctx.restore();
}
