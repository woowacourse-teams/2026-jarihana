import { contains, getRoomLayout } from "./roomLayout";
// omgaudio's Footstep snow preset, exported as WAV under CC0 1.0.
// https://omgaudio.vercel.app/
const SNOW_FOOTSTEP_URL = "/game-assets/sounds/omgaudio-footstep-snow.wav";

export function isSnowFootstepAt(position, room) {
  const layout = getRoomLayout(room);
  if (!layout.christmasScenery) return false;
  const { x, z } = position;
  const point = { minX: x, maxX: x, minZ: z, maxZ: z };
  return !contains(layout.building, point) && !(layout.stairs && contains(layout.stairs, point));
}

export function createRoomFootstepAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  let context;
  let buffer;
  let loading;
  let resuming;
  let voice;
  let muted = false;

  function unlock() {
    if (!Context || muted || document.hidden) return;
    try { context ??= new Context({ latencyHint: "interactive" }); } catch { return; }
    loading ??= fetch(SNOW_FOOTSTEP_URL)
      .then(response => {
        if (!response.ok) throw new Error("Could not load snow footstep audio");
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .then(decoded => { buffer = decoded; })
      .catch(() => { loading = null; });
    if (resuming || context.state === "running") return;
    resuming = context.resume().catch(() => {}).finally(() => { resuming = null; });
  }

  function stop() {
    if (!voice) return;
    voice.stop();
    voice = null;
  }

  return {
    unlock,
    stop,
    setMuted(value) {
      muted = value;
      if (muted) stop();
    },
    play() {
      if (muted || document.hidden) return;
      if (context?.state !== "running") { unlock(); return; }
      if (!buffer) { unlock(); return; }
      stop();
      const gain = context.createGain();
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 0.94 + Math.random() * 0.12;
      gain.gain.value = 0.25 + Math.random() * 0.05;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (voice === source) voice = null;
      };
      voice = source;
      source.start();
    },
    dispose() {
      stop();
      if (context) void context.close().catch(() => {});
    }
  };
}
