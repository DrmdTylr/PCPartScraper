import type { Account } from './data/account.ts'
import { builderLink, buildsLink, compareLink, hubLink, MENU_NAMES, MENU_PARTS, newBuildLink, trendsLink, type Route } from './route.ts'

export type NavLink = { href: string; label: string; note: string; on: (r: Route) => boolean }
export type NavSection = { title: string; links: NavLink[] }

const categoryOf = (r: Route) => (r.page === 'category' || r.page === 'part' ? r.category : null)

/**
 * The site's pages in the wireframe's groups (T-243), as the menu and the home page show them. Pages that need an
 * account are left out without one.
 */
export function navSections(account: Account | null): NavSection[] {
  const tracking: NavLink[] = [
    { href: '#/drops', label: 'Drops', note: 'The biggest price falls over the last day, week, month, 3 months or all time.', on: (r) => r.page === 'drops' },
  ]
  if (account) tracking.push({ href: hubLink('lists'), label: 'My Lists', note: 'Parts you track and searches you watch, with your target prices.', on: () => false })
  const builds: NavLink[] = []
  if (account?.builds) {
    builds.push(
      { href: newBuildLink, label: 'Create a Build', note: 'Choose parts one by one and see the total, the fit and the wattage.', on: (r) => r.page === 'build' && r.id === null },
      { href: buildsLink(false), label: 'All Builds', note: 'Builds people have shared, and featured builds that follow prices.', on: (r) => r.page === 'builds' || (r.page === 'build' && r.id !== null) },
    )
  }
  builds.push({ href: builderLink, label: 'AI Builder', note: "The fastest PC your budget buys from today's prices, with parts that fit together.", on: (r) => r.page === 'builder' })
  return [
    { title: 'Price Tracking', links: tracking },
    {
      title: 'Parts',
      links: MENU_PARTS.map((c) => ({ href: `#/c/${c}`, label: MENU_NAMES[c], note: '', on: (r: Route) => categoryOf(r) === c })),
    },
    { title: 'Builds', links: builds },
    {
      title: 'Useful Tools',
      links: [
        { href: '#/benchmarks', label: 'Benchmarks', note: 'Gaming and work scores for CPUs and graphics cards, and what each costs today.', on: (r) => r.page === 'benchmarks' },
        { href: trendsLink, label: 'Trends', note: '12 months of prices for groups of comparable parts, by region.', on: (r) => r.page === 'trends' },
        { href: compareLink(), label: 'Compare', note: 'Up to four parts of one kind side by side: prices, specs and scores.', on: (r) => r.page === 'compare' },
      ],
    },
  ]
}
