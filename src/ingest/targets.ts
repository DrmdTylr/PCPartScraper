/**
 * Shops read through the browser extension, because they refuse the scraper (T-012).
 * A shop is listed here before its adapter exists, so that sample pages can be saved to write one.
 * Keep the hosts in step with extension/manifest.json (a test checks).
 */
export type Target = {
  id: string
  name: string
  host: string
  /** Only pages under this path belong to the shop (Newegg's UK store shares newegg.com). */
  path?: string
}

export const targets: Target[] = [
  { id: 'caseking', name: 'Caseking', host: 'www.caseking.de' },
  { id: 'mindfactory', name: 'Mindfactory', host: 'www.mindfactory.de' },
  { id: 'currys-ie', name: 'Currys.ie', host: 'www.currys.ie' },
  { id: 'currys-uk', name: 'Currys UK', host: 'www.currys.co.uk' },
  { id: 'box', name: 'Box', host: 'www.box.co.uk' },
  { id: 'newegg-uk', name: 'Newegg UK', host: 'www.newegg.com', path: '/global/uk-en/' },
]

/** The target a page belongs to, or undefined. */
export function targetOf(url: URL): Target | undefined {
  return targets.find((t) => url.host === t.host && (!t.path || url.pathname.startsWith(t.path)))
}
