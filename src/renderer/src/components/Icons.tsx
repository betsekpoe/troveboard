/** Line icons from the design frames. They draw in currentColor, so CSS tokens colour them. */

interface IconProps {
  size?: number
  strokeWidth?: number
}

function Svg({
  size = 16,
  strokeWidth = 1.6,
  children
}: IconProps & { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function FolderIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Svg>
  )
}

export function PlusIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg strokeWidth={2} {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function SlidersIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} {...props}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Svg>
  )
}

export function TrashIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={14} {...props}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Svg>
  )
}

export function CloseIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg strokeWidth={1.8} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  )
}

export function GridIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </Svg>
  )
}

export function MoreIcon({ size = 16 }: IconProps): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  )
}

export function AlertIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16h.01" />
    </Svg>
  )
}

export function ChevronDownIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={12} strokeWidth={2} {...props}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  )
}

export function CheckIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={14} strokeWidth={2} {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  )
}

/** Sort direction: the arrow points down for the natural order, up when reversed. */
export function ArrowIcon({
  up = false,
  ...props
}: IconProps & { up?: boolean }): React.JSX.Element {
  return (
    <Svg strokeWidth={1.8} {...props}>
      {up ? <path d="M12 19V5M6 11l6-6 6 6" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
    </Svg>
  )
}

export function ChevronUpIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={12} strokeWidth={2} {...props}>
      <path d="M6 15l6-6 6 6" />
    </Svg>
  )
}

export function NoteIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M4 4h16v10l-6 6H4z" />
      <path d="M14 20v-6h6" />
    </Svg>
  )
}

export function TextIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </Svg>
  )
}

export function SwatchIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.3-9-7.3z" />
      <circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function FrameIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M7 3v18M17 3v18M3 7h18M3 17h18" />
    </Svg>
  )
}

export function UndoIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </Svg>
  )
}

export function RedoIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={18} strokeWidth={1.5} {...props}>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </Svg>
  )
}

/** Text alignment: four lines, laid out as the alignment they stand for. */
export function AlignIcon({
  align,
  ...props
}: IconProps & { align: 'left' | 'center' | 'right' | 'justify' }): React.JSX.Element {
  const paths = {
    left: 'M4 6h16M4 10h10M4 14h16M4 18h10',
    center: 'M4 6h16M7 10h10M4 14h16M7 18h10',
    right: 'M4 6h16M10 10h10M4 14h16M10 18h10',
    justify: 'M4 6h16M4 10h16M4 14h16M4 18h16'
  }
  return (
    <Svg strokeWidth={1.6} {...props}>
      <path d={paths[align]} />
    </Svg>
  )
}

/** Pick a custom colour. */
export function PipetteIcon(props: IconProps): React.JSX.Element {
  return (
    <Svg size={14} strokeWidth={1.6} {...props}>
      <path d="M15 4l5 5-2.5 2.5-5-5zM12.5 6.5L5 14v5h5l7.5-7.5" />
    </Svg>
  )
}
