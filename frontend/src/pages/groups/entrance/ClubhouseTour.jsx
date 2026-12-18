import { useEffect, useMemo, useState } from "react";
import { Pause, RotateCcw } from "lucide-react";
import { TOUR_SHOTS } from "../../space/roomPreviewTourTiming.js";
import "./clubhouse-tour.css";

export function useClubhouseTour(enabled, ready, sceneRef) {
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [shot, setShot] = useState(null);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!enabled || !ready || !scene) return undefined;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const checkMotion = () => {
      setReducedMotion(Boolean(motion?.matches));
      if (motion?.matches) setPlaying(false);
    };
    const checkTab = () => { if (document.hidden) setPlaying(false); };
    let enteredViewport = false;
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      const inView = entry.isIntersecting && entry.intersectionRatio >= 0.3;
      if (!inView && enteredViewport) setPlaying(false);
      if (inView) enteredViewport = true;
      setVisible(inView);
    }, { threshold: 0.3 });
    const stopForInspection = event => {
      if (event.type !== "keydown" || /^(Key[WASDQE]|Home)$/.test(event.code)) setPlaying(false);
    };
    checkTab();
    checkMotion();
    if (observer) observer.observe(scene);
    document.addEventListener("visibilitychange", checkTab);
    motion?.addEventListener?.("change", checkMotion);
    scene.addEventListener("pointerdown", stopForInspection, { capture: true, passive: true });
    scene.addEventListener("wheel", stopForInspection, { capture: true, passive: true });
    scene.addEventListener("keydown", stopForInspection, true);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", checkTab);
      motion?.removeEventListener?.("change", checkMotion);
      scene.removeEventListener("pointerdown", stopForInspection, true);
      scene.removeEventListener("wheel", stopForInspection, true);
      scene.removeEventListener("keydown", stopForInspection, true);
    };
  }, [enabled, ready, sceneRef]);

  useEffect(() => {
    if (!enabled || !ready || !playing || !visible || reducedMotion) return undefined;
    const next = shot ? TOUR_SHOTS.findIndex(option => option.id === shot.id) + 1 : 0;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      if (next >= TOUR_SHOTS.length) setPlaying(false);
      else setShot(TOUR_SHOTS[next]);
    }, shot ? shot.duration + 50 : 0);
    return () => clearTimeout(timer);
  }, [enabled, ready, playing, shot, visible, reducedMotion]);

  const moving = playing && visible && !reducedMotion;
  const cameraCue = useMemo(() => shot ? { shot, moving } : null, [shot, moving]);

  return {
    shot, playing, reducedMotion, cameraCue,
    select: option => { setPlaying(false); setShot({ ...option }); },
    stop: () => setPlaying(false),
    replay: () => { setShot({ ...TOUR_SHOTS[0] }); setPlaying(true); }
  };
}

export function ClubhouseTour({ tour }) {
  const index = TOUR_SHOTS.findIndex(option => option.id === tour.shot?.id);
  return <div className="clubhouse-tour" role="group" aria-label="아지트 둘러보기">
    <div className="clubhouse-tour__caption">
      <span className="clubhouse-tour__index" aria-hidden="true">
        {index < 0 ? "—" : String(index + 1).padStart(2, "0")} / {TOUR_SHOTS.length}
      </span>
      <select aria-label="아지트 구도 선택" value={tour.shot?.id ?? ""}
        data-ph-capture-attribute-action="group_space_tour_shot_select"
        onChange={event => {
          const option = TOUR_SHOTS.find(item => item.id === event.target.value);
          if (option) tour.select(option);
        }}>
        <option value="" disabled>아지트 둘러보기</option>
        {TOUR_SHOTS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </div>
    {!tour.reducedMotion && (tour.playing
      ? <button type="button" aria-label="멈추기" title="멈추기" data-ph-capture-attribute-action="group_space_tour_pause" onClick={tour.stop}><Pause size={16} aria-hidden="true" /></button>
      : <button type="button" aria-label="다시 보기" title="다시 보기" data-ph-capture-attribute-action="group_space_tour_replay" onClick={tour.replay}><RotateCcw size={16} aria-hidden="true" /></button>)}
  </div>;
}
