import { useState } from 'react'
import { useStore } from 'zustand'
import { ChevronUpIcon } from '../components/Icons'
import { Menu, type MenuItem } from '../components/Menu'
import type { BoardStore } from './store'
import { fitToScreen, zoomStep, zoomTo, zoomToSelection } from './view'

/** The zoom level as shown: "100%", "72%". */
export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)}%`
}

/** Bottom-left: the zoom level; click it for the zoom menu (CanvasMenus frame). */
export function ZoomControl({ store }: { store: BoardStore }): React.JSX.Element {
  const zoom = useStore(store, (s) => s.camera.zoom)
  const hasSelection = useStore(store, (s) => s.selection.length > 0)
  const [open, setOpen] = useState(false)

  const items: MenuItem[] = [
    { label: 'Zoom in', shortcut: 'Ctrl +', onSelect: () => zoomStep(store, 1) },
    { label: 'Zoom out', shortcut: 'Ctrl −', onSelect: () => zoomStep(store, -1) },
    { label: '50%', shortcut: 'Ctrl 5', separated: true, onSelect: () => zoomTo(store, 0.5) },
    { label: '100%', shortcut: 'Ctrl 1', onSelect: () => zoomTo(store, 1) },
    { label: '200%', onSelect: () => zoomTo(store, 2) },
    {
      label: 'Fit to screen',
      shortcut: 'Ctrl 0',
      separated: true,
      onSelect: () => fitToScreen(store)
    },
    {
      label: 'Zoom to selection',
      shortcut: 'Ctrl .',
      disabled: !hasSelection,
      onSelect: () => zoomToSelection(store)
    }
  ]

  return (
    <div className="zoom-control">
      {open && (
        <div className="zoom-menu-anchor">
          <Menu label="Zoom" items={items} onClose={() => setOpen(false)} />
        </div>
      )}
      <button
        className="zoom-button"
        aria-label="Zoom options"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="zoom-level"
        // The menu closes itself on mouse-down outside; don't reopen it on the same click.
        onMouseDown={(e) => open && e.stopPropagation()}
        onClick={() => setOpen((o) => !o)}
      >
        {zoomLabel(zoom)}
        <ChevronUpIcon />
      </button>
    </div>
  )
}
