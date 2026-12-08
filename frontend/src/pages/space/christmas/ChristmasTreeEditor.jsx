import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createTreeEditor } from "./tree/tree-editor.js";
import "./tree/tree-editor.css";

export function ChristmasTreeEditor({ initial, ornaments = [], currentMemberId, onSave, onClose }) {
  const dialogRef = useRef(null);
  const hostRef = useRef(null);
  const editorRef = useRef(null);
  const callbacks = useRef({ initial, ornaments, currentMemberId, onSave, onClose });
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    callbacks.current = { initial, ornaments, currentMemberId, onSave, onClose };
  }, [initial, ornaments, currentMemberId, onSave, onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    const editor = createTreeEditor(hostRef.current, {
      ...callbacks.current,
      onSave: (record) => callbacks.current.onSave(record),
      onBusyChange: setSaving
    });
    editorRef.current = editor;
    return () => {
      editor.destroy();
      editorRef.current = null;
      dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    editorRef.current?.updateOrnaments(ornaments);
  }, [ornaments]);

  return (
    <dialog
      aria-labelledby="christmas-tree-title"
      className="christmas-tree-dialog"
      data-ph-private
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      ref={dialogRef}
    >
      <header className="christmas-tree-dialog__header">
        <h2 id="christmas-tree-title">우리 크리스마스 트리</h2>
        <button
          aria-label="탐험으로 돌아가기"
          data-ph-capture-attribute-action="christmas_tree_close"
          disabled={saving}
          onClick={onClose}
          type="button"
        >
          탐험으로 돌아가기
        </button>
      </header>
      <div ref={hostRef} />
    </dialog>
  );
}
