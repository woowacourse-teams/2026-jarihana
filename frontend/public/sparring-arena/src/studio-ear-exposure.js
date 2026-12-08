// Hair sections are in head coordinates. Sweep the side lock behind the exposed
// ear, leaving the crown, fringe and ends in their original positions.
export function tuckHairBehindEars(material, sides) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader,renderer) {
    compile.call(this,shader,renderer);
    shader.uniforms.earTuckSides = sides;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>','#include <common>\nuniform vec2 earTuckSides;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float earSide = position.x < 0.0 ? earTuckSides.x : earTuckSides.y;
        float atTemple = smoothstep(.18,.33,abs(position.x)) * smoothstep(-.23,.035,position.z);
        float atEarHeight = smoothstep(-.30,-.10,position.y) * (1.0-smoothstep(.005,.15,position.y));
        float earTuck = earSide * atTemple * atEarHeight;
        transformed.z -= .19 * earTuck;
        transformed.x -= sign(position.x) * .045 * earTuck;
      `);
  };
  material.customProgramCacheKey = () => key+'-tucked-ears';
  return material;
}
