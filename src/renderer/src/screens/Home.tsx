import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProjectList } from '@shared/api'
import type { ProjectSummary, UnreadableProject } from '@shared/project'
import type { HomeSort, SettingsChange } from '@shared/settings'
import {
  ArrowIcon,
  ChevronDownIcon,
  FolderIcon,
  MoreIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon
} from '../components/Icons'
import { Menu, type MenuItem } from '../components/Menu'
import { formatEdited, formatItems } from '../lib/format'
import { SORT_LABELS, sortProjects } from '../lib/sort'

const api = window.troveboard

interface HomeProps {
  libraryPath: string
  /** Bumped by the parent when projects changed elsewhere (e.g. restored from Trash). */
  refreshKey: number
  sort: HomeSort
  sortReversed: boolean
  onSortChange: (change: SettingsChange) => void
  onOpen: (folder: string) => void
  onOpenPreferences: () => void
  onOpenTrash: () => void
  notify: (message: string) => void
}

/**
 * S2, the project library: a flat grid of projects (D-016), New project,
 * Preferences (D-019), Trash, and where the library is stored.
 */
export function Home({
  libraryPath,
  refreshKey,
  sort,
  sortReversed,
  onSortChange,
  onOpen,
  onOpenPreferences,
  onOpenTrash,
  notify
}: HomeProps): React.JSX.Element {
  const [list, setList] = useState<ProjectList | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setList(await api.listProjects())
    } catch (e) {
      notify(`Couldn’t load your projects. ${(e as Error).message}`)
    }
  }, [notify])

  useEffect(() => {
    // Loading data on mount (and when told something changed) is what this effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load, refreshKey])

  const act = async (what: string, action: () => Promise<unknown>): Promise<void> => {
    try {
      await action()
    } catch (e) {
      notify(`Couldn’t ${what}. ${(e as Error).message}`)
    }
    await load()
  }

  const newProject = (): Promise<void> =>
    act('create the project', async () =>
      onOpen((await api.createProject('Untitled project')).folder)
    )

  const rename = (project: ProjectSummary, name: string): void => {
    setRenaming(null)
    if (name.trim() === '' || name.trim() === project.name) return
    void act('rename the project', () => api.renameProject(project.folder, name))
  }

  const projects = sortProjects(list?.projects ?? [], sort, sortReversed)
  const unreadable = list?.unreadable ?? []
  const empty = list !== null && projects.length === 0 && unreadable.length === 0

  return (
    <main className="home">
      <header className="home-bar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">Troveboard</span>
        </div>
        <div className="home-bar-actions">
          <button className="icon-button chip" aria-label="Preferences" onClick={onOpenPreferences}>
            <SlidersIcon />
          </button>
          {list && !empty && (
            <button className="button pill accent" onClick={() => void newProject()}>
              <PlusIcon />
              New project
            </button>
          )}
        </div>
      </header>

      {/* Nothing until the list is in, so an empty library doesn't flash the grid first. */}
      {list === null ? null : empty ? (
        <section className="home-empty" aria-labelledby="home-empty-title">
          <div className="home-empty-art" aria-hidden="true">
            <span />
            <span className="accent" />
            <span />
          </div>
          <div>
            <h1 id="home-empty-title" className="home-empty-title">
              No projects yet
            </h1>
            <p className="home-empty-text">
              Start a board and collect your references. Everything stays on this PC.
            </p>
          </div>
          <button className="button pill accent large" onClick={() => void newProject()}>
            <PlusIcon />
            New project
          </button>
        </section>
      ) : (
        <section className="home-content" aria-labelledby="projects-title">
          <div className="home-heading">
            <div className="home-title-row">
              <h1 id="projects-title" className="home-title">
                Projects
              </h1>
              {list && <span className="mono count">{projects.length}</span>}
            </div>
            <div className="home-heading-actions">
              <SortControl sort={sort} reversed={sortReversed} onChange={onSortChange} />
              <button className="button pill small quiet" onClick={onOpenTrash}>
                <TrashIcon />
                Trash
              </button>
            </div>
          </div>

          <ul className="project-grid" aria-label="Projects">
            <li>
              <button className="new-tile" onClick={() => void newProject()}>
                <span className="new-tile-icon">
                  <PlusIcon size={18} />
                </span>
                New project
              </button>
            </li>
            {projects.map((project) => (
              <li key={project.folder}>
                <ProjectCard
                  project={project}
                  renaming={renaming === project.folder}
                  onOpen={() => onOpen(project.folder)}
                  onRename={(name) => rename(project, name)}
                  menu={[
                    { label: 'Open', onSelect: () => onOpen(project.folder) },
                    { label: 'Rename', onSelect: () => setRenaming(project.folder) },
                    {
                      label: 'Duplicate',
                      onSelect: () =>
                        void act('duplicate the project', () =>
                          api.duplicateProject(project.folder)
                        )
                    },
                    {
                      label: 'Show in folder',
                      onSelect: () =>
                        void act('show the folder', () => api.showProjectInFolder(project.folder))
                    },
                    {
                      label: 'Move to Trash',
                      danger: true,
                      separated: true,
                      onSelect: () =>
                        void act('move the project to Trash', () => api.moveToTrash(project.folder))
                    }
                  ]}
                />
              </li>
            ))}
            {unreadable.map((project) => (
              <li key={project.folder}>
                <UnreadableCard
                  project={project}
                  menu={[
                    {
                      label: 'Show in folder',
                      onSelect: () =>
                        void act('show the folder', () => api.showProjectInFolder(project.folder))
                    },
                    {
                      label: 'Move to Trash',
                      danger: true,
                      separated: true,
                      onSelect: () =>
                        void act('move the project to Trash', () => api.moveToTrash(project.folder))
                    }
                  ]}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="library-location">
        <FolderIcon size={14} />
        Stored on this PC
        <span className="mono">{libraryPath}</span>
      </footer>
    </main>
  )
}

/** Sort: Recent / Name / Size, and a button that flips the order. Remembered per PC. */
function SortControl({
  sort,
  reversed,
  onChange
}: {
  sort: HomeSort
  reversed: boolean
  onChange: (change: SettingsChange) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const choices: HomeSort[] = ['recent', 'name', 'size']
  return (
    <div className="sort">
      <span className="sort-label" id="sort-label">
        Sort
      </span>
      <div className="sort-menu-wrap">
        <button
          className="button pill small quiet sort-button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-labelledby="sort-label sort-current"
          onClick={() => setOpen((o) => !o)}
        >
          <span id="sort-current">{SORT_LABELS[sort]}</span>
          <ChevronDownIcon />
        </button>
        {open && (
          <div className="sort-menu-anchor">
            <Menu
              label="Sort by"
              onClose={() => setOpen(false)}
              items={choices.map((choice) => ({
                label: SORT_LABELS[choice],
                checked: choice === sort,
                onSelect: () => onChange({ homeSort: choice })
              }))}
            />
          </div>
        )}
      </div>
      <span className="sort-divider" aria-hidden="true" />
      <button
        className="icon-button"
        aria-label="Reverse order"
        aria-pressed={reversed}
        title={reversed ? 'Reversed order' : 'Reverse order'}
        onClick={() => onChange({ homeSortReversed: !reversed })}
      >
        <ArrowIcon up={reversed} />
      </button>
    </div>
  )
}

interface ProjectCardProps {
  project: ProjectSummary
  renaming: boolean
  onOpen: () => void
  onRename: (name: string) => void
  menu: MenuItem[]
}

function ProjectCard({
  project,
  renaming,
  onOpen,
  onRename,
  menu
}: ProjectCardProps): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <article className="project-card" data-testid="project-card">
      <div className="project-thumb-wrap">
        <button className="project-thumb" aria-label={`Open ${project.name}`} onClick={onOpen}>
          {/* Board previews arrive with items (M3); until then, the placeholder blocks from S2. */}
          <span className="thumb-block tall" />
          <span className="thumb-block" />
          <span className="thumb-pair">
            <span className="thumb-block" />
            <span className="thumb-block" />
          </span>
        </button>
        <button
          className={menuOpen ? 'card-menu-button open' : 'card-menu-button'}
          aria-label={`Actions for ${project.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreIcon />
        </button>
        {menuOpen && (
          <div className="card-menu-anchor">
            <Menu
              label={`Actions for ${project.name}`}
              items={menu}
              onClose={() => setMenuOpen(false)}
            />
          </div>
        )}
      </div>
      <div>
        {renaming ? (
          <NameField name={project.name} label="Project name" onDone={onRename} />
        ) : (
          <div className="project-name">{project.name}</div>
        )}
        <div className="project-meta mono">
          {formatItems(project.itemCount)} · {formatEdited(project.updatedAt)}
        </div>
      </div>
    </article>
  )
}

function UnreadableCard({
  project,
  menu
}: {
  project: UnreadableProject
  menu: MenuItem[]
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <article className="project-card unreadable" data-testid="unreadable-card">
      <div className="project-thumb-wrap">
        <div className="project-thumb problem">
          <span>Can’t open this project</span>
        </div>
        <button
          className={menuOpen ? 'card-menu-button open' : 'card-menu-button'}
          aria-label={`Actions for ${project.folder}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreIcon />
        </button>
        {menuOpen && (
          <div className="card-menu-anchor">
            <Menu
              label={`Actions for ${project.folder}`}
              items={menu}
              onClose={() => setMenuOpen(false)}
            />
          </div>
        )}
      </div>
      <div>
        <div className="project-name">{project.folder}</div>
        <div className="project-meta danger">{project.problem}</div>
      </div>
    </article>
  )
}

interface NameFieldProps {
  name: string
  label: string
  onDone: (name: string) => void
  className?: string
}

/** Inline rename: Enter or clicking away keeps the new name; Esc keeps the old one. */
export function NameField({
  name,
  label,
  onDone,
  className = 'name-field'
}: NameFieldProps): React.JSX.Element {
  const [value, setValue] = useState(name)
  const done = useRef(false)
  const finish = (result: string): void => {
    if (done.current) return
    done.current = true
    onDone(result)
  }
  return (
    <input
      className={className}
      aria-label={label}
      value={value}
      maxLength={120}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.currentTarget.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value)
        if (e.key === 'Escape') {
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation()
          finish(name)
        }
      }}
    />
  )
}
