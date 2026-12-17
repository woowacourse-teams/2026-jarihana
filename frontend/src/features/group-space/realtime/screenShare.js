import { RoomConnectionError, screenSharesOf } from "./protocol.js";
import { clearMediaElement, createMediaElement } from "./mediaElements.js";

function stillSeated(state, assetId, seatSlot) {
  const seat = state.participants.find(actor => actor.memberId === state.selfId)?.seat;
  return seat?.assetId === assetId && seat.slot === seatSlot;
}

function describe(session) {
  const { assetId, seatSlot, shareId, phase, video, error = null, audioBlocked = false } = session;
  return { assetId, seatSlot, shareId, phase, error, audioBlocked,
    projection: video ? { assetId, shareId, video } : null };
}

// Each share has a separate LiveKit room. A visitor can publish one screen and watch other rooms.
export function createScreenShare(runtime, loadSdk = () => import("livekit-client")) {
  const listeners = new Set();
  const viewers = new Map();
  let local = null;
  let localError = null;
  let timedOutStart = null;
  let state = { local: null, sessions: {}, error: null, audioBlocked: false };

  function notify() {
    const sessions = Object.fromEntries([...viewers].map(([id, session]) => [id, describe(session)]));
    const publisher = local && describe(local);
    if (publisher?.shareId) sessions[publisher.shareId] = publisher;
    state = { local: publisher, sessions, error: localError,
      audioBlocked: Object.values(sessions).some(session => session.audioBlocked) };
    listeners.forEach(listener => listener());
  }
  function active(session) {
    return session.presenting ? local === session : viewers.get(session.shareId) === session && session.phase !== "idle";
  }
  function release(shareId, reportError = false) {
    if (shareId) runtime.connection.command({ action: "STOP_SCREEN_SHARE", shareId }).catch(() => {
      if (reportError) {
        localError = "발표 종료를 확인하지 못했어요. 아지트 연결 후 다시 시도해 주세요.";
        notify();
      }
    });
  }
  function close(session, { releaseReservation = true, forget = false, error = null } = {}) {
    if (!session) return;
    if (session.presenting) {
      if (local !== session) return;
      local = null;
      localError = error;
    } else {
      if (viewers.get(session.shareId) !== session) return;
      if (forget) viewers.delete(session.shareId);
      // Keep a stopped or failed subscription idle until the visitor retries or this share disappears.
      else viewers.set(session.shareId, { assetId: session.assetId, shareId: session.shareId, phase: "idle", error });
    }
    session.capture?.getTracks().forEach(track => track.stop());
    clearMediaElement(session.video);
    clearMediaElement(session.audio);
    if (session.presenting && releaseReservation) release(session.shareId);
    if (session.room) void session.room.disconnect().catch(() => {});
    notify();
  }
  async function playSessionAudio(session) {
    const audio = session.audio;
    if (!audio) return;
    let blocked = false;
    try { await audio.play(); } catch { blocked = true; }
    if (active(session) && session.audio === audio && session.audioBlocked !== blocked) {
      session.audioBlocked = blocked;
      notify();
    }
  }
  function playAudio(shareId) {
    const sessions = typeof shareId === "string" ? [viewers.get(shareId)] : [...viewers.values()];
    return Promise.all(sessions.filter(session => session?.audioBlocked).map(playSessionAudio));
  }
  function showTrack(session, track) {
    if (!active(session)) return;
    clearMediaElement(session.video);
    const video = createMediaElement(track);
    session.video = video;
    video.play().catch(() => {
      if (active(session) && session.video === video) close(session, { error: "영상을 재생할 수 없어요. 다시 시도해 주세요." });
    });
    session.phase = session.presenting ? "presenting" : "watching";
    notify();
  }

  function releaseTimedOutStart() {
    if (!timedOutStart || !runtime.connection.ready()) return;
    const { assetId, seatSlot, connectionGeneration, previousId } = timedOutStart;
    timedOutStart = null;
    const room = runtime.store.getState();
    if (room.connectionGeneration !== connectionGeneration) return;
    const reservation = screenSharesOf(room).find(share => share.presenterMemberId === room.selfId &&
      share.assetId === assetId && share.seatSlot === seatSlot && share.status === "PREPARING" && share.shareId !== previousId);
    if (reservation) release(reservation.shareId, true);
  }

  async function connect(session, command) {
    const before = runtime.store.getState();
    const connectionError = "화면 공유 서버에 연결하지 못했어요. 다시 시도해 주세요.";
    try {
      const { data, controlSeq } = await runtime.connection.command(command);
      if (!active(session)) {
        if (session.presenting) release(data?.shareId);
        return;
      }
      if (session.presenting) session.shareId = data?.shareId;
      if (!data?.shareId || !data.token || !data.livekitUrl || session.shareId !== data.shareId) {
        close(session, { error: "화면 공유 접속 정보를 받지 못했어요. 다시 시도해 주세요." });
        return;
      }
      session.grantControlSeq = controlSeq;
      session.canPublishAudio = data.audioEnabled === true;
      if (session.presenting) notify();
      let sdk;
      try {
        sdk = await loadSdk().catch(error => {
          if (error?.name === "ChunkLoadError" && active(session)) return loadSdk();
          throw error;
        });
      } catch {
        close(session, { error: "화면 공유 기능을 불러오지 못했어요. 새로고침해 주세요." });
        return;
      }
      if (!active(session)) return;
      const { Room, RoomEvent, Track } = sdk;
      const room = new Room();
      session.room = room;
      session.source = Track.Source.ScreenShare;
      session.audioSource = Track.Source.ScreenShareAudio;
      room.on(RoomEvent.Disconnected, () => close(session, {
        error: session.phase === "connecting" ? connectionError : "화면 공유 연결이 종료됐어요."
      }));
      room.on(RoomEvent.TrackSubscribed, (track, publication) => {
        if (!active(session) || session.presenting) return;
        if (publication.source === session.source && track.kind === "video") showTrack(session, track.mediaStreamTrack);
        if (publication.source === session.audioSource && track.kind === "audio") {
          clearMediaElement(session.audio);
          session.audio = createMediaElement(track.mediaStreamTrack);
          void playSessionAudio(session);
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
        if (!active(session) || session.presenting) return;
        if (session.audio?.srcObject?.getAudioTracks().includes(track.mediaStreamTrack)) {
          session.audio.srcObject = null;
          session.audio = null;
          session.audioBlocked = false;
          notify();
        }
        if (publication.source === session.source && session.video?.srcObject?.getVideoTracks().includes(track.mediaStreamTrack)) {
          session.video.srcObject = null;
          session.video = null;
          session.phase = "waiting";
          notify();
        }
      });
      await room.connect(data.livekitUrl, data.token);
      if (!active(session)) { await room.disconnect(); return; }
      return true;
    } catch (error) {
      // A late successful grant no longer settles the command. Reconcile only this start after RESYNC.
      if (session.presenting && error?.code === "TIMEOUT" && !session.shareId && (!local || local === session)) {
        timedOutStart = { assetId: session.assetId, seatSlot: session.seatSlot, connectionGeneration: before.connectionGeneration,
          previousId: screenSharesOf(before).find(share => share.presenterMemberId === before.selfId)?.shareId };
        releaseTimedOutStart();
      }
      close(session, { error: error instanceof RoomConnectionError ? error.message : connectionError });
    }
  }

  async function join(assetId, shareId) {
    const prior = viewers.get(shareId);
    if (!runtime || local?.shareId === shareId || prior && prior.phase !== "idle") return;
    const session = { assetId, shareId, phase: "connecting" };
    viewers.set(shareId, session);
    notify();
    if (await connect(session, { action: "WATCH_SCREEN_SHARE", shareId }) && active(session) && !session.video) {
      session.phase = "waiting";
      notify();
    }
  }

  async function start(assetId, { seatSlot, height, frameRate, audio: shareAudio = true } = {}) {
    if (local || !runtime) return;
    if (!runtime.connection.ready()) {
      localError = "아지트에 연결한 뒤 다시 시도해 주세요.";
      notify();
      return;
    }
    if (seatSlot !== undefined && !stillSeated(runtime.store.getState(), assetId, seatSlot)) return;
    const session = { assetId, seatSlot, presenting: true, phase: "selecting" };
    local = session;
    localError = null;
    notify();
    try {
      // The browser picker requires the original interaction's user activation.
      const video = height && frameRate ? { height: { ideal: height, max: height },
        frameRate: { ideal: frameRate, max: frameRate } } : true;
      const captureOptions = { video, audio: shareAudio };
      const { CaptureController } = window;
      if (typeof CaptureController?.prototype.setFocusBehavior === "function") {
        captureOptions.controller = new CaptureController();
        captureOptions.controller.setFocusBehavior("no-focus-change");
      }
      const stream = await navigator.mediaDevices.getDisplayMedia(captureOptions);
      if (!active(session)) { stream.getTracks().forEach(track => track.stop()); return; }
      session.capture = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => close(session), { once: true });
      session.phase = "connecting";
      notify();
      const command = { action: "START_SCREEN_SHARE", assetId };
      if (seatSlot !== undefined) command.seatSlot = seatSlot;
      if (!await connect(session, command) || !active(session)) return;
      const audio = shareAudio ? stream.getAudioTracks?.()[0] : null;
      let audioShared = false;
      if (audio && session.canPublishAudio) {
        try {
          await session.room.localParticipant.publishTrack(audio, { source: session.audioSource });
          audioShared = true;
        } catch {
          audio.stop();
        }
        if (!active(session)) return;
      } else {
        audio?.stop();
      }
      const encoding = height && frameRate ? { screenShareEncoding: { maxFramerate: frameRate,
        maxBitrate: (height === 1080 ? 3_000_000 : 1_500_000) * (frameRate === 60 ? 2 : 1) } } : {};
      await session.room.localParticipant.publishTrack(track, { source: session.source, ...encoding });
      if (!active(session)) return;
      showTrack(session, track);
      if (shareAudio && !audioShared) {
        localError = !session.canPublishAudio || audio
          ? "화면 소리를 송출하지 못해 영상만 공유 중이에요."
          : "영상만 공유 중이에요. 소리를 공유하려면 브라우저에서 소리가 나는 탭을 선택하고 탭 오디오 공유를 켜 주세요.";
        notify();
      }
    } catch (error) {
      if (session.phase === "selecting" && error?.name === "NotAllowedError") {
        // The picker uses the same error for dismissal and denial.
        const policy = document.featurePolicy;
        if (policy?.features().includes("display-capture") && !policy.allowsFeature("display-capture")) {
          close(session, { error: "이 페이지에서는 화면 공유가 차단되어 있어요." });
        } else {
          close(session);
        }
        return;
      }
      if (session.phase === "selecting" && error?.name === "NotReadableError") {
        close(session, { error: "선택한 화면을 가져오지 못했어요. 시스템의 화면 기록 권한을 확인해 주세요." });
        return;
      }
      close(session, { error: "화면을 공유할 수 없어요. 다시 시도해 주세요." });
    }
  }

  function closeAll() {
    timedOutStart = null;
    close(local);
    for (const session of viewers.values()) close(session, { forget: true });
  }

  function observe() {
    const store = runtime?.store;
    if (!store) return closeAll;
    let observing = true;
    let joining = 0;
    function sync() {
      if (!observing) return;
      const status = store.getStatus().status;
      if (status === "syncing") return;
      if (status !== "connected") { closeAll(); return; }
      const room = store.getState();
      const shares = screenSharesOf(room);
      const liveIds = new Set(shares.filter(share => !share.youtube && share.status === "LIVE" && share.presenterMemberId !== room.selfId).map(share => share.shareId));
      if (local) {
        const reserved = local.shareId && shares.some(share => share.shareId === local.shareId && share.presenterMemberId === room.selfId);
        if (reserved) local.seenReservation = true;
        if (local.seatSlot !== undefined && !stillSeated(room, local.assetId, local.seatSlot)) {
          close(local, { releaseReservation: Boolean(reserved) });
        } else if (local.shareId && !reserved && (local.seenReservation || room.controlSeq > local.grantControlSeq)) {
          close(local, { releaseReservation: false });
        }
      }
      for (const session of viewers.values()) {
        if (!liveIds.has(session.shareId)) close(session, { forget: true });
      }
      if (!room.selfId || !runtime.connection.ready()) return;
      releaseTimedOutStart();
      for (const share of shares) {
        // Bound simultaneous grants and connections so a late joiner leaves room for other commands.
        if (joining >= 4) break;
        if (!liveIds.has(share.shareId) || viewers.has(share.shareId)) continue;
        joining++;
        void join(share.assetId, share.shareId).finally(() => { joining--; sync(); });
      }
    }
    const offRoom = store.subscribe(sync);
    const offStatus = store.subscribeStatus(sync);
    sync();
    return () => { observing = false; offRoom(); offStatus(); closeAll(); };
  }

  function stop(shareId) {
    close(shareId === undefined || local?.shareId === shareId ? local : viewers.get(shareId));
  }
  return { join, start, playAudio, stop, release: shareId => release(shareId, true), observe,
    clearError() { localError = null; notify(); },
    getState: () => state, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
