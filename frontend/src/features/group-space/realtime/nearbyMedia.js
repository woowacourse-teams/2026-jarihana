import { clearMediaElement, createMediaElement } from "./mediaElements.js";

const MAX_LIST_AGE_MS = 2000;
const DEVICE_TIMEOUT_MS = 6000;
const RANGE_METERS = 20;
const MAX_FLOOR_DIFFERENCE = 0.6;
const FULL_VOLUME_METERS = 3;
const MIN_VOLUME = 0.25;
const DEVICE_NAMES = { camera: "웹캠", microphone: "마이크" };
const MICROPHONE_VOLUME_KEY = "clubhouse-microphone-volume";
const CONVERSATION_VOLUME_KEY = "clubhouse-conversation-volume";

function savedVolume(key) {
  try {
    const value = window.localStorage.getItem(key);
    if (value !== null && Number.isFinite(Number(value))) return Math.min(100, Math.max(0, Number(value)));
  } catch { /* Preferences might not be available. */ }
  return 100;
}

function persistVolume(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* Keep the preference for this visit. */ }
}

function openMicrophoneContext() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return null;
  try {
    const context = new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => {});
    return context;
  } catch { return null; }
}

function replaceMicrophoneSource(device, track) {
  const source = device.context.createMediaStreamSource(new MediaStream([track]));
  source.connect(device.gain);
  device.source?.disconnect();
  device.source = source;
}

const ECHO_KEY = "clubhouse-microphone-echo-cancellation";

function savedEchoCancellation() {
  try { return window.localStorage.getItem(ECHO_KEY) !== "false"; } catch { return true; }
}

function microphoneOptions(echoCancellation) {
  return { echoCancellation, noiseSuppression: true, autoGainControl: true };
}

function sameVideos(previous, next) {
  return previous.length === next.length && next.every(({ memberId, video }, index) =>
    previous[index].memberId === memberId && previous[index].video === video);
}

export function createNearbyMedia(runtime, loadSdk = () => import("livekit-client")) {
  const store = runtime?.store;
  const listeners = new Set();
  const devices = { camera: null, microphone: null };
  const remote = new Map();
  let session = null;
  let observing = false;
  let expiryTimer;
  let audioMuted = false;
  let microphoneVolume = savedVolume(MICROPHONE_VOLUME_KEY);
  let conversationVolume = savedVolume(CONVERSATION_VOLUME_KEY);
  let echoCancellation = savedEchoCancellation();
  let echoError = null;
  let localPosition = null;
  let error = null;
  let blockedPeers = null;
  let neighbors = [];
  let state;

  function enabled() {
    return Boolean(store?.getStatus().nearbyMedia && store.getStatus().status === "connected");
  }
  function activeRoster() {
    const list = store?.getNearbyMedia();
    return enabled() && runtime.connection.ready() && list && (!session || (list.mediaSeq > session.initialMediaSeq &&
      Date.now() - list.receivedAt < MAX_LIST_AGE_MS)) ? list.peers : null;
  }
  function nearby() {
    return activeRoster() ? neighbors : [];
  }
  function signature() { return nearby().filter(peer => peer.publishing).map(peer => peer.sessionId).sort().join(","); }
  function notify() {
    const localVideo = devices.camera?.video ?? null;
    const videos = [...remote.values()].filter(item => item.source === "camera")
      .map(item => ({ memberId: item.memberId, video: item.element }));
    if (localVideo) videos.push({ memberId: store.getState().selfId, video: localVideo });
    const next = { enabled: enabled(), camera: Boolean(devices.camera?.published), microphone: Boolean(devices.microphone?.published),
      microphoneVolume, conversationVolume,
      microphoneGainAvailable: Boolean(window.AudioContext ?? window.webkitAudioContext) &&
        (!devices.microphone?.published || Boolean(devices.microphone?.output)),
      echoCancellation, echoPending: Boolean(devices.microphone?.changingEcho), echoError,
      cameraPending: Boolean(devices.camera && !devices.camera.published),
      microphonePending: Boolean(devices.microphone && !devices.microphone.published),
      paused: Boolean(session?.paused), audioBlocked: [...remote.values()].some(item => item.blocked), audioMuted,
      error: error?.message ?? null, errorDevice: error?.device ?? null, errorPermissionDenied: Boolean(error?.permissionDenied), localVideo, videos };
    if (state && sameVideos(state.videos, videos)) next.videos = state.videos;
    if (state && Object.keys(next).every(key => state[key] === next[key])) return;
    state = next;
    listeners.forEach(listener => listener());
  }
  function release(sessionId) {
    if (sessionId) void runtime.connection.command({ action: "LEAVE_NEARBY_MEDIA", sessionId }).catch(() => {});
  }
  function removeRemote(key) {
    clearMediaElement(remote.get(key)?.element);
    remote.delete(key);
  }
  function stopDevice(kind) {
    const device = devices[kind];
    devices[kind] = null;
    if (!device) return;
    device.track?.stop();
    device.source?.disconnect();
    if (device.context) void device.context.close().catch(() => {});
    device.output?.stop();
    clearMediaElement(device.video);
    const publishedTrack = device.localTrack ?? device.output ?? device.track;
    if (publishedTrack && session?.room) void session.room.localParticipant.unpublishTrack(publishedTrack).catch(() => {});
  }
  function close(failure = null) {
    clearTimeout(expiryTimer);
    const previous = session;
    if (failure) {
      const pending = Object.keys(devices).filter(kind => devices[kind] && !devices[kind].published);
      error = { message: failure, device: pending.length === 1 ? pending[0] : null };
    }
    if (previous?.connected) previous.room.localParticipant.setTrackSubscriptionPermissions(false, []);
    stopDevice("camera");
    stopDevice("microphone");
    session = null;
    for (const key of remote.keys()) removeRemote(key);
    if (previous) {
      release(previous.sessionId);
      if (previous.room) void previous.room.disconnect().catch(() => {});
    }
    if (failure) blockedPeers = signature();
    notify();
  }
  function position(memberId) {
    const actor = store.getParticipant(memberId);
    if (actor?.seat) return runtime.seatPosition?.(actor.seat);
    if (actor?.position && localPosition && memberId === store.getState().selfId) return localPosition;
    return actor?.position;
  }
  function floor(point) {
    return runtime.floorHeight ? runtime.floorHeight(point) : point.y;
  }
  function updateNeighbors() {
    const peers = store.getNearbyMedia()?.peers;
    if (!peers?.length && !neighbors.length) return false;
    const selfId = store.getState().selfId;
    const sending = peers?.some(peer => peer.memberId === selfId && peer.publishing);
    const self = position(selfId);
    const height = self && floor(self);
    const next = !Number.isFinite(height) ? [] : (peers ?? []).filter(peer => {
      if (peer.memberId === selfId || (!sending && !peer.publishing)) return false;
      const other = position(peer.memberId);
      if (!other) return false;
      const distance = Math.hypot(self.x - other.x, self.z - other.z);
      if (!Number.isFinite(distance) || distance > RANGE_METERS) return false;
      const otherHeight = floor(other);
      return Number.isFinite(otherHeight) && Math.abs(height - otherHeight) <= MAX_FLOOR_DIFFERENCE;
    });
    if (next.length === neighbors.length && next.every((peer, i) => peer === neighbors[i])) return false;
    neighbors = next;
    return true;
  }
  function updateVolume(item, listener) {
    const speaker = position(item.memberId);
    const distance = listener && speaker ? Math.hypot(listener.x - speaker.x, listener.z - speaker.z) : Infinity;
    const proximity = (RANGE_METERS - distance) / (RANGE_METERS - FULL_VOLUME_METERS);
    const distanceVolume = distance <= RANGE_METERS ? MIN_VOLUME + (1 - MIN_VOLUME) * Math.min(1, proximity) : 0;
    const volume = distanceVolume * conversationVolume / 100;
    if (item.element.volume !== volume) item.element.volume = volume;
  }
  async function playAudio(item) {
    if (item.suspended) return;
    updateVolume(item, position(store.getState().selfId));
    item.element.muted = audioMuted || conversationVolume === 0;
    try { await item.element.play(); item.blocked = false; } catch { item.blocked = !item.suspended; }
    if (remote.get(item.key) === item) notify();
  }
  function applyPermissions() {
    if (!session?.connected) return;
    const roster = position(store.getState().selfId) ? activeRoster() : null;
    const peers = roster ? neighbors : [];
    // Distance pauses reception. A missing position or expired roster clears the grant.
    const allowed = new Set(peers.map(peer => peer.sessionId));
    const distantSpeakers = new Set();
    for (const { sessionId, memberId, publishing } of roster ?? []) {
      if (allowed.has(sessionId) || !session.allowed.has(sessionId) || !position(memberId)) continue;
      allowed.add(sessionId);
      if (publishing) distantSpeakers.add(sessionId);
    }
    const publishing = new Map(peers.filter(peer => peer.publishing).map(peer => [peer.sessionId, peer]));
    if (allowed.size !== session.allowed.size || [...allowed].some(id => !session.allowed.has(id))) {
      session.room.localParticipant.setTrackSubscriptionPermissions(false,
        [...allowed].map(participantIdentity => ({ participantIdentity, allowAll: true })));
      session.allowed = allowed;
    }
    for (const participant of session.room.remoteParticipants.values()) {
      const peer = publishing.get(participant.identity);
      for (const publication of participant.trackPublications.values()) {
        if (!Object.hasOwn(DEVICE_NAMES, publication.source)) continue;
        if (!peer) {
          if (publication.isDesired && publication.isEnabled) publication.setEnabled(false);
          continue;
        }
        if (!publication.isDesired) publication.setSubscribed(true);
        if (!publication.isEnabled) publication.setEnabled(true);
        // A track can arrive before the roster, or survive a brief change of distance.
        if (publication.track) receiveTrack(publication.track, publication, peer);
      }
    }
    for (const [key, item] of remote) {
      if (publishing.has(item.sessionId)) continue;
      if (item.source !== "microphone" || !distantSpeakers.has(item.sessionId)) {
        removeRemote(key);
      } else if (!item.suspended) {
        // Keep the same playback pipeline for this track while LiveKit stops delivery.
        item.suspended = true;
        item.blocked = false;
        item.element.muted = true;
        item.element.pause();
      }
    }
  }
  function receiveTrack(track, publication, peer) {
    if (!peer || peer.memberId === store.getState().selfId || !Object.hasOwn(DEVICE_NAMES, publication.source)) return;
    const key = `${peer.sessionId}:${publication.source}`;
    const existing = remote.get(key);
    if (existing?.track === track) {
      if (existing.suspended) {
        existing.suspended = false;
        void playAudio(existing);
      }
      return;
    }
    removeRemote(key);
    const element = createMediaElement(track.mediaStreamTrack);
    const item = { key, element, memberId: peer.memberId, sessionId: peer.sessionId, source: publication.source, track, blocked: false };
    remote.set(key, item);
    if (track.kind === "audio") void playAudio(item);
    else void element.play().catch(() => {
      if (remote.get(key) !== item) return;
      removeRemote(key);
      error = { message: "주변 영상을 재생할 수 없어요. 웹캠을 다시 켜 달라고 요청해 주세요." };
      notify();
    });
    notify();
  }
  async function connect(current) {
    try {
      const { data } = await runtime.connection.command({ action: "JOIN_NEARBY_MEDIA" });
      if (session !== current) { release(data?.sessionId); return null; }
      if (!data?.sessionId || !data.token || !data.livekitUrl) throw new Error("missing media grant");
      current.sessionId = data.sessionId;
      sync();
      if (session !== current) return null;
      const { Room, RoomEvent } = await loadSdk();
      if (session !== current) return null;
      const room = new Room();
      current.room = room;
      room.on(RoomEvent.Disconnected, () => {
        current.connected = false;
        if (session === current) close("영상·음성 연결이 종료됐어요. 장치를 다시 켜 주세요.");
      });
      room.on(RoomEvent.Reconnecting, () => {
        if (session === current) close("영상·음성 연결을 잃었어요. 아지트 연결 후 장치를 다시 켜 주세요.");
      });
      room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (session !== current) return;
        const peer = nearby().find(candidate => candidate.sessionId === participant.identity && candidate.publishing);
        receiveTrack(track, publication, peer);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
        const key = `${participant.identity}:${publication.source}`;
        if (session === current && remote.get(key)?.track === track) { removeRemote(key); notify(); }
      });
      room.on(RoomEvent.TrackPublished, () => { if (session === current) applyPermissions(); });
      room.on(RoomEvent.ParticipantConnected, () => { if (session === current) applyPermissions(); });
      await room.connect(data.livekitUrl, data.token, { autoSubscribe: false });
      if (session !== current) { await room.disconnect(); return null; }
      // The signaling channel must be open before sending permissions. No device publishes before this resolves.
      room.localParticipant.setTrackSubscriptionPermissions(false, []);
      current.allowed = new Set();
      current.connected = true;
      applyPermissions();
      notify();
      return current;
    } catch (failure) {
      if (session === current) close(failure.code ? failure.message : "영상·음성 서버에 연결하지 못했어요. 다시 시도해 주세요.");
      return null;
    }
  }
  function join() {
    if (session) return session.promise;
    const current = { lastListAt: Date.now(), paused: false, initialMediaSeq: store.getNearbyMedia()?.mediaSeq ?? -1 };
    session = current;
    current.promise = connect(current);
    return current.promise;
  }
  function sync() {
    if (!observing) return;
    const { status, nearbyMedia } = store.getStatus();
    if (!nearbyMedia || (status !== "connected" && status !== "syncing")) { close(); return; }
    const syncing = status === "syncing" || !runtime.connection.ready();
    if (syncing && !session) return;
    if (session) {
      const now = Date.now();
      // A suspended tab may receive queued messages before its timer fires.
      if (now - session.lastListAt >= DEVICE_TIMEOUT_MS) {
        close(devices.camera || devices.microphone
          ? "주변 사람의 위치를 확인하지 못해 웹캠과 마이크를 껐어요. 사용할 장치를 다시 켜 주세요."
          : "주변 사람의 위치를 확인하지 못해 대화 연결을 종료했어요. 알림을 닫으면 다시 연결을 시도해요.");
        return;
      }
      const list = store.getNearbyMedia();
      const currentList = list && list.mediaSeq > session.initialMediaSeq;
      if (currentList) session.lastListAt = list.receivedAt;
      const age = now - session.lastListAt;
      // A snapshot clears the roster. Keep capture paused until the same connection supplies a fresh list.
      const paused = syncing || (session.paused && !currentList) || age >= MAX_LIST_AGE_MS;
      clearTimeout(expiryTimer);
      expiryTimer = setTimeout(sync, (paused ? DEVICE_TIMEOUT_MS : MAX_LIST_AGE_MS) - age);
      applyPermissions();
      if (paused !== session.paused) {
        session.paused = paused;
        for (const device of Object.values(devices)) {
          if (device?.track) device.track.enabled = !paused;
          if (device?.output) device.output.enabled = !paused;
        }
      }
    } else {
      const publishers = signature();
      if (!publishers) blockedPeers = null;
      else if (publishers !== blockedPeers) void join();
    }
    notify();
  }
  function watchDevice(kind, device) {
    const track = device.track;
    track.addEventListener("ended", () => {
      if (devices[kind] !== device || device.track !== track) return;
      stopDevice(kind);
      error = { device: kind, message: DEVICE_NAMES[kind] + " 연결이 끝났어요. 장치를 확인하고 다시 켜 주세요." };
      sync();
    }, { once: true });
  }
  async function toggleEchoCancellation() {
    const mic = devices.microphone;
    if (mic && (!mic.published || mic.changingEcho || session.paused)) return;
    const next = !echoCancellation;
    echoError = null;
    if (mic) {
      mic.changingEcho = true;
      notify();
      const localTrack = mic.localTrack;
      try {
        // Restart the same input. Chromium can accept applyConstraints without changing the echo canceller.
        const deviceId = mic.track.getSettings().deviceId;
        const options = { ...microphoneOptions({ exact: next }), deviceId: deviceId ? { exact: deviceId } : { ideal: "default" } };
        if (mic.output) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: options });
          const input = stream.getAudioTracks()[0];
          if (devices.microphone !== mic) {
            input?.stop();
            return;
          }
          if (!input) throw new Error("missing replacement input");
          input.enabled = !session.paused;
          try { replaceMicrophoneSource(mic, input); } catch (failure) { input.stop(); throw failure; }
          mic.track.stop();
          mic.track = input;
        } else {
          await localTrack.restartTrack(options);
          if (devices.microphone !== mic) {
            localTrack.mediaStreamTrack.stop();
            return;
          }
          mic.track = localTrack.mediaStreamTrack;
        }
        mic.track.enabled = !session.paused;
        if (mic.track.getSettings().echoCancellation !== next) throw new Error("echo setting unavailable");
        watchDevice("microphone", mic);
      } catch {
        if (devices.microphone === mic) {
          stopDevice("microphone");
          echoError = "에코 제거를 바꾸지 못해 마이크를 껐어요. 마이크를 다시 켜 주세요.";
          notify();
        }
        return;
      }
      mic.changingEcho = false;
    }
    echoCancellation = next;
    try { window.localStorage.setItem(ECHO_KEY, String(next)); } catch { /* Keep the preference for this visit. */ }
    notify();
  }
  async function toggleDevice(kind) {
    if (devices[kind]) { stopDevice(kind); sync(); return; }
    if (!observing || session?.paused || !enabled() || !runtime.connection.ready()) return;
    blockedPeers = null;
    error = null;
    const device = { context: kind === "microphone" ? openMicrophoneContext() : null };
    devices[kind] = device;
    notify();
    try {
      const stream = await navigator.mediaDevices.getUserMedia(kind === "camera" ? {
        audio: false, video: { width: { ideal: 480, max: 480 }, height: { ideal: 360, max: 360 }, frameRate: { ideal: 15, max: 15 } }
      } : { video: false, audio: microphoneOptions(echoCancellation) });
      if (devices[kind] !== device) { stream.getTracks().forEach(track => track.stop()); return; }
      device.track = kind === "camera" ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
      if (!device.track) {
        stream.getTracks().forEach(track => track.stop());
        throw new Error("missing capture track");
      }
      watchDevice(kind, device);
      if (kind === "microphone") {
        if (device.context?.state === "running") {
          try {
            const destination = device.context.createMediaStreamDestination();
            device.output = destination.stream.getAudioTracks()[0];
            device.gain = device.context.createGain();
            device.gain.gain.value = microphoneVolume / 100;
            replaceMicrophoneSource(device, device.track);
            device.gain.connect(destination);
          } catch {
            device.output?.stop();
            device.output = null;
          }
        }
        if (device.context && !device.output) {
          void device.context.close().catch(() => {});
          device.context = null;
        }
        if (!device.output && microphoneVolume < 100) {
          // Do not publish the unattenuated input when the selected gain cannot be applied.
          stopDevice(kind);
          error = { device: kind, message: "마이크 음량을 적용할 수 없어 송출하지 않았어요. 음량을 100%로 바꾸고 다시 켜 주세요." };
          sync();
          return;
        }
        const applied = device.track.getSettings?.().echoCancellation;
        echoError = null;
        if (typeof applied === "boolean" && applied !== echoCancellation) {
          echoCancellation = applied;
          error = { message: "브라우저가 에코 제거 설정을 적용하지 못했어요. 통화 설정을 확인해 주세요." };
        }
      }
      const current = await join();
      if (!current || devices[kind] !== device || session !== current) return;
      const outbound = device.output ?? device.track;
      if (current.paused) device.track.enabled = outbound.enabled = false;
      const publication = await current.room.localParticipant.publishTrack(outbound, { source: kind });
      device.localTrack = publication?.track;
      if (devices[kind] !== device || session !== current) {
        await current.room.localParticipant.unpublishTrack(publication?.track ?? outbound);
        return;
      }
      device.published = true;
      if (kind === "camera") {
        device.video = createMediaElement(device.track);
        await device.video.play();
      }
      notify();
    } catch (failure) {
      if (devices[kind] !== device) return;
      stopDevice(kind);
      const permissionDenied = failure.name === "NotAllowedError";
      const message = permissionDenied ? `${DEVICE_NAMES[kind]} 사용 권한을 허용한 뒤 다시 켜 주세요.`
        : `${DEVICE_NAMES[kind]} 사용을 시작할 수 없어요. 연결과 다른 앱의 사용 여부를 확인해 주세요.`;
      error = { device: kind, message, permissionDenied };
      sync();
    }
  }
  function updateMovement(force = false) {
    if (updateNeighbors() || force) sync();
    let listener;
    for (const item of remote.values()) {
      if (item.source !== "microphone" || item.suspended) continue;
      listener ??= position(store.getState().selfId);
      updateVolume(item, listener);
    }
  }
  notify();
  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    observe() {
      if (!store) return () => {};
      observing = true;
      const refresh = () => { updateNeighbors(); sync(); };
      const offMedia = store.subscribeNearbyMedia(refresh);
      const offStatus = store.subscribeStatus(refresh);
      const offRoom = store.subscribe(next => {
        const actor = store.getParticipant(next.selfId);
        if (next.type === "ROOM_SNAPSHOT" || !actor || actor.seat || localPosition?.layoutRevision !== next.layoutRevision) localPosition = null;
        updateMovement(next.type !== "MOVEMENT_FRAME");
      });
      refresh();
      return () => { observing = false; offMedia(); offStatus(); offRoom(); close(); };
    },
    onLocalMove(point) {
      if (!observing || !enabled() || (localPosition && point.x === localPosition.x && point.z === localPosition.z)) return;
      localPosition = { ...point, layoutRevision: store.getState().layoutRevision };
      updateMovement();
    },
    toggleCamera: () => toggleDevice("camera"),
    toggleMicrophone: () => toggleDevice("microphone"),
    toggleEchoCancellation,
    setMicrophoneVolume(value) {
      if (!Number.isFinite(value)) return;
      microphoneVolume = Math.min(100, Math.max(0, value));
      const mic = devices.microphone;
      if (mic?.output) mic.gain.gain.value = microphoneVolume / 100;
      persistVolume(MICROPHONE_VOLUME_KEY, microphoneVolume);
      notify();
    },
    setConversationVolume(value) {
      if (!Number.isFinite(value)) return;
      conversationVolume = Math.min(100, Math.max(0, value));
      persistVolume(CONVERSATION_VOLUME_KEY, conversationVolume);
      updateMovement();
      for (const item of remote.values()) {
        if (item.source === "microphone") item.element.muted = item.suspended || audioMuted || conversationVolume === 0;
      }
      notify();
    },
    retryBlockedAudio() {
      if (audioMuted) return;
      for (const item of remote.values()) if (item.blocked) void playAudio(item);
    },
    toggleAudio() {
      audioMuted = !(state.audioBlocked || audioMuted);
      for (const item of remote.values()) if (item.source === "microphone") void playAudio(item);
      if (!session) { blockedPeers = null; sync(); }
      notify();
    },
    clearError() { error = null; blockedPeers = null; sync(); }
  };
}
