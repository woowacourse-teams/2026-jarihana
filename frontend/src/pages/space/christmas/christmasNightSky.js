// Paint the aurora in sky coordinates so it stays beyond the mountains as the player walks.
export const christmasNightSky = `
  vec3 auroraCurtain(vec2 sky, float center, float width, float height, float time, float tint) {
    float x = sky.x - center;
    if (abs(x) >= width) return vec3(0.0);
    float arc = 0.085 * sin(x * 3.6 + time * 0.18)
      + 0.033 * sin(x * 9.0 - time * 0.27) + 0.018 * sin(x * 17.0 + time * 0.25);
    float rise = sky.y - height - arc;
    if (rise <= -0.03 || rise >= 0.60 + tint * 0.2) return vec3(0.0);
    float drift = x + rise * 0.31 + 0.017 * sin(rise * 13.0 + time * 0.4);
    float folds = noise(vec2(drift * 8.5, time * 0.14 + tint));
    float rays = noise(vec2(drift * 46.0, tint)) * 0.65 + noise(vec2(drift * 115.0, tint + 1.0)) * 0.35;
    float spread = 0.22 + folds * 0.38 + tint * 0.2;
    float veil = smoothstep(-0.03, 0.018, rise) * (1.0 - smoothstep(0.015, spread, rise));
    float edge = 1.0 - smoothstep(0.003, 0.028, abs(rise));
    float lengthFade = 1.0 - smoothstep(width * 0.35, width, abs(x));
    vec3 green = mix(vec3(0.035, 0.70, 0.32), vec3(0.07, 0.50, 0.61), folds);
    vec3 violet = vec3(0.35, 0.085, 0.55);
    vec3 spectrum = mix(green, violet, min(0.94, tint + smoothstep(0.10, 0.35, rise) * 0.74));
    return spectrum * (veil * (0.09 + rays * rays * 0.52) + edge * 0.075) * lengthFade
      * (0.30 + folds * 0.70);
  }

  vec3 meteor(vec2 sky, float time) {
    float cycle = floor(time / 16.0);
    float progress = (mod(time, 16.0) - 3.0 - hash(vec2(cycle, 7.0)) * 2.0) / 1.35;
    if (progress <= 0.0 || progress >= 1.0) return vec3(0.0);

    float variation = hash(vec2(cycle, 3.0));
    float horizontal = 0.49 * (variation - 0.50);
    vec2 path = normalize(vec2(variation > 0.56 ? -1.0 : 1.0, -0.53));
    vec2 head = vec2(horizontal, 0.51 + 0.09 * variation) + path * (progress - 0.5) * 0.43;
    vec2 offset = sky - head;
    float behind = -dot(offset, path);
    float across = abs(dot(offset, vec2(-path.y, path.x)));
    float trail = 1.0 - smoothstep(0.0, 0.20, behind);
    float width = mix(0.0008, 0.0032, trail);
    float tail = step(0.0, behind) * trail * (1.0 - smoothstep(width * 0.18, width, across));
    float core = 1.0 - smoothstep(0.001, 0.005, length(offset));
    float glow = 1.0 - smoothstep(0.001, 0.017, length(offset));
    float fade = smoothstep(0.0, 0.18, progress) * (1.0 - smoothstep(0.57, 1.0, progress));
    return (vec3(0.54, 0.79, 1.0) * (tail * 0.80 + glow * 0.32) + vec3(1.0, 0.94, 0.81) * core) * fade;
  }

  vec3 winterSkyLight(vec3 dir, float motionTime) {
    vec2 sky = vec2(atan(dir.x, -dir.z), dir.y);
    float time = max(motionTime, 0.0);
    vec3 light = auroraCurtain(sky, -0.22, 1.63, 0.32, time, 0.06);
    light += auroraCurtain(sky, 0.32, 1.35, 0.48, time + 13.0, 0.52) * 0.75;
    light += auroraCurtain(sky, 2.14, 0.89, 0.41, time + 4.0, 0.12) * 0.78;
    return light + (motionTime < 0.0 ? vec3(0.0) : meteor(sky, time));
  }
`;
