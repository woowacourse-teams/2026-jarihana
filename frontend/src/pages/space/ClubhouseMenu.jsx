import { ChevronLeft, ChevronRight, LogOut, Menu, Users } from "lucide-react";
import { Button, Modal } from "../../shared/ui/index.js";
import { ClubhouseTool } from "./ClubhousePlayTools.jsx";

export function ClubhouseMenuButton({ name, count, unread, open, editing = false, ...props }) {
  const people = count == null ? "" : ` · 참여자 ${count}명`;
  const label = editing ? "아지트 꾸미기 메뉴" : `메뉴 펼치기 · ${name}${people}${unread ? " · 읽지 않은 메시지 있음" : ""}`;
  return <ClubhouseTool icon={Menu} label={label} caption={name}
    className={editing ? "clubhouse-editor-name" : "clubhouse-surface clubhouse-hud-name"}
    aria-haspopup="dialog" aria-expanded={open} action={editing ? "space_menu_toggle" : "group_playbar_toggle"} {...props}>
    {count != null && <span className="clubhouse-hud-count"><Users aria-hidden="true" />{count}</span>}
    {unread && <i className="clubhouse-menu-unread" aria-hidden="true" />}
  </ClubhouseTool>;
}

export function MenuRow({ icon: Icon, title, detail, action, ...props }) {
  return <button type="button" className="clubhouse-menu-row" aria-label={title}
    data-ph-capture-attribute-action={action} {...props}>
    {Icon && <Icon aria-hidden="true" />}
    <span>{title}{detail && <small>{detail}</small>}</span>
    <ChevronRight aria-hidden="true" />
  </button>;
}

export function ExitMenuRow({ onClick }) {
  return <MenuRow icon={LogOut} title="아지트 나가기" action="group_space_collapse" data-exit onClick={onClick} />;
}

export function MenuSwitch({ icon: Icon, label, action, value, pending, className = "", ...props }) {
  return <button type="button" className={`clubhouse-menu-row ${className}`} role="switch"
    aria-label={label} aria-checked={value} aria-busy={pending} data-ph-capture-attribute-action={action} {...props}>
    <Icon aria-hidden="true" />
    <strong>{label}</strong>
    <span aria-hidden="true">{pending ? "적용 중" : value ? "켜짐" : "꺼짐"}</span>
  </button>;
}

export function MenuBack(props) {
  return <button type="button" className="clubhouse-menu-back" aria-label="메뉴로 돌아가기"
    data-ph-capture-attribute-action="space_play_settings_back" {...props}>
    <ChevronLeft aria-hidden="true" />
  </button>;
}

export function ClubhouseConfirm({
  open = true, icon: Icon, title, description, note, onBack, onClose, closeAction, closeLabel,
  onCancel = onClose, cancelAction = closeAction, cancelLabel = "취소",
  onConfirm, confirmAction, confirmLabel, disabled
}) {
  return <Modal open={open} panelClassName="clubhouse-dialog clubhouse-confirm" title={title}
    onClose={onClose} closeLabel={closeLabel} closeAction={closeAction}
    description={open && <><span aria-hidden="true"><Icon /></span>{description}</>}>
    {onBack && <MenuBack onClick={onBack} />}
    {note && <p className="clubhouse-confirm-note">{note}</p>}
    <div className="clubhouse-confirm-actions">
      <Button variant="secondary" data-ph-capture-attribute-action={cancelAction} onClick={onCancel}>{cancelLabel}</Button>
      <Button data-ph-capture-attribute-action={confirmAction} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
    </div>
  </Modal>;
}
