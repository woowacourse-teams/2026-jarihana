import { useLayoutEffect, useRef } from "react";
import { ArrowLeft, Box, Check, Search, X } from "lucide-react";
import { Modal } from "../../shared/ui/index.js";

const paintColors = [
  ["코랄", "#ce495e"], ["골드", "#f4a435"], ["민트", "#26a58d"], ["남색", "#364677"], ["라일락", "#a276cb"]
];

export function FurnitureFilters({ compact, collections, collection, search, onSearch, onSelect, placement }) {
  const searchInput = useRef(null);
  const lastCategory = useRef(null);
  const backButton = useRef(null);
  const browsing = compact && collection != null;
  const searching = compact && Boolean(search.trim());

  useLayoutEffect(() => {
    if (!lastCategory.current) return;
    if (browsing) backButton.current?.focus();
    else {
      lastCategory.current.focus();
      lastCategory.current = null;
    }
  }, [browsing]);

  return <div className="space-studio__asset-filters">
    {browsing ? <button ref={backButton} type="button" className="clubhouse-catalog-back"
      aria-label="카테고리로 돌아가기" data-ph-capture-attribute-action="space_asset_collection_back" onClick={() => onSelect(null)}>
      <ArrowLeft size={17} aria-hidden="true" /><span>{collections.get(collection) || "전체"}</span>
    </button> : <div className="space-studio__asset-search ui-field__control--underline"><Search size={15} aria-hidden="true" />
      <input ref={searchInput} aria-label="가구와 시설 검색" placeholder={compact ? "가구 검색" : "가구·시설 검색"} value={search}
        data-ph-capture-attribute-action="space_asset_search" onChange={event => onSearch(event.target.value)} />
      {searching && <button type="button" aria-label="검색 지우기" data-ph-capture-attribute-action="space_asset_filters_reset"
        onClick={() => { onSearch(""); searchInput.current?.focus(); }}><X size={16} aria-hidden="true" /></button>}
    </div>}
    {(browsing || searching) && placement}
    <div hidden={browsing || searching} role="group" aria-label="에셋 모음" className="space-studio__asset-collections">
      {[["all", "전체"], ...collections].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={compact ? undefined : collection === id}
          data-ph-capture-attribute-action="space_asset_collection" onClick={event => {
            if (compact) lastCategory.current = event.currentTarget;
            onSelect(id);
          }}>{label}</button>)}
    </div>
  </div>;
}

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
