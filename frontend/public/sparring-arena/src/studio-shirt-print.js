// Both sides use normalized shirt coordinates. The cloth texture stays visible between the inked shapes.
const chalkakInk = '#18332e';

// Traced from the team's profile emblem. The wave replaces the fourth corner.
function chalkak(ctx) {
  ctx.save();
  ctx.scale(1/650,1/650);
  ctx.translate(-512,-517);
  ctx.strokeStyle = chalkakInk;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 54;
  const corners = new Path2D(
    'M391 219H307C254 219 216 257 216 310V405' +
    'M633 219H719C770 219 807 258 807 310V405' +
    'M216 637V731C216 780 252 815 303 815H391'
  );
  ctx.stroke(corners);
  ctx.lineWidth = 52;
  ctx.beginPath(); ctx.ellipse(510.5,513.5,126.5,128,0,0,Math.PI*2); ctx.stroke();
  ctx.lineWidth = 45;
  ctx.stroke(new Path2D('M604 805C620 768 666 728 703 729C720 729 726 737 726 752V766C726 789 769 794 812 762'));
  ctx.restore();
}

// The two ink shapes use the favicon paths. The shirt supplies the background.
function rilog(ctx) {
  ctx.save();
  ctx.scale(1/418,1/418); ctx.translate(-434.6,-375);
  ctx.fillStyle = '#060E47';
  ctx.fill(new Path2D('M226 556.818V193.182H382.96C409.949 193.182 433.564 198.094 453.805 207.919C474.047 217.744 489.79 231.889 501.036 250.355C512.281 268.821 517.903 290.957 517.903 316.761C517.903 342.803 512.103 364.761 500.503 382.635C489.021 400.509 472.863 414.003 452.03 423.118C431.315 432.233 407.108 436.79 379.409 436.79H285.659V360.085H359.523C371.123 360.085 381.007 358.665 389.175 355.824C397.461 352.865 403.794 348.189 408.173 341.797C412.671 335.405 414.92 327.06 414.92 316.761C414.92 306.345 412.671 297.881 408.173 291.371C403.794 284.742 397.461 279.889 389.175 276.811C381.007 273.615 371.123 272.017 359.523 272.017H324.722V556.818H226ZM439.068 389.915L529.977 556.818H422.733L333.955 389.915H439.068Z'));
  ctx.fillStyle = '#61759E';
  ctx.fill(new Path2D('M600.591 556.818C588.872 556.818 578.811 552.675 570.406 544.389C562.12 535.985 557.977 525.923 557.977 514.205C557.977 502.604 562.12 492.661 570.406 484.375C578.811 476.089 588.872 471.946 600.591 471.946C611.955 471.946 621.898 476.089 630.42 484.375C638.943 492.661 643.204 502.604 643.204 514.205C643.204 522.017 641.192 529.179 637.168 535.689C633.261 542.081 628.112 547.23 621.72 551.136C615.328 554.924 608.285 556.818 600.591 556.818Z'));
  ctx.restore();
}

function lettering(ctx, content, x, y, height, maxWidth) {
  ctx.save();
  // Font sizes are in canvas pixels for consistent glyph metrics at every zoom.
  ctx.scale(1/256,1/256);
  ctx.font = '800 ' + Math.round(height*256) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(content,x*256,y*256,maxWidth*256);
  ctx.restore();
}

export function drawShirtPrint(ctx, print, side) {
  if (!print || (side === 'back' && print.kind !== 'jersey')) return;
  const x = side === 'back' ? .5 : ({left:.225,center:.50,right:.775}[print.position] ?? .50);
  ctx.save();
  ctx.translate(x,.51);
  ctx.scale(print.size ?? 1,print.size ?? 1);
  ctx.fillStyle = print.color ?? '#25232a';
  if (print.kind === 'jersey') {
    if (side === 'back') {
      lettering(ctx,print.playerName,0,-.275,.14,.65);
      lettering(ctx,print.number,0,.095,.55,.46);
    } else lettering(ctx,print.number,0,.035,.54,.48);
  } else if (print.kind === 'text') {
    lettering(ctx,print.text,0,.018,print.text.length === 1 ? .50 : .28,.78);
  } else if (print.kind === 'chalkak' || print.kind === 'rilog') {
    ctx.scale(.49,.53);
    if (print.kind === 'chalkak') chalkak(ctx);
    else rilog(ctx);
  }
  ctx.restore();
}
