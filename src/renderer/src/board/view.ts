import { isFrame, isNote, isText, type BoardItem } from '@shared/items'
import { boundingBox, fitCamera, nextZoomStep, zoomAt, type Camera, type Rect } from './geometry'
import type { BoardStore, Measured } from './store'

/** Room above a frame for its name label, in board units. */
export const FRAME_LABEL_SPACE = 24

/**
 * The area an item really covers. Notes grow to fit their text (their stored
 * height is a minimum); text is as tall as its lines, and as wide as its
 * longest line when its width is automatic.
 */
export function itemRect(item: BoardItem, measured: Measured): Rect {
  const size = measured[item.id]
  if (isNote(item)) return { x: item.x, y: item.y, w: item.w, h: Math.max(item.h, size?.h ?? 0) }
  if (isText(item)) {
    const w = item.autoWidth ? (size?.w ?? item.w) : item.w
    return { x: item.x, y: item.y, w, h: size?.h ?? item.h }
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h }
}

/** Like itemRect, plus a frame's name label: what has to be on screen to draw it. */
export function drawnRect(item: BoardItem, measured: Measured): Rect {
  const rect = itemRect(item, measured)
  return isFrame(item)
    ? { ...rect, y: rect.y - FRAME_LABEL_SPACE, h: rect.h + FRAME_LABEL_SPACE }
    : rect
}

function setCamera(store: BoardStore, camera: Camera): void {
  store.setState({ camera })
}

/** Zoom to an exact level around the middle of the screen (zoom keys, zoom menu). */
export function zoomTo(store: BoardStore, zoom: number): void {
  const { camera, view } = store.getState()
  setCamera(store, zoomAt(camera, zoom, view.width / 2, view.height / 2))
}

/** Ctrl + / Ctrl −. */
export function zoomStep(store: BoardStore, direction: 1 | -1): void {
  zoomTo(store, nextZoomStep(store.getState().camera.zoom, direction))
}

/** Ctrl 0: show everything, never zooming in past 100%. An empty board goes to 100%. */
export function fitToScreen(store: BoardStore): void {
  const { items, measured, view } = store.getState()
  const box = boundingBox(items.map((i) => drawnRect(i, measured)))
  if (!box) {
    setCamera(store, { x: view.width / 2, y: view.height / 2, zoom: 1 })
    return
  }
  setCamera(store, fitCamera(box, view.width, view.height))
}

/** Ctrl . : fit the selection, up to 200% so small items come close. */
export function zoomToSelection(store: BoardStore): void {
  const { items, selection, measured, view } = store.getState()
  const chosen = new Set(selection)
  const box = boundingBox(items.filter((i) => chosen.has(i.id)).map((i) => drawnRect(i, measured)))
  if (!box) return
  setCamera(store, fitCamera(box, view.width, view.height, { maxZoom: 2 }))
}
