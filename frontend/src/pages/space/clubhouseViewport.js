function isRotated(element) {
  return Boolean(element.closest?.('[data-clubhouse-rotated="true"]'));
}

export function clubhouseViewport(element) {
  const bounds = element.getBoundingClientRect();
  const rotated = isRotated(element);
  const { left, top, width, height } = bounds;
  return {
    width: rotated ? height : width,
    height: rotated ? width : height,
    toLocal: (x, y) => rotated ? { x: y - top, y: left + width - x } : { x: x - left, y: y - top }
  };
}

export function clubhouseDrag(element, dx, dy) {
  return isRotated(element) ? { x: dy, y: -dx } : { x: dx, y: dy };
}
