import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Shirt, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import {
  AVATAR_PALETTE,
  AVATAR_PRESETS,
  avatarAppearanceKey
} from "../../../../public/sparring-arena/src/avatar-appearance.js";
import { AVATAR_PARTS } from "../../../../public/sparring-arena/src/avatar-part-definitions.js";
import { createAvatarEditor } from "../../../../public/sparring-arena/avatar-studio/avatar-editor.js";
import "./game-wardrobe.css";
import "../../../../public/sparring-arena/avatar-studio/avatar-details-editor.css";

const emptyImage = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const portraits = new WeakMap();

function getPortrait(renderer, appearance, size = 128, framing = "face") {
  if (!renderer) return emptyImage;
  let cache = portraits.get(renderer);
  if (!cache) {
    cache = new Map();
    portraits.set(renderer, cache);
  }
  const key = [size, framing, avatarAppearanceKey(appearance)].join("/");
  if (!cache.has(key)) {
    try {
      cache.set(key, renderer.portrait(appearance, size, framing));
      if (cache.size > 96) cache.delete(cache.keys().next().value);
    } catch {
      return emptyImage;
    }
  }
  return cache.get(key);
}

const personalPresetName = "나를 위해 만든 캐릭터";

function PresetGrid({ appearance, recommendedAppearance, renderer, disabled, onSelect }) {
  const [pictures, setPictures] = useState({});
  const presets = useMemo(() => recommendedAppearance ? [{
    id: "crew-personal", name: personalPresetName, appearance: recommendedAppearance, personal: true
  }, ...AVATAR_PRESETS] : AVATAR_PRESETS, [recommendedAppearance]);
  useEffect(() => {
    if (!renderer) return;
    let index = 0;
    let frame;
    function renderNext() {
      const preset = presets[index++];
      const image = getPortrait(renderer, preset.appearance, 256);
      if (image !== emptyImage) setPictures((current) => ({ ...current, [avatarAppearanceKey(preset.appearance)]: image }));
      if (index < presets.length) frame = requestAnimationFrame(renderNext);
    }
    frame = requestAnimationFrame(renderNext);
    return () => cancelAnimationFrame(frame);
  }, [renderer, presets]);
  const currentKey = avatarAppearanceKey(appearance);

  return (
    <div className="gw-preset-grid">
      {presets.map((preset) => {
        const look = preset.appearance;
        const lookKey = avatarAppearanceKey(look);
        const selected = lookKey === currentKey;
        return (
          <button
            key={preset.id}
            type="button"
            className={preset.personal ? "gw-preset gw-preset--personal" : "gw-preset"}
            disabled={disabled}
            aria-label={preset.name}
            aria-pressed={selected}
            data-ph-capture-attribute-action={preset.personal ? "avatar_signup_personal_preset_select" : "avatar_lab_preset_select"}
            style={{ "--gw-outfit": look.details?.colors?.top ?? AVATAR_PALETTE.outfit[look.outfit] }}
            onClick={() => {
              if (!selected) onSelect(look);
            }}
          >
            <span className="gw-portrait" aria-hidden="true">
              {pictures[lookKey] ? (
                <img src={pictures[lookKey]} alt="" />
              ) : (
                <UserRound size={34} strokeWidth={1.4} />
              )}
              {selected && (
                <span className="gw-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </span>
            <span className="gw-preset-copy">
              {preset.personal && <span className="gw-preset-badge"><Sparkles size={14} aria-hidden="true" /> {personalPresetName}</span>}
              <strong>{AVATAR_PARTS.hair[look.hair].label}</strong>
              <small>
                <i aria-hidden="true" />
                {AVATAR_PARTS.outfit[look.outfit].label}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PartsEditor({ appearance, renderer, onChange }) {
  const root = useRef(null);
  const editor = useRef(null);
  const latest = useRef({ appearance, onChange });
  useEffect(() => {
    latest.current = { appearance, onChange };
    editor.current?.replace(appearance);
  }, [appearance, onChange]);

  useEffect(() => {
    const instance = createAvatarEditor(root.current, {
      initial: latest.current.appearance,
      portrait: (look, size, framing) => getPortrait(renderer, look, size, framing),
      onChange: (look) => {
        if (avatarAppearanceKey(look) !== avatarAppearanceKey(latest.current.appearance)) {
          latest.current.onChange(look);
        }
      }
    });
    editor.current = instance;
    return () => {
      editor.current = null;
      instance.dispose();
    };
  }, [renderer]);
  return <div ref={root} className="gw-parts" />;
}

export function GameWardrobe({ appearance, recommendedAppearance, renderer, onChange, disabled = false }) {
  const [mode, setMode] = useState("presets");
  const [openedDetails, setOpenedDetails] = useState(false);
  function switchMode(next) {
    if (next === "details") setOpenedDetails(true);
    setMode(next);
  }
  return (
    <section
      className="game-wardrobe"
      aria-labelledby="game-wardrobe-heading"
      inert={disabled || undefined}
    >
      <h2 id="game-wardrobe-heading">
        <Shirt aria-hidden="true" size={22} strokeWidth={2} />
        캐릭터 옷장
      </h2>
      <div className="gw-mode" role="group" aria-label="꾸미는 방법">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={mode === "presets"}
          aria-controls="gw-presets"
          data-ph-capture-attribute-action="avatar_preset_open"
          onClick={() => switchMode("presets")}
        >
          <Sparkles size={15} aria-hidden="true" />
          추천 조합
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={mode === "details"}
          aria-controls="gw-details"
          data-ph-capture-attribute-action="avatar_parts_open"
          onClick={() => switchMode("details")}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          직접 꾸미기
        </button>
      </div>
      <div id="gw-presets" className="gw-content" hidden={mode !== "presets"}>
        <PresetGrid
          appearance={appearance}
          recommendedAppearance={recommendedAppearance}
          renderer={renderer}
          disabled={disabled}
          onSelect={onChange}
        />
      </div>
      <div id="gw-details" className="gw-content gw-content--details" hidden={mode !== "details"}>
        {openedDetails && (
          <PartsEditor appearance={appearance} renderer={renderer} onChange={onChange} />
        )}
      </div>
    </section>
  );
}
