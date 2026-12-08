import * as THREE from "three";

const DURATION = 1650;

export function createChristmasGiftGlow(texture) {
  const group = new THREE.Group();
  group.name = "christmas-gift-glow";
  group.visible = false;
  const transparent = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
  const beamMaterial = new THREE.ShaderMaterial({
    ...transparent,
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec2 beamUv;
      varying vec3 viewNormal;
      varying vec3 viewPosition;
      void main() {
        beamUv = uv;
        viewNormal = normalize(normalMatrix * normal);
        vec4 positionInView = modelViewMatrix * vec4(position, 1.0);
        viewPosition = positionInView.xyz;
        gl_Position = projectionMatrix * positionInView;
      }
    `,
    fragmentShader: `
      uniform float strength;
      varying vec2 beamUv;
      varying vec3 viewNormal;
      varying vec3 viewPosition;
      void main() {
        float heightFade = 1.0 - smoothstep(0.0, 1.0, beamUv.y);
        float edgeFade = smoothstep(0.04, 0.8, dot(normalize(viewNormal), normalize(-viewPosition)));
        float rays = 0.27 + 0.73 * pow(0.5 + 0.5 * sin(beamUv.x * 87.9646), 2.0);
        vec3 color = mix(vec3(1.0, 0.62, 0.19), vec3(1.0, 0.96, 0.77), heightFade);
        gl_FragColor = vec4(color, strength * heightFade * edgeFade * rays);
        #include <colorspace_fragment>
      }
    `
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.98, .17, 2.55, 32, 1, true), beamMaterial);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color: "#fff0bc", ...transparent }));
  core.position.y = .51;
  core.scale.set(1.35, 1.55, 1);
  const snowLight = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshBasicMaterial({
    map: texture, color: "#ffc662", ...transparent
  }));
  snowLight.rotation.x = -Math.PI / 2;
  snowLight.position.y = .025;

  const sparkPositions = new THREE.Float32BufferAttribute(new Float32Array(18 * 3), 3);
  const sparkGeometry = new THREE.BufferGeometry().setAttribute("position", sparkPositions);
  const sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({
    map: texture, size: .13, color: "#ffe5a0", ...transparent
  }));
  sparks.frustumCulled = false;
  group.add(snowLight, beam, core, sparks);
  let startedAt;

  return {
    group,
    play(gift) {
      gift.add(group);
      startedAt = undefined;
      group.visible = true;
    },
    animate(time, reducedMotion) {
      if (!group.visible) return;
      startedAt ??= time;
      const age = (time - startedAt) / DURATION;
      if (age >= 1) {
        group.visible = false;
        return;
      }
      const strength = (.22 + .78 * Math.min(1, age * 12)) * (1 - age ** 1.65);
      const rise = reducedMotion ? 1 : .58 + .42 * Math.min(1, age * 4);
      beam.scale.y = rise;
      beam.position.y = .39 + 1.275 * rise;
      beamMaterial.uniforms.strength.value = strength * .88;
      core.material.opacity = strength;
      snowLight.material.opacity = strength * .64;
      sparks.visible = !reducedMotion;
      sparks.material.opacity = strength;
      if (reducedMotion) return;
      for (let index = 0; index < sparkPositions.count; index += 1) {
        const angle = index * 2.39996;
        const radius = .05 + age * (.38 + index % 5 * .16);
        const height = .43 + age * (1.15 + index % 7 * .24);
        sparkPositions.setXYZ(index, Math.cos(angle) * radius, height, Math.sin(angle) * radius);
      }
      sparkPositions.needsUpdate = true;
    }
  };
}
