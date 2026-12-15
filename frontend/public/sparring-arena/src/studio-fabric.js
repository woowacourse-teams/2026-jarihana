import * as THREE from 'three';

// A repeatable tile of short, overlapping strokes lets shirts and trousers share a pencil texture.
export function createFabricTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  let seed = 39217;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  ctx.fillStyle = '#797979';
  ctx.fillRect(0, 0, 128, 128);
  ctx.lineCap = 'round';
  for (let i = 0; i < 1800; i++) {
    const x = random() * 128, y = random() * 128;
    const length = 1.2 + random() * 7.8;
    const rise = length * (.3 + random() * 1.8) * (random() < .35 ? -1 : 1);
    const value = Math.round(30 + random() * 208);
    ctx.strokeStyle = 'rgb(' + [value,value,value].join(',') + ')';
    ctx.lineWidth = .7 + random() * 2.1;
    // Wrap each stroke at the texture edges to keep the tile seamless.
    for (const dx of x + length > 127 ? [0,-128] : [0]) {
      for (const dy of y - rise < 1 ? [0,128] : y - rise > 127 ? [0,-128] : [0]) {
        ctx.beginPath(); ctx.moveTo(x + dx,y + dy); ctx.lineTo(x + dx + length,y + dy - rise); ctx.stroke();
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createFabricGrain(sharedTexture) {
  const texture = sharedTexture ?? createFabricTexture();
  const top = {value:0}, bottom = {value:0};
  return {
    update(outfit) { top.value = outfit?.topGrain ?? 0; bottom.value = outfit?.bottomGrain ?? 0; },
    apply(shader, surface) {
      if (surface === 'face') return;
      shader.uniforms.studioGrain = surface === 'leftLeg' || surface === 'rightLeg' ? bottom : top;
      shader.uniforms.studioFiber = {value:texture};
      const dress = surface === 'dress';
      if (dress) shader.uniforms.studioSkirtGrain = bottom;
      const scale = surface === 'outfit' || dress ? '0.68' : '2.25';
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
        '#include <common>\nuniform sampler2D studioFiber; uniform float studioGrain;' + (dress ? ' uniform float studioSkirtGrain;' : ''))
        .replace('#include <color_fragment>', `#include <color_fragment>
          float pencilStrength = ${dress ? 'mix(studioSkirtGrain, studioGrain, smoothstep(-.66,-.38,studioPosition.y))' : 'studioGrain'};
          if (pencilStrength > 0.0) {
            vec2 grainUv = vec2(studioPosition.x + studioPosition.z * .42, studioPosition.y) * ${scale};
            float pencil = texture2D(studioFiber,grainUv).r;
            vec3 pigment = diffuseColor.rgb * mix(.30,1.40,pencil);
            pigment = mix(pigment,vec3(.62,.60,.56),smoothstep(.52,.90,pencil) * .38);
            diffuseColor.rgb = mix(diffuseColor.rgb,pigment,pencilStrength);
          }`);
    },
    dispose() { if (!sharedTexture) texture.dispose(); },
  };
}
