import { useEffect, useState } from "react";

export function ClubhouseHint({ ready, hidden, editing = false }) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!ready || dismissed) return;
    const dismiss = () => setDismissed(true);
    const timer = window.setTimeout(dismiss, 6500);
    window.addEventListener("keydown", dismiss);
    window.addEventListener("pointerdown", dismiss);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("pointerdown", dismiss);
    };
  }, [ready, dismissed]);
  if (!ready || dismissed || hidden) return null;
  return <div className={editing ? "clubhouse-play-hud__hint clubhouse-editor-hint" : "clubhouse-play-hud__hint"}>
    <span className="clubhouse-play-hud__keyboard-copy">
      {editing ? "가구를 끌어 이동" : <><kbd>WASD</kbd> 이동</>}<i />드래그로 둘러보기
    </span>
    <span className="clubhouse-play-hud__touch-copy">{editing ? "가구를 끌어 옮겨요" : "화면을 밀어 둘러보기"}</span>
  </div>;
}
