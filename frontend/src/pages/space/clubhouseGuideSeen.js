const SEEN_KEY = "clubhouse-control-guide-seen";
let seen = false;

export function hasSeenControlGuide() {
  try {
    return seen || window.sessionStorage.getItem(SEEN_KEY) === "true";
  } catch {
    return seen;
  }
}

export function markControlGuideSeen() {
  seen = true;
  try {
    window.sessionStorage.setItem(SEEN_KEY, "true");
  } catch {
    // The guide can still be dismissed when session storage is unavailable.
  }
}
