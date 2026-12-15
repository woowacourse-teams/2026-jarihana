export function createMediaElement(track) {
  const element = document.createElement(track.kind === "audio" ? "audio" : "video");
  element.srcObject = new MediaStream([track]);
  if (element.tagName === "VIDEO") {
    element.muted = true;
    element.playsInline = true;
    element.autoplay = true;
  }
  return element;
}

export function clearMediaElement(element) {
  if (element) element.srcObject = null;
}
