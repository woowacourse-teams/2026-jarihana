import { useCallback, useEffect, useRef } from "react";

const DIRECTION_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const DEAD_ZONE = 0.16;
const STICK_TRAVEL = 0.30;

export function WalkJoystick({ movementRef, onStep }) {
  const pad = useRef(null);
  const contact = useRef(null);
  const keys = useRef(new Set());

  const setDirection = useCallback((x, y) => {
    const element = pad.current;
    const magnitude = Math.hypot(x, y);
    const limit = Math.max(1, magnitude);
    const strength = Math.max(0, (Math.min(1, magnitude) - DEAD_ZONE) / (1 - DEAD_ZONE));
    if (element) {
      const travel = element.clientWidth * STICK_TRAVEL;
      element.style.setProperty("--stick-x", `${x / limit * travel}px`);
      element.style.setProperty("--stick-y", `${y / limit * travel}px`);
    }
    if (strength) movementRef.current?.(-y / magnitude * strength, x / magnitude * strength);
    else movementRef.current?.(0, 0);
  }, [movementRef]);

  const release = useCallback(() => {
    const pointerId = contact.current?.id;
    contact.current = null;
    keys.current.clear();
    if (pointerId !== undefined && pad.current?.hasPointerCapture(pointerId)) {
      pad.current.releasePointerCapture(pointerId);
    }
    setDirection(0, 0);
  }, [setDirection]);

  useEffect(() => {
    const onVisibilityChange = () => { if (document.hidden) release(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", release);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", release);
      release();
    };
  }, [release]);

  function begin(event) {
    if (event.button !== 0 || contact.current) return;
    event.preventDefault();
    const element = event.currentTarget;
    if (keys.current.size) release();
    contact.current = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: element.clientWidth * STICK_TRAVEL };
    element.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const start = contact.current;
    if (!start || event.pointerId !== start.id || !start.travel) return;
    setDirection((event.clientX - start.x) / start.travel, (event.clientY - start.y) / start.travel);
  }

  function end(event) {
    if (event.pointerId === contact.current?.id) release();
  }

  function steerWithKeys(event) {
    if (contact.current || !DIRECTION_KEYS.includes(event.key)) return;
    event.preventDefault();
    if (event.type === "keydown") keys.current.add(event.key);
    else keys.current.delete(event.key);
    const held = (key) => Number(keys.current.has(key));
    setDirection(held("ArrowRight") - held("ArrowLeft"), held("ArrowDown") - held("ArrowUp"));
  }

  return <button ref={pad} type="button" className="clubhouse-walk-joystick" aria-label="이동 조이스틱"
    title="밀어서 이동 · 방향키로 이동" data-ph-capture-attribute-action="space_walk_joystick"
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onKeyDown={steerWithKeys} onKeyUp={steerWithKeys} onBlur={() => { if (keys.current.size) release(); }}
    onClick={(event) => { if (event.detail === 0) onStep("forward"); }}>
    <span className="clubhouse-walk-joystick__thumb" aria-hidden="true" />
  </button>;
}
