import { describe, expect, it } from 'vitest'
import { formatDeleted, formatEdited, formatItems } from '@renderer/lib/format'

const now = new Date(2026, 11, 11, 15, 0, 0)
const at = (...args: [number, number, number, number?, number?]): string =>
  new Date(args[0], args[1], args[2], args[3] ?? 12, args[4] ?? 0).toISOString()

describe('dates on Home and in Trash', () => {
  it('says how long ago a project was edited', () => {
    expect(formatEdited(new Date(now.getTime() - 20_000).toISOString(), now)).toBe(
      'Edited just now'
    )
    expect(formatEdited(new Date(now.getTime() - 5 * 60_000).toISOString(), now)).toBe(
      'Edited 5 min ago'
    )
    expect(formatEdited(at(2026, 11, 11, 12), now)).toBe('Edited 3 h ago')
    expect(formatEdited(at(2026, 11, 10), now)).toBe('Edited yesterday')
    expect(formatEdited(at(2026, 11, 3), now)).toBe('Edited 3 Dec')
    expect(formatEdited(at(2025, 10, 21), now)).toBe('Edited 21 Nov 2025')
  })

  it('says when a project was deleted', () => {
    expect(formatDeleted(at(2026, 11, 11, 9), now)).toBe('Deleted today')
    expect(formatDeleted(at(2026, 11, 10), now)).toBe('Deleted yesterday')
    expect(formatDeleted(at(2026, 11, 3), now)).toBe('Deleted 3 Dec')
  })

  it('counts items', () => {
    expect(formatItems(0)).toBe('0 items')
    expect(formatItems(1)).toBe('1 item')
    expect(formatItems(22)).toBe('22 items')
  })
})
