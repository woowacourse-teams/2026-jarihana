import { useState } from "react";
import { AvatarWorkbenchPreview } from "./AvatarWorkbenchPreview.jsx";
import { GameWardrobe } from "./signup/GameWardrobe.jsx";
import "./signup/game-signup.css";
import "./avatar.css";

export function AvatarWorkbench({
  appearance, onChange, personalPreset, disabled, entering, onReady, onRenderer,
  header, dialogue, children
}) {
  const [renderer, setRenderer] = useState(null);

  function connect(view) {
    setRenderer(view);
    onRenderer?.(view);
  }

  return (
    <>
      <div className="sg-world">
        <header className="sg-world-head">{header}</header>
        <AvatarWorkbenchPreview appearance={appearance} entering={entering} onReady={onReady} onRenderer={connect}>
          {dialogue}
        </AvatarWorkbenchPreview>
      </div>
      <div className="sg-studio">
        <div className="sg-wardrobe">
          <GameWardrobe
            appearance={appearance}
            personalPreset={personalPreset}
            renderer={renderer}
            disabled={disabled}
            onChange={onChange}
          />
        </div>
        {children}
      </div>
    </>
  );
}
