/**
 * Shops read through the browser extension, because they refuse the scraper (T-012).
 * A shop is listed here before its adapter exists, so that sample pages can be saved to write one.
 * Keep the hosts in step with extension/manifest.json (a test checks).
 */
export type Target = {
  id: string
  name: string
  host: string
}

export const targets: Target[] = [
  { id: 'caseking', name: 'Caseking', host: 'www.caseking.de' },
  { id: 'currys-ie', name: 'Currys.ie', host: 'www.currys.ie' },
  { id: 'currys-uk', name: 'Currys UK', host: 'www.currys.co.uk' },
]

/** The target a page belongs to, or undefined. */
export function targetOf(url: URL): Target | undefined {
  return targets.find((t) => url.host === t.host)
}
