import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { specRows, toPage, withSpecs } from './page.ts'

/** The page after this one: Currys pages with ?start=N&sz=M, so the next is the link with the smallest start past this one. */
export function nextStart(hrefs: (string | undefined)[], pageUrl: string): string | null {
  const here = new URL(pageUrl)
  const start = Number(here.searchParams.get('start') ?? '0')
  let best: URL | null = null
  for (const href of hrefs) {
    if (!href || !URL.canParse(href, pageUrl)) continue
    const u = new URL(href, pageUrl)
    const s = Number(u.searchParams.get('start'))
    if (u.host !== here.host || u.pathname !== here.pathname || !Number.isInteger(s) || s <= start) continue
    if (!best || s < Number(best.searchParams.get('start'))) best = u
  }
  return best?.href ?? null
}

type Datalayer = { name?: string; ean?: string[]; availability?: { availabilityStatus?: string; availabilityType?: string }[] }

function currys(o: Pick<Shop, 'id' | 'name' | 'country' | 'host' | 'currency' | 'vat'> & { storage: string[]; cooler: string[]; case: string[] }): Shop {
  const at = (path: string) => [`https://${o.host}/computing/components-and-upgrades/${path}`]
  return {
    ...o,
    imageHosts: ['media.currys.biz'],
    capture: true,
    held: true,
    start: {
      cpu: at('processors'),
      motherboard: at('motherboards'),
      ram: at('computer-memory'),
      storage: o.storage.map((p) => `https://${o.host}/computing/${p}`),
      gpu: at('graphics-cards'),
      psu: at('power-supplies'),
      cooler: o.cooler.flatMap(at),
      case: o.case.flatMap(at),
    },
    parse(html, url, category) {
      const $ = load(html)
      const cards = $('.product-item-element .product[data-pid]').toArray().map((e) => {
        const card = $(e)
        const pid = card.attr('data-pid')
        const name = card.find('a.pdpLink').first()
        let layer: Datalayer | undefined
        try {
          layer = (JSON.parse(card.attr('data-productdatalayer') ?? '[]') as Datalayer[])[0]
        } catch {
          layer = undefined
        }
        const delivery = layer?.availability?.find((a) => a.availabilityStatus === 'shipping')?.availabilityType
        return {
          sku: pid,
          // The name block on the tile also holds the star rating ("4.90 out of 5 stars").
          title: layer?.name ?? name.text(),
          href: name.attr('href'),
          price: card.find('.sales .value').first().attr('content'),
          // The tile's first picture is often a side view; the main one is named after the product number alone.
          image: card.find('img').toArray().map((i) => $(i).attr('src')).find((s) => s && pid && new RegExp(`/currysprod/${pid}\\?`).test(s)),
          ean: layer?.ean?.[0],
          // Home delivery only: "collect in store" depends on the store and does not make a part buyable online.
          inStock: delivery === undefined ? null : delivery === 'delivery-available',
        }
      })
      // Currys sets the address bar back to the bare list after loading ?start=N, so the address the
      // extension reports says page 1 on every page; the canonical link keeps the real start (T-135).
      const canonical = $('link[rel="canonical"]').attr('href')
      const here = canonical && URL.canParse(canonical, url) ? new URL(canonical, url).href : url
      const next = nextStart($('a.page-link').toArray().map((e) => $(e).attr('href')), here)
      return toPage(this, category, url, cards, { next })
    },
    parseProduct(html) {
      const ean = toGtin14(html.match(/"gtin13"\s*:\s*"(\d+)"/)?.[1] ?? '')
      // The specification rows are divs: a label cell and a value cell side by side.
      const specs = specRows(load(html), '.tab-tech-specs', { label: '.tech-specification-th', value: '.tech-specification-td' })
      return { ...(ean ? { ean } : {}), ...withSpecs(specs) }
    },
  }
}

/** Read through the browser extension (T-076). */
export const currysUk = currys({
  id: 'currys-uk', name: 'Currys UK', country: 'GB', host: 'www.currys.co.uk', currency: 'GBP', vat: 0.2,
  // Its internal-hard-drives page sends you to the internal-SSD page: SSDs only (T-196).
  storage: ['data-storage/solid-state-hard-drives/internal-ssd'],
  // Its menu links only the whole fans-and-coolers page; fans and paste on it are left out by scope.
  cooler: ['pc-fans-and-coolers'], case: ['pc-cases'],
})

/** Read through the browser extension (T-076). Currys.ie has no internal-SSD page; external SSDs are left out by scope. */
export const currysIe = currys({
  id: 'currys-ie', name: 'Currys.ie', country: 'IE', host: 'www.currys.ie', currency: 'EUR', vat: 0.23,
  // Its internal-hard-drives page sends you to the home page: SSDs only (T-196).
  storage: ['data-storage/solid-state-hard-drives'],
  cooler: ['pc-fans-and-coolers/aio-coolers', 'pc-fans-and-coolers/cpu-fans'], case: ['tower-cases'],
})
