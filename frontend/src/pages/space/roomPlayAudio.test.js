import { listenToRoomPlaySounds } from "./roomPlayAudio.js";
import { CHRISTMAS_FIREWORK_ASCENT_MS, CHRISTMAS_GIFT_IGNITION_MS, PUNCH_CONTACT_MS } from "./roomPlayTiming.js";

let context, sources, emit, discover, ready, disconnect, disconnectDiscovery;
const originalFetch = globalThis.fetch;
const self = { memberId: "1", position: { x: 0, y: 0, z: 0 } };
const event = { kind: "PUNCH", actorId: "1", position: self.position };
beforeEach(() => {
  jest.spyOn(performance, "now").mockReturnValue(0);
  sources = [];
  ready = jest.fn(() => true);
  context = {
    state: "running", currentTime: 3, destination: {},
    createDynamicsCompressor: () => ({ threshold: {}, connect() {} }),
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBuffer: jest.fn((_, length, rate) => {
      const channel = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => channel };
    }),
    createBufferSource: () => {
      const source = { connect: gain => { source.gain = gain.gain; }, disconnect() {}, start: jest.fn(), stop: jest.fn() };
      sources.push(source);
      return source;
    },
    close: jest.fn().mockResolvedValue(), resume: jest.fn().mockResolvedValue(),
  };
  window.AudioContext = jest.fn(() => context);
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: false });
  disconnect = jest.fn();
  disconnectDiscovery = jest.fn();
});
afterEach(() => {
  delete window.AudioContext;
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

function listen(christmasConfiguration) {
  return listenToRoomPlaySounds({ connection: { ready }, store: {
    subscribePlay: listener => { emit = listener; return disconnect; },
    subscribeChristmasDiscovery: listener => { discover = listener; return disconnectDiscovery; },
    getState: () => ({ selfId: "1", participants: [self] }),
  } }, christmasConfiguration);
}

test("misses swish once, a connected punch adds a thump at contact, and only snow hits burst", () => {
  const stop = listen();
  try {
    emit(event);
    emit({ ...event, actorId: "2", targetId: "1" });
    emit({ ...event, kind: "SNOWBALL_THROW" });
    emit({ ...event, kind: "SNOWBALL_END" });
    emit({ ...event, kind: "SNOWBALL_END", targetId: "2" });
    expect(sources).toHaveLength(4);
    expect(sources.map(source => source.buffer.duration)).toEqual([0.14, 0.14, 0.16, 0.24]);
    expect(sources[0].buffer).toBe(sources[1].buffer);
    expect(sources[2].start).toHaveBeenCalledWith(3 + PUNCH_CONTACT_MS / 1000);
    expect(sources[3].start).toHaveBeenCalledWith(3);
  } finally { stop(); }
  expect(disconnect).toHaveBeenCalled();
  expect(sources.every(source => source.stop.mock.calls.length === 1)).toBe(true);
  expect(context.close).toHaveBeenCalled();
});

test("nearby play is quieter, distant play and events from an unready room stay silent", () => {
  const stop = listen();
  try {
    emit(event);
    emit({ ...event, actorId: "2", position: { x: 6, y: 0, z: 0 } });
    emit({ ...event, actorId: "2", position: { x: 20, y: 0, z: 0 } });
    ready.mockReturnValue(false);
    emit(event);
    expect(sources).toHaveLength(2);
    expect(sources[1].gain.value).toBeLessThan(sources[0].gain.value);
  } finally { stop(); }
});

test.each([false, true])("a first swing can wait for gesture activation unless muted in the meantime (%s)", async muted => {
  const stop = listen();
  let resume;
  context.state = "suspended";
  context.resume.mockImplementation(() => new Promise(resolve => { resume = resolve; }));
  document.dispatchEvent(new Event("pointerdown"));
  emit(event);
  expect(sources).toHaveLength(0);
  if (muted) stop();
  context.state = "running"; resume();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(sources).toHaveLength(muted ? 0 : 1);
  if (!muted) stop();
});


test("Christmas discoveries use a synthesized fallback while the recording loads", () => {
  const stop = listen({
    gifts: [{ id: "gift-1", ...self.position }],
    wantedSnowmen: [{ id: "snowman-wanted", x: 180, y: 0, z: 0 }]
  });
  try {
    discover("missing");
    discover("gift-1");
    discover("snowman-wanted");
    ready.mockReturnValue(false);
    discover("gift-1");
    expect(sources).toHaveLength(2);
    expect(sources[0].start).toHaveBeenCalledWith(3 + CHRISTMAS_GIFT_IGNITION_MS / 1000);
    expect(sources[1].start).toHaveBeenCalledWith(3);
    const { buffer } = sources[0];
    const ascent = CHRISTMAS_FIREWORK_ASCENT_MS / 1000;
    expect(buffer.duration).toBeCloseTo(ascent + 1.35);
    expect(sources[1].gain.value).toBeGreaterThan(0);
    expect(sources[1].gain.value).toBeLessThan(sources[0].gain.value);
    expect(sources[1].buffer).toBe(buffer);
    const samples = buffer.getChannelData(0);
    const peak = (start, end) => Math.max(...samples.slice(start * 24000, end * 24000).map(Math.abs));
    expect(peak(.3, .65)).toBeGreaterThan(.2);
    expect(peak(ascent, ascent + .1)).toBeGreaterThan(peak(.3, .65));
    expect(peak(ascent + .15, ascent + .8)).toBeGreaterThan(.05);
  } finally { stop(); }
  expect(disconnectDiscovery).toHaveBeenCalledTimes(1);
  expect(sources.every(source => source.stop.mock.calls.length === 1)).toBe(true);
});

test("uses the recorded firework once it has decoded", async () => {
  const bytes = new ArrayBuffer(8);
  const recording = { duration: 2.39 };
  globalThis.fetch.mockResolvedValue({
    ok: true, arrayBuffer: async () => bytes
  });
  context.decodeAudioData = jest.fn().mockResolvedValue(recording);
  const stop = listen({ gifts: [{ id: "gift-1", ...self.position }] });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    discover("gift-1");
    expect(globalThis.fetch).toHaveBeenCalledWith("/game-assets/christmas/firework.mp3", { signal: expect.any(AbortSignal) });
    expect(context.decodeAudioData).toHaveBeenCalledWith(bytes);
    expect(sources[0].buffer).toBe(recording);
  } finally { stop(); }
});
