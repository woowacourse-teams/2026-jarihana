import { ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { VisitGuideAnchor } from "./ClubhouseVisitDiscovery.jsx";

export function ClubhouseMediaWidget({ title, expandAction, collapseAction, artworkRef, controlsRef, artwork, guide, onOpenGuide, children }) {
  const [open, setOpen] = useState(false);
  const controlsId = useId();
  const tooltipId = useId();
  const widgetLabel = title === "음악" ? "아지트 음악" : "유튜브 같이보기";
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!toggle.current?.closest(".clubhouse-music")?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  return <div className="clubhouse-music" role="region" aria-label={title === "음악" ? "아지트 음악" : "아지트 영상"}>
    <div className="clubhouse-music__bar" data-open={open || undefined}>
      <div id={controlsId} className="clubhouse-music__controls" aria-hidden={!open} inert={!open} ref={controlsRef}>
        {typeof children === "function" ? children(open) : children}
      </div>
      <VisitGuideAnchor kind={!open && guide ? "music" : null} align="below" onOpen={onOpenGuide}>
        <button type="button" className="clubhouse-tool clubhouse-music__toggle" ref={toggle} aria-controls={controlsId} aria-describedby={tooltipId}
          aria-label={`${title} 위젯 ${open ? "접기" : "펼치기"}`} aria-expanded={open}
          data-ph-capture-attribute-action={open ? collapseAction : expandAction}
          onClick={() => {
            if (!open && onOpenGuide?.("music")) return;
            setOpen(!open);
          }}>
          <span className="clubhouse-music__art" ref={artworkRef} aria-hidden="true">{artwork}</span>
          {open && <ChevronRight aria-hidden="true" />}
        </button>
      </VisitGuideAnchor>
    </div>
    <span id={tooltipId} role="tooltip" className="clubhouse-media-tip clubhouse-music__tip">
      {widgetLabel} {open ? "접기" : "열기"}
    </span>
  </div>;
}

export function ClubhouseMediaStack({ music, youtubeAvailable, youtubeRef }) {
  const alone = music && !youtubeAvailable ? "music" : !music && youtubeAvailable ? "youtube" : null;
  const [first, setFirst] = useState(alone);
  if ((alone || (!music && !youtubeAvailable)) && alone !== first) setFirst(alone);
  if (!music && !youtubeAvailable) return null;
  const entries = {
    music: music && <div key="music" className="clubhouse-media-stack__slot">{music}</div>,
    youtube: youtubeAvailable && <div key="youtube" className="clubhouse-media-stack__slot" ref={youtubeRef} />
  };
  return <div className="clubhouse-media-stack">
    {first === "youtube" ? [entries.youtube, entries.music] : [entries.music, entries.youtube]}
  </div>;
}
