import { RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";

const SEEK_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

export function formatMediaTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function MediaScrubber({ label, duration, position, pending, onSeek, capture, title }) {
  const [preview, setPreview] = useState(null);
  const dragging = useRef(false);
  const draft = useRef(null);
  const value = Math.min(duration || Infinity, Math.max(0, preview ?? position));
  const time = `${formatMediaTime(value)} / ${duration ? formatMediaTime(duration) : "–:–"}`;

  function finish(commit) {
    const next = draft.current;
    dragging.current = false;
    draft.current = null;
    setPreview(null);
    if (commit && next != null && !pending) onSeek?.(next);
  }

  return <div className={title ? "clubhouse-media-scrubber" : "youtube-watch__timeline"}>
    {onSeek ? <input type="range" min={0} max={duration || 1} step="any" value={duration ? value : 0}
      aria-label={label} aria-valuetext={time} disabled={!duration || pending}
      data-ph-capture-attribute-action={capture}
      onPointerDown={() => { dragging.current = true; }}
      onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} onBlur={() => finish(true)}
      onKeyDown={event => {
        if (!SEEK_KEYS.has(event.key)) return;
        event.preventDefault();
        const step = event.key.startsWith("Page") ? 10 : 1;
        if (event.key === "Home") onSeek(0);
        else if (event.key === "End") onSeek(duration);
        else onSeek(Math.max(0, Math.min(duration, value + (["ArrowUp", "ArrowRight", "PageUp"].includes(event.key) ? step : -step))));
      }}
      onChange={event => {
        const next = Number(event.currentTarget.value);
        if (!dragging.current) { if (!pending) onSeek(next); return; }
        draft.current = next;
        setPreview(next);
      }} /> : <progress aria-label={label} max={duration || 1} value={duration ? value : 0} />}
    <span className={title ? "clubhouse-media-time" : "youtube-watch__time"}>{time}</span>
    {title && <span className="clubhouse-media-tip" aria-hidden="true">{title}</span>}
  </div>;
}

export function MediaStepButton({ seconds, onClick, disabled, capture }) {
  const Icon = seconds < 0 ? RotateCcw : RotateCw;
  const label = seconds < 0 ? "10초 뒤로" : "10초 앞으로";
  return <button type="button" className="group-music__icon-button clubhouse-media-step"
    aria-label={`모두 ${label}`} disabled={disabled}
    data-ph-capture-attribute-action={capture} onClick={onClick}>
    <Icon size={21} aria-hidden="true" />
    <span className="clubhouse-media-step__number" aria-hidden="true">10</span>
    <span className="clubhouse-media-tip" aria-hidden="true">모두 {label}</span>
  </button>;
}

export function MediaTransport({ children, volume }) {
  return <div className="clubhouse-media-transport">
    {children && <div className="clubhouse-media-transport__play">{children}</div>}
    {volume}
  </div>;
}

export function MediaVolume({ label, value, muted, disabled, onChange, onMute, capture, muteCapture = `${capture}_mute` }) {
  const level = muted ? 0 : value;
  const Icon = level === 0 ? VolumeX : Volume2;

  return <div className="clubhouse-media-volume">
    <button type="button" className="group-music__icon-button"
      aria-label={level === 0 ? "내 소리 켜기" : "내 소리 끄기"} disabled={disabled}
      data-ph-capture-attribute-action={muteCapture} onClick={onMute}>
      <Icon size={16} aria-hidden="true" />
    </button>
    <input type="range" min={0} max={100} step={1} value={level} disabled={disabled}
      aria-label={label} aria-valuetext={`${level}%`} data-ph-capture-attribute-action={capture}
      style={{ "--media-volume-fill": `${level}%` }}
      onChange={event => onChange(Number(event.currentTarget.value))} />
    <span className="clubhouse-media-tip" aria-hidden="true">내 음량만 조절</span>
  </div>;
}
