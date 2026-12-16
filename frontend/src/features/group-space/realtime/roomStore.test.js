import { createRoomStore } from "./roomStore.js";
import { parseRoomMessage } from "./protocol.js";

export const actor = (id = "1", x = 0) => ({ memberId: id, displayName: `member ${id}`, avatarColor: "#536bd6",
  position: { x, y: 0, z: 0 }, yaw: 0, locomotion: "idle", seat: null, heldItemId: null, pose: "relaxed", emote: null });
export const snapshot = (extra = {}) => ({ type: "ROOM_SNAPSHOT", protocolVersion: 1, roomId: "42", roomEpoch: "epoch",
  connectionGeneration: "generation", layoutRevision: 1, controlSeq: 1, frameSeq: 1, serverTime: 1000, selfId: "1",
  participants: [actor(), actor("2")], items: [], assets: {}, ...extra });

test("late join preserves seated player, carried cookie, production and open storage", () => {
  const store = createRoomStore({ now: () => 1000 });
  const state = snapshot({ participants: [{ ...actor(), heldItemId: "cookie", seat: { assetId: "sofa", slot: 0,
    position: { x: 1, y: 0.34, z: 1 }, approach: { x: 1, y: 0, z: 2 }, yaw: 0 } }],
    items: [{ id: "cookie", kind: "cookie", holderId: "1", location: "HELD", position: { x: 1, y: 1, z: 1 }, assetId: null,
      slot: null, remaining: 0.75, velocity: null, startedAt: 0 }], assets: { storage: { open: true, on: true, wateredAt: 0, production: null } } });
  store.apply(parseRoomMessage(JSON.stringify(state)));
  expect(store.getState().participants[0].seat.slot).toBe(0);
  expect(store.getState().items[0].remaining).toBe(0.75);
  expect(store.getState().assets.storage.open).toBe(true);
});

test("room snapshots preserve every screen share and accept a legacy single projection", () => {
  const store = createRoomStore();
  const left = { assetId: "sofa", seatSlot: 0, shareId: "a", presenterMemberId: "1", status: "LIVE" };
  const right = { ...left, seatSlot: 1, shareId: "b", presenterMemberId: "2" };
  const apply = fields => store.apply(parseRoomMessage(JSON.stringify(snapshot(fields))));
  apply({ screenShare: null, screenShares: [left, right] });
  expect(store.getState().screenShares).toEqual([left, right]);
  apply({ screenShare: left });
  expect(store.getState().screenShares).toEqual([left]);
  apply({ screenShare: left, screenShares: [] });
  expect(store.getState().screenShares).toEqual([]);
});

test("speed-only movement capability persists until the next room snapshot", () => {
  const store = createRoomStore();
  const apply = fields => store.apply(parseRoomMessage(JSON.stringify(snapshot(fields))));
  apply({ speedOnlyMovement: true });
  apply({ type: "ROOM_STATE", controlSeq: 2 });
  expect(store.getStatus().speedOnlyMovement).toBe(true);
  apply({ connectionGeneration: "legacy" });
  expect(store.getStatus().speedOnlyMovement).toBe(false);
});

test("play actions appear once on a new room state and are never replayed from snapshots or movement", () => {
  const store = createRoomStore();
  const play = jest.fn();
  const unsubscribe = store.subscribePlay(play);
  const apply = fields => store.apply(parseRoomMessage(JSON.stringify(snapshot(fields))));
  const snow = { id: "shot1", actorId: "1", at: 1000, position: { x: 0, y: 1, z: 0 } };
  const start = { ...snow, kind: "SNOWBALL_THROW", velocity: { x: 0, y: 3, z: -5 } };
  const end = { ...snow, kind: "SNOWBALL_END", targetId: "2", at: 1320 };
  const punch = { ...snow, id: "p2", kind: "PUNCH", targetId: null };
  const update = { type: "ROOM_STATE", controlSeq: 2, playEvents: [start] };
  apply({ roomPlay: true, playEvents: [punch] });
  expect(store.getStatus().roomPlay).toBe(true);
  apply({ ...update, connectionGeneration: "old" });
  apply(update);
  apply(update);
  apply({ type: "MOVEMENT_FRAME", controlSeq: 2, frameSeq: 2 });
  apply({ type: "ROOM_STATE", controlSeq: 3, playEvents: [end, punch] });
  expect(play.mock.calls).toEqual([[start], [end], [punch]]);
  expect(store.getState()).not.toHaveProperty("playEvents");
  store.clear();
  apply({});
  expect(store.getStatus().roomPlay).toBe(false);
  apply(update);
  unsubscribe();
  apply({ roomPlay: true });
  apply(update);
  expect(play).toHaveBeenCalledTimes(3);
});

test("Christmas discoveries reach subscribers once without entering the room snapshot", () => {
  const store = createRoomStore();
  const discover = jest.fn();
  const unsubscribe = store.subscribeChristmasDiscovery(discover);
  const apply = fields => store.apply(parseRoomMessage(JSON.stringify(snapshot(fields))));
  apply({ christmasDiscovery: "gift-1" });
  const update = { type: "ROOM_STATE", controlSeq: 2, christmasDiscovery: "gift-1" };
  apply({ ...update, connectionGeneration: "old" });
  apply(update);
  apply(update);
  apply({ ...update, controlSeq: 3, christmasDiscovery: "snowman-wanted" });
  expect(discover.mock.calls).toEqual([["gift-1"], ["snowman-wanted"]]);
  expect(store.getState()).not.toHaveProperty("christmasDiscovery");
  unsubscribe();
  apply({ ...update, controlSeq: 4 });
  expect(discover).toHaveBeenCalledTimes(2);
});

test("seats from both wire shapes are read as furniture and slot references", () => {
  const seat = { assetId: "sofa", slot: 2 };
  const position = { x: 1, y: 0, z: 2 };
  const parse = (wireSeat) => parseRoomMessage(JSON.stringify(snapshot({
    participants: [{ ...actor(), position, seat: wireSeat, pose: "reading" }]
  }))).participants[0];
  expect(parse(seat)).toMatchObject({ seat, position, pose: "reading" });
  expect(parse({ ...seat, position: { x: 9, y: 8, z: 7 }, approach: position, yaw: 3 })).toEqual(parse(seat));
});

test.each(["SURFACE", "STORAGE"])("%s uses its furniture slot while accepting older wire coordinates", (location) => {
  const item = { id: "cup", kind: "cup", holderId: null, location, assetId: "cabinet", slot: 0,
    remaining: 0, velocity: null, startedAt: 0 };
  const parse = (wireItem) => parseRoomMessage(JSON.stringify(snapshot({ items: [wireItem] }))).items[0];
  expect(parse(item)).toEqual(item);
  expect(parse({ ...item, position: null })).toEqual(item);
  expect(parse({ ...item, position: { x: -9, y: 0, z: -8 } })).toEqual(item);
  expect(() => parse({ ...item, slot: null })).toThrow();
  expect(() => parse({ ...item, assetId: null })).toThrow();
});

test("stale control movement and old generations cannot undo new occupancy", () => {
  const store = createRoomStore(); store.apply(snapshot());
  store.apply(snapshot({ type: "ROOM_STATE", controlSeq: 3, participants: [actor("1", 5)] }));
  const frame = snapshot({ type: "MOVEMENT_FRAME", controlSeq: 2, frameSeq: 8, participants: [actor("1", -3)] });
  expect(store.apply(frame)).toBe("stale");
  expect(store.apply({ ...frame, controlSeq: 3, connectionGeneration: "previous" })).toBe("stale");
  expect(store.apply({ ...frame, controlSeq: 4 })).toBe("resync");
  expect(store.getState().participants[0].position.x).toBe(5);
});

test("full layout update removes departed players and old interpolation samples", () => {
  const store = createRoomStore(); store.apply(snapshot());
  store.apply(snapshot({ type: "ROOM_STATE", controlSeq: 4, layoutRevision: 2, participants: [actor("1", 8)] }));
  expect(store.interpolate("2")).toBeNull();
  expect(store.interpolate("1").position.x).toBe(8);
  expect(store.getStatus().layoutRevision).toBe(2);
});

test("duplicate timestamps interpolate finite positions and shortest yaw", () => {
  let time = 1000; const store = createRoomStore({ now: () => time });
  store.apply(snapshot());
  store.apply(snapshot({ type: "MOVEMENT_FRAME", frameSeq: 2, participants: [actor("2", 2)] }));
  time = 1100;
  expect(Number.isFinite(store.interpolate("2").position.x)).toBe(true);
  expect(() => parseRoomMessage('{"type":"ROOM_SNAPSHOT"}')).toThrow();
});

test("delayed packets do not rewind the server clock or freeze steady remote movement", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot());
  const move = (serverTime, x, frameSeq) => store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime, frameSeq,
    participants: [{ ...actor("2", x), locomotion: "walking" }] }));
  time = 1100; move(1100, 1, 2);
  time = 1249;
  const previousClock = store.serverNow();
  const previousPosition = store.interpolate("2").position.x;
  time = 1250; move(1200, 2, 3);
  expect(store.serverNow()).toBeGreaterThanOrEqual(previousClock);
  expect(store.interpolate("2").position.x).toBeGreaterThan(previousPosition);
  time = 1266;
  expect(store.interpolate("2").position.x).toBeGreaterThan(1.1);
});

test("stop animation follows the interpolated position instead of the newest packet", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [{ ...actor("2"), locomotion: "walking" }] }));
  time = 1100;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: 1100, frameSeq: 2, participants: [actor("2", 1)] }));
  time = 1200;
  expect(store.interpolate("2").position.x).toBeCloseTo(0.5);
  expect(store.interpolate("2").locomotion).toBe("walking");
  time = 1250;
  expect(store.interpolate("2").locomotion).toBe("idle");
});

test("same-room resync preserves clock continuity and clear allows a new clock", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot());
  time = 1200;
  const previous = store.serverNow();
  store.apply(snapshot({ serverTime: 1150 }));
  expect(store.serverNow()).toBe(previous);
  store.clear();
  store.apply(snapshot({ serverTime: 5000 }));
  expect(store.serverNow()).toBe(5000);
});

test("steady movement stays continuous with alternating 0 to 50ms packet delays", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot());
  const delays = [0, 40, 10, 50, 0, 30];
  let index = 1;
  let previous = 0;
  for (time = 1000; time < 7000; time += 10) {
    while (time >= 1000 + index * 100 + delays[index % delays.length]) {
      store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: 1000 + index * 100, frameSeq: index + 1,
        participants: [{ ...actor("2", index), locomotion: "walking" }] }));
      index += 1;
    }
    const position = store.interpolate("2").position.x;
    if (time > 1300) {
      expect(position).toBeGreaterThan(previous);
      expect(position - previous).toBeLessThanOrEqual(0.103);
    }
    previous = position;
  }
});

function moving(x, movedAt, moveSeq, extra = {}) {
  return { ...actor("2", x), locomotion: "walking", movedAt, moveSeq, ...extra };
}

test("interleaved movements and full room broadcasts never re-date another player's position", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  const receive = (at, message) => {
    time = at;
    store.apply(parseRoomMessage(JSON.stringify(snapshot({ serverTime: time, ...message }))));
  };
  const initial = moving(0, 1000, 0);
  receive(1000, { participants: [actor(), initial] });
  receive(1050, { type: "MOVEMENT_FRAME", frameSeq: 2, participants: [actor("1", 0.1)] });
  receive(1075, { type: "ROOM_STATE", frameSeq: 2, controlSeq: 2, participants: [actor(), { ...initial, pose: "reading" }] });
  receive(1125, { type: "MOVEMENT_FRAME", frameSeq: 3, controlSeq: 2, participants: [moving(0.3, 1100, 1)] });
  expect(store.getParticipant("2").pose).toBe("reading");
  expect(store.getParticipant("2").serverTime).toBe(1100);
  for (time = 1150; time <= 1250; time += 10) {
    expect(store.interpolate("2").position.x).toBeCloseTo((time - 1150) * 0.003);
  }
});

test("a delayed frame can extrapolate horizontal motion for at most 100ms without changing authoritative positions", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [moving(0, 1000, 0)] }));
  time = 1100;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: time, frameSeq: 2, participants: [moving(0.3, time, 1)] }));
  expect(store.interpolate("2", 1300).position.x).toBeCloseTo(0.45);
  expect(store.interpolate("2", 1350).position.x).toBeCloseTo(0.6);
  expect(store.interpolate("2", 1600).position.x).toBeCloseTo(0.6);
  expect(store.getParticipant("2").position.x).toBe(0.3);
  expect(store.getState().participants[0].position.x).toBe(0.3);
});

test.each([
  { locomotion: "idle" },
  { locomotion: "jumping" },
  { position: { x: 0.3, y: 0.1, z: 0 } },
  { position: { x: 2, y: 0, z: 0 } },
])("prediction stops on changes of movement, height or implausible speed: %j", extra => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [moving(0, 1000, 0)] }));
  time = 1100;
  const latest = moving(0.3, time, 1, extra);
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: time, frameSeq: 2, participants: [latest] }));
  expect(store.interpolate("2", 1300).position).toEqual(latest.position);
});

test("participant sequences ignore stale moves but allow corrections, seating and reconnects", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [moving(1, 1000, 8)] }));
  const receive = (type, seq, participant) => {
    time += 10;
    store.apply(snapshot({ type, serverTime: time, frameSeq: seq, participants: [participant] }));
  };
  receive("MOVEMENT_FRAME", 2, moving(9, 1010, 7));
  receive("MOVEMENT_FRAME", 3, moving(9, 1020, 8));
  expect(store.getState().participants[0].position.x).toBe(1);
  receive("ROOM_STATE", 4, moving(8, 1030, 8, { locomotion: "idle" }));
  expect(store.interpolate("2").position.x).toBe(8);
  receive("ROOM_STATE", 5, moving(3, 1030, 8, { seat: { assetId: "sofa", slot: 0 } }));
  expect(store.interpolate("2").position.x).toBe(3);
  receive("ROOM_STATE", 6, moving(4, 1050, 8, { locomotion: "idle" }));
  expect(store.interpolate("2").position.x).toBe(4);
  receive("ROOM_STATE", 7, moving(5, 1060, 0, { locomotion: "idle" }));
  receive("MOVEMENT_FRAME", 8, moving(5.1, 1070, 1));
  expect(store.interpolate("2").position.x).toBe(5);
  expect(store.getParticipant("2").position.x).toBe(5.1);
});

test("walking after a long idle interpolates only the new step", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [moving(0, time, 0, { locomotion: "idle" })] }));
  time = 9000;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: time, frameSeq: 2, participants: [moving(0.3, time, 1)] }));
  expect(store.interpolate("2").position.x).toBe(0);
  expect(store.interpolate("2", 9100).position.x).toBeCloseTo(0.15);
  expect(store.interpolate("2", 9150).position.x).toBeCloseTo(0.3);
});

test("starting again leaves the preceding stop at its accepted time", () => {
  let time = 1000;
  const store = createRoomStore({ now: () => time });
  store.apply(snapshot({ participants: [moving(0, time, 0)] }));
  time = 1100;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: time, frameSeq: 2,
    participants: [moving(0.3, time, 1, { locomotion: "idle" })] }));
  time = 1250;
  store.apply(snapshot({ type: "MOVEMENT_FRAME", serverTime: time, frameSeq: 3, participants: [moving(0.6, time, 2)] }));
  expect(store.interpolate("2").position.x).toBeCloseTo(0.3);
  expect(store.interpolate("2", 1350).position.x).toBeCloseTo(0.45);
});
