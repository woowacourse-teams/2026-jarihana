const DURATION = { swing: 0.14, punchHit: 0.16, snowHit: 0.24, snowStep: 0.16 };
const SAMPLE_RATE = 24000;
const TURN = 2 * Math.PI;

export function createRoomPlaySoundBuffer(context, kind) {
  const duration = DURATION[kind];
  const buffer = context.createBuffer(1, Math.round(duration * SAMPLE_RATE), SAMPLE_RATE);
  const samples = buffer.getChannelData(0);
  let seed = 7;
  let air = 0;
  let body = 0;
  let grain = 0;
  let phase = 0;

  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    const progress = i / (samples.length - 1);
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    const arc = Math.sin(Math.PI * progress);
    const brightness = kind === "swing" ? 0.12 + 0.45 * arc : 0.33;
    air += brightness * (noise - air);
    body += 0.07 * (air - body);

    if (kind === "swing") {
      samples[i] = (air - body) * 0.54 * arc ** 2;
      continue;
    }

    // A falling pitched body makes the fist read as a soft, close thump.
    // Packed snow has a much shorter body followed by little bursts of loose powder.
    const onset = Math.min(1, t / 0.002);
    const fade = Math.min(1, (1 - progress) * 12);
    if (kind === "snowStep") {
      if (noise > 0.93) grain = 1;
      grain *= 0.975;
      const toeTime = Math.max(0, t - 0.043);
      const heel = (1 - Math.exp(-t * 200)) * Math.exp(-t * 58);
      const toe = (1 - Math.exp(-toeTime * 115)) * Math.exp(-toeTime * 41);
      phase += TURN * (370 + 640 * Math.exp(-toeTime * 42)) / SAMPLE_RATE;
      const packedSnow = (air - body) * (0.84 + 1.55 * grain);
      const squeak = Math.sin(phase) * (0.12 + 0.18 * grain);
      samples[i] = fade * ((packedSnow + 0.6 * body) * (heel + 0.75 * toe) + squeak * toe);
    } else if (kind === "punchHit") {
      phase += TURN * (84 + 132 * Math.exp(-t * 63)) / SAMPLE_RATE;
      const thud = (Math.sin(phase) + 0.28 * Math.sin(phase * 2.38)) * Math.exp(-t * 35);
      samples[i] = onset * fade * (0.40 * thud + 0.46 * air * Math.exp(-t * 94));
    } else {
      phase += TURN * (70 + 85 * Math.exp(-t * 80)) / SAMPLE_RATE;
      const puff = (0.26 * Math.sin(phase) + 0.82 * body) * Math.exp(-t * 63);
      if (noise > 0.984) grain = 1;
      grain *= 0.985;
      const crunch = (air - body) * (0.33 + 0.75 * grain) * Math.exp(-t * 20);
      samples[i] = onset * fade * (puff + crunch);
    }
  }
  return buffer;
}
