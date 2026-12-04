import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (path: string) => [`https://www.caseking.de/en/pc-components/${path}`]

/** Read through the browser extension (T-074). Same shop software as Overclockers: tiles carry data-pid. */
export const caseking: Shop = {
  id: 'caseking',
  name: 'Caseking',
  country: 'DE',
  host: 'www.caseking.de',
  currency: 'EUR',
  vat: 0.19,
  capture: true,
  held: true,
  start: {
    cpu: at('cpus-processors'),
    motherboard: at('mainboards'),
    ram: at('memory'),
    storage: at('drives'),
    gpu: at('graphics-cards'),
    psu: at('power-supplies'),
    // Coolers and cases sit outside pc-components.
    cooler: ['https://www.caseking.de/en/aircooling/coolers/cpu-coolers', 'https://www.caseking.de/en/liquid-cooling/sets-and-bundles/aio-liquid-coolers'],
    case: ['https://www.caseking.de/en/cases-and-modding/pc-cases'],
  },
  parse(html, url, category) {
    const $ = load(html)
    // Only the list: the "recommended" carousel below it repeats tiles from other categories.
    const cards = $('.product-grid .product[data-pid]').toArray().map((e) => {
      const card = $(e)
      const name = card.find('.product-tile-product-name a').first()
      return {
        sku: card.attr('data-pid'),
        title: name.text(),
        href: name.attr('href'),
        // Not data-tracking-product-tile: its price excludes VAT.
        price: Number(card.find('.js-sales .value').first().attr('content')).toFixed(2),
        image: card.find('img[src*="/images/data/product/"]').first().attr('src'),
        // "preorder" can be ordered but is not on the shelf.
        inStock: card.find('.product-availability').attr('data-available') === 'in-stock',
      }
    })
    const next = nextPage($('a.page-link').toArray().map((e) => $(e).attr('href')), url)
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    const $ = load(html)
    // The SKU | EAN | MPN line under the name. The page data's "mpn" is the shop's own SKU; this MPN is the maker's.
    const attribute = (label: string) =>
      $('.product-attributes-label').filter((_, e) => $(e).text().trim() === label).first().next('.product-attributes-value').text().trim()
    const ean = toGtin14(attribute('EAN') || (html.match(/"gtin\d*"\s*:\s*"(\d+)"/)?.[1] ?? ''))
    const mpn = attribute('MPN')
    const specs = specRows($, '#product-detail-content-accordion-body-id-specification')
    return { ...(ean ? { ean } : {}), ...(/^[\w./#-]{4,40}$/.test(mpn) && /\d/.test(mpn) ? { mpn } : {}), ...withSpecs(specs) }
  },
}
