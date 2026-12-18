import { useId, useLayoutEffect, useRef, useState } from "react";
import { Mouse } from "lucide-react";
import { useClubhouseTouch } from "./clubhouseViewport.js";
import hand from "./tutorial-touch-hand.webp";

function Demo({ touch, first, dragLook }) {
  if (touch) return <div className="clubhouse-guide-demo" data-demo={first ? "stick" : "drag"} aria-hidden="true">
    {first ? <span className="clubhouse-guide-demo__stick"><span /></span>
      : <span className="clubhouse-guide-demo__track" />}
    <img className="clubhouse-guide-demo__hand" src={hand} alt="" />
  </div>;

  return <div className="clubhouse-guide-demo" aria-hidden="true">
    {first ? <div className="clubhouse-guide-demo__wasd">
      {["W", "A", "S", "D"].map(key => <kbd key={key}>{key}</kbd>)}
    </div> : <div className="clubhouse-guide-demo__mouse">
      <Mouse size={34} /><span>{dragLook ? "← 드래그 →" : "클릭 후 이동"}</span>
    </div>}
  </div>;
}

export function ClubhouseControlGuide({ onClose, onSkip = onClose, dragLook }) {
  const touch = useClubhouseTouch();
  const [first, setFirst] = useState(true);
  const dialog = useRef(null);
  const next = useRef(null);
  const titleId = useId();
  const textId = useId();
  const title = touch ? (first ? "왼쪽을 눌러 이동" : "오른쪽을 밀어 둘러보기")
    : (first ? "키보드로 이동" : "마우스로 둘러보고 행동하기");
  const copy = touch
    ? first ? "화면 왼쪽에 손을 대면 조이스틱이 나타나요. 가고 싶은 쪽으로 밀어 보세요."
      : "오른쪽 빈 화면을 드래그하면 시선이 돌아가요. 물건 가까이에서는 화면에 뜨는 행동 버튼을 눌러요."
    : first ? `WASD${dragLook ? "나 방향키" : ""}로 걷고 Shift를 함께 누르면 달려요. Space로 점프해요.`
      : dragLook ? "빈 화면을 드래그해서 시선을 돌려요. 물건 가까이에서는 화면의 버튼이나 E 키로 행동해요."
        : "빈 화면을 한 번 클릭하고 마우스를 움직여 둘러봐요. E로 행동하고 Q를 누르면 커서가 나타나요.";

  useLayoutEffect(() => {
    const root = dialog.current;
    function keepFocus() {
      if (!root.contains(document.activeElement)) next.current?.focus({ preventScroll: true });
    }
    next.current?.focus({ preventScroll: true });
    const frame = window.requestAnimationFrame(keepFocus);
    document.addEventListener("focusin", keepFocus);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("focusin", keepFocus);
    };
  }, [first]);

  useLayoutEffect(() => {
    const root = dialog.current;
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onSkip();
      } else if (event.key === "Tab") {
        event.preventDefault();
        const buttons = [...root.querySelectorAll("button")];
        const current = buttons.indexOf(document.activeElement);
        buttons[(current + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
    }
    root.addEventListener("keydown", handleKeyDown);
    return () => root.removeEventListener("keydown", handleKeyDown);
  }, [onSkip]);

  return <div className="clubhouse-control-guide" role="dialog" aria-modal="true" aria-labelledby={titleId}
    aria-describedby={textId} ref={dialog}>
    <div className="clubhouse-control-guide__card">
      <div className="clubhouse-control-guide__header"><span>기본 조작</span><span>{first ? "1" : "2"} / 2</span></div>
      <Demo key={String(first)} first={first} touch={touch} dragLook={dragLook} />
      <h2 id={titleId}>{title}</h2>
      <p id={textId}>{copy}</p>
      <div className="clubhouse-control-guide__buttons">
        <button type="button" data-ph-capture-attribute-action="space_control_guide_skip" onClick={onSkip}>건너뛰기</button>
        {!first && <button type="button" data-ph-capture-attribute-action="space_control_guide_previous" onClick={() => setFirst(true)}>이전</button>}
        <button ref={next} type="button" data-ph-capture-attribute-action={first ? "space_control_guide_next" : "space_control_guide_finish"}
          onClick={() => first ? setFirst(false) : onClose()}>{first ? "다음" : "시작"}</button>
      </div>
    </div>
  </div>;
}
