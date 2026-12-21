import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CornerDownLeft, LoaderCircle, Send, X } from "lucide-react";
import { ROOM_CHAT_MAX_LENGTH } from "../../features/group-space/realtime/protocol.js";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";

export function RoomChat({ messages, sendChat, connected, open, onOpen, onClose, blocked = false, hideToggle = false, touch = false }) {
  const dialog = useRef(null);
  const panel = useRef(null);
  const input = useRef(null);
  const log = useRef(null);
  const followLatest = useRef(true);
  const pending = useRef(false);
  const composing = useRef(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open || blocked) return undefined;
    function handleEnter(event) {
      if (event.key !== "Enter" || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const scene = panel.current?.closest(".space-studio")?.querySelector(".room-canvas");
      if (event.target !== document.body && !scene?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) onOpen();
    }
    window.addEventListener("keydown", handleEnter, true);
    return () => window.removeEventListener("keydown", handleEnter, true);
  }, [open, blocked, onOpen]);

  useLayoutEffect(() => {
    followLatest.current = true;
    if (!open) return undefined;
    const sheet = dialog.current;
    const viewport = window.visualViewport;
    function placeAboveKeyboard() {
      if (!sheet || !viewport) return;
      sheet.style.top = `${viewport.offsetTop}px`;
      sheet.style.left = `${viewport.offsetLeft}px`;
      sheet.style.width = `${viewport.width}px`;
      sheet.style.height = `${viewport.height}px`;
      if (followLatest.current && log.current) log.current.scrollTop = log.current.scrollHeight;
    }
    // A modal dialog escapes the landscape transform when the phone keyboard stays upright.
    placeAboveKeyboard();
    sheet?.showModal();
    input.current?.focus({ preventScroll: true });
    if (!sheet) return undefined;
    viewport?.addEventListener("resize", placeAboveKeyboard);
    viewport?.addEventListener("scroll", placeAboveKeyboard);
    return () => {
      viewport?.removeEventListener("resize", placeAboveKeyboard);
      viewport?.removeEventListener("scroll", placeAboveKeyboard);
      sheet.close();
    };
  }, [open, touch]);
  useLayoutEffect(() => {
    if (followLatest.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, open]);

  function close() {
    const scene = panel.current?.closest(".space-studio")?.querySelector(".room-canvas");
    dialog.current?.close();
    onClose();
    scene?.focus({ preventScroll: true });
  }
  async function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || composing.current || !connected || pending.current) return;
    input.current?.focus({ preventScroll: true });
    pending.current = true;
    setSending(true);
    if (touch) setDraft("");
    setError("");
    try {
      await sendChat(text);
      if (!touch) setDraft("");
    } catch (failure) {
      if (touch) setDraft(value => value || draft);
      setError(failure.message || "메시지를 보내지 못했어요.");
    } finally {
      setSending(false);
      pending.current = false;
    }
  }
  const visible = open ? messages : messages.slice(-3);
  const SendIcon = sending ? LoaderCircle : touch ? Send : CornerDownLeft;
  const chat = <section ref={panel} className={`room-chat${open ? " room-chat--open" : ""}`}
    aria-label="아지트 대화" data-ph-private>
    <div ref={log} className="room-chat__log" role="log" aria-label="아지트 대화 내역" aria-relevant="additions"
      onScroll={(event) => {
        const element = event.currentTarget;
        followLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
      }}>
      {visible.map((message) => <p key={message.messageId}><strong>{message.displayName}</strong> {message.text}</p>)}
    </div>
    {open ? <>
      {!connected && <ClubhouseNotice as="p" tone="loading">아지트에 다시 연결하는 중이에요.</ClubhouseNotice>}
      <form onSubmit={submit} data-ph-capture-attribute-action="space_chat_send">
        <input ref={input} className="ui-field__control ui-field__control--underline" aria-label="아지트 대화 입력" placeholder="한마디 남기기" maxLength={ROOM_CHAT_MAX_LENGTH}
          autoComplete="off" enterKeyHint="send" value={draft} readOnly={sending && !touch}
          data-ph-capture-attribute-action="space_chat_input" onChange={(event) => { setDraft(event.target.value); setError(""); }}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={(event) => {
            if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
              if (event.key === "Enter") event.preventDefault();
              return;
            }
            if (event.key === "Enter" && (event.repeat || !draft.trim())) {
              event.preventDefault();
              if (!event.repeat && !pending.current) {
                setDraft("");
                close();
              }
            }
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
          }} />
        <button type="submit" disabled={!connected || sending || !draft.trim()} aria-label="보내기" aria-busy={sending || undefined}
          onPointerDown={event => event.preventDefault()}
          data-ph-capture-attribute-action="space_chat_send"><SendIcon size={touch ? 19 : 15} aria-hidden="true" /></button>
        <button type="button" aria-label="아지트 대화 접기" data-ph-capture-attribute-action="space_chat_close"
          onClick={close}><X size={14} aria-hidden="true" /></button>
      </form>
      {error && <ClubhouseNotice as="p" tone="error">{error}</ClubhouseNotice>}
    </> : !hideToggle && <button type="button" className="room-chat__toggle" disabled={blocked} aria-label="아지트 대화 열기" aria-keyshortcuts="Enter"
      data-ph-capture-attribute-action="space_chat_open" onClick={onOpen}>
      <span className="clubhouse-play-hud__keyboard-copy"><kbd>Enter</kbd>로 대화</span>
      <span className="clubhouse-play-hud__touch-copy">탭하여 대화</span>
    </button>}
  </section>;
  if (!touch || !open) return chat;
  return <dialog className="room-chat-sheet" ref={dialog} aria-label="아지트 대화" onCancel={close}>
    <button type="button" className="room-chat-sheet__backdrop" aria-label="아지트로 돌아가기" tabIndex={-1}
      data-ph-capture-attribute-action="space_chat_close" onClick={close} />
    {chat}
  </dialog>;
}
