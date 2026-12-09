import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Shirt, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import {
  AVATAR_PALETTE,
  avatarAppearanceKey
} from "../../../../public/sparring-arena/src/avatar-appearance.js";
import { AVATAR_PARTS } from "../../../../public/sparring-arena/src/avatar-part-definitions.js";
import { createAvatarEditor } from "../../../../public/sparring-arena/avatar-studio/avatar-editor.js";
import { avatarPresetCatalog, PERSONAL_PRESET_LABEL } from "../crewAvatarPresets.js";
import "./game-wardrobe.css";
import "../../../../public/sparring-arena/avatar-studio/avatar-details-editor.css";

const emptyImage = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const presetPortraitPath = "/sparring-arena/assets/avatar-preset-portraits/";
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

function PresetGrid({ appearance, personalPreset, renderer, disabled, onSelect, query }) {
  const grid = useRef(null);
  const [pictures, setPictures] = useState({});
  const [failedFiles, setFailedFiles] = useState({});
  const presets = useMemo(() => {
    const ordered = personalPreset
      ? [personalPreset, ...avatarPresetCatalog.filter(preset => preset.id !== personalPreset.id)]
      : avatarPresetCatalog;
    const terms = query.trim().toLowerCase().split(/\s+/);
    return ordered.filter(({ name }) => terms.every(term => name.toLowerCase().includes(term)));
  }, [personalPreset, query]);

  useEffect(() => {
    if (!renderer) return;
    const tiles = grid.current.querySelectorAll("[data-dynamic-portrait]");
    if (!tiles.length) return;
    const presetsById = new Map(presets.map(preset => [preset.id, preset]));
    const visible = new Set();
    let frame = 0;
    function renderNext() {
      const tile = visible.values().next().value;
      visible.delete(tile);
      observer?.unobserve(tile);
      const preset = presetsById.get(tile.dataset.dynamicPortrait);
      const image = getPortrait(renderer, preset.appearance, 256);
      if (image !== emptyImage) setPictures(current => ({ ...current, [preset.lookKey]: image }));
      frame = visible.size ? requestAnimationFrame(renderNext) : 0;
    }
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      if (!frame && visible.size) frame = requestAnimationFrame(renderNext);
      if (frame && !visible.size) { cancelAnimationFrame(frame); frame = 0; }
    });
    for (const tile of tiles) {
      if (observer) observer.observe(tile);
      else visible.add(tile);
    }
    if (visible.size) frame = requestAnimationFrame(renderNext);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [renderer, presets, failedFiles]);
  const currentKey = avatarAppearanceKey(appearance);

  return (
    <div className="gw-preset-grid" ref={grid}>
      {!presets.length && <p className="gw-search-empty" role="status">검색 결과가 없어요.</p>}
      {presets.map((preset, index) => {
        const look = preset.appearance;
        const { lookKey, portraitFile } = preset;
        const selected = lookKey === currentKey;
        const personal = preset === personalPreset;
        const showPersonalLabel = personal && preset.name !== PERSONAL_PRESET_LABEL;
        const staticPortrait = portraitFile && !failedFiles[portraitFile];
        return (
          <button
            key={preset.id}
            type="button"
            className="gw-preset"
            disabled={disabled}
            aria-label={preset.name}
            aria-describedby={showPersonalLabel ? "gw-personal-preset-label" : undefined}
            aria-pressed={selected}
            data-ph-capture-attribute-action={personal ? "avatar_signup_personal_preset_select" : "avatar_lab_preset_select"}
            style={{ "--gw-outfit": look.details?.colors?.top ?? AVATAR_PALETTE.outfit[look.outfit] }}
            onClick={() => {
              if (!selected) onSelect(look);
            }}
          >
            <span className="gw-portrait" aria-hidden="true" data-dynamic-portrait={staticPortrait ? undefined : preset.id}>
              {staticPortrait ? (
                <img
                  src={presetPortraitPath + portraitFile}
                  alt=""
                  width={256}
                  height={256}
                  decoding="async"
                  loading={index < 6 ? "eager" : "lazy"}
                  fetchPriority={index === 0 ? "high" : undefined}
                  onError={() => setFailedFiles(current => ({ ...current, [portraitFile]: true }))}
                />
              ) : pictures[lookKey] ? (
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
              <strong>{preset.showName ? preset.name : AVATAR_PARTS.hair[look.hair].label}</strong>
              <small>
                <i aria-hidden="true" />
                {AVATAR_PARTS.outfit[look.outfit].label}
              </small>
              {showPersonalLabel && (
                <span className="gw-preset-personal" id="gw-personal-preset-label">
                  <Sparkles size={13} aria-hidden="true" />
                  {PERSONAL_PRESET_LABEL}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PartsEditor({ appearance, renderer, onChange, history }) {
  const root = useRef(null);
  const editor = useRef(null);
  const latest = useRef({ appearance, onChange, renderer });
  useEffect(() => {
    latest.current = { appearance, onChange, renderer };
    editor.current?.replace(appearance);
  }, [appearance, onChange, renderer]);

  useEffect(() => {
    const instance = createAvatarEditor(root.current, {
      initial: latest.current.appearance,
      historyRoot: history?.current,
      canRenderPortraits: () => Boolean(latest.current.renderer),
      portrait: (look, size, framing) => getPortrait(latest.current.renderer, look, size, framing),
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
  }, [history]);
  useEffect(() => { editor.current?.refreshThumbnails(); }, [renderer]);
  return <div ref={root} className="gw-parts" />;
}

export function GameWardrobe({
  appearance, personalPreset,
  renderer, onChange, disabled = false, keepHistoryVisible = false
}) {
  const history = useRef(null);
  const presetRegion = useRef(null);
  const [query, setQuery] = useState("");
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
      {mode === "presets" && (
        <input
          className="gw-search"
          type="search"
          aria-label="추천 아바타 이름 검색"
          aria-controls="gw-presets"
          placeholder="아바타 이름 검색"
          value={query}
          disabled={disabled}
          data-ph-private
          data-ph-capture-attribute-action="avatar_preset_search"
          onChange={event => {
            setQuery(event.target.value);
            presetRegion.current.scrollTop = 0;
          }}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
          }}
        />
      )}
      {/* The scroll region needs keyboard focus for Page Up and Page Down. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div id="gw-presets" ref={presetRegion} className="gw-content" role="region" aria-label="추천 조합" tabIndex={keepHistoryVisible ? 0 : undefined} hidden={mode !== "presets"}>
        <PresetGrid
          appearance={appearance}
          personalPreset={personalPreset}
          query={query}
          renderer={renderer}
          disabled={disabled}
          onSelect={onChange}
        />
      </div>
      <div id="gw-details" className="gw-content gw-content--details" hidden={mode !== "details"}>
        {(openedDetails || keepHistoryVisible) && (
          <PartsEditor
            appearance={appearance}
            renderer={mode === "details" ? renderer : null}
            onChange={onChange}
            history={keepHistoryVisible ? history : undefined}
          />
        )}
      </div>
      {keepHistoryVisible && <div ref={history} />}
    </section>
  );
}
