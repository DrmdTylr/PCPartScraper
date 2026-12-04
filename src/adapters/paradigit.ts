import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { specRows, toPage, withSpecs } from './page.ts'

const at = (...paths: string[]) => paths.map((p) => `https://www.paradigit.ie/${p}/`)

export const paradigit: Shop = {
  id: 'paradigit',
  name: 'Paradigit',
  country: 'IE',
  host: 'www.paradigit.ie',
  currency: 'EUR',
  vat: 0.23,
  start: {
    cpu: at('components/processors'),
    motherboard: at('components/motherboards'),
    ram: at('components/ram'),
    storage: at('storage/solid-state-drives-ssd', 'storage/internal-hard-drives'),
    gpu: at('components/graphics-cards'),
    psu: at('components/power-supplies'),
    cooler: at('components/cpu-coolers'),
    case: at('components/cases'),
  },
  parse(html, url, category) {
    const $ = load(html)
    const cards = $('.product-container').toArray().filter((e) => $(e).find('.productlist-huidigeprijs').length).map((e) => {
      const card = $(e)
      const link = card.find('h3 a').first()
      const ids = card.find('.productitem-numbers span')
      return {
        sku: link.attr('href')?.match(/\/(\d+)\/product/)?.[1],
        title: link.text(),
        href: link.attr('href'),
        price: card.find('.productlist-huidigeprijs').first().text(),
        // The picture loads by script; src is a placeholder.
        image: card.find('img[data-original]').first().attr('data-original'),
        inStock: /#2FB502/i.test(card.find('.productlist-stock span').first().attr('style') ?? ''),
        mpn: ids.eq(1).text().trim(),
      }
    })
    // shortcut: first page only; later pages need a script call behind reCAPTCHA.
    return toPage(this, category, url, cards, { next: null, partial: true })
  },
  parseProduct(html) {
    const $ = load(html)
    // Specification rows are pairs of half-width columns; ticks and crosses are pictures.
    $('.productdetail_specifications .specification-yes').text('Yes')
    $('.productdetail_specifications .specification-no').text('No')
    const rows = specRows($, '.productdetail_specifications', { label: '.col-xs-6.no-padding', value: '.col-xs-6' })
    const { 'EAN / Barcode': code = '', 'Product number manufacturer': mpn = '', 'Product number': _, ...specs } = rows
    const ean = toGtin14(code.split(/[\s,;]+/)[0] ?? '')
    return { ...(ean ? { ean } : {}), ...(/^[\w./#-]{4,40}$/.test(mpn) && /\d/.test(mpn) ? { mpn } : {}), ...withSpecs(specs) }
  },
}
