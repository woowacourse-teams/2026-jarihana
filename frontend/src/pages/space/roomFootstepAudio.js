import { contains, getRoomLayout } from "./roomLayout";
import { createRoomPlaySoundBuffer } from "./roomPlaySoundBuffers.js";

export function footstepSoundAt(position, room) {
  const layout = getRoomLayout(room);
  const { x, z } = position;
  const point = { minX: x, maxX: x, minZ: z, maxZ: z };
  if (contains(layout.building, point) || (layout.stairs && contains(layout.stairs, point))) return "floorStep";
  return layout.christmasScenery ? "snowStep" : null;
}

export function createRoomFootstepAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  const buffers = new Map();
  let context;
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
    play(kind) {
      if (!kind || muted || document.hidden) return;
      if (context?.state !== "running") { unlock(); return; }
      if (!buffers.has(kind)) buffers.set(kind, createRoomPlaySoundBuffer(context, kind));
      stop();
      const gain = context.createGain();
      const source = context.createBufferSource();
      source.buffer = buffers.get(kind);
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
