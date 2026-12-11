/**
 * Esc closes only the topmost layer (a menu over a dialog, a confirm over
 * Trash), never everything at once.
 */
const stack: (() => void)[] = []

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || stack.length === 0) return
  event.preventDefault()
  stack.at(-1)?.()
})

/** Make `onEscape` the topmost Esc handler. Returns a function that removes it. */
export function pushEscape(onEscape: () => void): () => void {
  stack.push(onEscape)
  return () => {
    const at = stack.lastIndexOf(onEscape)
    if (at !== -1) stack.splice(at, 1)
  }
}
