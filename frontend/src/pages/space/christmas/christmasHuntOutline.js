import * as THREE from "three";

export function createChristmasHuntOutline() {
  const group = new THREE.Group();
  group.name = "christmas-hunt-outline";
  group.visible = false;
  const rim = new THREE.MeshBasicMaterial({ color: "#fff0bb", side: THREE.BackSide, toneMapped: false });
  const glow = new THREE.MeshBasicMaterial({ color: "#ffcd78", side: THREE.BackSide, toneMapped: false,
    transparent: true, opacity: .24, depthWrite: false });
  const inverse = new THREE.Matrix4();
  let highlighted;

  return {
    group,
    show(target, aimed = false) {
      if (target !== highlighted) {
        highlighted = target;
        group.clear();
        group.visible = Boolean(target);
        if (!target) return;
        group.position.copy(target.position);
        group.quaternion.copy(target.quaternion);
        target.updateWorldMatrix(true, true);
        inverse.copy(target.matrixWorld).invert();
        target.traverse((part) => {
          if (!part.isMesh) return;
          for (const [material, expansion] of [[rim, 1.12], [glow, 1.25]]) {
            const shell = new THREE.Mesh(part.geometry, material);
            shell.renderOrder = 1;
            shell.matrixAutoUpdate = false;
            shell.matrix.multiplyMatrices(inverse, part.matrixWorld);
            shell.matrix.decompose(shell.position, shell.quaternion, shell.scale);
            shell.scale.multiplyScalar(expansion);
            shell.updateMatrix();
            group.add(shell);
          }
        });
      }
      rim.color.set(aimed ? "#fff0bb" : "#eabb72");
      glow.opacity = aimed ? .36 : .24;
    },
    dispose() {
      // Shells borrow the original geometries; the world disposes them with the models.
      group.clear();
      group.removeFromParent();
      rim.dispose();
      glow.dispose();
    }
  };
}
