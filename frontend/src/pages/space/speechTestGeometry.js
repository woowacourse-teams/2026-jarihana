import { Matrix4, Vector3 } from "three";

// These speech fixtures render one avatar wearing a plain beanie.
export function renderedHatTopY(scene) {
  scene.updateMatrixWorld(true);
  const instanceMatrix = new Matrix4();
  const vertex = new Vector3();
  let top = -Infinity;
  scene.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh || mesh.userData.avatarMaterial !== "hat") return;
    const positions = mesh.geometry.getAttribute("position");
    for (let instance = 0; instance < mesh.count; instance += 1) {
      mesh.getMatrixAt(instance, instanceMatrix);
      instanceMatrix.premultiply(mesh.matrixWorld);
      for (let index = 0; index < positions.count; index += 1) {
        vertex.fromBufferAttribute(positions, index).applyMatrix4(instanceMatrix);
        top = Math.max(top, vertex.y);
      }
    }
  });
  return top;
}
