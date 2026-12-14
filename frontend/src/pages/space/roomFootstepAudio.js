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
  let clip;
  let useWebAudio = false;
  let context;
  let buffer;
  let loading;
  let resuming;
  let voice;
  let muted = false;

  function unlock() {
    if (muted || document.hidden || clip) return;
    // Only one step plays at a time. Loading a reusable clip avoids starting an
    // audio graph synchronously on the first movement input.
    if (!useWebAudio && window.Audio) {
      const audio = new Audio();
      audio.volume = 0.25;
      if (audio.volume === 0.25 && audio.canPlayType("audio/wav")) {
        audio.preservesPitch = false;
        audio.preload = "auto";
        audio.src = SNOW_FOOTSTEP_URL;
        clip = audio;
        return;
      }
      // Some mobile browsers only allow system volume on media elements.
      useWebAudio = true;
    }
    if (!Context) return;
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
    clip?.pause();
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
      if (clip) {
        const audio = clip;
        audio.currentTime = 0;
        audio.playbackRate = 0.94 + Math.random() * 0.12;
        audio.volume = 0.25 + Math.random() * 0.05;
        void audio.play().catch(error => {
          // Restarting or stopping a step may cancel a pending play request.
          if (clip !== audio || error.name === "AbortError") return;
          useWebAudio = true;
          clip = null;
        });
        return;
      }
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
      clip?.removeAttribute("src");
      clip = null;
      if (context) void context.close().catch(() => {});
    }
  };
}
