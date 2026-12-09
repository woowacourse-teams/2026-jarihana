import { contains, getRoomLayout } from "./roomLayout";
import { createRoomPlaySoundBuffer } from "./roomPlaySoundBuffers.js";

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
  let resuming;
  let voice;
  let muted = false;

  function unlock() {
    if (!Context || muted || document.hidden || resuming || context?.state === "running") return;
    try { context ??= new Context({ latencyHint: "interactive" }); } catch { return; }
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
      buffer ??= createRoomPlaySoundBuffer(context, "snowStep");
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
