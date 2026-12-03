import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Category, Currency, Shop } from '../shared/types.ts'
import { toPage } from './page.ts'

type Setup = {
  id: string; name: string; country: Shop['country']; host: string; currency: Currency; vat: number
  nodes: Record<Category, string[]>; headers?: Record<string, string>
}
const SYMBOL: Record<Currency, RegExp> = { GBP: /£/, EUR: /€/ }

function amazon(s: Setup): Shop {
  const start = Object.fromEntries(Object.entries(s.nodes).map(([c, ids]) => [c, ids.map((n) => `https://${s.host}/b?node=${n}`)]))
  return {
    maxPages: 8,
    id: s.id, name: s.name, country: s.country, host: s.host, imageHosts: ['m.media-amazon.com'], currency: s.currency, vat: s.vat, start,
    ...(s.headers ? { headers: s.headers } : {}),
    parse(html, url, category) {
      const $ = load(html)
      const cards = $('[data-component-type="s-search-result"][data-asin]').toArray().flatMap((e) => {
        const card = $(e)
        const asin = card.attr('data-asin') ?? ''
        const label = card.find('h2').first().attr('aria-label') ?? ''
        // Adverts, usually for other kinds of product.
        if (!asin || card.find('.puis-sponsored-label-text').length || /^(Sponsored|Gesponsert)/i.test(label)) return []
        const price = card.find('.a-price:not(.a-text-price) .a-offscreen').first().text().trim()
        const valid = /^[A-Z0-9]{10}$/.test(asin) && (!price || SYMBOL[s.currency].test(price))
        return [{
          sku: valid ? asin : undefined,
          title: card.find('h2').first().text(),
          // The plain product address, without tracking.
          href: valid ? `https://${s.host}/dp/${asin}` : undefined,
          price,
          // Amazon shows no price when nobody is selling it new right now.
          inStock: price ? true : null,
          image: card.find('img.s-image').first().attr('src'),
        }]
      })
      const href = $('a.s-pagination-next').attr('href')
      const next = href && URL.canParse(href, url) && new URL(href, url).host === s.host ? new URL(href, url).href : null
      // Search results are capped and reordered, so a missing product does not mean it was removed.
      return toPage(this, category, url, cards, { next, partial: true })
    },
    // Product pages are read only for listings the catalogue does not match, a few per run (docs/terms-review.md).
    parseProduct(html) {
      const $ = load(html)
      const row = (label: RegExp) => $('th').filter((_, e) => label.test($(e).text().trim())).first().next('td').text().trim()
      const ean = toGtin14(row(/^(Global Trade Identification Number|EAN)$/i).replace(/\D/g, ''))
      const mpn = row(/^(Hersteller-Teilenummer|Manufacturer Part Number|Part Number|Item model number|Hersteller-Modellnummer|Modellnummer)$/i).replace(/^‎/, '')
      return { ...(ean ? { ean } : {}), ...(mpn ? { mpn } : {}) }
    },
  }
}

export const amazonUk = amazon({
  id: 'amazon-uk', name: 'Amazon.co.uk', country: 'GB', host: 'www.amazon.co.uk', currency: 'GBP', vat: 0.2,
  nodes: { cpu: ['430515031'], motherboard: ['430512031'], ram: ['430511031'], storage: ['430505031', '430502031'], gpu: ['430500031'], psu: ['430514031'] },
})

export const amazonDe = amazon({
  id: 'amazon-de', name: 'Amazon.de', country: 'DE', host: 'www.amazon.de', currency: 'EUR', vat: 0.19,
  nodes: { cpu: ['430177031'], motherboard: ['430172031'], ram: ['430178031'], storage: ['14076205031'], gpu: ['430161031'], psu: ['430176031'] },
  // Amazon.de otherwise shows prices converted to the visitor's currency.
  headers: { cookie: 'i18n-prefs=EUR' },
})
