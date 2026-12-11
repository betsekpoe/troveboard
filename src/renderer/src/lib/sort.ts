import type { ProjectSummary } from '@shared/project'
import type { HomeSort } from '@shared/settings'

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * Order projects for Home. Each sort has a natural direction: most recently
 * edited first, names A to Z ("Board 2" before "Board 10"), largest first.
 * `reversed` flips it. Ties fall back to name, so the order never jumps about.
 */
export function sortProjects(
  projects: readonly ProjectSummary[],
  sort: HomeSort,
  reversed: boolean
): ProjectSummary[] {
  const compare = (a: ProjectSummary, b: ProjectSummary): number => {
    switch (sort) {
      case 'recent':
        return b.updatedAt.localeCompare(a.updatedAt)
      case 'size':
        return b.sizeBytes - a.sizeBytes
      case 'name':
        return byName.compare(a.name, b.name)
    }
  }
  const sorted = [...projects].sort((a, b) => compare(a, b) || byName.compare(a.name, b.name))
  return reversed ? sorted.reverse() : sorted
}

export const SORT_LABELS: Record<HomeSort, string> = {
  recent: 'Recent',
  name: 'Name',
  size: 'Size'
}
