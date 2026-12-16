import { useId } from "react";
import { CLUBHOUSE_LAYOUTS, DEFAULT_CLUBHOUSE_LAYOUT } from "./clubhouseLayouts.js";

export function ClubhouseLayoutSettings({ value, onChange }) {
  const fieldId = useId();
  return <div className="clubhouse-layout-settings">
    <label htmlFor={fieldId}>조작 화면 디자인</label>
    <select id={fieldId} value={value ?? DEFAULT_CLUBHOUSE_LAYOUT} onChange={(event) => onChange(event.target.value)}
      data-ph-capture-attribute-action="space_hud_layout_change">
      {Object.entries(CLUBHOUSE_LAYOUTS).map(([id, layout]) => <option key={id} value={id}>{layout.label}</option>)}
    </select>
  </div>;
}
