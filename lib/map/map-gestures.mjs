// Pure gesture math for the classic (SVG) fallback map.
//
// The classic map previously had no touch gestures at all: pinch did
// nothing and the only zoom was two small buttons, so on a phone the
// fallback map felt frozen. These helpers convert raw pointer positions
// into a clamped viewBox so the component only wires DOM events, and the
// math stays unit-testable without a browser.

export const CLASSIC_MAP_W = 1200;
export const CLASSIC_MAP_H = 580;
export const CLASSIC_MIN_ZOOM_MULT = 1;
export const CLASSIC_MAX_ZOOM_MULT = 8;

export function clampClassicZoomMult(value) {
  if (!Number.isFinite(value)) return CLASSIC_MIN_ZOOM_MULT;
  return Math.min(CLASSIC_MAX_ZOOM_MULT, Math.max(CLASSIC_MIN_ZOOM_MULT, value));
}

/** Euclidean distance between two pointer positions (CSS pixels). */
export function pointerDistance(a, b) {
  if (!a || !b) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Zoom multiplier for a two-finger pinch: the ratio of the current finger
 * spread to the spread when the gesture started, applied to the zoom at
 * gesture start. A degenerate start spread keeps the start zoom instead of
 * dividing by zero and jumping.
 */
export function pinchZoomMult({ startDistance, currentDistance, startZoomMult } = {}) {
  const base = clampClassicZoomMult(startZoomMult);
  if (!Number.isFinite(startDistance) || startDistance < 8) return base;
  if (!Number.isFinite(currentDistance) || currentDistance <= 0) return base;
  return clampClassicZoomMult(base * (currentDistance / startDistance));
}

/**
 * Resolve the classic viewBox for a centre (in map coordinates) and an
 * effective scale, clamped so the view never leaves the map. When the
 * view is at least as wide/tall as the whole map the centre is pinned to
 * the map centre on that axis.
 */
export function resolveClassicViewBox({ centerX, centerY, scale } = {}) {
  const effectiveScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const w = CLASSIC_MAP_W / effectiveScale;
  const h = CLASSIC_MAP_H / effectiveScale;
  const clampCenter = (value, size, total) => {
    if (size >= total) return total / 2;
    const fallback = total / 2;
    const center = Number.isFinite(value) ? value : fallback;
    return Math.min(total - size / 2, Math.max(size / 2, center));
  };
  const cx = clampCenter(centerX, w, CLASSIC_MAP_W);
  const cy = clampCenter(centerY, h, CLASSIC_MAP_H);
  return Object.freeze({
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
    centerX: cx,
    centerY: cy,
  });
}

/**
 * Pan a map-space centre by a screen-space drag delta. Dragging right
 * moves the map right, i.e. the centre moves left in map coordinates.
 */
export function panClassicCenter({ centerX, centerY, deltaPxX, deltaPxY, viewBoxW, viewBoxH, clientWidth, clientHeight } = {}) {
  const scaleX = clientWidth > 0 && Number.isFinite(viewBoxW) ? viewBoxW / clientWidth : 0;
  const scaleY = clientHeight > 0 && Number.isFinite(viewBoxH) ? viewBoxH / clientHeight : 0;
  return Object.freeze({
    centerX: (Number.isFinite(centerX) ? centerX : CLASSIC_MAP_W / 2) - (Number.isFinite(deltaPxX) ? deltaPxX : 0) * scaleX,
    centerY: (Number.isFinite(centerY) ? centerY : CLASSIC_MAP_H / 2) - (Number.isFinite(deltaPxY) ? deltaPxY : 0) * scaleY,
  });
}
