import { ArrowUpRight, DoorOpen } from "lucide-react";
import { Link, useLocation } from "react-router";
import { DoorEntrance } from "./DoorEntrance.jsx";
import { SwipeEntrance } from "./SwipeEntrance.jsx";
import { WalkEntrance } from "./WalkEntrance.jsx";
import "./entrance-comparison.css";

function PortalEntrance({ cover, preview, entering, onEnter }) {
  return <div className="entrance-portal" data-entering={entering || undefined}>
    <img className="entrance-portal__cover" src={cover} alt="" />
    <button type="button" className="entrance-portal__gate" aria-label="놀러가기" aria-controls="group-clubhouse-scene"
      disabled={entering} data-ph-capture-attribute-action="group_space_expand" onClick={onEnter}>
      <img src={preview} alt="" />
      <span className="entrance-portal__caption"><DoorOpen size={20} aria-hidden="true" />아지트 들어가기<ArrowUpRight size={15} aria-hidden="true" /></span>
    </button>
  </div>;
}

export const entrances = {
  portal: { name: "사진 위 입구", action: "group_space_entrance_portal", Component: PortalEntrance },
  door: { name: "반쯤 열린 문", action: "group_space_entrance_door", Component: DoorEntrance },
  swipe: { name: "밀어서 미리보기", action: "group_space_entrance_swipe", Component: SwipeEntrance },
  walk: { name: "걸어 들어가기", action: "group_space_entrance_walk", Component: WalkEntrance }
};

export function EntranceLinks({ selected, pending }) {
  const { pathname, search } = useLocation();
  return <nav inert={pending} className="entrance-comparison__links" aria-label="아지트 입장 연출 비교">
    {Object.entries(entrances).map(([id, { name, action }], index) => {
      const next = new URLSearchParams(search);
      next.set("entrance", id);
      return <Link key={id} to={{ pathname, search: next.toString() }} preventScrollReset
        aria-current={selected === id ? "page" : undefined}
        data-ph-capture-attribute-action={action}>{index + 1}. {name}</Link>;
    })}
  </nav>;
}
