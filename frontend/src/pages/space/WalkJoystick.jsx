import { clubhouseDrag, clubhouseViewport } from "./clubhouseViewport.js";
import { useCallback, useEffect, useRef } from "react";

const DIRECTION_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const DEAD_ZONE = 0.16;
const STICK_TRAVEL = 34;
const RUN_START = 0.82;
const RUN_STOP = 0.72;

export function WalkJoystick({ movementRef, onStep }) {
  const pad = useRef(null);
  const contact = useRef(null);
  const keys = useRef(new Set());

  const setDirection = useCallback((x, y, fromTouch = false) => {
    const element = pad.current;
    const magnitude = Math.hypot(x, y);
    const limit = Math.max(1, magnitude);
    const strength = Math.max(0, (Math.min(1, magnitude) - DEAD_ZONE) / (1 - DEAD_ZONE));
    const running = fromTouch && magnitude >= (contact.current.running ? RUN_STOP : RUN_START);
    if (fromTouch) contact.current.running = running;
    if (element) {
      element.style.setProperty("--stick-x", `${x / limit * STICK_TRAVEL}px`);
      element.style.setProperty("--stick-y", `${y / limit * STICK_TRAVEL}px`);
      element.toggleAttribute("data-running", running);
    }
    if (strength) movementRef.current?.(-y / magnitude * strength, x / magnitude * strength, running);
    else movementRef.current?.(0, 0);
  }, [movementRef]);

  const release = useCallback(() => {
    const pointerId = contact.current?.id;
    contact.current = null;
    keys.current.clear();
    pad.current?.removeAttribute("data-active");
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
    const { x, y } = clubhouseViewport(element).toLocal(event.clientX, event.clientY);
    contact.current = { id: event.pointerId, x: event.clientX, y: event.clientY, running: false };
    element.style.setProperty("--stick-origin-x", `${x}px`);
    element.style.setProperty("--stick-origin-y", `${y}px`);
    element.setAttribute("data-active", "");
    element.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const start = contact.current;
    if (!start || event.pointerId !== start.id) return;
    const { x, y } = clubhouseDrag(event.currentTarget, event.clientX - start.x, event.clientY - start.y);
    setDirection(x / STICK_TRAVEL, y / STICK_TRAVEL, true);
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
    title="살짝 밀어 걷기 · 끝까지 밀어 달리기" data-ph-capture-attribute-action="space_walk_joystick"
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onKeyDown={steerWithKeys} onKeyUp={steerWithKeys} onBlur={() => { if (keys.current.size) release(); }}
    onClick={(event) => { if (event.detail === 0) onStep("forward"); }}>
    <span className="clubhouse-walk-joystick__base" aria-hidden="true">
      <span className="clubhouse-walk-joystick__thumb" />
    </span>
  </button>;
}
