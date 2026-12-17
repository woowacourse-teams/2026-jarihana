import { useState } from "react";
import { ArrowRight, ChevronsLeftRight } from "lucide-react";
import "./swipe-entrance.css";

export function SwipeEntrance({ cover, preview, entering, onEnter }) {
  const [coverAmount, setCoverAmount] = useState(40);

  return (
    <div
      className="clubhouse-swipe"
      data-entering={entering || undefined}
      style={{ "--swipe-ratio": coverAmount / 100 }}
    >
      <img className="clubhouse-swipe__room" src={preview} alt="" draggable={false} />
      <img className="clubhouse-swipe__cover" src={cover} alt="" draggable={false} />
      <div className="clubhouse-swipe__shade" aria-hidden="true" />
      <div className="clubhouse-swipe__divider" aria-hidden="true">
        <span className="clubhouse-swipe__handle"><ChevronsLeftRight size={22} /></span>
      </div>

      <input
        className="clubhouse-swipe__slider"
        type="range"
        min={0}
        max={100}
        value={coverAmount}
        aria-label="아지트 미리보기 조절"
        aria-valuetext={`아지트 ${100 - coverAmount}% 보기`}
        data-ph-capture-attribute-action="group_space_preview_reveal"
        disabled={entering}
        onChange={event => setCoverAmount(event.currentTarget.valueAsNumber)}
      />

      <div className="clubhouse-swipe__caption">
        <strong>밀어서 둘러보기</strong>
        <span>손잡이를 좌우로 움직여 보세요</span>
      </div>
      <button
        className="clubhouse-swipe__enter"
        type="button"
        aria-label="놀러가기"
        data-ph-capture-attribute-action="group_space_expand"
        disabled={entering}
        onClick={onEnter}
      >
        {entering ? "아지트 준비 중" : "놀러가기"}
        {!entering && <ArrowRight size={17} aria-hidden="true" />}
      </button>
    </div>
  );
}
