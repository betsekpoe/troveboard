import { useEffect } from 'react'
import { AlertIcon, CloseIcon } from './Icons'

interface NoticeProps {
  message: string
  onDismiss: () => void
}

/** A short message at the bottom centre when something didn't work. Goes away by itself. */
export function Notice({ message, onDismiss }: NoticeProps): React.JSX.Element {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 8000)
    return () => clearTimeout(timer)
  }, [message, onDismiss])

  return (
    <div className="notice" role="alert">
      <AlertIcon />
      <span>{message}</span>
      <button className="icon-button small" aria-label="Dismiss" onClick={onDismiss}>
        <CloseIcon size={14} />
      </button>
    </div>
  )
}
