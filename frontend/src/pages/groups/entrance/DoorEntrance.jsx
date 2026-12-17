import { ArrowUpRight, DoorOpen } from "lucide-react";
import "./door-entrance.css";

export function DoorEntrance({ cover, preview, entering, onEnter }) {
  return <div className="clubhouse-door-entrance" data-entering={entering || undefined}>
    <div className="clubhouse-door-entrance__room" aria-hidden="true">
      <img src={preview} alt="" />
    </div>
    <div className="clubhouse-door-entrance__leaf" aria-hidden="true">
      <img src={cover || preview} alt="" />
    </div>
    <div className="clubhouse-door-entrance__mist" aria-hidden="true" />
    <button
      type="button"
      className="clubhouse-door-entrance__trigger"
      aria-label="놀러가기"
      aria-busy={entering || undefined}
      disabled={entering}
      data-ph-capture-attribute-action="group_space_expand"
      onClick={onEnter}
    >
      <DoorOpen size={22} aria-hidden="true" />
      <span><small>열린 문 너머</small><strong>놀러가기</strong></span>
      <ArrowUpRight size={16} aria-hidden="true" />
    </button>
  </div>;
}
