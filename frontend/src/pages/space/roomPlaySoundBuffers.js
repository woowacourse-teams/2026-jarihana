import { CHRISTMAS_FIREWORK_ASCENT_MS } from "./roomPlayTiming.js";

const FIREWORK_ASCENT_SECONDS = CHRISTMAS_FIREWORK_ASCENT_MS / 1000;
const DURATION = { swing: 0.14, punchHit: 0.16, snowHit: 0.24, christmasFirework: FIREWORK_ASCENT_SECONDS + 1.35 };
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

    if (kind === "christmasFirework") {
      if (t < FIREWORK_ASCENT_SECONDS) {
        const rise = t / FIREWORK_ASCENT_SECONDS;
        const pitch = 320 + 1620 * rise ** 1.5 + Math.sin(t * TURN * 19) * 25;
        phase += TURN * pitch / SAMPLE_RATE;
        const whistle = Math.sin(phase) + .13 * Math.sin(phase * 2);
        const envelope = Math.min(1, t * 35) * Math.min(1, (1 - rise) * 30);
        samples[i] = envelope * (.31 * whistle + (air - body) * (.32 - .16 * rise));
      } else {
        const age = t - FIREWORK_ASCENT_SECONDS;
        phase += TURN * (37 + 110 * Math.exp(-age * 17)) / SAMPLE_RATE;
        if (noise > .995) grain = 1;
        grain *= .987;
        const boom = (.46 * Math.sin(phase) + .28 * body) * Math.exp(-age * 7);
        const crackle = (air - body) * (.76 * Math.exp(-age * 35) + grain * Math.exp(-age * 3));
        samples[i] = Math.min(1, age * 450) * Math.min(1, (1 - progress) * 20) * (boom + crackle);
      }
      continue;
    }

    // A falling pitched body makes the fist read as a soft, close thump.
    // Packed snow has a much shorter body followed by little bursts of loose powder.
    const onset = Math.min(1, t / 0.002);
    const fade = Math.min(1, (1 - progress) * 12);
    if (kind === "punchHit") {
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
