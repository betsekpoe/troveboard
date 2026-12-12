import { useRef, useState } from 'react'

/** Small fields shared by the inspector panels. */

/**
 * A number the user can type (Enter or clicking away applies it) or step with
 * the arrow keys (Shift steps ten times as far). Kept within its limits.
 */
export function NumberField({
  label,
  value,
  step,
  limits,
  unit,
  onChange
}: {
  label: string
  value: number
  step: number
  limits: { min: number; max: number }
  unit?: string
  onChange: (value: number) => void
}): React.JSX.Element {
  const decimals = step < 0.1 ? 2 : step < 1 ? 1 : 0
  const show = (n: number): string => String(Number(n.toFixed(decimals)))
  const clamp = (n: number): number =>
    Number(Math.min(limits.max, Math.max(limits.min, n)).toFixed(decimals))
  const apply = (n: number): void => {
    const next = clamp(n)
    if (next !== value) onChange(next)
  }
  return (
    <label className="number-field">
      <span className="inspector-label">{label}</span>
      <span className="number-box">
        <CommitField
          className="number-input"
          label={label}
          value={show(value)}
          maxLength={8}
          inputMode="decimal"
          onCommit={(text) => {
            const n = Number(text.replace(',', '.').trim())
            if (text.trim() !== '' && Number.isFinite(n)) apply(n)
          }}
          onArrow={(direction, big) => apply(value + direction * step * (big ? 10 : 1))}
        />
        {unit && <span className="number-unit">{unit}</span>}
      </span>
    </label>
  )
}

/**
 * A text field that applies its value on Enter or blur; Esc drops what was
 * typed. Either way the field then shows the item's value again.
 */
export function CommitField({
  value,
  label,
  className,
  maxLength,
  inputMode,
  onCommit,
  onArrow
}: {
  value: string
  label: string
  className: string
  maxLength: number
  inputMode?: 'decimal'
  onCommit: (text: string) => void
  /** Up or down arrow pressed (+1 or −1), with Shift held or not. */
  onArrow?: (direction: 1 | -1, big: boolean) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  // Esc drops the draft, and the blur that follows must not apply it.
  const dropped = useRef(false)
  const commitDraft = (): void => {
    const text = dropped.current ? null : draft
    dropped.current = false
    setDraft(null)
    if (text !== null) onCommit(text)
  }
  return (
    <input
      className={className}
      aria-label={label}
      value={draft ?? value}
      maxLength={maxLength}
      inputMode={inputMode}
      spellCheck={false}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={commitDraft}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          dropped.current = true
          e.currentTarget.blur()
        } else if (onArrow && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault()
          setDraft(null)
          onArrow(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey)
        }
      }}
    />
  )
}
