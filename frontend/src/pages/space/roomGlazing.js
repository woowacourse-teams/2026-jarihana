import * as THREE from "three";

// Closed panes already have a face on each side. Avoid blending the far face a second time.
export function createClearWindowMaterial(side = THREE.DoubleSide) {
  const material = new THREE.MeshStandardMaterial({
    name: "clear-window-glass",
    color: "#d1e6eb",
    roughness: 0.07,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    side,
    forceSinglePass: true
  });
  // Approximate Fresnel with the existing view direction, in the same pass as the pane.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float grazing = 1.0 - saturate(abs(dot(normal, geometryViewDir)));
       diffuseColor.a += 0.3 * grazing * grazing * grazing;
       #include <opaque_fragment>`
    );
  };
  return material;
}
