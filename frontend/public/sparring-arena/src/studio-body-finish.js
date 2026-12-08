// A single finish can follow the whole figure. The palette and its painted details stay independent.
export function createBodyFinish() {
  const variation = {value:-1};
  const bound = new WeakSet();
  function material(target) {
    if (bound.has(target)) return;
    bound.add(target);
    const compile = target.onBeforeCompile;
    const key = target.customProgramCacheKey();
    target.onBeforeCompile = (shader, renderer) => {
      compile.call(target,shader,renderer);
      shader.uniforms.studioBodyVariation = variation;
      shader.vertexShader = shader.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 studioBodyPoint;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 bodyTransform = instanceMatrix;
        #else
          mat4 bodyTransform = modelMatrix;
        #endif
        studioBodyPoint = position * vec3(length(bodyTransform[0].xyz),length(bodyTransform[1].xyz),length(bodyTransform[2].xyz));`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform float studioBodyVariation;
        varying vec3 studioBodyPoint;
        float bodyPigment(vec3 p) {
          vec3 cell = floor(p), t = fract(p);
          t = t*t*(3.0-2.0*t);
          vec4 corners = dot(cell,vec3(17.3,63.1,38.7)) + vec4(0.,17.3,63.1,80.4);
          vec4 shades = mix(fract(sin(corners)*4375.9),fract(sin(corners+38.7)*4375.9),t.z);
          return mix(mix(shades.x,shades.y,t.x),mix(shades.z,shades.w,t.x),t.y);
        }`).replace('#include <color_fragment>', `#include <color_fragment>
          if (studioBodyVariation > 0.) {
            vec3 point = studioBodyPoint*7.5 + vec3(3.9,7.1,1.3);
            float shade = .75*bodyPigment(point) + .25*bodyPigment(point*1.85);
            diffuseColor.rgb *= 1. + (shade-.5)*.58*studioBodyVariation;
          }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if (studioBodyVariation >= 0.) roughnessFactor = 1.;`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          if (studioBodyVariation >= 0.) material.specularColor = vec3(0.);`);
    };
    target.customProgramCacheKey = () => key+'-body-finish';
  }
  return {variation,material,update(finish) { variation.value = finish?.variation ?? -1; }};
}
