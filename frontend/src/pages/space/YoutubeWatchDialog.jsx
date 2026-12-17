import { useEffect, useRef, useState } from "react";
import { loadYoutubeApi } from "../../features/group-music/youtubeApi.js";
import { parseYoutubeUrl } from "../../features/group-music/youtubeUrl.js";
import { Button, Modal } from "../../shared/ui/index.js";
import "./youtube-watch.css";

function positionAt(playback, now) {
  return playback.positionSeconds + (playback.playing ? Math.max(0, now - playback.anchorTime) / 1000 : 0);
}

function YoutubeWatchPlayer({ playback, serverNow, canControl, pending, onUpdate }) {
  const host = useRef(null);
  const player = useRef(null);
  const synchronize = useRef(null);
  const latest = useRef(playback);
  const following = useRef(false);
  const blocked = useRef(false);
  const [joined, setJoined] = useState(false);
  const [ready, setReady] = useState(false);
  const [ended, setEnded] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const { videoId, playing, positionSeconds, anchorTime } = playback;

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
      if (!target || !following.current || blocked.current) return;
      const state = target.getPlayerState();
      const desired = positionAt(latest.current, serverNow());
      const duration = target.getDuration();
      const finished = duration > 0 && desired >= duration;
      setEnded(finished);
      if (document.hidden || finished) {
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
      if (latest.current.playing && state !== 1 && state !== 3) target.playVideo();
      if (!latest.current.playing && (state === 1 || state === 3)) target.pauseVideo();
    }
    synchronize.current = sync;
    function visibilityChanged() { sync(true); }
    document.addEventListener("visibilitychange", visibilityChanged);
    loadYoutubeApi().then((YT) => {
      if (disposed) return;
      const mount = document.createElement("div");
      host.current.replaceChildren(mount);
      readyTimeout = setTimeout(() => setError("유튜브에 연결하지 못했어요. 창을 다시 열어 주세요."), 20000);
      instance = new YT.Player(mount, {
        videoId, width: "100%", height: "100%",
        playerVars: { origin: window.location.origin, playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
        events: {
          onReady: ({ target }) => {
            if (disposed) return;
            clearTimeout(readyTimeout);
            player.current = target;
            setReady(true);
            setError("");
            timer = setInterval(sync, 1000);
          },
          onStateChange: ({ data }) => {
            if (disposed || data !== 1 || (following.current && !blocked.current)) return;
            following.current = true;
            blocked.current = false;
            setJoined(true);
            sync(true);
          },
          onAutoplayBlocked: () => {
            if (disposed) return;
            blocked.current = true;
            setJoined(false);
          },
          onError: ({ data }) => {
            if (disposed) return;
            clearTimeout(readyTimeout);
            clearInterval(timer);
            setReady(false);
            setError([100, 101, 150].includes(data)
              ? "삭제되었거나 외부 재생이 허용되지 않은 영상이에요."
              : "유튜브 영상을 재생하지 못했어요. 창을 다시 열어 주세요.");
          }
        }
      });
    }).catch(() => {
      if (!disposed) setError("유튜브에 연결하지 못했어요. 창을 다시 열어 주세요.");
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

  function join() {
    following.current = true;
    blocked.current = false;
    setJoined(true);
    synchronize.current?.(true);
  }
  function toggleSound() {
    if (muted) player.current?.unMute();
    else player.current?.mute();
    setMuted(!muted);
  }
  function update(offset) {
    const duration = player.current?.getDuration() || Infinity;
    const currentPosition = Math.min(duration, positionAt(playback, serverNow()));
    const position = Math.min(duration, Math.max(0, currentPosition + (offset ?? 0)));
    onUpdate({ playing: offset !== undefined ? playback.playing : ended || !playback.playing,
      positionSeconds: ended && offset === undefined ? 0 : position });
  }
  return <>
    <div ref={host} className="youtube-watch__player" aria-label="유튜브 영상 플레이어" />
    {error && <p role="alert">{error}</p>}
    {!joined && !error && <Button disabled={!ready} data-ph-capture-attribute-action="space_youtube_watch_join" onClick={join}>
      {ready ? "현재 위치에서 함께 보기" : "영상 불러오는 중"}
    </Button>}
    {joined && <p role="status">{ended ? "영상이 끝났어요." : playback.playing ? "함께 재생 중" : "모두 일시 정지 중"}</p>}
    <div className="room-photo-actions">
      {joined && <Button variant="secondary" data-ph-capture-attribute-action="space_youtube_watch_mute" onClick={toggleSound}>
        {muted ? "소리 켜기" : "음소거"}
      </Button>}
      {canControl && joined && <>
        <Button variant="secondary" disabled={pending} data-ph-capture-attribute-action="space_youtube_watch_rewind" onClick={() => update(-10)}>10초 뒤로</Button>
        <Button disabled={pending} data-ph-capture-attribute-action="space_youtube_watch_toggle" onClick={() => update()}>
          {ended ? "처음부터 재생" : playback.playing ? "모두 일시 정지" : "모두 재생"}
        </Button>
        <Button variant="secondary" disabled={pending || ended} data-ph-capture-attribute-action="space_youtube_watch_forward" onClick={() => update(10)}>10초 앞으로</Button>
      </>}
    </div>
  </>;
}

export function YoutubeWatchDialog({ assetId, share, runtime, canControl, onClose }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function command(payload) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await runtime.connection.command(payload);
      if (payload.action === "STOP_SCREEN_SHARE") onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  function start(event) {
    event.preventDefault();
    const videoId = parseYoutubeUrl(url.trim())?.videoId;
    if (!videoId) {
      setError("유튜브 영상 링크를 입력해 주세요.");
      return;
    }
    void command({ action: "START_YOUTUBE_WATCH", assetId, videoId });
  }

  return <Modal open title="유튜브 같이보기" panelClassName="clubhouse-dialog youtube-watch"
    closeAction="space_projector_close" onClose={onClose}>
    {share ? <>
      <YoutubeWatchPlayer playback={share.youtube} serverNow={runtime.store.serverNow} canControl={canControl} pending={pending}
        onUpdate={(playback) => void command({ action: "UPDATE_YOUTUBE_WATCH", shareId: share.shareId, ...playback })} />
      {canControl && <Button variant="secondary" disabled={pending} data-ph-capture-attribute-action="space_youtube_watch_stop"
        onClick={() => void command({ action: "STOP_SCREEN_SHARE", shareId: share.shareId })}>같이보기 종료</Button>}
    </> : <form className="screen-share-settings__form" data-ph-capture-attribute-action="space_youtube_watch_start" onSubmit={start}>
      <label className="youtube-watch__url" data-ph-private>
        유튜브 영상 링크
        <input type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=…" required maxLength={500}
          value={url} onChange={(event) => setUrl(event.target.value)}
          data-ph-capture-attribute-action="space_youtube_watch_url" />
      </label>
      <Button type="submit" disabled={pending || !canControl} data-ph-capture-attribute-action="space_youtube_watch_submit">같이보기 시작</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
