import { describe, expect, it } from 'vitest'
import {
  boundingBox,
  containsRect,
  fitCamera,
  intersects,
  mapRect,
  nextZoomStep,
  resizeRect,
  toBoard,
  visibleArea,
  zoomAt
} from '@renderer/board/geometry'

describe('camera', () => {
  it('zooms around the cursor, keeping the point under it still', () => {
    const camera = { x: 100, y: 50, zoom: 1 }
    const before = toBoard(camera, 300, 200)
    const zoomed = zoomAt(camera, 2, 300, 200)
    expect(zoomed.zoom).toBe(2)
    expect(toBoard(zoomed, 300, 200)).toEqual(before)
  })

  it('keeps zoom between 10% and 400%', () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 50, 0, 0).zoom).toBe(4)
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 0.001, 0, 0).zoom).toBe(0.1)
  })

  it('works out the board area on screen', () => {
    expect(visibleArea({ x: -100, y: -200, zoom: 2 }, 800, 600)).toEqual({
      x: 50,
      y: 100,
      w: 400,
      h: 300
    })
  })

  it('fits a box in the middle, never past the max zoom', () => {
    const small = fitCamera({ x: 0, y: 0, w: 100, h: 100 }, 1000, 800)
    expect(small.zoom).toBe(1)
    expect(toBoard(small, 500, 400)).toEqual({ x: 50, y: 50 })
    const big = fitCamera({ x: 0, y: 0, w: 4000, h: 1000 }, 1000, 800)
    expect(big.zoom).toBeCloseTo((1000 - 160) / 4000)
  })

  it('steps through zoom levels', () => {
    expect(nextZoomStep(1, 1)).toBe(1.25)
    expect(nextZoomStep(1, -1)).toBe(0.75)
    expect(nextZoomStep(0.72, 1)).toBe(0.75)
    expect(nextZoomStep(4, 1)).toBe(4)
    expect(nextZoomStep(0.1, -1)).toBe(0.1)
  })
})

describe('rectangles', () => {
  const a = { x: 0, y: 0, w: 100, h: 100 }

  it('tests overlap and containment', () => {
    expect(intersects(a, { x: 90, y: 90, w: 20, h: 20 })).toBe(true)
    expect(intersects(a, { x: 101, y: 0, w: 20, h: 20 })).toBe(false)
    expect(containsRect(a, { x: 10, y: 10, w: 20, h: 20 })).toBe(true)
    expect(containsRect(a, { x: 90, y: 90, w: 20, h: 20 })).toBe(false)
  })

  it('bounds several rects, or none', () => {
    expect(boundingBox([])).toBeNull()
    expect(boundingBox([a, { x: 200, y: -50, w: 10, h: 10 }])).toEqual({
      x: 0,
      y: -50,
      w: 210,
      h: 150
    })
  })

  it('resizes from a corner, keeping the opposite corner put', () => {
    expect(resizeRect(a, 'se', 50, 20, false, 16)).toEqual({ x: 0, y: 0, w: 150, h: 120 })
    expect(resizeRect(a, 'nw', 50, 20, false, 16)).toEqual({ x: 50, y: 20, w: 50, h: 80 })
  })

  it('never goes below the minimum size', () => {
    expect(resizeRect(a, 'se', -500, -500, false, 16)).toEqual({ x: 0, y: 0, w: 16, h: 16 })
    expect(resizeRect(a, 'nw', 500, 500, false, 16)).toEqual({ x: 84, y: 84, w: 16, h: 16 })
  })

  it('keeps proportions when asked', () => {
    const wide = { x: 0, y: 0, w: 200, h: 100 }
    expect(resizeRect(wide, 'se', 200, 10, true, 16)).toEqual({ x: 0, y: 0, w: 400, h: 200 })
  })

  it('maps rects inside a stretched box', () => {
    const from = { x: 0, y: 0, w: 100, h: 100 }
    const to = { x: 0, y: 0, w: 200, h: 50 }
    expect(mapRect({ x: 50, y: 50, w: 50, h: 50 }, from, to)).toEqual({
      x: 100,
      y: 25,
      w: 100,
      h: 25
    })
  })
})

describe('side handles', () => {
  const a = { x: 0, y: 0, w: 100, h: 50 }

  it('change one direction only', () => {
    expect(resizeRect(a, 'e', 40, 999, false, 16)).toEqual({ x: 0, y: 0, w: 140, h: 50 })
    expect(resizeRect(a, 'n', 999, -30, false, 16)).toEqual({ x: 0, y: -30, w: 100, h: 80 })
    expect(resizeRect(a, 'w', 20, 0, false, 16)).toEqual({ x: 20, y: 0, w: 80, h: 50 })
  })

  it('grow the other way around the middle when keeping proportions', () => {
    expect(resizeRect(a, 'e', 100, 0, true, 16)).toEqual({ x: 0, y: -25, w: 200, h: 100 })
    expect(resizeRect(a, 's', 0, 50, true, 16)).toEqual({ x: -50, y: 0, w: 200, h: 100 })
  })
})
