import { requestRoomAdmission } from "./api.js";
import { parseRoomMessage, ROOM_CHAT_MAX_LENGTH, RoomConnectionError } from "./protocol.js";

const TERMINAL_CLOSES = new Set([4001, 4002, 4003, 4400, 4401, 4403, 4409]);
const RECOVERABLE = new Set(["INVALID_MOVEMENT", "LAYOUT_MISMATCH", "SEATED"]);
const RETRYABLE = new Set(["ACCESS_EXPIRED", "STALE_CONNECTION", "OVERLOADED", "ROOM_CLOSED", "ROOM_FAILURE", "SERVER_RESTART", "REALTIME_UNAVAILABLE", "RATE_LIMITED"]);
const RATE_LIMIT_RETRY_MS = 1000;

export function createRoomConnection({ groupId, store, admission = requestRoomAdmission, Socket = WebSocket,
  now = Date.now, random = Math.random }) {
  let socket;
  let stopped = true;
  let generation = 0;
  let attempts = 0;
  let refreshedTicket = false;
  let retryTimer;
  let authTimer;
  let heartbeat;
  let resyncTimer;
  let abort;
  let lastReceived = 0;
  let lastMove = 0;
  let moveSeq = 0;
  let commandSeq = 0;
  let layoutRevision = null;
  let resyncPending = false;
  const pending = new Map();
  const prefix = `${now().toString(36)}-${random().toString(36).slice(2)}`;
  function context() {
    const state = store.getState();
    return { roomEpoch: state.roomEpoch, connectionGeneration: state.connectionGeneration, layoutRevision: state.layoutRevision };
  }
  function rejectPending(error) {
    for (const request of pending.values()) { clearTimeout(request.timer); request.reject(error); }
    pending.clear();
  }
  function settle(message) {
    const request = pending.get(message.commandId);
    if (!request) return;
    clearTimeout(request.timer); pending.delete(message.commandId);
    if (message.success === false) request.reject(new RoomConnectionError(message.code || "REJECTED", message.message || "지금은 할 수 없는 행동이에요."));
    else request.resolve(message);
  }
  function clearConnection() {
    clearTimeout(authTimer); clearTimeout(resyncTimer); clearInterval(heartbeat);
    resyncPending = false;
    rejectPending(new RoomConnectionError("DISCONNECTED", "연결을 복구하고 있어요. 이 동작은 처리 여부를 확인하지 못했어요."));
  }
  function send(value) {
    if (socket?.readyState !== 1) return false;
    socket.send(JSON.stringify(value));
    return true;
  }
  function schedule(minDelay = 0) {
    if (stopped) return;
    store.setStatus("reconnecting");
    clearTimeout(retryTimer);
    const delay = Math.min(15000, 500 * 2 ** Math.min(attempts++, 5)) * (0.8 + random() * 0.4);
    retryTimer = setTimeout(connect, Math.max(minDelay, delay));
  }
  function reconnect(activeSocket, delay = 0) {
    if (stopped || socket !== activeSocket) return;
    // WebSocket.close() can take longer than the recovery deadline. Retire this generation first.
    generation += 1;
    socket = null;
    clearConnection();
    schedule(delay);
    if (activeSocket.readyState < 2) activeSocket.close();
  }
  function finish(error) {
    stopped = true;
    generation += 1;
    abort?.abort(); clearTimeout(retryTimer); clearConnection();
    socket?.close();
    store.clear("error"); store.setStatus("error", error);
  }
  function resync() {
    if (stopped || socket?.readyState !== 1 || resyncPending) return;
    resyncPending = true;
    store.setStatus("syncing");
    send({ type: "RESYNC", ...context() });
    const activeSocket = socket;
    resyncTimer = setTimeout(() => reconnect(activeSocket), 2500);
  }
  async function connect() {
    const current = ++generation;
    abort = new AbortController();
    store.setStatus(attempts ? "reconnecting" : "connecting");
    try {
      const ticket = await admission(groupId, abort.signal);
      if (stopped || current !== generation) return;
      moveSeq = 0; lastMove = 0; resyncPending = false;
      socket = new Socket(ticket.websocketUrl);
      const activeSocket = socket;
      let joined = false;
      let movementAck = false;
      let receivedFrames = 0;
      function refreshTicket() {
        if (joined || refreshedTicket) return false;
        refreshedTicket = true;
        reconnect(activeSocket);
        return true;
      }
      authTimer = setTimeout(() => reconnect(activeSocket), 10000);
      const active = () => !stopped && current === generation && socket === activeSocket;
      activeSocket.onopen = () => {
        if (!active()) { activeSocket.close(); return; }
        // Only preempt once. A client clock ahead of the server must not trap us in a retry loop.
        if (ticket.expiresAt <= now() && refreshTicket()) return;
        send({ type: "AUTH_JOIN", protocolVersion: 1, token: ticket.token, seatRefs: true, roomChat: true, nearbyMediaRoster: true, movementAck: true });
        clearTimeout(authTimer);
        authTimer = setTimeout(() => reconnect(activeSocket), 10000);
        lastReceived = now();
        heartbeat = setInterval(() => {
          if (now() - lastReceived > 35000) { reconnect(activeSocket); return; }
          send({ type: "PING", ...context() });
        }, 10000);
      };
      activeSocket.onmessage = ({ data }) => {
        if (!active()) return;
        lastReceived = now();
        let message;
        try { message = parseRoomMessage(data); } catch (error) { finish(error); return; }
        if (["ROOM_SNAPSHOT", "ROOM_STATE", "MOVEMENT_FRAME"].includes(message.type)) {
          if (message.roomId !== String(groupId)) { finish(new RoomConnectionError("ROOM_MISMATCH", "공간 연결을 다시 확인해 주세요.")); return; }
          // Acknowledge receipt even during resync so the snapshot behind a waiting frame can arrive.
          if (movementAck && message.type === "MOVEMENT_FRAME" &&
              message.connectionGeneration === store.getState().connectionGeneration &&
              message.roomEpoch === store.getState().roomEpoch) {
            receivedFrames += 1;
            if (receivedFrames % 2 === 0) send({ type: "MOVEMENT_ACK", ...context(), frameSeq: message.frameSeq });
          }
          if (resyncPending && message.type !== "ROOM_SNAPSHOT") return;
          if (message.type === "ROOM_SNAPSHOT") {
            clearTimeout(authTimer); clearTimeout(resyncTimer); attempts = 0; resyncPending = false;
            movementAck = message.movementAck === true;
            joined = true; refreshedTicket = false;
          }
          const result = store.apply(message);
          if (result === "resync") resync();
        } else if (message.type === "NEARBY_MEDIA") {
          if (!resyncPending && store.receiveNearbyMedia(message, now()) === "resync") resync();
        } else if (message.type === "ROOM_CHAT") {
          if (store.receiveChat(message, now()) && message.senderId === store.getState().selfId) settle(message);
        } else if (message.type === "COMMAND_RESULT") {
          settle(message);
        } else if (message.type === "ERROR") {
          if (message.code === "INVALID_TOKEN" && refreshTicket()) return;
          if (RECOVERABLE.has(message.code)) { resync(); return; }
          const error = new RoomConnectionError(message.code, message.message);
          if (message.retryable || RETRYABLE.has(message.code)) {
            reconnect(activeSocket, message.code === "RATE_LIMITED" ? RATE_LIMIT_RETRY_MS : 0);
          }
          else finish(error);
        } else if (message.type === "ROOM_CLOSED") {
          finish(new RoomConnectionError(message.code || "ROOM_CLOSED", message.message || "공간이 종료됐어요."));
        }
      };
      activeSocket.onclose = ({ code, reason }) => {
        if (!active()) return;
        if (reason === "INVALID_TOKEN" && refreshTicket()) return;
        if (TERMINAL_CLOSES.has(code) && !RECOVERABLE.has(reason) && !RETRYABLE.has(reason)) {
          const failure = /^[A-Z_]{1,80}$/.test(reason ?? "") ? reason : code === 4002 ? "CONNECTION_REPLACED" : "ACCESS_DENIED";
          finish(new RoomConnectionError(failure, "연결이 종료됐어요. 입장 상태를 확인해 주세요."));
        }
        else reconnect(activeSocket, reason === "RATE_LIMITED" ? RATE_LIMIT_RETRY_MS : 0);
      };
      activeSocket.onerror = () => {
        if (!active()) return;
        // Allow the close event to carry a terminal reason before falling back to a retry.
        clearTimeout(authTimer);
        authTimer = setTimeout(() => reconnect(activeSocket), 1000);
        activeSocket.close();
      };
    } catch (error) {
      if (stopped || current !== generation || error?.name === "AbortError") return;
      if ([400, 401, 403, 404, 409].includes(error?.status) || error?.code === "REALTIME_DISABLED") finish(error);
      else schedule();
    }
  }
  function ready() { return !resyncPending && store.getStatus().status === "connected" && layoutRevision === store.getState().layoutRevision && socket?.readyState === 1; }
  function request(type, payload) {
    if (pending.size >= 16 || socket.bufferedAmount > 131072) return Promise.reject(new RoomConnectionError("BUSY", "앞선 동작을 처리하고 있어요."));
    const commandId = `${prefix}-${++commandSeq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(commandId);
        reject(new RoomConnectionError("TIMEOUT", type === "CHAT_SEND" ? "메시지 전송 여부를 확인하지 못했어요." : "동작 결과를 확인하지 못했어요. 현재 상태를 다시 확인해 주세요."));
        if (type === "COMMAND") resync();
      }, 5000);
      pending.set(commandId, { resolve, reject, timer });
      send({ type, ...context(), commandId, payload });
    });
  }
  return {
    start() { if (!stopped) return; stopped = false; attempts = 0; refreshedTicket = false; void connect(); },
    stop() { stopped = true; generation += 1; abort?.abort(); clearTimeout(retryTimer); clearConnection(); socket?.close(1000, "LEAVE"); store.clear(); },
    ready,
    layoutMatches: () => layoutRevision === store.getState().layoutRevision,
    setLayoutRevision(value) { if (value === layoutRevision) return; layoutRevision = value; store.refresh(); },
    move(payload, force = false) {
      if (!ready() || socket.bufferedAmount > 65536 || (!force && now() - lastMove < 100)) return false;
      lastMove = now(); return send({ type: "MOVE", ...context(), moveSeq: ++moveSeq, payload });
    },
    command(payload) {
      if (!ready()) return Promise.reject(new RoomConnectionError(store.getStatus().status === "connected" ? "LAYOUT_MISMATCH" : "NOT_READY", "공간에 연결하고 있어요. 잠시 뒤 다시 시도해 주세요."));
      return request("COMMAND", payload);
    },
    sendChat(value) {
      const text = typeof value === "string" ? value.trim() : "";
      if (!text || text.length > ROOM_CHAT_MAX_LENGTH || /[\r\n\u2028\u2029]/u.test(text)) {
        return Promise.reject(new RoomConnectionError("CHAT_INVALID_TEXT"));
      }
      if (!store.getStatus().roomChat || store.getStatus().status !== "connected" || socket?.readyState !== 1) {
        return Promise.reject(new RoomConnectionError("CHAT_UNAVAILABLE"));
      }
      return request("CHAT_SEND", { text });
    },
    resync
  };
}
