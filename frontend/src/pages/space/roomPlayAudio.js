import { createRoomPlaySoundBuffer } from "./roomPlaySoundBuffers.js";
import { CHRISTMAS_GIFT_IGNITION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";
import { findChristmasDiscoveryPlacement } from "../../features/group-space/christmasPlacement.js";

function volumeAt(event, state) {
  if (event.actorId === state.selfId || event.targetId === state.selfId) return 1;
  const listener = state.participants.find(actor => actor.memberId === state.selfId);
  if (!listener) return 0;
  const { x, y, z } = listener.position;
  const distance = Math.hypot(event.position.x - x, event.position.y - y, event.position.z - z);
  return 0.65 * Math.max(0, 1 - distance / 12);
}

export function listenToRoomPlaySounds({ store, connection }, christmasConfiguration) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  let context;
  try { context = new Context({ latencyHint: "interactive" }); } catch { return; }
  const mix = context.createDynamicsCompressor();
  mix.threshold.value = -6;
  mix.connect(context.destination);
  const controller = new AbortController();
  const buffers = new Map();
  if (christmasConfiguration) {
    void fetch("/game-assets/christmas/firework.mp3", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Firework sound unavailable");
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .then(buffer => {
        if (!controller.signal.aborted) buffers.set("christmasFirework", buffer);
      })
      .catch(() => {});
  }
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

  function whenPlayable(callback) {
    if (document.hidden || !connection.ready()) return;
    const received = performance.now();
    function playEvent() {
      const age = performance.now() - received;
      if (controller.signal.aborted || document.hidden || context.state !== "running" || age > PUNCH_CONTACT_MS || !connection.ready()) return;
      callback(context.currentTime, age);
    }
    if (context.state === "running") playEvent();
    else if (resuming && received - unlockAt < PUNCH_CONTACT_MS) void resuming.then(playEvent);
  }

  const unsubscribe = store.subscribePlay(event => {
    const punch = event.kind === "PUNCH";
    if (!punch && !(event.kind === "SNOWBALL_END" && event.targetId)) return;
    const volume = volumeAt(event, store.getState());
    if (!volume) return;
    whenPlayable((now, age) => {
      if (punch) {
        play("swing", volume, now);
        if (event.targetId) play("punchHit", volume, now + Math.max(0, PUNCH_CONTACT_MS - age) / 1000);
      } else {
        play("snowHit", volume, now);
      }
    });
  });
  const unsubscribeDiscovery = christmasConfiguration && store.subscribeChristmasDiscovery(id => {
    const placement = findChristmasDiscoveryPlacement(christmasConfiguration, id);
    if (!placement) return;
    const { selfId, participants } = store.getState();
    const listener = participants.find(actor => actor.memberId === selfId)?.position;
    if (!listener) return;
    const distance = Math.hypot(listener.x - placement.x, listener.y - placement.y, listener.z - placement.z);
    const volume = .22 + .62 / (1 + distance / 20);
    const ignition = id.startsWith("gift-") ? CHRISTMAS_GIFT_IGNITION_MS : 0;
    whenPlayable((now, age) => play("christmasFirework", volume, now + Math.max(0, ignition - age) / 1000));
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
    unsubscribeDiscovery?.();
    controller.abort();
    stopVoices();
    void context.close().catch(() => {});
  };
}
