import { useSyncExternalStore } from 'react'
import { CATEGORIES, type Category } from '../shared/types.ts'

export type Route =
  | { page: 'home' | 'drops' | 'status' | 'about' | 'misc' | 'lists' | 'missing' }
  /** All Builds, or the reader's own (T-165). */
  | { page: 'builds'; mine: boolean }
  | { page: 'build'; id: number }
  /** Chip scores (T-175): CPUs, or graphics cards. */
  | { page: 'benchmarks'; tab: 'cpu' | 'gpu' }
  /** The budget builder (T-176). */
  | { page: 'builder' }
  | { page: 'category'; category: Category; query: string }
  | { page: 'part'; category: Category; id: string }

export const CATEGORY_NAMES: Record<Category, string> = {
  cpu: 'CPUs', motherboard: 'Motherboards', ram: 'RAM', storage: 'Storage', gpu: 'GPUs', psu: 'PSUs', cooler: 'CPU coolers', case: 'Cases',
}

/** The parts in the order the Discord server lists their drop channels (owner, 05 Dec): the menu and home page use it. */
export const MENU_PARTS: readonly Category[] = ['cpu', 'cooler', 'motherboard', 'ram', 'gpu', 'storage', 'psu', 'case']

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?', 2)
  const [head, a, b] = path.split('/')
  const category = CATEGORIES.find((c) => c === a)
  if (!head) return { page: 'home' }
  if (head === 'drops' || head === 'status' || head === 'about' || head === 'misc' || head === 'lists') return a ? { page: 'missing' } : { page: head }
  if (head === 'builds' && (!a || a === 'mine') && !b) return { page: 'builds', mine: a === 'mine' }
  if (head === 'b' && a && /^\d{1,12}$/.test(a)) return { page: 'build', id: Number(a) }
  if (head === 'benchmarks' && (!a || a === 'gpu') && !b) return { page: 'benchmarks', tab: a === 'gpu' ? 'gpu' : 'cpu' }
  if (head === 'builder' && !a) return { page: 'builder' }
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
export const buildsLink = (mine: boolean) => (mine ? '#/builds/mine' : '#/builds')
export const benchmarksLink = (tab: 'cpu' | 'gpu') => (tab === 'gpu' ? '#/benchmarks/gpu' : '#/benchmarks')
export const builderLink = '#/builder'
export const partLink = (category: Category, id: string) => `#/p/${category}/${id}`
export const categoryLink = (category: Category, query: string) => `#/c/${category}${query ? `?${query}` : ''}`
