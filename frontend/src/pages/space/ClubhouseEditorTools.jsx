import { Box, Check, X } from "lucide-react";
import { Modal } from "../../shared/ui/index.js";

const paintColors = [
  ["코랄", "#ce495e"], ["골드", "#f4a435"], ["민트", "#26a58d"], ["남색", "#364677"], ["라일락", "#a276cb"]
];

export function EditorCatalog({ title, hidden, filters, onClose, children }) {
  return <footer className="space-studio__dock" hidden={hidden}>
    <div className="space-studio__dock-heading"><strong>{title}</strong>
      <button type="button" className="space-icon-button" aria-label="꾸미기 항목 닫기"
        data-ph-capture-attribute-action="space_catalog_close" onClick={onClose}><X size={18} /></button></div>
    {filters}{children}
  </footer>;
}

export function EditorPaint({ item, thumbnail, onColor, onClose, children }) {
  return <Modal open title="색상 변경" panelClassName="clubhouse-dialog clubhouse-editor-paint" onClose={onClose}>
    <div className="clubhouse-editor-paint__preview">
      {thumbnail ? <img src={thumbnail} alt="" /> : <Box size={84} aria-hidden="true" />}
      <p>가구에 입힐 색을 골라 보세요.</p>
      <div className="clubhouse-editor-paint__palette">
        {paintColors.map(([name, color]) => <button key={color} type="button" aria-label={name} aria-pressed={item.color === color}
          data-ph-capture-attribute-action="space_asset_color" onClick={() => onColor(color)}>
          <span style={{ backgroundColor: color }}>{item.color === color && <Check size={18} aria-hidden="true" />}</span>
        </button>)}
      </div>
    </div>
    {children}
  </Modal>;
}
