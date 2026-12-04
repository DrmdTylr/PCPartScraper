import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { specRows, toPage, withSpecs } from './page.ts'

const at = (...paths: string[]) => paths.map((p) => `https://www.scan.co.uk/shop/computer-hardware/${p}/all`)

export const scan: Shop = {
  id: 'scan',
  name: 'Scan',
  country: 'GB',
  host: 'www.scan.co.uk',
  currency: 'GBP',
  vat: 0.2,
  start: {
    cpu: at('cpu-amd-desktop', 'cpu-intel-desktop'),
    motherboard: at('motherboards-amd', 'motherboards-intel'),
    ram: at('memory-ram'),
    storage: at('solid-state-drives', 'hard-drives-internal'),
    gpu: at('gpu-nvidia-gaming', 'gpu-amd-gaming'),
    psu: at('power-supplies'),
    // Air and all-in-one coolers, with fans, paste and server coolers that derive/specs.ts leaves out. cooling-water is custom-loop parts.
    cooler: at('cooling-air'),
    case: at('cases'),
  },
  parse(html, url, category) {
    const $ = load(html)
    // Configurable systems are 3XS bundles built to order, not parts.
    const cards = $('li.product[data-wpid]').not('.configurable-system').toArray().map((e) => {
      const card = $(e)
      const link = card.find('.description a').first()
      return {
        // The "LN" number, which is also the id OpenDB records for Scan.
        sku: card.find('.wishlistheart').attr('data-productcode'),
        title: link.find('span').first().text(),
        href: link.attr('href'),
        price: card.attr('data-price'),
        inStock: card.find('.priceAvailability .stock').first().hasClass('in'),
        image: card.find('img.image-std').first().attr('src'),
      }
    })
    // Each category is one page.
    return toPage(this, category, url, cards, { next: null })
  },
  parseProduct(html) {
    const $ = load(html)
    const mpn = $('[itemprop="mpn"]').first().text().trim()
    // The barcode is only in the specification table, as "GTIN".
    const specs = specRows($, '.specifications')
    const ean = toGtin14((specs.GTIN ?? '').replace(/\D/g, ''))
    return { ...(ean ? { ean } : {}), ...(mpn ? { mpn } : {}), ...withSpecs(specs) }
  },
}
