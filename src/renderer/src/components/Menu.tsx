import { useEffect, useEffectEvent, useRef } from 'react'
import { pushEscape } from '../lib/escape-stack'
import { CheckIcon } from './Icons'

export interface MenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  /** Draw a divider above this item. */
  separated?: boolean
  /** For a pick-one menu (such as Sort): true on the current choice, false on the others. */
  checked?: boolean
  /** A key hint drawn on the right, such as "Ctrl 0". */
  shortcut?: string
  disabled?: boolean
}

interface MenuProps {
  label: string
  items: MenuItem[]
  onClose: () => void
}

/**
 * A small pop-up menu (the project card menu in S2). Arrow keys move, Enter
 * picks, Esc or a click outside closes.
 */
export function Menu({ label, items, onClose }: MenuProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const close = useEffectEvent(() => onClose())

  useEffect(() => {
    const menu = ref.current
    // Start on the current choice in a pick-one menu, otherwise on the first item.
    ;(
      menu?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ??
      menu?.querySelector<HTMLButtonElement>('button')
    )?.focus()
    const onDown = (event: MouseEvent): void => {
      if (!ref.current?.contains(event.target as Node)) close()
    }
    const popEscape = pushEscape(() => close())
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('mousedown', onDown)
      popEscape()
    }
  }, [])

  const move = (event: React.KeyboardEvent): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1
    buttons[(next + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div ref={ref} className="menu" role="menu" aria-label={label} onKeyDown={move}>
      {items.map((item) => (
        <div key={item.label} role="none">
          {item.separated && <div className="menu-divider" role="separator" />}
          <button
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            className={item.danger ? 'menu-item danger' : 'menu-item'}
            disabled={item.disabled}
            onClick={() => {
              onClose()
              item.onSelect()
            }}
          >
            {item.label}
            {item.checked && <CheckIcon />}
            {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
          </button>
        </div>
      ))}
    </div>
  )
}
