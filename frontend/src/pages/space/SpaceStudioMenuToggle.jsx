import { Menu } from "lucide-react";

export function SpaceStudioMenuToggle({ menuId, open, action, iconSize, buttonRef, onToggle }) {
  const label = open ? "메뉴 접기" : "메뉴 펼치기";

  return <button ref={buttonRef} type="button" className="space-studio__menu-toggle space-studio__editor-menu-toggle"
    aria-expanded={open} aria-controls={menuId} aria-label={label} title={label}
    data-ph-capture-attribute-action={action} onClick={onToggle}>
    <Menu size={iconSize} aria-hidden="true" /><span>메뉴</span>
  </button>;
}
