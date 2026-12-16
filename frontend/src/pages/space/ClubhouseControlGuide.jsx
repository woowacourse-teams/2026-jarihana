import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Crosshair, Gamepad2, Keyboard, Move } from "lucide-react";
import { clubhouseViewport } from "./clubhouseViewport.js";

const TOUCH = "(pointer: coarse)";
const COMMON_STEP = {
  title: "도움말 다시 보기", text: "오른쪽 위 메뉴의 조작 도움말에서 이 안내를 다시 볼 수 있어요.",
  targets: "[data-guide-target=help]", point: [.86, .25]
};

function subscribeTouch(change) {
  const query = window.matchMedia?.(TOUCH);
  query?.addEventListener?.("change", change);
  return () => query?.removeEventListener?.("change", change);
}

function touchControls() {
  return Boolean(window.matchMedia?.(TOUCH)?.matches);
}

function getSteps(touch, snowball, greet, dragLook) {
  if (touch) return [
    { title: "왼쪽을 눌러 이동", text: "왼쪽에서 손을 댄 곳에 조이스틱이 생겨요. 살짝 밀면 걷고, 끝까지 밀면 달려요.",
      point: [.23, .62], Icon: Gamepad2, panel: "right" },
    { title: "오른쪽을 밀어 둘러보기", text: "오른쪽 빈 공간을 밀면 시선이 돌아요. 가까운 대상을 바라보고 화면에 뜨는 행동을 누르세요.",
      point: [.75, .53], Icon: Move },
    { title: "점프와 인사", text: `오른쪽 아래 위쪽 화살표는 점프예요. 하단 도구에서 인사할 수 있어요.${snowball ? " 눈덩이를 고르고 빈 곳을 탭하면 던져요." : ""}`,
      targets: "[data-guide-target=touch-actions], [data-guide-target=jump]", point: [.85, .78] },
    COMMON_STEP
  ];
  return [
    { title: "키보드로 이동", text: "W · A · S · D로 걷고 Shift를 함께 누르면 달려요. Space는 점프예요.",
      point: [.24, .53], Icon: Keyboard, panel: "right" },
    { title: "마우스로 둘러보고 행동하기", text: dragLook ? "빈 곳을 드래그해 둘러보세요. 가까운 대상의 행동 버튼을 누르거나 E로 행동하세요." : "빈 곳을 클릭한 뒤 마우스로 둘러보세요. 대상 가까이에서 바라보고 E를 누르면 행동할 수 있어요. Q로 마우스 커서를 꺼낼 수 있어요.",
      detail: [greet && "H로 인사", snowball && "1은 맨손, 2는 눈덩이, 좌클릭으로 사용"].filter(Boolean).join(" · "),
      point: [.68, .49], Icon: Crosshair },
    COMMON_STEP
  ];
}

function localBox(node, viewport) {
  const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
  if (!width || !height) return null;
  const start = viewport.toLocal(left, top);
  const end = viewport.toLocal(right, bottom);
  return {
    left: Math.min(start.x, end.x), top: Math.min(start.y, end.y),
    right: Math.max(start.x, end.x), bottom: Math.max(start.y, end.y)
  };
}

function center(box) {
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

function edgeToward(box, point) {
  const mid = center(box);
  const dx = point.x - mid.x, dy = point.y - mid.y;
  const scale = Math.max(1, 2 * Math.abs(dx) / (box.right - box.left), 2 * Math.abs(dy) / (box.bottom - box.top));
  return { x: mid.x + dx / scale, y: mid.y + dy / scale };
}

export function ClubhouseControlGuide({ onClose, roomConnected, roomPlay, practicePlay, dragLook }) {
  const touch = useSyncExternalStore(subscribeTouch, touchControls, () => false);
  const steps = getSteps(touch, touch ? roomPlay || practicePlay : roomPlay, roomConnected, dragLook);
  const [index, setIndex] = useState(0);
  const stepIndex = Math.min(index, steps.length - 1);
  const { title, text, detail, targets, point, Icon, panel } = steps[stepIndex];
  const [pointX, pointY] = point;
  const last = stepIndex === steps.length - 1;
  const dialog = useRef(null);
  const card = useRef(null);
  const skipButton = useRef(null);
  const nextButton = useRef(null);
  const focus = useRef(null);
  const arrow = useRef(null);
  const titleId = useId();
  const textId = useId();
  const markerId = useId();

  useLayoutEffect(() => {
    const root = dialog.current;
    function keepFocusInGuide() {
      if (!root.contains(document.activeElement)) nextButton.current?.focus({ preventScroll: true });
    }
    nextButton.current?.focus({ preventScroll: true });
    const frame = window.requestAnimationFrame(keepFocusInGuide);
    document.addEventListener("focusin", keepFocusInGuide);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("focusin", keepFocusInGuide);
    };
  }, [stepIndex]);

  useLayoutEffect(() => {
    const root = dialog.current;
    const panelNode = card.current;
    const stage = root.closest(".space-studio");
    const nodes = targets && stage ? [...stage.querySelectorAll(targets)] : [];

    function position() {
      const viewport = clubhouseViewport(root);
      const boxes = nodes.map(node => localBox(node, viewport)).filter(Boolean);
      const cardBox = localBox(panelNode, viewport);
      if (!cardBox) return;
      const x = viewport.width * pointX, y = viewport.height * pointY;
      const box = boxes.length ? {
        left: Math.min(...boxes.map(bounds => bounds.left)) - 4,
        top: Math.min(...boxes.map(bounds => bounds.top)) - 4,
        right: Math.max(...boxes.map(bounds => bounds.right)) + 4,
        bottom: Math.max(...boxes.map(bounds => bounds.bottom)) + 4
      } : { left: x - 29, top: y - 29, right: x + 29, bottom: y + 29 };
      Object.assign(focus.current.style, {
        left: `${box.left}px`, top: `${box.top}px`,
        width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px`
      });
      const from = edgeToward(cardBox, center(box));
      const to = edgeToward(box, center(cardBox));
      arrow.current.setAttribute("d", `M ${from.x} ${from.y} L ${to.x} ${to.y}`);
    }

    position();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(position) : null;
    for (const node of [root, panelNode, ...nodes]) observer?.observe(node);
    window.addEventListener("resize", position);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [targets, pointX, pointY]);

  useLayoutEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        (document.activeElement === skipButton.current ? nextButton : skipButton).current?.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return <div className="clubhouse-control-guide" role="dialog" aria-modal="true" aria-labelledby={titleId}
    aria-describedby={textId} ref={dialog}>
    <div ref={focus} className="clubhouse-control-guide__focus" data-example={Boolean(Icon)} aria-hidden="true">
      {Icon && <Icon size={30} />}
    </div>
    <svg className="clubhouse-control-guide__arrow" aria-hidden="true">
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 0 L 9 5 L 0 10 Z" fill="currentColor" />
        </marker>
      </defs>
      <path ref={arrow} stroke="currentColor" strokeWidth="2" fill="none" markerEnd={`url(#${markerId})`} />
    </svg>
    <div ref={card} className="clubhouse-control-guide__card" data-side={panel || "left"}>
      <span className="clubhouse-control-guide__step">조작 가이드 · {stepIndex + 1}/{steps.length}</span>
      <h2 id={titleId}>{title}</h2>
      <p id={textId}>{text}{detail && <><br />{detail}</>}</p>
      <div className="clubhouse-control-guide__buttons">
        <button ref={skipButton} type="button" data-ph-capture-attribute-action="space_control_guide_skip" onClick={onClose}>건너뛰기</button>
        <button ref={nextButton} type="button" data-ph-capture-attribute-action={last ? "space_control_guide_finish" : "space_control_guide_next"}
          onClick={() => last ? onClose() : setIndex(stepIndex + 1)}>{last ? "시작" : "다음"}</button>
      </div>
    </div>
  </div>;
}
