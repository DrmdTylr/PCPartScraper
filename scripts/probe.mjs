import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import robotsParser from 'robots-parser'

const UA = 'PCPartPriceTracker/0.1 (+https://github.com/DrmdTylr/PCPartScraper)'
const SHOPS = [
  ['Overclockers UK', 'https://www.overclockers.co.uk/pc-components/processors'],
  ['LDLC', 'https://www.ldlc.com/informatique/pieces-informatique/processeur/c4300/'],
  ['Alternate', 'https://www.alternate.de/CPUs/AMD-Prozessoren'],
  ['Paradigit IE', 'https://www.paradigit.ie/'],
  ['Quzo', 'https://www.quzo.co.uk/'],
  ['Rue du Commerce', 'https://www.rueducommerce.fr/'],
].map(([name, url]) => ({ name, url }))

export function countPrices(html) {
  const structured = html.match(/data-price="[\d.]+"|\\?"price\\?"\s*:\s*\\?"?\d/g)
  const visible = html.match(/(?:£|&pound;|€|&euro;)\s?\d[\d.,]*|\d[\d.,]*[.,]\d{2}\s?(?:€|&euro;)/g)
  return Math.max(structured?.length ?? 0, visible?.length ?? 0)
}

export function classify(status, html) {
  if ([401, 403, 429].includes(status)) return 'refused'
  if (status !== 200) return 'error'
  if (/<title>\s*(verifying your connection|just a moment|access denied|attention required)/i.test(html)) return 'refused'
  return countPrices(html) >= 5 ? 'ok' : 'no-prices'
}

export async function probe(shop, fetchFn = fetch) {
  const get = (url) => fetchFn(url, {
    headers: { 'user-agent': UA },
    redirect: 'manual',
    signal: AbortSignal.timeout(25_000),
  })
  const out = { shop: shop.name, robots: null, status: null, prices: 0 }
  try {
    let url = shop.url
    for (let hop = 0; hop < 4; hop++) {
      const robotsUrl = new URL('/robots.txt', url).href
      let r = await get(robotsUrl)
      for (let i = 0; i < 5 && r.status >= 300 && r.status < 400 && r.headers.get('location'); i++) {
        r = await get(new URL(r.headers.get('location'), r.url || robotsUrl).href)
      }
      out.robots = r.status
      const rules = await r.text()
      const allowed = r.status === 404 ||
        (r.status === 200 && robotsParser(robotsUrl, rules).isAllowed(url, UA) !== false)
      if (!allowed) return { ...out, result: 'robots-blocked' }

      const res = await get(url)
      out.status = res.status
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).href
        continue
      }
      const html = await res.text()
      return { ...out, prices: countPrices(html), result: classify(res.status, html) }
    }
    return { ...out, result: 'error', error: 'too many redirects' }
  } catch (e) {
    return { ...out, result: 'error', error: e.cause?.code ?? e.message }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const results = await Promise.all(SHOPS.map((s) => probe(s)))
  console.table(results)
  if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Probe::${JSON.stringify(results)}`)
  await writeFile('probe-results.json', JSON.stringify(results, null, 2))
}
