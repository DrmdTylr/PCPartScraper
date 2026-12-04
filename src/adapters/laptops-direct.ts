import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (...paths: string[]) => paths.map((p) => `https://www.laptopsdirect.ie/ct/${p}`)

export const laptopsDirect: Shop = {
  id: 'laptops-direct',
  name: 'Laptops Direct',
  country: 'IE',
  host: 'www.laptopsdirect.ie',
  currency: 'EUR',
  vat: 0.23,
  start: {
    cpu: at('components/processors'),
    motherboard: at('components/motherboards'),
    ram: at('components/desktop-pc-memory'),
    storage: at('storage/ssd', 'storage/internal-hard-drives/3-5-inch'),
    gpu: at('components/graphics-cards'),
    psu: at('components/psu-power-supplies'),
    cooler: at('components/cpu-cooler/processor-liquid-cooling-system', 'components/cpu-cooler/processor-cooler'),
    case: at('components/pc-cases'),
  },
  parse(html, url, category) {
    const $ = load(html)
    const cards = $('div.OfferBox[data-cnstrc-item-id]').toArray().map((e) => {
      const card = $(e)
      const link = card.find('a.offerboxtitle').first()
      return {
        sku: card.attr('data-cnstrc-item-id'),
        title: link.text(),
        href: link.attr('href'),
        price: card.find('.offerprice [id^="offerprice-"]').first().text(),
        // Stock is filled in by a script after the page loads.
        inStock: null,
        image: card.find('img.offerImage').first().attr('src'),
        // Its "SKU" is the maker's part number.
        mpn: card.find('.OfferBoxTitle p').filter((_, p) => /^\s*SKU:/.test($(p).text())).find('span').first().text(),
      }
    })
    const next = nextPage($('a[href*="pageNumber="]').toArray().map((e) => $(e).attr('href')), url, 'pageNumber')
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    const ean = toGtin14(html.match(/"gtin13"\s*:\s*"(\d+)"/)?.[1] ?? '')
    const specs = specRows(load(html), '#specData')
    return { ...(ean ? { ean } : {}), ...withSpecs(specs) }
  },
}
