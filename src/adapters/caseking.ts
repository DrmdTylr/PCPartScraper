import { load } from 'cheerio'
import type { Shop } from '../shared/types.ts'
import { nextPage, toPage } from './page.ts'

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
}
