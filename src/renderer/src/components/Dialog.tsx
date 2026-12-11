import { useEffect, useEffectEvent, useId, useRef } from 'react'
import { pushEscape } from '../lib/escape-stack'
import { CloseIcon } from './Icons'

interface DialogProps {
  title: string
  onClose: () => void
  className?: string
  /** Hide the visible heading (the layout shows the title elsewhere). */
  hideTitle?: boolean
  role?: 'dialog' | 'alertdialog'
  children: React.ReactNode
}

/**
 * A dialog over a scrim. Esc or a click on the scrim closes it; focus moves
 * into it on open and back where it was on close.
 */
export function Dialog({
  title,
  onClose,
  className = '',
  hideTitle = false,
  role = 'dialog',
  children
}: DialogProps): React.JSX.Element {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const close = useEffectEvent(() => onClose())

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const first = panel.current?.querySelector<HTMLElement>(
      '[data-autofocus], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])'
    )
    first?.focus()
    const popEscape = pushEscape(() => close())
    return () => {
      popEscape()
      before?.focus?.()
    }
  }, [])

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        className={`dialog ${className}`}
      >
        <h2 id={titleId} className={hideTitle ? 'visually-hidden' : 'dialog-title'}>
          {title}
        </h2>
        {role === 'dialog' && (
          <button className="icon-button dialog-close" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}

interface ConfirmProps {
  title: string
  body: string
  confirmLabel: string
  /** 'danger' for actions that destroy something; 'neutral' for a heads-up. */
  tone?: 'danger' | 'neutral'
  onConfirm: () => void
  onCancel: () => void
}

/** "Are you sure?" for actions that can't be undone (Empty Trash, D-030), or a heads-up before a change. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  tone = 'danger',
  onConfirm,
  onCancel
}: ConfirmProps): React.JSX.Element {
  return (
    <Dialog title={title} onClose={onCancel} role="alertdialog" className="confirm">
      <p className="confirm-body">{body}</p>
      <div className="confirm-actions">
        <button className="button pill" onClick={onCancel} data-autofocus>
          Cancel
        </button>
        <button
          className={tone === 'danger' ? 'button pill danger-solid' : 'button pill accent'}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
