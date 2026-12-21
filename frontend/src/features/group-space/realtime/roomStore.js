import { screenSharesOf } from "./protocol.js";

const EMPTY = Object.freeze({ participants: [], items: [], assets: {}, selfId: null, screenShares: screenSharesOf(null) });

const INTERPOLATION_DELAY_MS = 150;
const MOVE_INTERVAL_MS = 100;
const MAX_EXTRAPOLATION_MS = 100;
const MAX_SPEED_MPS = 9;

function sameMotion(a, b) {
  return a.locomotion === b.locomotion && a.yaw === b.yaw &&
    a.position.x === b.position.x && a.position.y === b.position.y && a.position.z === b.position.z;
}

function extrapolate(previous, latest, ahead) {
  if (!previous || previous.seat || latest.seat || latest.position.y !== previous.position.y ||
    !["walking", "running"].includes(latest.locomotion) || previous.locomotion !== latest.locomotion) return latest;
  const elapsed = latest.serverTime - previous.serverTime;
  const dx = latest.position.x - previous.position.x;
  const dz = latest.position.z - previous.position.z;
  // A bunched delivery can imply a velocity much faster than the player actually moved.
  if (elapsed <= 0 || Math.hypot(dx, dz) > MAX_SPEED_MPS * elapsed / 1000) return latest;
  const ratio = Math.min(ahead, MAX_EXTRAPOLATION_MS) / elapsed;
  return { ...latest, position: { x: latest.position.x + dx * ratio, y: latest.position.y, z: latest.position.z + dz * ratio } };
}

export function createRoomStore({ now = () => performance.now() } = {}) {
  let state = EMPTY;
  let status = Object.freeze({ status: "idle", error: null, layoutRevision: null, roomChat: false, roomPlay: false, speedOnlyMovement: false, nearbyMedia: false });
  let nearbyMedia = null;
  let mediaSeq = -1;
  const nearbyMediaListeners = new Set();
  let chat = [];
  const chatListeners = new Set();
  const playListeners = new Set();
  const christmasDiscoveryListeners = new Set();
  let clockOffset = 0;
  let clockTime = null;
  let clockLocalTime = 0;
  function serverNow(time = now()) {
    if (clockTime === null) return time + clockOffset;
    const elapsed = Math.max(0, time - clockLocalTime);
    const predicted = clockTime + elapsed;
    // Slew by at most 2%: packet jitter must not rewind the animation clock.
    const correction = Math.max(-elapsed * 0.02, Math.min(elapsed * 0.02, time + clockOffset - predicted));
    clockTime = predicted + correction;
    clockLocalTime = Math.max(clockLocalTime, time);
    return clockTime;
  }
  const listeners = new Set();
  const statusListeners = new Set();
  const samples = new Map();
  function setStatus(next, error = null, capabilities = status) {
    const revision = state.layoutRevision ?? null;
    const roomChat = capabilities.roomChat === true;
    const roomPlay = capabilities.roomPlay === true;
    const speedOnlyMovement = capabilities.speedOnlyMovement === true;
    const supportsNearbyMedia = capabilities.nearbyMedia === true;
    if (status.status === next && status.error === error && status.layoutRevision === revision &&
      status.roomChat === roomChat && status.roomPlay === roomPlay && status.speedOnlyMovement === speedOnlyMovement &&
      status.nearbyMedia === supportsNearbyMedia) return;
    if (next !== "connected") nearbyMedia = null;
    status = Object.freeze({ status: next, error, layoutRevision: revision, roomChat, roomPlay, speedOnlyMovement, nearbyMedia: supportsNearbyMedia });
    statusListeners.forEach((listener) => listener());
  }
  function notify() { listeners.forEach((listener) => listener(state)); }
  function sample(actor, serverTime) {
    const history = samples.get(actor.memberId) ?? [];
    const last = history.at(-1);
    const entry = { ...actor, serverTime: actor.movedAt ?? serverTime };
    if (!last || actor.seat || last.seat || actor.moveSeq < last.moveSeq || entry.serverTime < last.serverTime) {
      samples.set(actor.memberId, [entry]);
      return;
    }
    // Full room updates can repeat a move or correct a position without a new MOVE (e.g. respawn).
    if (actor.moveSeq === last.moveSeq && sameMotion(actor, last) &&
        (actor.movedAt === undefined || actor.movedAt === last.movedAt)) {
      history[history.length - 1] = { ...entry, serverTime: last.serverTime };
      return;
    }
    if (actor.moveSeq !== undefined && actor.moveSeq === last.moveSeq) {
      samples.set(actor.memberId, [entry]);
      return;
    }
    if (entry.serverTime === last.serverTime) history.pop();
    history.push(entry);
    if (history.length > 12) history.shift();
  }
  function apply(message) {
    const snapshot = message.type === "ROOM_SNAPSHOT";
    if (snapshot) {
      nearbyMedia = null;
      if (message.roomEpoch !== state.roomEpoch || message.connectionGeneration !== state.connectionGeneration) mediaSeq = -1;
    }
    let newPlayEvents;
    let newChristmasDiscovery;
    const resetClock = clockTime === null || (snapshot && message.roomEpoch !== state.roomEpoch);
    if (!snapshot && (message.roomEpoch !== state.roomEpoch || message.connectionGeneration !== state.connectionGeneration)) return "stale";
    if (!snapshot && message.layoutRevision < state.layoutRevision) return "stale";
    if (message.type === "MOVEMENT_FRAME") {
      if (message.controlSeq < state.controlSeq || message.frameSeq <= state.frameSeq) return "stale";
      if (message.controlSeq > state.controlSeq || message.layoutRevision !== state.layoutRevision) return "resync";
      const updates = new Map(message.participants.map((actor) => [actor.memberId, actor]));
      state = { ...state, type: message.type, frameSeq: message.frameSeq, serverTime: message.serverTime,
        participants: state.participants.map((actor) => {
          const update = updates.get(actor.memberId);
          if (!update || (update.moveSeq !== undefined && update.moveSeq <= actor.moveSeq)) return actor;
          const next = { ...actor, ...update };
          sample(next, message.serverTime);
          return next;
        }) };
    } else {
      if (!snapshot && message.controlSeq < state.controlSeq) return "stale";
      if (snapshot || message.layoutRevision !== state.layoutRevision) samples.clear();
      const members = new Set(message.participants.map((actor) => actor.memberId));
      for (const memberId of samples.keys()) if (!members.has(memberId)) samples.delete(memberId);
      const { playEvents, christmasDiscovery, ...roomState } = message;
      if (!snapshot && message.controlSeq > state.controlSeq) {
        if (status.roomPlay) newPlayEvents = playEvents;
        newChristmasDiscovery = christmasDiscovery;
      }
      state = { ...roomState, screenShares: screenSharesOf(message) };
      state.participants.forEach((actor) => sample(actor, message.serverTime));
    }
    const receivedAt = now();
    if (resetClock) {
      clockOffset = message.serverTime - receivedAt;
      clockTime = message.serverTime;
      clockLocalTime = receivedAt;
    } else {
      serverNow(receivedAt);
      clockOffset += (message.serverTime - receivedAt - clockOffset) * 0.1;
    }
    setStatus("connected", null, snapshot ? message : status);
    notify();
    newPlayEvents?.forEach(event => playListeners.forEach(listener => listener(event)));
    if (newChristmasDiscovery) christmasDiscoveryListeners.forEach(listener => listener(newChristmasDiscovery));
    return "applied";
  }
  function interpolate(memberId, time = now()) {
    const history = samples.get(memberId);
    if (!history?.length) return null;
    const target = serverNow(time) - INTERPOLATION_DELAY_MS;
    const latest = history.at(-1);
    if (target > latest.serverTime) return extrapolate(history.at(-2), latest, target - latest.serverTime);
    const after = history.find((entry) => entry.serverTime >= target);
    const before = [...history].reverse().find((entry) => entry.serverTime <= target) ?? history[0];
    if (after === before || after.serverTime <= before.serverTime || after.seat || before.seat) return after;
    // Limit the first step after a pause without moving the preceding stop in time.
    const start = before.locomotion === "idle" ? Math.max(before.serverTime, after.serverTime - MOVE_INTERVAL_MS) : before.serverTime;
    const alpha = Math.max(0, Math.min(1, (target - start) / (after.serverTime - start)));
    const deltaYaw = Math.atan2(Math.sin(after.yaw - before.yaw), Math.cos(after.yaw - before.yaw));
    return { ...after, locomotion: alpha < 1 ? before.locomotion : after.locomotion, yaw: before.yaw + deltaYaw * alpha,
      position: Object.fromEntries(["x", "y", "z"].map((axis) => [axis, before.position[axis] + (after.position[axis] - before.position[axis]) * alpha])) };
  }
  return {
    getState: () => state, getStatus: () => status, getChat: () => chat, getNearbyMedia: () => nearbyMedia, serverNow,
    getParticipant: memberId => samples.get(memberId)?.at(-1),
    subscribeNearbyMedia(listener) { nearbyMediaListeners.add(listener); return () => nearbyMediaListeners.delete(listener); },
    receiveNearbyMedia(message, receivedAt = Date.now()) {
      if (!status.nearbyMedia || status.status !== "connected" || message.roomId !== state.roomId ||
        message.roomEpoch !== state.roomEpoch || message.connectionGeneration !== state.connectionGeneration ||
        message.mediaSeq <= mediaSeq || message.layoutRevision < state.layoutRevision || message.controlSeq < state.controlSeq) return "stale";
      if (message.layoutRevision > state.layoutRevision || message.controlSeq > state.controlSeq) return "resync";
      // A heartbeat can only renew a complete, uninterrupted roster.
      if (!message.peers && (!nearbyMedia || message.mediaSeq !== mediaSeq + 1)) return "resync";
      mediaSeq = message.mediaSeq;
      nearbyMedia = { peers: message.peers ?? nearbyMedia.peers, mediaSeq, receivedAt };
      nearbyMediaListeners.forEach(listener => listener());
      return "applied";
    },
    subscribeChat(listener) { chatListeners.add(listener); return () => chatListeners.delete(listener); },
    subscribePlay(listener) { playListeners.add(listener); return () => playListeners.delete(listener); },
    subscribeChristmasDiscovery(listener) {
      christmasDiscoveryListeners.add(listener);
      return () => christmasDiscoveryListeners.delete(listener);
    },
    receiveChat(message, receivedAt) {
      if (!status.roomChat || (status.status !== "connected" && status.status !== "syncing") ||
        message.roomId !== state.roomId || message.roomEpoch !== state.roomEpoch ||
        message.connectionGeneration !== state.connectionGeneration) return false;
      const { messageId, senderId, displayName, text } = message;
      chat = [...chat, { messageId, senderId, displayName, text, receivedAt }];
      chatListeners.forEach((listener) => listener());
      return true;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    subscribeStatus(listener) { statusListeners.add(listener); return () => statusListeners.delete(listener); },
    setStatus, apply, interpolate, refresh: notify,
    clear(next = "idle") {
      state = EMPTY; samples.clear(); clockTime = null; clockOffset = 0;
      nearbyMedia = null; mediaSeq = -1;
      if (chat.length) {
        chat = [];
        chatListeners.forEach((listener) => listener());
      }
      setStatus(next, null, {}); notify();
    }
  };
}
