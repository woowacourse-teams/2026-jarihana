import * as THREE from 'three';

// Coordinates match the shirt so patterns stay on the same part of the chest across cuts.
export function dressGeometry(pleated) {
  const rings = [
    // height, horizontal and depth radii, strength of the folds
    [-.39,.50,.34,1],[-.382,.503,.341,1],[-.34,.491,.329,.96],[-.17,.418,.288,.78],
    [0,.343,.248,.52],[.12,.278,.207,.18],[.16,.272,.204,.05],
    [.23,.280,.222,0],[.36,.301,.243,0],[.476,.293,.221,0],[.52,.285,.207,0],
  ];
  const positions = [], shades = [], indices = [], segments = 96;
  for (const [row,[height,rx,rz,strength]] of rings.entries()) {
    for (let i=0; i<segments; i++) {
      const angle = i * 2*Math.PI/segments;
      const x = Math.sin(angle), z = Math.cos(angle);
      const crease = pleated ? (.5+.5*Math.cos(12*angle))**2 : 0;
      const fold = 1 - .138*strength*crease;
      const neckline = row === rings.length-1
        ? .040*Math.abs(x) - .065*Math.exp(-26*x*x)*Math.max(0,z) : 0;
      const edging = row === 0 || row === rings.length-1 ? .68 : 1;
      shades.push(edging*(1-strength*crease*.53));
      positions.push(rx*x*fold/.35,(height + neckline - .32)/.31,rz*z*fold/.245);
      if (row === rings.length-1) continue;
      const a=row*segments+i, b=row*segments+(i+1)%segments;
      indices.push(a,b,a+segments,b,b+segments,a+segments);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('fabricShade',new THREE.Float32BufferAttribute(shades,1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function coverallGeometry() {
  // A continuous trunk reaches the top of both trouser legs, including the hip.
  const profile = [[0,-.133],[.17,-.132],[.286,-.096],[.326,-.038],[.332,.05],
    [.328,.18],[.333,.32],[.329,.44],[.288,.54],[.158,.618],[0,.63]];
  const geometry = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r/.35,(y-.32)/.31)),48);
  geometry.scale(1,1,.94);
  return geometry;
}

export function fitDressMaterial(material, surfaces) {
  material.side = THREE.DoubleSide;
  surfaces.material(material,'outfit',{dress:true});
  const compile = material.onBeforeCompile;
  const uniforms = {dressLength:{value:1}, dressSeated:{value:0},
    dressTop:{value:new THREE.Color()}, dressBottom:{value:new THREE.Color()}};
  material.onBeforeCompile = (shader,renderer) => {
    compile.call(material,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float dressLength, dressSeated;\nattribute float fabricShade; varying float foldShade;')
      .replace('#include <project_vertex>', `foldShade = fabricShade;
        float belowWaist = min(0.0,transformed.y + .52);
        transformed.y += belowWaist * (dressLength-1.0);
        float frontPanel = smoothstep(-.90,.65,studioPosition.z);
        float lapDepth = min(-belowWaist,1.25)*1.69;
        transformed.z += lapDepth*mix(.06,1.0,frontPanel)*dressSeated;
        transformed.x *= 1.0 + .12*smoothstep(0.0,.8,-belowWaist)*dressSeated;
        transformed.y -= belowWaist*.40*dressSeated;
        #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 dressTop, dressBottom; varying float foldShade;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float waistEdge = abs(studioPosition.y + .54 - .18*abs(studioPosition.x));
        float seam = mix(.64,1.0,smoothstep(.03,.10,waistEdge));
        diffuseColor.rgb *= mix(dressBottom,dressTop,smoothstep(-.7,-.30,studioPosition.y))*foldShade*seam;`)
      .replace('illustration.a * front','illustration.a * front * step(-1.0,studioPosition.y)');
  };
  material.customProgramCacheKey = () => 'studio-shaped-dress';
  return (appearance, seated, outfitColor) => {
    uniforms.dressLength.value = appearance.outfit.hemLength ?? 1;
    uniforms.dressSeated.value = seated;
    uniforms.dressTop.value.set(appearance.colors.top ?? outfitColor);
    uniforms.dressBottom.value.set(appearance.colors.bottom ?? uniforms.dressTop.value);
  };
}
