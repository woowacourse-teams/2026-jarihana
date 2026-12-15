import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

const TOUCH = "(pointer: coarse) and (hover: none)";
const PORTRAIT = `${TOUCH} and (orientation: portrait)`;

function subscribeToOrientation(onChange) {
  const query = window.matchMedia?.(PORTRAIT);
  const orientation = window.screen.orientation;
  query?.addEventListener("change", onChange);
  if (orientation) orientation.addEventListener?.("change", onChange);
  else window.addEventListener("orientationchange", onChange);
  return () => {
    query?.removeEventListener("change", onChange);
    if (orientation) orientation.removeEventListener?.("change", onChange);
    else window.removeEventListener("orientationchange", onChange);
  };
}

function touchOrientation() {
  if (window.matchMedia?.(PORTRAIT)?.matches) return "portrait";
  if (!/\biPhone\b/.test(window.navigator.userAgent) || !window.matchMedia?.(TOUCH)?.matches) return null;
  // Landscape Safari reports the same safe inset on both sides of the iPhone.
  const type = window.screen.orientation?.type;
  if (type === "landscape-primary" || (!type && window.orientation === 90)) return "left";
  if (type === "landscape-secondary" || (!type && window.orientation === -90)) return "right";
  return null;
}

function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone;
}

function prefersNativeLandscape() {
  const userAgent = window.navigator.userAgent;
  return !isStandalone() && /\biPhone\b/.test(userAgent) && /\bVersion\/[\d.]+ .*\bSafari\//.test(userAgent);
}

function supportsFullscreen() {
  return Boolean(document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === "function" &&
    !isStandalone());
}

function undoLandscape(session) {
  if (session.locked) {
    try {
      window.screen.orientation.unlock();
    } catch {
      // A hidden document can reject unlock. Still exit fullscreen if we opened it.
    }
  }
  if (session.fullscreen && document.fullscreenElement === document.documentElement) {
    void document.exitFullscreen().catch(() => {});
  }
}

export function useClubhouseLandscape() {
  const orientation = useSyncExternalStore(subscribeToOrientation, touchOrientation, () => null);
  const portrait = orientation === "portrait";
  const iPhoneTop = portrait ? null : orientation;
  const active = useRef(null);

  const releaseLandscape = useCallback(() => {
    const session = active.current;
    if (!session) return;
    session.cancelled = true;
    if (!session.pending) {
      undoLandscape(session);
      active.current = null;
    }
  }, []);

  const lockLandscape = useCallback(async () => {
    const canFullscreen = supportsFullscreen() && !document.fullscreenElement;
    const sessionInProgress = active.current;
    if (!window.matchMedia?.(TOUCH)?.matches || sessionInProgress?.pending ||
      (sessionInProgress && !canFullscreen)) return Boolean(document.fullscreenElement);

    const orientation = window.screen.orientation;
    const canLock = typeof orientation?.lock === "function";
    if (!canLock && !canFullscreen) return Boolean(document.fullscreenElement);

    const session = { pending: true, cancelled: false, fullscreen: false, locked: sessionInProgress?.locked ?? false };
    active.current = session;
    try {
      if (canFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" })
          .then(() => { session.fullscreen = true; }, () => {});
      }
      if (!session.cancelled && canLock) {
        await orientation.lock("landscape");
        session.locked = true;
      }
    } catch {
      // Browsers can reject orientation locks even when the API is exposed.
    } finally {
      session.pending = false;
      if (session.cancelled || (!session.locked && !session.fullscreen)) {
        undoLandscape(session);
        active.current = null;
      }
    }
    return !session.cancelled && Boolean(document.fullscreenElement);
  }, []);

  useEffect(() => releaseLandscape, [releaseLandscape]);
  const fullscreenSupported = typeof window !== "undefined" &&
    Boolean(window.matchMedia?.(TOUCH)?.matches && supportsFullscreen());
  const preferNativeLandscape = typeof window !== "undefined" && prefersNativeLandscape();
  return { portrait, iPhoneTop, preferNativeLandscape, fullscreenSupported, lockLandscape, releaseLandscape };
}
