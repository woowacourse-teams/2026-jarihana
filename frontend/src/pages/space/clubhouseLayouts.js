const compact = {
  initialView: "thirdPerson", location: "count", board: "compact", editor: "compact", jump: "icon"
};

const singleDock = { ...compact, tools: "dock", prompt: "bubble" };

export const DEFAULT_CLUBHOUSE_LAYOUT = "e";
export const CLUBHOUSE_LAYOUTS = {
  a: { ...singleDock, label: "A · 한 줄 도구함" },
  b: { ...compact, label: "B · 양손 조작", tools: "rail", prompt: "reticle" },
  c: { ...compact, label: "C · 작은 주머니", tools: "pocket", prompt: "bubble" },
  d: {
    label: "D · 크림색 한 줄 도구함", tools: "dock", prompt: "dock",
    initialView: "firstPerson", location: "house", board: "full", editor: "studio", jump: "label"
  },
  e: { ...singleDock, label: "E · 크리스마스" }
};

export function clubhouseLayout(value) {
  return Object.hasOwn(CLUBHOUSE_LAYOUTS, value) ? CLUBHOUSE_LAYOUTS[value] : CLUBHOUSE_LAYOUTS[DEFAULT_CLUBHOUSE_LAYOUT];
}

const preferenceKey = "clubhouse-hud-layout";

export function readClubhouseLayout() {
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (Object.hasOwn(CLUBHOUSE_LAYOUTS, saved)) return saved;
  } catch {
    // The same setting can still be used for this visit.
  }
  return DEFAULT_CLUBHOUSE_LAYOUT;
}

export function saveClubhouseLayout(layout) {
  try {
    localStorage.setItem(preferenceKey, layout);
  } catch {
    // Some private browsing contexts do not allow persistent storage.
  }
}
