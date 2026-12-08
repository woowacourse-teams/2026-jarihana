import { useState } from "react";
import { GameAvatarStage } from "./signup/GameAvatarStage.jsx";

export function AvatarWorkbenchPreview({ appearance, entering = false, onReady, onRenderer, children }) {
  const [framing, setFraming] = useState("body");
  const [pose, setPose] = useState("idle");

  return (
    <>
      <GameAvatarStage
        appearance={appearance}
        entering={entering}
        onReady={onReady}
        onRenderer={onRenderer}
        view={entering ? "body" : framing}
        pose={entering ? undefined : pose}
        showRotationControl
      >
        {children}
      </GameAvatarStage>
      <div className="avatar-stage-controls">
        <div role="group" aria-label="미리보기 확대">
          {[["body", "전체 보기"], ["face", "얼굴 확대"]].map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={entering}
              aria-pressed={framing === value}
              onClick={() => setFraming(value)}
              data-ph-capture-attribute-action="avatar_lab_view_change"
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="캐릭터 동작">
          {[["idle", "서 있기"], ["walk", "걷기"], ["talk", "말하기"]].map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={entering}
              aria-pressed={pose === value}
              onClick={() => setPose(value)}
              data-ph-capture-attribute-action="avatar_lab_pose_change"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
