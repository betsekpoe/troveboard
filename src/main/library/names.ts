/**
 * Turning project names into folder names that Windows accepts.
 *
 * Folders are named after their project so the library stays readable in
 * Explorer (D-012). The name in project.json is the real name; the folder name
 * is only a readable handle and may differ from it (for example "Moodboard 2").
 */

export const DEFAULT_PROJECT_NAME = 'Untitled project'

const MAX_FOLDER_LENGTH = 80
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i
// Characters Windows forbids in file names, plus control characters.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g

/** Clean a project name for display and storage: one line, trimmed, never empty. */
export function cleanProjectName(name: string): string {
  const cleaned = name.replace(/\s+/g, ' ').trim()
  return cleaned === '' ? DEFAULT_PROJECT_NAME : cleaned
}

/** A folder name for a project name, safe on Windows. */
export function folderNameFor(name: string): string {
  let folder = cleanProjectName(name).replace(FORBIDDEN, '-').slice(0, MAX_FOLDER_LENGTH)
  // Windows drops trailing dots and spaces, and leading dots would hide the
  // folder from Home (Troveboard's own folders start with a dot).
  folder = folder
    .replace(/[. ]+$/, '')
    .replace(/^\.+/, '')
    .trim()
  if (folder === '') folder = DEFAULT_PROJECT_NAME
  if (RESERVED.test(folder)) folder = `${folder} project`
  return folder
}

/**
 * The first of `base`, `base 2`, `base 3`… that isn't taken. Comparison is
 * case-insensitive, as it is on Windows.
 */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const lower = new Set([...taken].map((name) => name.toLowerCase()))
  if (!lower.has(base.toLowerCase())) return base
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`
    if (!lower.has(candidate.toLowerCase())) return candidate
  }
}

/**
 * True when `name` is a single folder name: no path separators, not `.` or
 * `..`. Every folder name that arrives from the window is checked with this
 * before it touches the disk, so it can never reach outside the library.
 */
export function isPlainFolderName(name: string): boolean {
  return (
    name !== '' &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\') &&
    !name.includes(':') &&
    !name.includes('\u0000')
  )
}
