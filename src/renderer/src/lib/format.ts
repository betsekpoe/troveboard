/** Short, friendly wording for dates and counts on Home and in Trash. */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** "3 Dec", or "3 Dec 2025" when it isn't this year. */
function shortDate(date: Date, now: Date): string {
  const options: Intl.DateTimeFormatOptions =
    date.getFullYear() === now.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' }
  return date.toLocaleDateString('en-GB', options)
}

function isYesterday(date: Date, now: Date): boolean {
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  return sameDay(date, yesterday)
}

/** For project cards: "Edited just now", "Edited 5 min ago", "Edited 2 h ago", "Edited yesterday", "Edited 3 Dec". */
export function formatEdited(iso: string, now = new Date()): string {
  const date = new Date(iso)
  const ago = now.getTime() - date.getTime()
  if (Number.isNaN(ago)) return 'Edited'
  if (ago < MINUTE) return 'Edited just now'
  if (ago < HOUR) return `Edited ${Math.floor(ago / MINUTE)} min ago`
  if (sameDay(date, now)) return `Edited ${Math.floor(ago / HOUR)} h ago`
  if (isYesterday(date, now)) return 'Edited yesterday'
  return `Edited ${shortDate(date, now)}`
}

/** For Trash rows: "Deleted today", "Deleted yesterday", "Deleted 3 Dec" (S10 design). */
export function formatDeleted(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Deleted'
  if (sameDay(date, now)) return 'Deleted today'
  if (isYesterday(date, now)) return 'Deleted yesterday'
  return `Deleted ${shortDate(date, now)}`
}

export function formatItems(count: number): string {
  return count === 1 ? '1 item' : `${count} items`
}

export function formatProjects(count: number): string {
  return count === 1 ? '1 project' : `${count} projects`
}

/** Disk space the way Windows Explorer shows it: 1 KB = 1024 bytes, e.g. "412 MB", "1.2 GB". */
export function formatBytes(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  if (unit === 0) return bytes === 1 ? '1 byte' : `${bytes} bytes`
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value)
  return `${rounded} ${units[unit]}`
}
