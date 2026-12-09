import { createRoomPlaySoundBuffer } from "./roomPlaySoundBuffers.js";
import { PUNCH_CONTACT_MS } from "./roomPlayTiming.js";

function volumeAt(event, state) {
  if (event.actorId === state.selfId || event.targetId === state.selfId) return 1;
  const listener = state.participants.find(actor => actor.memberId === state.selfId);
  if (!listener) return 0;
  const { x, y, z } = listener.position;
  const distance = Math.hypot(event.position.x - x, event.position.y - y, event.position.z - z);
  return 0.65 * Math.max(0, 1 - distance / 12);
}

export function listenToRoomPlaySounds({ store, connection }) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  let context;
  try { context = new Context({ latencyHint: "interactive" }); } catch { return; }
  const mix = context.createDynamicsCompressor();
  mix.threshold.value = -6;
  mix.connect(context.destination);
  const controller = new AbortController();
  const buffers = new Map();
  const voices = new Set();
  let resuming;
  let unlockAt = -Infinity;

  function unlock() {
    if (document.hidden || context.state === "running") return;
    unlockAt = performance.now();
    resuming ??= context.resume().catch(() => {}).finally(() => { resuming = null; });
  }
  for (const type of ["pointerdown", "keydown", "click"]) {
    document.addEventListener(type, unlock, { capture: true, signal: controller.signal });
  }
  if (navigator.userActivation?.hasBeenActive) unlock();

  function play(kind, volume, when) {
    if (voices.size >= 12) return;
    if (!buffers.has(kind)) buffers.set(kind, createRoomPlaySoundBuffer(context, kind));
    const gain = context.createGain();
    gain.gain.value = volume * 0.72;
    const source = context.createBufferSource();
    source.buffer = buffers.get(kind);
    source.connect(gain);
    gain.connect(mix);
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    voices.add(source);
    source.start(when);
  }

  const unsubscribe = store.subscribePlay(event => {
    const punch = event.kind === "PUNCH";
    if (!punch && !(event.kind === "SNOWBALL_END" && event.targetId)) return;
    if (document.hidden || !connection.ready()) return;
    const volume = volumeAt(event, store.getState());
    if (!volume) return;
    const received = performance.now();
    function playEvent() {
      const age = performance.now() - received;
      if (controller.signal.aborted || document.hidden || context.state !== "running" || age > PUNCH_CONTACT_MS || !connection.ready()) return;
      const now = context.currentTime;
      if (punch) {
        play("swing", volume, now);
        if (event.targetId) play("punchHit", volume, now + Math.max(0, PUNCH_CONTACT_MS - age) / 1000);
      } else {
        play("snowHit", volume, now);
      }
    }
    if (context.state === "running") playEvent();
    else if (resuming && received - unlockAt < PUNCH_CONTACT_MS) void resuming.then(playEvent);
  });

  function stopVoices() {
    for (const source of voices) source.stop();
    voices.clear();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopVoices();
  }, { signal: controller.signal });
  return () => {
    unsubscribe();
    controller.abort();
    stopVoices();
    void context.close().catch(() => {});
  };
}
