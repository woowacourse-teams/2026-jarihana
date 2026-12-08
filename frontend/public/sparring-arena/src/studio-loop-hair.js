import * as THREE from 'three';

export function sideHairLoop() {
  const path = new THREE.CatmullRomCurve3([
    [-.254,.147,.005],[-.351,.194,-.006],[-.434,.144,-.016],[-.453,.064,-.014],
    [-.423,.012,-.012],[-.349,.014,-.007],[-.298,.063,.003],
  ].map(point => new THREE.Vector3(...point)),true);
  return new THREE.TubeGeometry(path,64,.037,14,true);
}
