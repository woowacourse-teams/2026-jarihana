import { createRoomConnection } from "./connection.js";
import { createRoomStore } from "./roomStore.js";

const snapshot = (extra = {}) => ({ type: "ROOM_SNAPSHOT", protocolVersion: 1, roomId: "42", roomEpoch: "epoch",
  connectionGeneration: "generation", layoutRevision: 1, controlSeq: 1, frameSeq: 1, serverTime: 1000, selfId: "1",
  participants: [], items: [], assets: {}, ...extra });
class Socket {
  static instances = [];
  constructor() { this.readyState = 0; this.bufferedAmount = 0; this.sent = []; Socket.instances.push(this); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  open() { this.readyState = 1; this.onopen(); }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
  close(code = 1006, reason = "") { this.readyState = 3; this.onclose?.({ code, reason }); }
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
let connection;
beforeEach(() => { jest.useFakeTimers(); Socket.instances = []; });
afterEach(() => { connection?.stop(); jest.useRealTimers(); });
async function setup() {
  const store = createRoomStore();
  const admission = jest.fn().mockResolvedValue({ token: "ticket", websocketUrl: "ws://localhost/ws" });
  connection = createRoomConnection({ groupId: "42", store, admission, Socket, random: () => 0.5 });
  connection.setLayoutRevision(1); connection.start(); await flush();
  const socket = Socket.instances[0]; socket.open(); socket.receive(snapshot());
  return { store, socket, admission };
}
test("auth goes in first frame; movement sequence survives a same-session resync", async () => {
  const { socket } = await setup();
  expect(socket.sent[0]).toEqual({ type: "AUTH_JOIN", protocolVersion: 1, token: "ticket", seatRefs: true, roomChat: true, nearbyMediaRoster: true, movementAck: true });
  connection.move({ x: 0, y: 0, z: 0, yaw: 0, locomotion: "idle" }, true);
  socket.receive(snapshot());
  connection.move({ x: 1, y: 0, z: 0, yaw: 0, locomotion: "walking" }, true);
  expect(socket.sent.filter((message) => message.type === "MOVE").map((message) => message.moveSeq)).toEqual([1, 2]);
});

test("movement receipts require negotiation and continue during resync without sending a MOVE", async () => {
  const { socket } = await setup();
  const frame = (frameSeq, extra = {}) => snapshot({ type: "MOVEMENT_FRAME", frameSeq, ...extra });
  socket.receive(frame(2));
  socket.receive(frame(4));
  expect(socket.sent).toHaveLength(1);
  socket.receive(snapshot({ movementAck: true, frameSeq: 4 }));
  socket.receive(frame(6, { connectionGeneration: "old" }));
  socket.receive(frame(8));
  expect(socket.sent).toHaveLength(1);
  socket.receive(frame(10, { controlSeq: 2 }));
  expect(socket.sent.at(-1).type).toBe("RESYNC");
  socket.receive(frame(12));
  socket.receive(frame(14));
  expect(socket.sent.filter(m => m.type === "MOVEMENT_ACK").map(m => m.frameSeq)).toEqual([10, 14]);
  expect(socket.sent.some(m => m.type === "MOVE")).toBe(false);
  socket.receive(snapshot({ movementAck: true, frameSeq: 14, controlSeq: 2 }));
  expect(connection.ready()).toBe(true);
});

test("nearby lists are private, ordered and discarded while waiting for resync", async () => {
  const { socket, store } = await setup();
  socket.receive(snapshot({ nearbyMedia: true }));
  const list = { ...snapshot(), type: "NEARBY_MEDIA", mediaSeq: 1,
    peers: [{ memberId: "2", sessionId: "media-2", publishing: true }] };
  socket.receive(list);
  expect(store.getNearbyMedia().peers).toEqual(list.peers);
  expect(store.getState()).not.toHaveProperty("peers");
  socket.receive({ ...list, mediaSeq: 2, controlSeq: 2 });
  expect(store.getStatus().status).toBe("syncing");
  expect(store.getNearbyMedia()).toBeNull();
  socket.receive({ ...list, mediaSeq: 3 });
  expect(store.getNearbyMedia()).toBeNull();
  socket.receive(snapshot({ nearbyMedia: true, controlSeq: 2 }));
  socket.receive({ ...list, mediaSeq: 4, controlSeq: 2 });
  expect(store.getNearbyMedia().mediaSeq).toBe(4);
});
test.each(["INVALID_MOVEMENT", "LAYOUT_MISMATCH", "SEATED"])("%s applies the recovery snapshot without closing the socket", async (code) => {
  const { socket, store, admission } = await setup();
  const close = jest.spyOn(socket, "close");
  connection.move({ x: 1, y: 0, z: 0, yaw: 0, locomotion: "walking" }, true);
  socket.receive({ type: "ERROR", code, message: code, retryable: false });
  expect(socket.sent.at(-1).type).toBe("RESYNC");
  expect(store.getStatus().status).toBe("syncing");
  const layoutRevision = code === "LAYOUT_MISMATCH" ? 2 : 1;
  socket.receive(snapshot({ layoutRevision, frameSeq: 3 }));
  expect(store.getState().frameSeq).toBe(3);
  expect(connection.ready()).toBe(layoutRevision === 1);
  connection.setLayoutRevision(layoutRevision);
  connection.move({ x: 0, y: 0, z: 0, yaw: 0, locomotion: "idle" }, true);
  expect(socket.sent.at(-1)).toMatchObject({ type: "MOVE", layoutRevision, moveSeq: 2 });
  expect(close).not.toHaveBeenCalled();
  expect(admission).toHaveBeenCalledTimes(1);
});
test.each(["error", "close"])("a rate limit delivered by %s retries after the server window", async (delivery) => {
  const { socket, store, admission } = await setup();
  if (delivery === "error") socket.receive({ type: "ERROR", code: "RATE_LIMITED", message: "RATE_LIMITED", retryable: false });
  else socket.close(4001, "RATE_LIMITED");
  expect(store.getStatus().status).toBe("reconnecting");
  expect(connection.ready()).toBe(false);
  jest.advanceTimersByTime(999); await flush();
  expect(admission).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
  const next = Socket.instances[1];
  next.open(); next.receive(snapshot({ connectionGeneration: "new" }));
  expect(connection.ready()).toBe(true);
  expect(connection.move({ x: 0.1, y: 0, z: 0, yaw: 0, locomotion: "running" })).toBe(true);
});
test("connection loss rejects pending action and reconnect does not replay it", async () => {
  const { socket, admission } = await setup();
  const pending = connection.command({ action: "TAKE", assetId: "cabinet", kind: "cookie" });
  const rejected = expect(pending).rejects.toMatchObject({ code: "DISCONNECTED" });
  socket.close(); await rejected;
  jest.advanceTimersByTime(500); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
  const next = Socket.instances[1]; next.open(); next.receive(snapshot({ connectionGeneration: "new" }));
  expect(next.sent.some((message) => message.type === "COMMAND")).toBe(false);
  socket.receive(snapshot({ connectionGeneration: "old" }));
  expect(connection.ready()).toBe(true);
});
test("layout mismatch blocks commands until geometry catches up", async () => {
  const { socket } = await setup();
  socket.receive(snapshot({ type: "ROOM_STATE", controlSeq: 2, layoutRevision: 2 }));
  await expect(connection.command({ action: "SIT", assetId: "removed", slot: 0 })).rejects.toMatchObject({ code: "LAYOUT_MISMATCH" });
  connection.setLayoutRevision(2); expect(connection.ready()).toBe(true);
});
test("unopened socket times out and obtains a fresh admission", async () => {
  const store = createRoomStore(); const admission = jest.fn().mockResolvedValue({ token: "ticket", websocketUrl: "ws://localhost/ws" });
  connection = createRoomConnection({ groupId: "42", store, admission, Socket, random: () => 0.5 });
  connection.start(); await flush(); jest.advanceTimersByTime(10500); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
});
test.each(["heartbeat", "resync", "auth", "transport"])("%s recovery does not wait for a stalled close event", async scenario => {
  const { socket, store, admission } = await setup();
  let stalled = socket;
  if (scenario === "auth") {
    socket.close(); jest.advanceTimersByTime(500); await flush();
    stalled = Socket.instances[1];
    stalled.open();
  }
  stalled.close = jest.fn(() => { stalled.readyState = 2; });
  if (scenario === "resync") connection.resync();
  if (scenario === "transport") stalled.onerror();
  const deadline = { heartbeat: 40000, resync: 2500, auth: 10000, transport: 1000 }[scenario];
  jest.advanceTimersByTime(deadline);
  expect(store.getStatus().status).toBe("reconnecting");
  expect(connection.ready()).toBe(false);
  expect(stalled.close).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(scenario === "auth" ? 1000 : 500); await flush();
  const next = Socket.instances.at(-1);
  expect(next).not.toBe(stalled);
  next.open(); next.receive(snapshot({ connectionGeneration: "new" }));
  stalled.receive(snapshot({ connectionGeneration: "old" }));
  stalled.onclose({ code: 4001, reason: "ACCESS_DENIED" });
  jest.advanceTimersByTime(5000); await flush();
  expect(admission).toHaveBeenCalledTimes(scenario === "auth" ? 3 : 2);
  expect(store.getState().connectionGeneration).toBe("new");
  expect(connection.ready()).toBe(true);
});

test("a ticket expiring while opening is replaced once even when the local clock is ahead", async () => {
  const { socket, admission } = await setup();
  admission.mockResolvedValue({ token: "new", expiresAt: Date.now() + 600, websocketUrl: "ws://localhost/ws" });
  socket.close(4004, "TRANSPORT_ERROR"); jest.advanceTimersByTime(500); await flush();
  jest.advanceTimersByTime(101);
  const stale = Socket.instances[1]; stale.open();
  expect(stale.sent).toEqual([]);
  jest.advanceTimersByTime(1000); await flush();
  const fresh = Socket.instances[2]; fresh.open();
  expect(fresh.sent[0]).toMatchObject({ type: "AUTH_JOIN", token: "new" });
  fresh.receive(snapshot());
  expect(connection.ready()).toBe(true);
});

test.each(["error", "close"])("a rejected join ticket gets one refresh via %s", async delivery => {
  const { socket, store, admission } = await setup();
  socket.close(); jest.advanceTimersByTime(500); await flush();
  const rejectTicket = current => {
    current.open();
    if (delivery === "error") current.receive({ type: "ERROR", code: "INVALID_TOKEN", message: "expired" });
    else current.close(4001, "INVALID_TOKEN");
  };
  rejectTicket(Socket.instances[1]);
  jest.advanceTimersByTime(1000); await flush();
  rejectTicket(Socket.instances[2]);
  jest.advanceTimersByTime(60000); await flush();
  expect(admission).toHaveBeenCalledTimes(3);
  expect(store.getStatus().error.code).toBe("INVALID_TOKEN");
});

test("membership loss stops retries and clears actors", async () => {
  const { socket, store, admission } = await setup();
  const close = jest.spyOn(socket, "close");
  socket.receive({ type: "ERROR", code: "ACCESS_DENIED", message: "입장 권한이 없어요", retryable: false });
  jest.advanceTimersByTime(60000); await flush();
  expect(admission).toHaveBeenCalledTimes(1); expect(store.getStatus().status).toBe("error");
  expect(store.getState().participants).toEqual([]);
  expect(close).toHaveBeenCalledWith();
});

test("terminal close reason retains layout upgrade guidance when ERROR cannot flush", async () => {
  const { socket, store, admission } = await setup();
  socket.close(4003, "LAYOUT_UPGRADE_REQUIRED");
  jest.advanceTimersByTime(60000); await flush();
  expect(store.getStatus().error).toMatchObject({ code: "LAYOUT_UPGRADE_REQUIRED", message: expect.stringContaining("기존 가구 배치는 선택한 테마의 기본 배치로 바뀌어요.") });
  expect(admission).toHaveBeenCalledTimes(1);
});

test("explicit leave is distinguished from recoverable transport loss", async () => {
  const { socket, store, admission } = await setup();
  const close = jest.spyOn(socket, "close"); connection.stop();
  jest.advanceTimersByTime(60000); await flush();
  expect(close).toHaveBeenCalledWith(1000, "LEAVE");
  expect(admission).toHaveBeenCalledTimes(1);
  expect(store.getStatus().status).toBe("idle");
});

test("missing recovery snapshot automatically reconnects and stale frames cannot resume input", async () => {
  const { socket, store, admission } = await setup();
  socket.receive({ type: "ERROR", code: "INVALID_MOVEMENT", message: "INVALID_MOVEMENT" });
  expect(socket.sent.at(-1).type).toBe("RESYNC");
  socket.receive(snapshot({ type: "ROOM_STATE", frameSeq: 2 }));
  expect(store.getStatus().status).toBe("syncing");
  expect(connection.move({ x: 1 }, true)).toBe(false);
  jest.advanceTimersByTime(3000); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
  const next = Socket.instances[1]; next.open(); next.receive(snapshot({ connectionGeneration: "new" }));
  expect(connection.ready()).toBe(true);
});

test.each(["INVALID_MOVEMENT", "ACCESS_EXPIRED"])("%s close automatically requests fresh admission", async (reason) => {
  const { socket, admission } = await setup();
  socket.close(4001, reason);
  jest.advanceTimersByTime(500); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
});

test("temporary 503 during recovery retries but permission loss stops", async () => {
  const { socket, admission, store } = await setup();
  admission.mockRejectedValueOnce({ status: 503, code: "REALTIME_UNAVAILABLE" });
  socket.close(); jest.advanceTimersByTime(500); await flush();
  expect(store.getStatus().status).toBe("reconnecting");
  jest.advanceTimersByTime(1000); await flush();
  expect(admission).toHaveBeenCalledTimes(3);
  admission.mockRejectedValue({ status: 403, code: "ACCESS_DENIED" });
  Socket.instances[1].close(); jest.advanceTimersByTime(2000); await flush();
  expect(store.getStatus().status).toBe("error");
  jest.advanceTimersByTime(60000); await flush();
  expect(admission).toHaveBeenCalledTimes(4);
});

test("disabled realtime does not retry a 503 indefinitely", async () => {
  const { socket, admission, store } = await setup();
  admission.mockRejectedValue({ status: 503, code: "REALTIME_DISABLED" });
  socket.close(); jest.advanceTimersByTime(500); await flush();
  jest.advanceTimersByTime(60000); await flush();
  expect(admission).toHaveBeenCalledTimes(2);
  expect(store.getStatus().error.code).toBe("REALTIME_DISABLED");
});

test("a closed socket cannot apply late state while waiting for retry", async () => {
  const { socket, store } = await setup();
  socket.close(); socket.receive(snapshot({ frameSeq: 100 }));
  expect(store.getStatus().status).toBe("reconnecting");
  expect(store.getState().frameSeq).toBe(1);
});

const chat = (extra = {}) => ({
  ...snapshot(), type: "ROOM_CHAT", messageId: "msg-1", senderId: "2", displayName: "두리", text: "안녕!", ...extra
});

test("chat is negotiated per socket, received only from its room and confirmed by the sender's echo", async () => {
  const { socket, store } = await setup();
  await expect(connection.sendChat("안녕")).rejects.toMatchObject({ code: "CHAT_UNAVAILABLE" });
  socket.receive(snapshot({ roomChat: true }));
  socket.receive(snapshot({ type: "ROOM_STATE", controlSeq: 2 }));
  const chatChanged = jest.fn();
  const sceneChanged = jest.fn();
  store.subscribeChat(chatChanged);
  store.subscribe(sceneChanged);
  const sent = connection.sendChat(" 안녕! ");
  const { commandId } = socket.sent.at(-1);
  expect(socket.sent.at(-1)).toMatchObject({ type: "CHAT_SEND", commandId, roomEpoch: "epoch",
    connectionGeneration: "generation", layoutRevision: 1, payload: { text: "안녕!" } });
  socket.receive(chat({ roomId: "43" }));
  socket.receive(chat({ roomEpoch: "old" }));
  socket.receive(chat({ connectionGeneration: "old" }));
  expect(store.getChat()).toEqual([]);
  socket.receive(chat());
  socket.receive(chat({ senderId: "1", messageId: "msg-2", commandId }));
  await expect(sent).resolves.toMatchObject({ type: "ROOM_CHAT", commandId });
  expect(store.getChat()).toEqual([
    { senderId: "2", messageId: "msg-1", displayName: "두리", text: "안녕!", receivedAt: expect.any(Number) },
    { senderId: "1", messageId: "msg-2", displayName: "두리", text: "안녕!", receivedAt: expect.any(Number) }
  ]);
  expect(chatChanged).toHaveBeenCalledTimes(2);
  expect(sceneChanged).not.toHaveBeenCalled();
});

test("invalid chat and rate limiting do not interrupt the room", async () => {
  const { socket, store } = await setup();
  socket.receive(snapshot({ roomChat: true }));
  for (const invalid of [" ", "첫째\n둘째", "가".repeat(201)]) {
    await expect(connection.sendChat(invalid)).rejects.toMatchObject({ code: "CHAT_INVALID_TEXT" });
  }
  expect(socket.sent.filter((message) => message.type === "CHAT_SEND")).toHaveLength(0);
  const sent = connection.sendChat("안녕!");
  socket.receive({ type: "COMMAND_RESULT", commandId: socket.sent.at(-1).commandId, success: false, code: "CHAT_RATE_LIMITED" });
  await expect(sent).rejects.toMatchObject({ code: "CHAT_RATE_LIMITED" });
  expect(store.getChat()).toEqual([]);
  expect(connection.ready()).toBe(true);
});

test("chat survives a reconnect without replay and is cleared when the visit ends", async () => {
  const { socket, store } = await setup();
  socket.receive(snapshot({ roomChat: true }));
  socket.receive(chat());
  const messages = store.getChat();
  const rejected = expect(connection.sendChat("연결 중")).rejects.toMatchObject({ code: "DISCONNECTED" });
  socket.close();
  await rejected;
  socket.receive(chat({ messageId: "late" }));
  jest.advanceTimersByTime(500); await flush();
  const next = Socket.instances[1];
  next.open(); next.receive(snapshot({ roomChat: true, connectionGeneration: "new" }));
  expect(store.getChat()).toBe(messages);
  expect(next.sent.some((message) => message.type === "CHAT_SEND")).toBe(false);
  connection.stop();
  expect(store.getChat()).toEqual([]);
  expect(store.getStatus().roomChat).toBe(false);
});
