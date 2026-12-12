import { useStore } from 'zustand'
import { FrameIcon, NoteIcon, SwatchIcon, TextIcon } from '../components/Icons'
import { pickTool, type BoardStore, type Tool } from './store'

const TOOLS: { tool: Tool; label: string; Icon: (props: object) => React.JSX.Element }[] = [
  { tool: 'note', label: 'Sticky note (N)', Icon: NoteIcon },
  { tool: 'text', label: 'Text (T)', Icon: TextIcon },
  { tool: 'swatch', label: 'Colour swatch (C)', Icon: SwatchIcon },
  { tool: 'frame', label: 'Frame (F)', Icon: FrameIcon }
]

/**
 * The left tool island (S3). A tool waits for a click on the board, where the
 * new item lands (D-023); Esc or picking the tool again puts it away.
 * "Add files" joins the top of the island in M3.
 */
export function Toolbar({ store }: { store: BoardStore }): React.JSX.Element {
  const current = useStore(store, (s) => s.tool)
  return (
    <div className="tool-island" role="toolbar" aria-label="Tools" aria-orientation="vertical">
      {TOOLS.map(({ tool, label, Icon }) => (
        <button
          key={tool}
          className={current === tool ? 'tool-button active' : 'tool-button'}
          aria-label={label}
          aria-pressed={current === tool}
          title={label}
          onClick={() => pickTool(store, tool)}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}
