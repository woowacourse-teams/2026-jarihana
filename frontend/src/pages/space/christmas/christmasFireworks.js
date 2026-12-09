import * as THREE from "three";
import { CHRISTMAS_FIREWORK_ASCENT_MS } from "../roomPlayTiming.js";

const BURST_MS = 4000;
const HEIGHT = 65;
const ROCKET_DRIFT_X = 3.5;
const ROCKET_DRIFT_Z = -6;
const TRAIL_COUNT = 68;
const ROCKET_TRAIL_DELAY = .009;
const SPARK_TRAIL_LENGTH = 13;
const SPARK_TRAIL_DELAY = .018;
const MAX_FIREWORKS = 8;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SHELLS = [
  { count: 144, radius: 33, gravity: 30, size: 1.35, colors: ["#ffc16c", "#ff9d37", "#ffe297", "#ffefc4"] },
  { count: 34, radius: 15, gravity: 23, size: 1.7, colors: ["#ff4a3c", "#ff8051", "#fff1ba"] },
  { count: 22, radius: 28, gravity: 36, size: 1.1, colors: ["#fff0c8", "#f8f7ff"] }
];

function createSparks() {
  return SHELLS.flatMap(({ count, radius, gravity, size, colors }) => Array.from({ length: count }, (_, index) => {
    const angle = index * GOLDEN_ANGLE + radius;
    const vertical = 1 - 2 * (index + .5) / count;
    const horizontal = Math.sqrt(1 - vertical ** 2);
    const velocity = new THREE.Vector3(Math.cos(angle) * horizontal, vertical, Math.sin(angle) * horizontal);
    velocity.multiplyScalar(radius * (.78 + index % 11 * .037));
    return { velocity, gravity, size: size * (.72 + index % 9 * .067), color: new THREE.Color(colors[index % colors.length]) };
  }));
}

function rocketPosition(progress) {
  return HEIGHT * (.45 * progress + .55 * progress ** 1.5);
}

function createRocket() {
  const rocket = new THREE.Group();
  rocket.name = "christmas-firework-rocket";
  const parts = [
    [new THREE.CylinderGeometry(.21, .24, .92, 12), "#bc2731", 0, 0],
    [new THREE.ConeGeometry(.21, .46, 12), "#fff0c6", 0, .69],
    [new THREE.CylinderGeometry(.235, .239, .13, 12), "#ffd56e", 0, -.31],
    [new THREE.BoxGeometry(.085, 1.45, .085), "#be9559", .16, -.76],
    [new THREE.CylinderGeometry(.11, .14, .15, 10), "#603032", 0, -.52]
  ];
  for (const [geometry, color, x, y] of parts) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.set(x, y, 0);
    rocket.add(mesh);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.13, .9, 10), new THREE.MeshBasicMaterial({
    color: "#ffbd58", toneMapped: false
  }));
  flame.position.y = -.59;
  flame.rotation.z = Math.PI;
  flame.geometry.translate(0, .45, 0);
  flame.name = "exhaust";
  rocket.add(flame);
  rocket.visible = false;
  return rocket;
}

function drawRocket(positions, progress) {
  for (let spark = 0; spark < TRAIL_COUNT; spark += 1) {
    const trail = Math.max(0, progress - spark * ROCKET_TRAIL_DELAY);
    const scatter = progress - trail;
    positions.setXYZ(spark, ROCKET_DRIFT_X * trail ** 2 + Math.sin(spark * 2.4) * scatter * 1.8,
      rocketPosition(trail) - 1 - scatter * 4, ROCKET_DRIFT_Z * trail ** 2 + Math.cos(spark * 3.1) * scatter * 1.8);
  }
}

function drawBurst(positions, sparks, progress, reducedMotion) {
  for (const [index, { velocity, gravity }] of sparks.entries()) {
    for (let trail = 0; trail < SPARK_TRAIL_LENGTH; trail += 1) {
      const age = Math.max(0, progress - trail * SPARK_TRAIL_DELAY);
      const spread = 1 - Math.exp(-4.6 * age);
      positions.setXYZ(TRAIL_COUNT + index * SPARK_TRAIL_LENGTH + trail,
        ROCKET_DRIFT_X + velocity.x * spread + age ** 2 * 3,
        HEIGHT + velocity.y * spread - (reducedMotion ? 0 : gravity * age ** 2),
        ROCKET_DRIFT_Z + velocity.z * spread);
    }
  }
}

function createSparkMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { viewportHeight: { value: 1 }, opacity: { value: 1 }, burst: { value: 0 } },
    vertexShader: `
      attribute vec3 sparkColor;
      attribute vec3 sparkStyle;
      uniform float viewportHeight;
      uniform float burst;
      varying vec3 lightColor;
      varying float lightStrength;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        float shimmer = burst < 0.0 ? 1.0 : 0.73 + 0.27 * sin(sparkStyle.x * 91.0 + burst * 145.0);
        float flash = burst < 0.0 ? 1.0 : 1.0 + 1.7 * exp(-burst * 30.0);
        gl_PointSize = clamp(sparkStyle.x * flash * viewportHeight * projectionMatrix[1][1]
          / max(1.0, -2.0 * viewPosition.z), 2.0, 72.0);
        gl_Position = projectionMatrix * viewPosition;
        lightColor = sparkColor;
        float visibleTail = burst < 0.0 ? 1.0 : smoothstep(0.0, 0.025, burst - sparkStyle.z);
        lightStrength = sparkStyle.y * shimmer * visibleTail;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec3 lightColor;
      varying float lightStrength;
      void main() {
        vec2 point = 2.0 * gl_PointCoord - 1.0;
        float radius = dot(point, point);
        float halo = exp(-5.0 * radius) * (1.0 - smoothstep(0.38, 1.0, radius));
        float core = exp(-25.0 * radius);
        vec3 color = mix(lightColor, vec3(1.0, 0.97, 0.88), core * 0.8);
        gl_FragColor = vec4(color, opacity * lightStrength * (halo * 0.48 + core * 1.45));
        #include <colorspace_fragment>
      }
    `
  });
}

export function createChristmasFireworks(group) {
  const active = [];
  const viewport = new THREE.Vector4();
  let rocketTemplate;
  const sparks = createSparks();
  const pointCount = TRAIL_COUNT + sparks.length * SPARK_TRAIL_LENGTH;
  const colors = new THREE.BufferAttribute(new Float32Array(pointCount * 3), 3);
  const styles = new THREE.BufferAttribute(new Float32Array(pointCount * 3), 3);
  const tailColors = new THREE.BufferAttribute(new Float32Array(pointCount * 3), 3);
  const tailIndices = [];
  for (let index = 0; index < TRAIL_COUNT; index += 1) {
    const color = new THREE.Color(index < 4 ? "#fff3c3" : "#ff993e");
    colors.setXYZ(index, color.r, color.g, color.b);
    styles.setXYZ(index, 1.65 * .982 ** index, .965 ** index, 0);
    tailColors.setXYZ(index, color.r * .96 ** index, color.g * .96 ** index, color.b * .96 ** index);
    if (index > 0) tailIndices.push(index - 1, index);
  }
  const rocketLineCount = tailIndices.length;
  for (const [index, { color, size }] of sparks.entries()) {
    for (let trail = 0; trail < SPARK_TRAIL_LENGTH; trail += 1) {
      const point = TRAIL_COUNT + index * SPARK_TRAIL_LENGTH + trail;
      colors.setXYZ(point, color.r, color.g, color.b);
      const intensity = .79 ** trail;
      styles.setXYZ(point, size * .89 ** trail, intensity, trail * SPARK_TRAIL_DELAY);
      tailColors.setXYZ(point, color.r * intensity, color.g * intensity, color.b * intensity);
      if (trail > 0) tailIndices.push(point - 1, point);
    }
  }

  function remove({ points, tails }) {
    points.removeFromParent();
    points.geometry.dispose();
    points.material.dispose();
    tails.geometry.dispose();
    tails.material.dispose();
  }

  return {
    active: () => active.length > 0,
    target: (id) => active.findLast(firework => firework.id === id)?.target,
    launch({ id, x, y, z }, reducedMotion, ignition = 0) {
      const positions = new THREE.Float32BufferAttribute(new Float32Array(pointCount * 3), 3);
      const geometry = new THREE.BufferGeometry().setAttribute("position", positions)
        .setAttribute("sparkColor", colors.clone()).setAttribute("sparkStyle", styles.clone());
      geometry.setDrawRange(0, 0);
      const material = createSparkMaterial();
      const points = new THREE.Points(geometry, material);
      const tailGeometry = new THREE.BufferGeometry().setAttribute("position", positions)
        .setAttribute("color", tailColors.clone()).setIndex(tailIndices);
      tailGeometry.setDrawRange(0, 0);
      const tails = new THREE.LineSegments(tailGeometry, new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending,
        toneMapped: false, fog: false
      }));
      tails.frustumCulled = false;
      points.add(tails);
      points.onBeforeRender = renderer => {
        material.uniforms.viewportHeight.value = renderer.getCurrentViewport(viewport).w;
      };
      points.name = "christmas-firework";
      points.position.set(x, y + .6, z);
      points.frustumCulled = false;
      let rocket;
      if (!reducedMotion) {
        rocketTemplate ??= createRocket();
        rocket = rocketTemplate.clone();
        points.add(rocket);
      }
      if (active.length === MAX_FIREWORKS) remove(active.shift());
      active.push({
        id, points, tails, rocket, flame: rocket?.getObjectByName("exhaust"),
        target: rocket ? points.position.clone() : undefined, reducedMotion, ignition
      });
      group.add(points);
    },
    animate(time) {
      for (let index = active.length - 1; index >= 0; index -= 1) {
        const firework = active[index];
        const { points, tails, rocket, flame, reducedMotion, ignition } = firework;
        firework.start ??= time;
        const age = time - firework.start - ignition;
        if (age < 0) continue;
        const burst = (age - CHRISTMAS_FIREWORK_ASCENT_MS) / BURST_MS;
        if (burst >= 1) {
          remove(firework);
          active.splice(index, 1);
          continue;
        }
        const positions = points.geometry.attributes.position;
        if (burst < 0) {
          if (reducedMotion) continue;
          const ascent = age / CHRISTMAS_FIREWORK_ASCENT_MS;
          rocket.visible = true;
          rocket.position.set(ROCKET_DRIFT_X * ascent ** 2, rocketPosition(ascent), ROCKET_DRIFT_Z * ascent ** 2);
          rocket.rotation.set(-.16 * ascent, -.75 * ascent, -.12 * ascent);
          flame.scale.y = .92 + .22 * Math.sin(age * .08);
          firework.target.copy(points.position).add(rocket.position);
          drawRocket(positions, ascent);
          const count = Math.min(TRAIL_COUNT, 1 + Math.floor(ascent / ROCKET_TRAIL_DELAY));
          points.geometry.setDrawRange(0, count);
          tails.geometry.setDrawRange(0, 2 * (count - 1));
          points.material.uniforms.burst.value = -1;
        } else {
          if (rocket) rocket.visible = false;
          if (burst > .26) firework.target = undefined;
          else firework.target?.set(points.position.x + ROCKET_DRIFT_X, points.position.y + HEIGHT, points.position.z + ROCKET_DRIFT_Z);
          if (!reducedMotion || !points.geometry.drawRange.count) {
            drawBurst(positions, sparks, reducedMotion ? .42 : burst, reducedMotion);
          }
          points.geometry.setDrawRange(TRAIL_COUNT, pointCount - TRAIL_COUNT);
          tails.geometry.setDrawRange(rocketLineCount, tailIndices.length - rocketLineCount);
          points.material.uniforms.burst.value = reducedMotion ? 1 : burst;
          points.material.uniforms.opacity.value = (1 - burst) ** 1.15;
          tails.material.opacity = .65 * (1 - burst) ** 1.65;
        }
        positions.needsUpdate = true;
      }
    },
    dispose() {
      for (const firework of active) remove(firework);
      active.length = 0;
      rocketTemplate?.traverse(object => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        object.material.dispose();
      });
      rocketTemplate = undefined;
    }
  };
}
