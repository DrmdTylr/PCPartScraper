import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (...paths: string[]) => paths.map((p) => `https://www.alternate.de/${p}`)

export const alternate: Shop = {
  id: 'alternate',
  name: 'Alternate',
  country: 'DE',
  host: 'www.alternate.de',
  currency: 'EUR',
  vat: 0.19,
  start: {
    cpu: at('CPUs'),
    motherboard: at('Mainboards/AMD-Mainboards', 'Mainboards/Intel-Mainboards'),
    ram: at('Arbeitsspeicher/DDR5-RAM', 'Arbeitsspeicher/DDR4-RAM'),
    storage: at('SSD/M-2-SSD', 'SSD/SATA-SSD', 'Festplatten/SATA-Festplatten'),
    gpu: at('Grafikkarten'),
    psu: at('Netzteile'),
    // Air and all-in-one water coolers are on one page.
    cooler: at('CPU-K%C3%BChler'),
    case: at('PC-Geh%C3%A4use'),
  },
  parse(html, url, category) {
    const $ = load(html)
    const cards = $('a.productBox').toArray().map((e) => {
      const card = $(e)
      const href = card.attr('href')
      return {
        sku: href?.match(/\/product\/(\d+)/)?.[1],
        title: `${card.find('.product-name').first().text()} ${card.find('.product-name-sub').first().text()}`,
        href,
        price: card.find('.price').first().text(),
        image: card.find('img.productPicture').first().attr('src'),
        inStock: /availability-GREEN/.test(card.find('.delivery-info span').first().attr('style') ?? ''),
      }
    })
    const next = nextPage($('a[href*="page="]').toArray().map((e) => $(e).attr('href')), url)
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    const cell = (label: string) => html.match(new RegExp(`<td[^>]*>\\s*${label}\\s*</td>\\s*<td[^>]*>\\s*([^<]{3,40}?)\\s*</td>`))?.[1]
    const ean = toGtin14(cell('EAN') ?? '')
    const mpn = cell('Hersteller-Nr\\.')
    const specs = specRows(load(html), '#product-details-tab')
    return { ...(ean ? { ean } : {}), ...(mpn && /^[\w./#-]+$/.test(mpn) && /\d/.test(mpn) ? { mpn } : {}), ...withSpecs(specs) }
  },
}
