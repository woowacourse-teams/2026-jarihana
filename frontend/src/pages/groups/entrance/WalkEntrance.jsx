import { ArrowRight, Footprints } from "lucide-react";
import "./walk-entrance.css";

export function WalkEntrance({ cover, preview, entering, onEnter, buttonRef }) {
  return (
    <div className="walk-entrance" data-entering={entering || undefined}>
      <div className="walk-entrance__view" aria-hidden="true">
        <img className="walk-entrance__room" src={preview} alt="" decoding="async" />
        <div className="walk-entrance__cover">
          <img src={cover || preview} alt="" decoding="async" />
        </div>
        <div className="walk-entrance__shade" />
        <div className="walk-entrance__threshold" />
      </div>
      <button
        ref={buttonRef}
        type="button"
        className="walk-entrance__button"
        aria-label="놀러가기"
        aria-controls="group-clubhouse-scene"
        aria-busy={entering || undefined}
        disabled={entering}
        data-ph-capture-attribute-action="group_space_expand"
        onClick={onEnter}
      >
        <span className="walk-entrance__icon" aria-hidden="true"><Footprints size={20} /></span>
        <span className="walk-entrance__label">
          <span>아지트 안으로</span>
          <strong>놀러가기</strong>
        </span>
        <ArrowRight className="walk-entrance__arrow" size={17} aria-hidden="true" />
      </button>
    </div>
  );
}
