import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (path: string) => [`https://www.overclockers.co.uk/pc-components/${path}`]

export const overclockers: Shop = {
  id: 'overclockers',
  name: 'Overclockers UK',
  country: 'GB',
  host: 'www.overclockers.co.uk',
  currency: 'GBP',
  vat: 0.2,
  start: {
    cpu: at('processors'),
    motherboard: at('motherboards'),
    ram: at('ram-computer-memory'),
    storage: at('computer-storage'),
    gpu: at('graphics-cards'),
    psu: at('pc-power-supplies'),
    // Coolers and cases sit outside pc-components.
    cooler: ['https://www.overclockers.co.uk/air-cooling/coolers/cpu-air-coolers', 'https://www.overclockers.co.uk/air-cooling/coolers/all-in-one-coolers'],
    case: ['https://www.overclockers.co.uk/cases-and-modding/pc-cases'],
  },
  parse(html, url, category) {
    const $ = load(html)
    const cards = $('.product[data-pid]').toArray().map((e) => {
      const card = $(e)
      const name = card.find('.product-tile-product-name a').first()
      return {
        sku: card.attr('data-pid'),
        title: name.text(),
        href: name.attr('href'),
        // Not data-tracking-product-tile: its price excludes VAT.
        price: Number(card.find('.js-sales .value').first().attr('content')).toFixed(2),
        image: card.find('img[src*="/images/data/product/"]').first().attr('src'),
        inStock: card.find('.product-availability').attr('data-available') === 'in-stock',
        mpn: card.find('.product-short-description').first().text().split(',')[0]?.trim(),
      }
    })
    const next = nextPage($('a.page-link').toArray().map((e) => $(e).attr('href')), url)
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    // Its "mpn" is the shop's own SKU.
    const ean = toGtin14(html.match(/"gtin"\s*:\s*"(\d+)"/)?.[1] ?? '')
    // Group headings are one-cell rows, which specRows passes over.
    const specs = specRows(load(html), '#product-detail-content-accordion-body-id-specification')
    return { ...(ean ? { ean } : {}), ...withSpecs(specs) }
  },
}
