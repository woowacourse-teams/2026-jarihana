// A LiveKit room belongs to one visit and one share. Closing it also invalidates its pending work.
export function createScreenShare(runtime, loadSdk = () => import("livekit-client")) {
  const listeners = new Set();
  let current = null;
  let lastWatchId = null;
  let state = { phase: "idle", projection: null, error: null, audioBlocked: false };

  function update(next) {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  }
  function release(shareId, reportError = false) {
    if (shareId) runtime.connection.command({ action: "STOP_SCREEN_SHARE", shareId }).catch(() => {
      if (reportError) update({ error: "발표 종료를 확인하지 못했어요. 아지트 연결 후 다시 시도해 주세요." });
    });
  }
  function close(session, notifyServer = true, error = null) {
    if (!session || session !== current) return;
    current = null;
    session.capture?.getTracks().forEach(track => track.stop());
    if (session.video) session.video.srcObject = null;
    if (session.audio) session.audio.srcObject = null;
    if (notifyServer && session.presenting) release(session.shareId);
    if (session.room) void session.room.disconnect().catch(() => {});
    update({ phase: "idle", projection: null, error, audioBlocked: false });
  }
  async function playAudio() {
    const audio = current?.audio;
    if (!audio) return;
    let blocked = false;
    try {
      await audio.play();
    } catch {
      blocked = true;
    }
    if (current?.audio === audio) update({ audioBlocked: blocked });
  }

  function showTrack(session, track) {
    if (current !== session) return;
    if (session.video) session.video.srcObject = null;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = new MediaStream([track]);
    session.video = video;
    video.play().catch(() => {
      if (current === session && session.video === video) close(session, true, "영상을 재생할 수 없어요. 다시 시도해 주세요.");
    });
    update({ phase: session.presenting ? "presenting" : "watching", projection: { assetId: session.assetId, video } });
  }

  async function connect(session, command) {
    try {
      const { data } = await runtime.connection.command(command);
      if (session !== current) {
        if (session.presenting) release(data?.shareId);
        return;
      }
      if (!data?.shareId || !data.token || !data.livekitUrl) throw new Error("화면 공유 접속 정보를 받지 못했어요.");
      session.shareId = data.shareId;
      const { Room, RoomEvent, Track } = await loadSdk();
      if (session !== current) return;
      const room = new Room();
      session.room = room;
      session.source = Track.Source.ScreenShare;
      session.audioSource = Track.Source.ScreenShareAudio;
      room.on(RoomEvent.Disconnected, () => close(session, true, "화면 공유 연결이 종료됐어요."));
      room.on(RoomEvent.TrackSubscribed, (track, publication) => {
        if (current !== session || session.presenting) return;
        if (publication.source === session.source && track.kind === "video") showTrack(session, track.mediaStreamTrack);
        if (publication.source === session.audioSource && track.kind === "audio") {
          if (session.audio) session.audio.srcObject = null;
          session.audio = document.createElement("audio");
          session.audio.srcObject = new MediaStream([track.mediaStreamTrack]);
          void playAudio();
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        if (current === session && session.audio?.srcObject?.getAudioTracks().includes(track.mediaStreamTrack)) {
          session.audio.srcObject = null;
          session.audio = null;
          update({ audioBlocked: false });
        }
        if (current === session && !session.presenting && publication.source === session.source && session.video?.srcObject?.getVideoTracks().includes(track.mediaStreamTrack)) {
          session.video.srcObject = null;
          session.video = null;
          update({ phase: "waiting", projection: null });
        }
      });
      await room.connect(data.livekitUrl, data.token);
      if (session !== current) { await room.disconnect(); return; }
      return true;
    } catch (error) {
      close(session, true, error.code ? error.message : "화면 공유 서버에 연결하지 못했어요. 다시 시도해 주세요.");
    }
  }

  async function join(assetId, shareId) {
    if (current || !runtime) return;
    const session = { assetId, shareId, presenting: false };
    lastWatchId = shareId;
    current = session;
    update({ phase: "connecting", projection: null, error: null });
    if (await connect(session, { action: "WATCH_SCREEN_SHARE", shareId }) && current === session && !session.video) {
      update({ phase: "waiting" });
    }
  }

  async function start(assetId, settings) {
    if (current || !runtime) return;
    if (!runtime.connection.ready()) {
      update({ error: "아지트에 연결한 뒤 다시 시도해 주세요." });
      return;
    }
    const session = { assetId, presenting: true };
    current = session;
    update({ phase: "selecting", projection: null, error: null });
    try {
      // The browser picker requires the original interaction's user activation.
      const video = settings ? { height: { ideal: settings.height, max: settings.height },
        frameRate: { ideal: settings.frameRate, max: settings.frameRate } } : true;
      const stream = await navigator.mediaDevices.getDisplayMedia({ video, audio: settings?.audio === true });
      if (current !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      session.capture = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => close(session), { once: true });
      update({ phase: "connecting" });
      if (!await connect(session, { action: "START_SCREEN_SHARE", assetId }) || current !== session) return;
      const audio = settings?.audio ? stream.getAudioTracks()[0] : null;
      if (audio) {
        await session.room.localParticipant.publishTrack(audio, { source: session.audioSource });
        if (current !== session) return;
      }
      const encoding = settings ? { screenShareEncoding: { maxFramerate: settings.frameRate,
        maxBitrate: (settings.height === 1080 ? 3_000_000 : 1_500_000) * (settings.frameRate === 60 ? 2 : 1) } } : {};
      await session.room.localParticipant.publishTrack(track, { source: session.source, ...encoding });
      if (current !== session) return;
      showTrack(session, track);
      if (settings?.audio && !audio) update({ error: "선택한 화면에서 소리를 가져오지 못해 영상만 공유 중이에요." });
    } catch (error) {
      close(session, true, error.name === "NotAllowedError" ? "화면 선택이 취소되었거나 공유 권한이 없어요." : "화면을 공유할 수 없어요. 다시 시도해 주세요.");
    }
  }

  function observe() {
    const store = runtime?.store;
    if (!store) return () => close(current);
    function sync() {
      const status = store.getStatus().status;
      if (status === "syncing") return;
      if (status !== "connected") {
        if (current && !current.presenting) lastWatchId = null;
        close(current);
        return;
      }
      const { type, screenShare: share, selfId } = store.getState();
      if (type !== "MOVEMENT_FRAME" && current?.shareId && share?.shareId !== current.shareId) close(current, false);
      if (current?.presenting && share && share.presenterMemberId !== selfId) close(current, false);
      if (!share) lastWatchId = null;
      if (!current && selfId && share?.status === "LIVE" && share.presenterMemberId !== selfId
          && lastWatchId !== share.shareId && runtime.connection.ready()) {
        void join(share.assetId, share.shareId);
      }
    }
    const offRoom = store.subscribe(sync);
    const offStatus = store.subscribeStatus(sync);
    sync();
    return () => { offRoom(); offStatus(); close(current); lastWatchId = null; };
  }

  return { join, start, playAudio, stop: () => close(current), release: shareId => release(shareId, true), observe, clearError: () => update({ error: null }),
    getState: () => state, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
