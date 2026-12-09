import { useEffect, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";
import { PlaygroundBackdrop } from "./PlaygroundBackdrop.jsx";
import "./game-stage.css";

const START_ANGLE = 32;
function turnAngle(degrees) {
  return ((Math.round(degrees) % 360) + 360) % 360;
}

export function loadAvatarPreview() {
  return import("../../../../public/sparring-arena/src/avatar-preview.js");
}

export function GameAvatarStage({ appearance, entering, onReady, onRenderer, view: framing, pose, showRotationControl, children }) {
  const mount = useRef(null);
  const renderer = useRef(null);
  const drag = useRef(null);
  const [angle, setAngle] = useState(START_ANGLE);
  const latest = useRef({ appearance, onReady, onRenderer });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("loading");
  const canTurn = status === "ready" && !entering;

  function beginTurn(event) {
    if (!canTurn || !event.isPrimary || event.button !== 0) return;
    const surface = event.currentTarget;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      angle,
      width: Math.min(440, surface.clientWidth)
    };
    surface.setPointerCapture(event.pointerId);
  }

  function moveTurn(event) {
    const start = drag.current;
    if (!canTurn || start?.id !== event.pointerId) return;
    setAngle(turnAngle(start.angle + ((event.clientX - start.x) * 360) / start.width));
  }

  function endTurn(event) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function turnWithKeys(event) {
    if (!canTurn) return;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        setAngle((value) => turnAngle(value - 15));
        break;
      case "ArrowRight":
      case "ArrowUp":
        setAngle((value) => turnAngle(value + 15));
        break;
      case "Home":
        setAngle(0);
        break;
      case "End":
        setAngle(359);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
  useEffect(() => {
    latest.current = { appearance, onReady, onRenderer };
  }, [appearance, onReady, onRenderer]);

  useEffect(() => {
    let active = true;
    const element = mount.current;
    function release() {
      const current = renderer.current;
      renderer.current = null;
      latest.current.onRenderer?.(null);
      current?.dispose();
    }
    function fail() {
      if (!active) return;
      setStatus("failed");
      release();
      latest.current.onReady?.();
    }
    element.addEventListener("avatarerror", fail);
    loadAvatarPreview()
      .then(({ createAvatarPreview }) => {
        if (!active) return;
        const platformColor = getComputedStyle(element)
          .getPropertyValue("--color-brand-soft")
          .trim();
        const view = createAvatarPreview(element, { platformColor, initialAppearance: latest.current.appearance });
        renderer.current = view;
        setStatus("ready");
        latest.current.onRenderer?.(view);
        latest.current.onReady?.();
      })
      .catch(fail);
    return () => {
      active = false;
      element.removeEventListener("avatarerror", fail);
      release();
      element.replaceChildren();
    };
  }, [attempt]);

  useEffect(() => {
    if (status === "ready") renderer.current?.setRotation(angle);
  }, [status, angle]);

  useEffect(() => {
    const view = renderer.current;
    if (!view) return;
    view.setAppearance(appearance);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const motion = mount.current
      ?.querySelector("canvas")
      ?.animate?.(
        [
          { transform: "translateY(0) rotate(0)" },
          { transform: "translateY(-4px) rotate(-1.6deg)", offset: 0.45 },
          { transform: "translateY(0) rotate(0)" }
        ],
        { duration: 280, easing: "cubic-bezier(.22,.6,.3,1)" }
      );
    return () => motion?.cancel();
  }, [appearance]);
  useEffect(() => {
    if (framing && status === "ready") renderer.current?.setView(framing);
  }, [framing, status]);

  useEffect(() => {
    const view = renderer.current;
    if (!view || status !== "ready") return;
    if (pose) {
      view.setPose(pose);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      view.setPose("idle");
      return;
    }
    view.setPose("talk");
    const timer = window.setTimeout(
      () => view.setPose(entering ? "walk" : "idle"),
      entering ? 430 : 720
    );
    return () => window.clearTimeout(timer);
  }, [status, entering, pose]);

  const sliderAngle = turnAngle(angle);
  const rotation = angle > 180 ? angle - 360 : angle;

  return (
    <section className="game-avatar-stage" data-state={status} data-entering={Boolean(entering)}>
      <div className="game-avatar-stage__scene">
        <PlaygroundBackdrop />
        <div className="game-avatar-stage__beam" aria-hidden="true" />
        <div
          className="game-avatar-stage__actor"
          role="slider"
          aria-label="캐릭터 회전"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={sliderAngle}
          aria-valuetext={`${sliderAngle}도`}
          aria-disabled={!canTurn}
          tabIndex={canTurn ? 0 : -1}
          data-ph-capture-attribute-action="avatar_lab_rotate"
          onPointerDown={beginTurn}
          onPointerMove={moveTurn}
          onPointerUp={endTurn}
          onPointerCancel={endTurn}
          onLostPointerCapture={endTurn}
          onKeyDown={turnWithKeys}
        >
          <div className="game-avatar-stage__model" ref={mount} />
          {canTurn && (
            <span className="game-avatar-stage__turn-hint" aria-hidden="true">
              <MoveHorizontal size={16} />
              좌우로 드래그
            </span>
          )}
        </div>
        {status === "failed" && (
          <div className="game-avatar-stage__retry">
            <p>캐릭터 미리보기를 불러오지 못했어요.</p>
            <button
              type="button"
              onClick={() => {
                setStatus("loading");
                setAttempt((a) => a + 1);
              }}
              data-ph-capture-attribute-action="avatar_load_retry"
            >
              다시 불러오기
            </button>
          </div>
        )}
      </div>
      {showRotationControl && (
        <label className="avatar-stage-rotation">
          <span>돌려 보기</span>
          <input
            id="rotation"
            type="range"
            min="-180"
            max="180"
            value={rotation}
            disabled={!canTurn}
            data-ph-capture-attribute-action="avatar_lab_rotate"
            onChange={event => setAngle(Number(event.target.value))}
          />
          <span aria-hidden="true">{rotation === 0 ? "정면" : `${rotation}°`}</span>
        </label>
      )}
      {children && <div className="game-avatar-stage__dialogue">{children}</div>}
    </section>
  );
}
