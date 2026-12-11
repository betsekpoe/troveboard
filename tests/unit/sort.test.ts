import { describe, expect, it } from 'vitest'
import type { ProjectSummary } from '@shared/project'
import { DEFAULT_SETTINGS, cleanSettingsChange, parseSettings } from '@shared/settings'
import { formatBytes } from '@renderer/lib/format'
import { sortProjects } from '@renderer/lib/sort'

function project(name: string, updatedAt: string, sizeBytes: number): ProjectSummary {
  return { folder: name, id: name, name, updatedAt, itemCount: 0, sizeBytes }
}

const projects = [
  project('board 10', '2026-12-01T10:00:00.000Z', 500),
  project('Board 2', '2026-12-09T10:00:00.000Z', 9_000),
  project('apple', '2026-12-05T10:00:00.000Z', 500),
  project('Zebra', '2026-12-11T10:00:00.000Z', 100)
]
const names = (list: ProjectSummary[]): string[] => list.map((p) => p.name)

describe('sorting projects on Home', () => {
  it('Recent: last edited first', () => {
    expect(names(sortProjects(projects, 'recent', false))).toEqual([
      'Zebra',
      'Board 2',
      'apple',
      'board 10'
    ])
  })

  it('Name: A to Z, ignoring case, with numbers in number order', () => {
    expect(names(sortProjects(projects, 'name', false))).toEqual([
      'apple',
      'Board 2',
      'board 10',
      'Zebra'
    ])
  })

  it('Size: largest first, ties by name', () => {
    expect(names(sortProjects(projects, 'size', false))).toEqual([
      'Board 2',
      'apple',
      'board 10',
      'Zebra'
    ])
  })

  it('the arrow flips the order', () => {
    expect(names(sortProjects(projects, 'name', true))).toEqual([
      'Zebra',
      'board 10',
      'Board 2',
      'apple'
    ])
  })

  it('does not change the list it was given', () => {
    const before = names(projects)
    sortProjects(projects, 'name', true)
    expect(names(projects)).toEqual(before)
  })
})

describe('the sort setting', () => {
  it('defaults to Recent and keeps valid choices only', () => {
    expect(parseSettings({}).homeSort).toBe('recent')
    expect(parseSettings({ homeSort: 'size', homeSortReversed: true })).toMatchObject({
      homeSort: 'size',
      homeSortReversed: true
    })
    expect(parseSettings({ homeSort: 'colour' }).homeSort).toBe(DEFAULT_SETTINGS.homeSort)
    expect(cleanSettingsChange({ homeSort: 'colour', homeSortReversed: 'yes' })).toEqual({})
  })
})

describe('sizes', () => {
  it('reads like Explorer', () => {
    expect(formatBytes(0)).toBe('0 bytes')
    expect(formatBytes(900)).toBe('900 bytes')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(412 * 1024 * 1024)).toBe('412 MB')
    expect(formatBytes(1.25 * 1024 ** 3)).toBe('1.3 GB')
  })
})
