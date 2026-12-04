import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (path: string) => [`https://www.aquatuning.com/gehaeuse-hardware/${path}/`]

export const aquatuning: Shop = {
  id: 'aquatuning',
  name: 'Aquatuning',
  country: 'DE',
  host: 'www.aquatuning.com',
  imageHosts: ['aquatuning.shop-cdn.com'],
  currency: 'EUR',
  vat: 0.19,
  // It sells no processors, memory or drives.
  start: {
    motherboard: at('mainboards'),
    gpu: at('grafikkarten'),
    psu: at('netzteile'),
    cooler: ['https://www.aquatuning.com/luftkuehlung/cpu-luftkuehler/', 'https://www.aquatuning.com/wasserkuehlung/all-in-one/all-in-one-cpu/'],
    case: at('gehaeuse'),
  },
  parse(html, url, category) {
    const $ = load(html)
    // Not box--emotion: those are promotions placed on the page.
    const cards = $('.product--box.box--basic[data-ordernumber]').toArray().map((e) => {
      const card = $(e)
      const link = card.find('a.product--title').first()
      return {
        sku: card.attr('data-ordernumber'),
        title: link.text(),
        href: link.attr('href'),
        price: card.find('.price--default').first().text(),
        // Green is "Auf Lager"; red is "Demnächst verfügbar: Vorbestellbar".
        inStock: card.find('.delivery .stockg').length > 0,
        image: card.find('img.im-lazy').first().attr('src'),
      }
    })
    const next = nextPage($('a[href*="?p="]').toArray().map((e) => $(e).attr('href')), url, 'p')
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    const $ = load(html)
    const ean = toGtin14($('[itemprop="gtin13"]').first().attr('content') ?? '')
    // "Hersteller-Nr.", the maker's part number.
    const mpn = $('[itemprop="suppliernumber"]').first().text().trim()
    const specs = specRows($, '.product--properties')
    return { ...(ean ? { ean } : {}), ...(mpn ? { mpn } : {}), ...withSpecs(specs) }
  },
}
