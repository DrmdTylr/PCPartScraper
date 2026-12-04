import { load } from 'cheerio'
import { toGtin14 } from '../catalog/catalog.ts'
import type { Shop } from '../shared/types.ts'
import { nextPage, specRows, toPage, withSpecs } from './page.ts'

const at = (path: string) => [`https://www.awd-it.co.uk/components/${path}.html`]

export const awdIt: Shop = {
  id: 'awd-it',
  name: 'AWD-IT',
  country: 'GB',
  host: 'www.awd-it.co.uk',
  currency: 'GBP',
  vat: 0.2,
  start: {
    cpu: at('cpu-processors'),
    motherboard: at('motherboards'),
    ram: at('memory'),
    storage: [...at('solid-state-drives-ssd'), ...at('hard-disk-drives')],
    gpu: at('graphics-cards'),
    psu: at('power-supplies'),
    cooler: [...at('cooling-silencing/cpu-coolers'), ...at('water-cooling/complete-kits')],
    case: at('cases'),
  },
  parse(html, url, category) {
    const $ = load(html)
    // Only the category's own list: the page also carries menus and suggestions built from the same pieces.
    const cards = $('li.item.product.product-item').toArray().map((e) => {
      const card = $(e)
      const link = card.find('a.product-item-link').first()
      const title = link.text()
      return {
        sku: card.find('.price-box[data-product-id]').attr('data-product-id'),
        title,
        href: link.attr('href'),
        price: card.find('[data-price-type="finalPrice"]').first().attr('data-price-amount'),
        inStock: card.find('.stock-status').first().hasClass('available'),
        image: card.find('img.product-image-photo').first().attr('src'),
        // Titles end with the maker's part number: "... CPU - Retail - 100-100001405WOF".
        mpn: title.split(' - ').at(-1)?.trim(),
      }
    })
    // robots.txt allows ?p= but no other query.
    const next = isLastPage($('#toolbar-amount').first().text(), url) ? null
      : nextPage($('a[href*="?p="]').toArray().map((e) => $(e).attr('href')), url, 'p')
    return toPage(this, category, url, cards, { next })
  },
  parseProduct(html) {
    const $ = load(html)
    // The barcode under the price, else the page data's "c2c_gtin"; the maker's part number is in the page data too.
    const ean = toGtin14($('.product-barcode .value').first().text().trim() || (html.match(/"c2c_gtin"\s*:\s*"(\d+)"/)?.[1] ?? ''))
    const mpn = html.match(/"c2c_mpn"\s*:\s*"([^"]+)"/)?.[1]?.trim() ?? ''
    // The Features tab's tables; its "SKU" row is the shop's own number.
    const { SKU: _, ...specs } = specRows($, '#features')
    return { ...(ean ? { ean } : {}), ...(/^[\w./#-]{4,40}$/.test(mpn) && /\d/.test(mpn) ? { mpn } : {}), ...withSpecs(specs) }
  },
}

const PAGE_SIZE = 32

/**
 * The shop's total counts products it hides, so its last page can link to one more page,
 * which shows the last page again. A page with fewer items than a full one is the last.
 */
function isLastPage(amount: string, url: string): boolean {
  const m = amount.match(/(\d+)\s*-\s*(\d+)\s+of\s+(\d+)/)
  if (!m) return false
  const [first, last, total] = m.slice(1).map(Number) as [number, number, number]
  const page = Number(new URL(url).searchParams.get('p') ?? '1')
  const size = page > 1 ? (first - 1) / (page - 1) : PAGE_SIZE
  return last >= total || last - first + 1 < size
}
