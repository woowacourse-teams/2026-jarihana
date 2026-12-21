import { Link2, MonitorPlay, Pause, Play, Square } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { loadYoutubeApi } from "../../features/group-music/youtubeApi.js";
import { parseYoutubeUrl } from "../../features/group-music/youtubeUrl.js";
import { Button, Modal } from "../../shared/ui/index.js";
import { MediaScrubber, MediaStepButton, MediaTransport, MediaVolume } from "../../shared/ui/MediaWidgetControls.jsx";
import { ClubhouseMediaWidget } from "./ClubhouseMediaWidget.jsx";
import "./youtube-watch.css";

function positionAt(playback, now) {
  return playback.positionSeconds + (playback.playing ? Math.max(0, now - playback.anchorTime) / 1000 : 0);
}

export function YoutubeStageWatch({ share, runtime, canControl, canStop, visibility, controlsOpen, onClose, onOpenControls, widgetTarget }) {
  const playback = share.youtube;
  const serverNow = runtime.store.serverNow;
  const { command, pending, error: commandError } = useWatchCommand(runtime, onClose);
  const host = useRef(null);
  const player = useRef(null);
  const synchronize = useRef(null);
  const latest = useRef(playback);
  const screenVisibility = useRef(visibility);
  const blocked = useRef(false);
  const started = useRef(false);
  const audio = useRef({ muted: false, volume: 65 });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(65);
  const [error, setError] = useState("");
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const { videoId, playing, positionSeconds, anchorTime } = playback;

  useEffect(() => {
    screenVisibility.current = visibility;
    synchronize.current?.(true);
  }, [visibility]);

  useEffect(() => {
    latest.current = { playing, positionSeconds, anchorTime };
    synchronize.current?.(true);
  }, [playing, positionSeconds, anchorTime]);

  useEffect(() => {
    let disposed = false;
    let instance;
    let timer;
    let readyTimeout;
    function sync(force = false) {
      const target = player.current;
      if (!target) return;
      const duration = target.getDuration();
      if (duration > 0 && Number.isFinite(duration)) setDuration(duration);
      if (blocked.current) return;
      const state = target.getPlayerState();
      const desired = positionAt(latest.current, serverNow());
      const finished = duration > 0 && desired >= duration;
      setEnded(finished);
      if (screenVisibility.current === "hidden" || document.hidden || finished) {
        if (state === 1 || state === 3) target.pauseVideo();
        return;
      }
      if (!latest.current.playing && (state === -1 || state === 5)) {
        if (force) target.cueVideoById({ videoId, startSeconds: desired });
        return;
      }
      if ((force || state !== 3) && Math.abs(target.getCurrentTime() - desired) > (force ? 0.3 : 2)) {
        target.seekTo(desired, true);
      }
      if (latest.current.playing && state !== 1 && state !== 3 && (screenVisibility.current === "mostly" || started.current)) target.playVideo();
      if (!latest.current.playing && (state === 1 || state === 3)) target.pauseVideo();
    }
    synchronize.current = sync;
    function visibilityChanged() { sync(true); }
    document.addEventListener("visibilitychange", visibilityChanged);
    loadYoutubeApi().then((YT) => {
      if (disposed) return;
      const mount = document.createElement("div");
      host.current.replaceChildren(mount);
      readyTimeout = setTimeout(() => setError("유튜브에 연결하지 못했어요. 같이보기를 다시 시작해 주세요."), 20000);
      started.current = false;
      instance = new YT.Player(mount, {
        videoId, width: 480, height: 270,
        playerVars: { origin: window.location.origin, playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
        events: {
          onReady: ({ target }) => {
            if (disposed) return;
            clearTimeout(readyTimeout);
            player.current = target;
            if (audio.current.muted) target.mute();
            target.setVolume?.(audio.current.volume);
            sync(true);
            setReady(true);
            setError("");
            timer = setInterval(sync, 1000);
          },
          onStateChange: ({ data }) => {
            if (disposed) return;
            if (data === 1) started.current = true;
            // A device can interrupt an audible iframe when another stream starts.
            // Don't make two automatic retry loops fight for audio focus.
            if (data === 2 && started.current && latest.current.playing &&
              screenVisibility.current !== "hidden" && !document.hidden && !audio.current.muted) {
              blocked.current = true;
              setAutoplayBlocked(true);
            }
          },
          onAutoplayBlocked: () => {
            if (disposed) return;
            blocked.current = true;
            setAutoplayBlocked(true);
          },
          onError: ({ data }) => {
            if (disposed) return;
            clearTimeout(readyTimeout);
            clearInterval(timer);
            setReady(false);
            setError([100, 101, 150].includes(data)
              ? "삭제되었거나 외부 재생이 허용되지 않은 영상이에요."
              : "유튜브 영상을 재생하지 못했어요. 같이보기를 다시 시작해 주세요.");
          }
        }
      });
    }).catch(() => {
      if (!disposed) setError("유튜브에 연결하지 못했어요. 같이보기를 다시 시작해 주세요.");
    });
    return () => {
      disposed = true;
      clearInterval(timer);
      clearTimeout(readyTimeout);
      document.removeEventListener("visibilitychange", visibilityChanged);
      player.current = null;
      synchronize.current = null;
      instance?.destroy();
    };
  }, [videoId, serverNow]);

  function retryAutoplay() {
    blocked.current = false;
    setAutoplayBlocked(false);
    const target = player.current;
    if (!target) return;
    if (audio.current.muted) target.mute();
    else target.unMute();
    if (latest.current.playing && !document.hidden && screenVisibility.current !== "hidden") {
      started.current = true;
      if (![1, 3].includes(target.getPlayerState())) target.playVideo();
    }
    synchronize.current?.(true);
  }
  function changeVolume(value) {
    const target = player.current;
    if (!target) return;
    target.setVolume(value);
    setVolume(value);
    audio.current = { volume: value, muted: value === 0 };
    setMuted(value === 0);
    if (value === 0) target.mute();
    else retryAutoplay();
  }
  function toggleSound() {
    if (muted) changeVolume(volume || 65);
    else {
      player.current?.mute();
      audio.current.muted = true;
      setMuted(true);
    }
  }
  function setPlayback(playing, position) {
    void command({ action: "UPDATE_YOUTUBE_WATCH", shareId: share.shareId, playing,
      positionSeconds: Math.min(duration || Infinity, Math.max(0, position)) });
  }
  function togglePlayback() {
    const currentPosition = Math.min(duration || Infinity, positionAt(playback, serverNow()));
    setPlayback(ended || !playback.playing, ended ? 0 : currentPosition);
  }
  function seek(position) { setPlayback(playback.playing && !ended, position); }
  function step(seconds) { seek(positionAt(playback, serverNow()) + seconds); }
  const playingNow = playback.playing && !ended;
  const PlaybackIcon = playingNow ? Pause : Play;
  const playLabel = ended ? "모두 처음부터 재생" : playingNow ? "모두 일시 정지" : "모두 재생";
  const status = !ready ? "불러오는 중" : ended ? "재생 완료" : playingNow ? "재생 중" : "일시 정지";
  const artwork = thumbnailFailed ? <MonitorPlay aria-hidden="true" /> :
    <img src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`} alt="" onError={() => setThumbnailFailed(true)} />;
  const renderTrack = (active, onOpen) => <YoutubeWatchTrack active={active} playback={playback}
    duration={duration} serverNow={serverNow} status={status} onOpen={onOpen}
    canControl={canControl} pending={pending} onSeek={seek} />;
  const transport = (isDialog = false) => <MediaTransport volume={
    <MediaVolume label="내 영상 음량" muted={muted} value={volume} disabled={!ready}
      onChange={changeVolume} onMute={toggleSound} capture="space_youtube_watch_volume"
      muteCapture={isDialog ? "space_youtube_watch_mute" : undefined} />
  }>
    {canControl && <>
      <MediaStepButton seconds={-10} onClick={() => step(-10)} disabled={!duration || pending}
        capture="space_youtube_watch_rewind" />
      <button type="button" className="group-music__icon-button clubhouse-media-tip-trigger"
        aria-label={playLabel} disabled={pending}
        data-ph-capture-attribute-action="space_youtube_watch_toggle" onClick={togglePlayback}>
        <PlaybackIcon size={18} aria-hidden="true" />
        <span className="clubhouse-media-tip" aria-hidden="true">{playLabel}</span>
      </button>
      <MediaStepButton seconds={10} onClick={() => step(10)} disabled={!duration || pending}
        capture="space_youtube_watch_forward" />
    </>}
  </MediaTransport>;
  const feedback = <>
    {(error || commandError) && <p className="youtube-watch__error" role="alert">{error || commandError}</p>}
    {autoplayBlocked && !error && <Button data-ph-capture-attribute-action="space_youtube_watch_join" onClick={retryAutoplay}>
      <Play aria-hidden="true" />내 영상 재생 다시 시도
    </Button>}
  </>;

  return <>
    {widgetTarget && createPortal(
      <ClubhouseMediaWidget title="영상" expandAction="space_youtube_watch_widget_expand" collapseAction="space_youtube_watch_widget_collapse"
        artwork={artwork}>
        {open => <>{renderTrack(open, onOpenControls)}{transport()}{autoplayBlocked && !controlsOpen && <div className="youtube-watch__hud-feedback">{feedback}</div>}</>}
      </ClubhouseMediaWidget>, widgetTarget)}
    <div ref={host} className="youtube-watch__player" aria-label="대형 스크린 유튜브 영상" inert aria-hidden="true" />
    <Modal open={controlsOpen} title="유튜브 같이보기" panelClassName="clubhouse-dialog youtube-watch"
      closeAction="space_projector_close" onClose={onClose}>
      <div className="youtube-watch__controls">
        <div className="youtube-watch__media">
          <span className="clubhouse-music__art" aria-hidden="true">{artwork}</span>
          {renderTrack(controlsOpen)}
        </div>
        {transport(true)}
      </div>
      {canStop && <div className="youtube-watch__stop">
        <Button variant="danger" disabled={pending} data-ph-capture-attribute-action="space_youtube_watch_stop"
          onClick={() => void command({ action: "STOP_SCREEN_SHARE", shareId: share.shareId })}>
          <Square fill="currentColor" aria-hidden="true" />같이보기 중단
        </Button>
      </div>}
      {feedback}
    </Modal>
  </>;
}

function YoutubeWatchTrack({ active, playback, duration, serverNow, status, onOpen, canControl, pending, onSeek }) {
  const [sampledAt, setSampledAt] = useState(serverNow);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setSampledAt(serverNow()), 500);
    return () => clearInterval(timer);
  }, [active, serverNow]);
  return <div className="clubhouse-music__track">
    {onOpen ? <button type="button" className="youtube-watch__hud-track clubhouse-media-tip-trigger" aria-label="영상 설정 열기"
      data-ph-capture-attribute-action="space_projector_open" onClick={onOpen}>
      <strong>유튜브 같이보기</strong>
      <span className="clubhouse-media-tip" aria-hidden="true">영상 설정 열기</span>
    </button> : <strong role="status">{status}</strong>}
    {duration ? <MediaScrubber label={canControl ? "모두의 영상 재생 위치" : "현재 영상 재생 위치"} duration={duration}
      position={positionAt(playback, sampledAt)} pending={pending} onSeek={canControl ? onSeek : undefined}
      capture="space_youtube_watch_seek" title={canControl ? "모두의 재생 위치" : "현재 재생 위치"} /> : onOpen && <small>{status}</small>}
  </div>;
}

function useWatchCommand(runtime, onClose) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function command(payload) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await runtime.connection.command(payload);
      if (payload.action !== "UPDATE_YOUTUBE_WATCH") onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return { command, error, pending };
}

export function YoutubeWatchDialog({ assetId, runtime, canControl, onClose }) {
  const [url, setUrl] = useState("");
  const [invalidUrl, setInvalidUrl] = useState(false);
  const { command, pending, error } = useWatchCommand(runtime, onClose);

  function start(event) {
    event.preventDefault();
    const videoId = parseYoutubeUrl(url.trim())?.videoId;
    if (!videoId) {
      setInvalidUrl(true);
      return;
    }
    setInvalidUrl(false);
    void command({ action: "START_YOUTUBE_WATCH", assetId, videoId });
  }

  return <Modal open title="유튜브 같이보기" panelClassName="clubhouse-dialog youtube-watch"
    closeAction="space_projector_close" onClose={onClose}>
    <form className="screen-share-settings__form" data-ph-capture-attribute-action="space_youtube_watch_start" onSubmit={start}>
      <p className="youtube-watch__intro">링크를 붙여 넣으면 아지트 스크린에 표시돼요.</p>
      <label className="youtube-watch__url" data-ph-private>
        <span><Link2 aria-hidden="true" />유튜브 영상 링크</span>
        <input type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=…" required maxLength={500}
          value={url} onChange={(event) => setUrl(event.target.value)}
          data-ph-capture-attribute-action="space_youtube_watch_url" />
      </label>
      <Button type="submit" disabled={pending || !canControl} data-ph-capture-attribute-action="space_youtube_watch_submit"><Play aria-hidden="true" />같이보기 시작</Button>
    </form>
    {invalidUrl && <p role="alert">유튜브 영상 링크를 입력해 주세요.</p>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
