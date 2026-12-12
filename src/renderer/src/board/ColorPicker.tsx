import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { hexToRgb, hsvToRgb, normaliseHex, rgbToHex, rgbToHsv } from '@shared/items'
import { pushEscape } from '../lib/escape-stack'
import { CommitField, NumberField } from './fields'

interface ColorPickerProps {
  /** The item's colour right now, as #RRGGBB. */
  value: string
  /** While dragging in the square or the strip: show this colour on the item. */
  onPreview: (hex: string) => void
  /** The drag ended: what it previewed becomes one undo step. */
  onPreviewEnd: () => void
  /** A colour typed, keyed or picked from "current": apply it at once. */
  onPick: (hex: string) => void
  onClose: () => void
}

type Hsv = [number, number, number]

const hsvToHex = (hsv: Hsv): string => rgbToHex(hsvToRgb(hsv))
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/**
 * The custom colour picker, inside the inspector (D-053): a square for
 * saturation (across) and brightness (up), a strip for hue, the new colour over
 * the one you started with, and HEX and RGB fields. Esc or a click outside closes it.
 */
export function ColorPicker({
  value,
  onPreview,
  onPreviewEnd,
  onPick,
  onClose
}: ColorPickerProps): React.JSX.Element {
  // The colour when the picker opened; clicking it goes back to it.
  const [start] = useState(value)
  // Kept as HSB so hue survives greys and black, where the hex alone loses it.
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(hexToRgb(value)))
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    // The colour changed from outside (undo, a preset, a typed hex): follow it.
    setSeen(value)
    if (hsvToHex(hsv) !== value) setHsv(rgbToHsv(hexToRgb(value)))
  }

  // Esc, or a press anywhere outside the picker, closes it. (The chip that opens it toggles it itself.)
  const root = useRef<HTMLDivElement>(null)
  const close = useEffectEvent(() => onClose())
  useEffect(() => {
    const popEscape = pushEscape(() => close())
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Element | null
      if (root.current?.contains(target) || target?.closest('[data-picker-toggle]')) return
      close()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      popEscape()
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [])

  const [h, s, v] = hsv
  const hex = hsvToHex(hsv)
  const rgb = hexToRgb(hex)

  const show = (next: Hsv): void => {
    setHsv(next)
    onPreview(hsvToHex(next))
  }
  const pick = (next: Hsv): void => {
    setHsv(next)
    onPick(hsvToHex(next))
  }

  /** Drag in the square or the strip; the item follows, and letting go records one step. */
  const dragging = (read: (x: number, y: number) => Hsv) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.focus()
      e.currentTarget.setPointerCapture(e.pointerId)
      const r = e.currentTarget.getBoundingClientRect()
      show(
        read(
          clamp((e.clientX - r.left) / r.width, 0, 1),
          clamp((e.clientY - r.top) / r.height, 0, 1)
        )
      )
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const r = e.currentTarget.getBoundingClientRect()
      show(
        read(
          clamp((e.clientX - r.left) / r.width, 0, 1),
          clamp((e.clientY - r.top) / r.height, 0, 1)
        )
      )
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      e.currentTarget.releasePointerCapture(e.pointerId)
      onPreviewEnd()
    },
    onLostPointerCapture: () => onPreviewEnd()
  })

  const squareKeys = (e: React.KeyboardEvent): void => {
    const step = e.shiftKey ? 10 : 1
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step]
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    pick([h, clamp(s + move[0], 0, 100), clamp(v + move[1], 0, 100)])
  }

  const hueKeys = (e: React.KeyboardEvent): void => {
    const step = e.shiftKey ? 10 : 1
    const delta = { ArrowUp: -step, ArrowLeft: -step, ArrowDown: step, ArrowRight: step }[e.key]
    if (delta === undefined) return
    e.preventDefault()
    pick([clamp(h + delta, 0, 360), s, v])
  }

  const setChannel = (index: 0 | 1 | 2, n: number): void => {
    const next: [number, number, number] = [...rgb]
    next[index] = n
    pick(rgbToHsv(next))
  }

  return (
    <div ref={root} className="picker" aria-label="Custom colour" role="group">
      <div className="picker-main">
        <div
          className="picker-square"
          style={{ backgroundColor: hsvToHex([h, 100, 100]) }}
          role="slider"
          tabIndex={0}
          aria-label="Saturation and brightness"
          aria-valuetext={`Saturation ${Math.round(s)}%, brightness ${Math.round(v)}%`}
          aria-valuenow={Math.round(s)}
          data-testid="picker-square"
          onKeyDown={squareKeys}
          {...dragging((x, y) => [h, x * 100, (1 - y) * 100])}
        >
          <span
            className="picker-thumb"
            style={{ left: `${s}%`, top: `${100 - v}%`, backgroundColor: hex }}
          />
        </div>
        <div
          className="picker-hue"
          role="slider"
          tabIndex={0}
          aria-label="Hue"
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(h)}
          data-testid="picker-hue"
          onKeyDown={hueKeys}
          {...dragging((_x, y) => [y * 360, s, v])}
        >
          <span className="picker-hue-thumb" style={{ top: `${(h / 360) * 100}%` }} />
        </div>
      </div>

      <div className="picker-row">
        <div className="picker-compare">
          <span className="picker-new" style={{ background: hex }} title={`New: ${hex}`} />
          <button
            className="picker-current"
            style={{ background: start }}
            aria-label={`Go back to ${start}`}
            title={`Current: ${start}. Click to go back to it.`}
            onClick={() => pick(rgbToHsv(hexToRgb(start)))}
          />
        </div>
        <label className="number-field picker-hex">
          <span className="inspector-label">HEX</span>
          <span className="number-box">
            <CommitField
              className="number-input"
              label="Custom colour HEX"
              value={hex}
              maxLength={7}
              onCommit={(text) => {
                const typed = normaliseHex(text)
                if (typed && typed !== hex) pick(rgbToHsv(hexToRgb(typed)))
              }}
            />
          </span>
        </label>
      </div>

      <div className="number-fields">
        {(['R', 'G', 'B'] as const).map((name, i) => (
          <NumberField
            key={name}
            label={name}
            value={rgb[i] ?? 0}
            step={1}
            limits={{ min: 0, max: 255 }}
            onChange={(n) => setChannel(i as 0 | 1 | 2, n)}
          />
        ))}
      </div>
    </div>
  )
}
