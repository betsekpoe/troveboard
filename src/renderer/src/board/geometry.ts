/**
 * Board geometry. Board units are pixels at 100% zoom. The camera maps board
 * to screen: screen = board × zoom + (x, y).
 */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Camera {
  x: number
  y: number
  zoom: number
}

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function toBoard(camera: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - camera.x) / camera.zoom, y: (sy - camera.y) / camera.zoom }
}

export function toScreen(camera: Camera, rect: Rect): Rect {
  return {
    x: rect.x * camera.zoom + camera.x,
    y: rect.y * camera.zoom + camera.y,
    w: rect.w * camera.zoom,
    h: rect.h * camera.zoom
  }
}

/** Zoom to `zoom`, keeping the board point under (sx, sy) where it is on screen. */
export function zoomAt(camera: Camera, zoom: number, sx: number, sy: number): Camera {
  const next = clampZoom(zoom)
  const point = toBoard(camera, sx, sy)
  return { zoom: next, x: sx - point.x * next, y: sy - point.y * next }
}

/** The board area the screen shows. */
export function visibleArea(camera: Camera, width: number, height: number): Rect {
  const topLeft = toBoard(camera, 0, 0)
  return { x: topLeft.x, y: topLeft.y, w: width / camera.zoom, h: height / camera.zoom }
}

/** A camera that shows `rect` in a view of this size, with a margin, never above `maxZoom`. */
export function fitCamera(
  rect: Rect,
  width: number,
  height: number,
  { margin = 80, maxZoom = 1 } = {}
): Camera {
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      (width - margin * 2) / Math.max(rect.w, 1),
      (height - margin * 2) / Math.max(rect.h, 1)
    )
  )
  return {
    zoom,
    x: width / 2 - (rect.x + rect.w / 2) * zoom,
    y: height / 2 - (rect.y + rect.h / 2) * zoom
  }
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

export function containsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

export function grow(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 }
}

/** The rectangle between two corner points, whichever way round. */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number): Rect {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) }
}

export function boundingBox(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const r of rects) {
    x1 = Math.min(x1, r.x)
    y1 = Math.min(y1, r.y)
    x2 = Math.max(x2, r.x + r.w)
    y2 = Math.max(y2, r.y + r.h)
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** A resize handle: a corner, or the middle of a side. */
export type Corner = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

/**
 * Drag a handle of `start` by (dx, dy). The opposite corner or side stays put.
 * A side handle changes one direction only. With `keepRatio`, the shape keeps
 * its proportions: from a corner it follows whichever way moved further, from
 * a side it grows the other way around the middle. Never smaller than `min`.
 */
export function resizeRect(
  start: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  keepRatio: boolean,
  min: number
): Rect {
  const left = corner.includes('w')
  const right = corner.includes('e')
  const top = corner.includes('n')
  const bottom = corner.includes('s')
  let w = start.w + (left ? -dx : right ? dx : 0)
  let h = start.h + (top ? -dy : bottom ? dy : 0)

  if (keepRatio && start.w > 0 && start.h > 0) {
    const sideways = left || right
    const upDown = top || bottom
    const scale =
      sideways && upDown ? Math.max(w / start.w, h / start.h) : sideways ? w / start.w : h / start.h
    const s = Math.max(scale, min / start.w, min / start.h)
    w = start.w * s
    h = start.h * s
  } else {
    w = Math.max(min, w)
    h = Math.max(min, h)
  }

  return {
    x: left ? start.x + start.w - w : right ? start.x : start.x + (start.w - w) / 2,
    y: top ? start.y + start.h - h : bottom ? start.y : start.y + (start.h - h) / 2,
    w,
    h
  }
}

/** Where `rect` lands when the box `from` is stretched into the box `to`. */
export function mapRect(rect: Rect, from: Rect, to: Rect): Rect {
  const sx = from.w > 0 ? to.w / from.w : 1
  const sy = from.h > 0 ? to.h / from.h : 1
  return {
    x: to.x + (rect.x - from.x) * sx,
    y: to.y + (rect.y - from.y) * sy,
    w: rect.w * sx,
    h: rect.h * sy
  }
}

/** Zoom steps for Ctrl + and Ctrl −. */
const STEPS = [0.1, 0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4]

export function nextZoomStep(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return STEPS.find((s) => s > zoom + 0.001) ?? MAX_ZOOM
  return [...STEPS].reverse().find((s) => s < zoom - 0.001) ?? MIN_ZOOM
}
