import { useSyncExternalStore } from 'react'
import { CATEGORIES, type Category } from '../shared/types.ts'

export type Route =
  | { page: 'home' | 'drops' | 'status' | 'about' | 'misc' | 'missing' | 'trends' }
  /** All Builds (T-165). */
  | { page: 'builds' }
  /** My Hub (T-226): the reader's lists and builds; section is the one a link asked for (old My lists and My builds links). */
  | { page: 'hub'; section: 'lists' | 'builds' | null }
  /** A build; id null is a new one, made when its first part is chosen (T-240); ai, the AI Builder's, not saved yet (T-318). */
  | { page: 'build'; id: number | null; ai?: true }
  /** Chip scores (T-175): CPUs, or graphics cards. */
  | { page: 'benchmarks'; tab: 'cpu' | 'gpu' }
  /** The budget builder (T-176). */
  | { page: 'builder' }
  /** Up to four parts of one category side by side (T-349); the parts are in the link so it can be shared. */
  | { page: 'compare'; category: Category | null; ids: string[] }
  | { page: 'category'; category: Category; query: string }
  | { page: 'part'; category: Category; id: string }

export const CATEGORY_NAMES: Record<Category, string> = {
  cpu: 'CPUs', motherboard: 'Motherboards', ram: 'RAM', storage: 'Storage', gpu: 'GPUs', psu: 'PSUs', cooler: 'CPU coolers', case: 'Cases',
}

/** The parts as the menu and home page name them (wireframe, T-243). */
export const MENU_NAMES: Record<Category, string> = {
  cpu: 'CPU', cooler: 'CPU Cooler', motherboard: 'Motherboard', ram: 'RAM', gpu: 'GPU', storage: 'Storage', psu: 'PSU', case: 'Case',
}

/** The parts in the order the Discord server lists their drop channels (owner, 05 Dec): the menu and home page use it. */
export const MENU_PARTS: readonly Category[] = ['cpu', 'cooler', 'motherboard', 'ram', 'gpu', 'storage', 'psu', 'case']

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?', 2)
  const [head, a, b] = path.split('/')
  const category = CATEGORIES.find((c) => c === a)
  if (!head) return { page: 'home' }
  if (head === 'drops' || head === 'status' || head === 'about' || head === 'misc' || head === 'trends') return a ? { page: 'missing' } : { page: head }
  // My lists and My builds are now sections of My Hub (T-226): old links open it there.
  if (head === 'lists' && !a) return { page: 'hub', section: 'lists' }
  if (head === 'hub' && (!a || a === 'lists' || a === 'builds') && !b) return { page: 'hub', section: a === 'lists' || a === 'builds' ? a : null }
  if (head === 'builds' && a === 'mine' && !b) return { page: 'hub', section: 'builds' }
  if (head === 'builds' && !a) return { page: 'builds' }
  if (head === 'b' && a === 'new' && !b) return { page: 'build', id: null }
  if (head === 'b' && a === 'ai' && !b) return { page: 'build', id: null, ai: true }
  if (head === 'b' && a && /^\d{1,12}$/.test(a)) return { page: 'build', id: Number(a) }
  if (head === 'benchmarks' && (!a || a === 'gpu') && !b) return { page: 'benchmarks', tab: a === 'gpu' ? 'gpu' : 'cpu' }
  if (head === 'builder' && !a) return { page: 'builder' }
  if (head === 'compare' && !a) return { page: 'compare', category: null, ids: [] }
  if (head === 'compare' && category && !b) {
    const ids = (new URLSearchParams(query).get('ids') ?? '').split(',').filter((id) => /^[a-z0-9-]{4,64}$/.test(id))
    return { page: 'compare', category, ids: [...new Set(ids)].slice(0, COMPARE_MAX) }
  }
  if (head === 'c' && category) return { page: 'category', category, query }
  if (head === 'p' && category && b && /^[a-z0-9-]{4,64}$/.test(b)) return { page: 'part', category, id: b }
  return { page: 'missing' }
}

const subscribe = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}
export const useRoute = (): Route => parseRoute(useSyncExternalStore(subscribe, () => location.hash))
export const buildLink = (id: number) => `#/b/${id}`
export const newBuildLink = '#/b/new'
/** The New Build page holding the AI Builder's parts (T-318). */
export const aiBuildLink = '#/b/ai'
/** All Builds, or the reader's own: My Builds on My Hub (T-226). */
export const buildsLink = (mine: boolean) => (mine ? '#/hub/builds' : '#/builds')
export const hubLink = (section?: 'lists' | 'builds') => (section ? `#/hub/${section}` : '#/hub')
export const trendsLink = '#/trends'
export const benchmarksLink = (tab: 'cpu' | 'gpu') => (tab === 'gpu' ? '#/benchmarks/gpu' : '#/benchmarks')
export const builderLink = '#/builder'
/** The most parts the Compare page shows side by side (T-349). */
export const COMPARE_MAX = 4
export const compareLink = (category?: Category | null, ids: string[] = []) =>
  !category ? '#/compare' : `#/compare/${category}${ids.length ? `?ids=${ids.join(',')}` : ''}`
export const partLink = (category: Category, id: string) => `#/p/${category}/${id}`
export const categoryLink = (category: Category, query: string) => `#/c/${category}${query ? `?${query}` : ''}`
