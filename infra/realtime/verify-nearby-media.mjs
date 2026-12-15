import { createRequire } from "node:module";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import assert from "node:assert/strict";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");
const client = resolve(dirname(require.resolve("livekit-client")), "livekit-client.umd.js");
const secret = randomBytes(32).toString("hex");
const room = "nearby-" + randomUUID();
const config = readFileSync(new URL("./livekit-local.yaml", import.meta.url), "utf8").split("webhook:")[0]
  .replace("7880", "28370").replace("7881", "0").replace("7882", "28372");
const api = createServer((req, res) => {
  if (["/nearbyMedia.js", "/mediaElements.js"].includes(req.url)) {
    res.setHeader("Content-Type", "text/javascript");
    res.end(readFileSync(new URL("../../frontend/src/features/group-space/realtime" + req.url, import.meta.url)));
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end("<!doctype html><title>Local media test</title>");
});
const server = spawn(process.env.LIVEKIT_SERVER ?? "livekit-server", ["--config-body", config + "\nlogging:\n  level: error\n"], {
  env: { ...process.env, LIVEKIT_KEYS: "devkey: " + secret }, stdio: ["ignore", "inherit", "inherit"]
});
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function issue(sub) {
  const head = encode({ alg: "HS256", typ: "JWT" });
  const body = encode({ iss: "devkey", sub, exp: Math.floor(Date.now() / 1000) + 180,
    video: { roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: false,
      canPublishSources: ["camera", "microphone"] } });
  const data = head + "." + body;
  return data + "." + createHmac("sha256", secret).update(data).digest("base64url");
}
let browser;
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
async function openPeer(name) {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + api.address().port);
  await page.addScriptTag({ path: client });
  await page.evaluate(async ({ name, token }) => {
    const { createNearbyMedia } = await import("/nearbyMedia.js");
    const { Room, RoomEvent, RemoteTrackPublication } = window.LivekitClient;
    const peers = ["A", "B", "C", "C2"].map(sessionId => ({ memberId: sessionId, sessionId, publishing: sessionId === "A" }));
    let list, near, move, sync, meeting;
    let joins = 0;
    const media = [];
    const create = document.createElement.bind(document);
    document.createElement = (tag, ...args) => {
      const el = create(tag, ...args);
      if (el instanceof HTMLMediaElement) media.push(el);
      return el;
    };
    const subscriptions = [];
    const subscribe = RemoteTrackPublication.prototype.setSubscribed;
    RemoteTrackPublication.prototype.setSubscribed = function (value) {
      subscriptions.push([this.source, value]);
      return subscribe.call(this, value);
    };
    class ObservedRoom extends Room {
      constructor() {
        super();
        meeting = this;
        this.on(RoomEvent.Connected, () => joins++);
        this.on(RoomEvent.Reconnecting, () => joins++);
      }
    }
    function refresh() {
      list = { mediaSeq: (list?.mediaSeq ?? 0) + 1, receivedAt: Date.now(), peers };
      sync();
    }
    const runtime = {
      store: {
        getState: () => ({ selfId: name }),
        getParticipant: id => ({ position: { x: id === name ? 0 : id === near ? 20 : 20.25, y: 0, z: 0 } }),
        getStatus: () => ({ status: "connected", nearbyMedia: true }),
        getNearbyMedia: () => list,
        subscribeNearbyMedia: listener => { sync = listener; return () => {}; },
        subscribe: listener => { move = listener; return () => {}; },
        subscribeStatus: () => () => {}
      },
      connection: {
        ready: () => true,
        command: async ({ action }) => {
          if (action === "JOIN_NEARBY_MEDIA") refresh();
          return { data: { sessionId: name, livekitUrl: "ws://127.0.0.1:28370", token } };
        }
      }
    };
    const controller = window.controller = createNearbyMedia(runtime, async () => ({ Room: ObservedRoom, RoomEvent }));
    window.dispose = controller.observe();
    window.moveNear = sessionId => {
      near = sessionId;
      move({ type: "MOVEMENT_FRAME", selfId: name });
    };
    window.pauseUpdates = () => { refresh(); window.hold = true; };
    window.resumeUpdates = () => { window.hold = false; refresh(); };
    setInterval(() => { if (!window.hold) refresh(); }, 800);
    refresh();
    const activeMedia = () => media.filter(el => el.srcObject);
    window.playing = () => activeMedia().length === 2 && activeMedia().every(el => !el.paused && el.currentTime > 0 &&
      (el.tagName !== "AUDIO" || (!el.muted && el.volume === 0.25)));
    window.micSettings = () => {
      const publication = meeting.localParticipant.getTrackPublication("microphone");
      const { echoCancellation, noiseSuppression, autoGainControl } = publication.track.mediaStreamTrack.getSettings();
      return { sid: publication.trackSid, echoCancellation, noiseSuppression, autoGainControl };
    };
    window.detached = () => activeMedia().length === 0 && controller.getState().videos.length === 0;
    window.received = async () => {
      const pubs = [...(meeting?.remoteParticipants.get("A")?.trackPublications.values() ?? [])];
      const result = { audio: 0, video: 0, joins, subscriptions, state: meeting?.state,
        tracks: pubs.filter(pub => pub.track).length, enabled: pubs.filter(pub => pub.isEnabled).length,
        attached: activeMedia().length, playing: window.playing(),
        pausedAudio: activeMedia().filter(el => el.tagName === "AUDIO" && el.paused && el.muted).length };
      for (const pub of pubs) {
        const stats = await pub.track?.receiver.getStats();
        stats?.forEach(item => {
          if (item.type === "inbound-rtp") result[item.kind] += item.bytesReceived ?? 0;
        });
      }
      return result;
    };
  }, { name, token: issue(name) });
  return page;
}

const read = page => page.evaluate(() => window.received());
const move = (page, near) => page.evaluate(id => window.moveNear(id), near);
async function verify(near, far, previouslyAllowed) {
  await near.waitForFunction(() => window.playing(), null, { timeout: 13000 });
  // Allow in-flight RTP and trailing silence to drain before comparing counters.
  await delay(1800);
  const first = await read(near);
  const a = await read(far);
  await delay(600);
  const second = await read(near);
  const b = await read(far);
  console.log(JSON.stringify({ near: second, far: b }));
  for (const peer of [second, b]) {
    assert.equal(peer.state, "connected");
    assert.equal(peer.joins, 1);
    assert.deepEqual(peer.subscriptions.map(([source, on]) => on && source).sort(), ["camera", "microphone"]);
  }
  assert.ok(second.playing);
  assert.equal(b.attached, previouslyAllowed ? 1 : 0);
  assert.equal(b.pausedAudio, b.attached);
  for (const peer of [a, b]) {
    assert.equal(peer.tracks, previouslyAllowed ? 2 : 0);
    if (previouslyAllowed) assert.equal(peer.enabled, 0);
  }
  for (const kind of ["audio", "video"]) {
    assert.ok(second[kind] > first[kind], kind + " did not reach nearby peer");
    assert.equal(a[kind], b[kind], kind + " still reaching far peer");
  }
}
try {
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"] });
  await delay(800);
  assert.equal(server.exitCode, null);
  const [a, b, c] = await Promise.all(["A", "B", "C"].map(openPeer));
  // Both listeners request A. Only B has ever been near A from the publisher's perspective.
  await Promise.all([move(a, "B"), move(b, "A"), move(c, "A")]);
  await a.evaluate(async () => {
    await window.controller.toggleMicrophone();
    await window.controller.toggleCamera();
    if (window.controller.getState().error) throw new Error(window.controller.getState().error);
  });
  await verify(b, c, false);
  const initial = await a.evaluate(() => window.micSettings());
  assert.equal(initial.echoCancellation, true);
  for (const echoCancellation of [false, true]) {
    await a.evaluate(() => window.controller.toggleEchoCancellation());
    assert.deepEqual(await a.evaluate(() => window.micSettings()), { ...initial, echoCancellation });
  }
  await Promise.all([move(a, "C"), move(b, null)]);
  await verify(c, b, true);
  await Promise.all([move(a, "B"), move(b, "A"), move(c, null)]);
  await verify(b, c, true);
  await a.evaluate(() => window.pauseUpdates());
  await a.waitForFunction(() => window.controller.getState().paused, null, { timeout: 3500 });
  await b.waitForFunction(() => window.detached(), null, { timeout: 2000 });
  assert.equal((await read(b)).tracks, 0);
  await a.evaluate(() => window.resumeUpdates());
  await c.evaluate(() => window.dispose());
  await c.close();
  const rejoined = await openPeer("C2");
  await move(rejoined, "A");
  await verify(b, rejoined, false);
  console.log("PASS: first-contact permission, one subscription per track, pause, return, timeout and new session");
} finally {
  await Promise.allSettled(browser?.contexts().flatMap(c => c.pages().map(p => p.evaluate(() => window.dispose?.()))) ?? []);
  await browser?.close();
  api.close();
  server.kill("SIGKILL");
}
