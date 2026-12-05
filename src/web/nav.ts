import type { Account } from './data/account.ts'
import { CATEGORY_NAMES, MENU_PARTS, type Route } from './route.ts'

export type NavLink = { href: string; label: string; note: string; on: (r: Route) => boolean }
export type NavSection = { title: string; links: NavLink[] }

const categoryOf = (r: Route) => (r.page === 'category' || r.page === 'part' ? r.category : null)

/** The site's pages in groups, as the menu and the home page show them. Pages that need an account are left out without one. */
export function navSections(account: Account | null): NavSection[] {
  const prices: NavLink[] = [
    { href: '#/drops', label: 'Drops', note: 'The biggest price falls over the last day, week, month or 3 months.', on: (r) => r.page === 'drops' },
  ]
  if (account) prices.push({ href: '#/lists', label: 'My lists', note: 'Parts you track and watches you saved, with your target prices.', on: (r) => r.page === 'lists' })
  const builds: NavLink[] = [
    { href: '#/builder', label: 'Builder', note: "The fastest PC your budget buys from today's prices, with parts that fit together.", on: (r) => r.page === 'builder' },
    { href: '#/benchmarks', label: 'Benchmarks', note: 'Gaming and work scores for CPUs and graphics cards.', on: (r) => r.page === 'benchmarks' },
  ]
  if (account?.builds) builds.push({ href: '#/builds', label: 'Builds', note: "Everyone's builds and your own.", on: (r) => r.page === 'builds' || r.page === 'build' })
  return [
    { title: 'Prices', links: prices },
    {
      title: 'Parts',
      links: MENU_PARTS.map((c) => ({ href: `#/c/${c}`, label: CATEGORY_NAMES[c], note: '', on: (r: Route) => categoryOf(r) === c })),
    },
    { title: 'Builds', links: builds },
  ]
}
