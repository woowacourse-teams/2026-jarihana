import * as THREE from "three";

export function createTreeSnowGlow(texture, diameter) {
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(diameter, diameter),
    new THREE.MeshBasicMaterial({
      map: texture, color: "#ffd07b", transparent: true, opacity: .54,
      depthWrite: false, toneMapped: false
    })
  );
  glow.name = "tree-golden-snow";
  glow.rotation.x = -Math.PI / 2;
  return glow;
}
