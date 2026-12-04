import { load } from 'cheerio'
import type { Shop } from '../shared/types.ts'
import { toPage } from './page.ts'

// 96 a page rather than 36, so a category takes fewer pages. The query is kept on the page after.
const at = (...paths: string[]) => paths.map((p) => `https://www.newegg.com/global/uk-en/${p}?PageSize=96`)

/** The list's own address without its /Page-N. */
const listPath = (url: string) => new URL(url).pathname.replace(/\/Page-\d+$/, '')

/**
 * Read through the browser extension (T-078). Newegg's UK store ships from abroad: the price shown is the list price,
 * before any import VAT and the shipping charge shown under it (T-129).
 */
export const neweggUk: Shop = {
  id: 'newegg-uk',
  name: 'Newegg UK',
  country: 'GB',
  host: 'www.newegg.com',
  imageHosts: ['c1.neweggimages.com'],
  currency: 'GBP',
  vat: 0.2,
  capture: true,
  held: true,
  start: {
    cpu: at('Desktop-CPU-Processor/SubCategory/ID-343'),
    motherboard: at('AMD-Motherboards/SubCategory/ID-22', 'Intel-Motherboards/SubCategory/ID-280'),
    ram: at('Desktop-Memory/SubCategory/ID-147'),
    storage: at('Internal-SSDs/SubCategory/ID-636', 'Desktop-Internal-Hard-Drives/SubCategory/ID-14'),
    gpu: at('GPUs-Video-Graphics-Cards/SubCategory/ID-48'),
    psu: at('Power-Supplies/SubCategory/ID-58'),
  },
  parse(html, url, category) {
    const $ = load(html)
    const cards = $('.item-cell').toArray().map((e) => {
      const card = $(e)
      const name = card.find('a.item-title').first()
      const href = name.attr('href')
      return {
        // N82E16814126841 for Newegg's own stock, 1Z4-00… for marketplace sellers.
        sku: href?.match(/\/p\/([\w-]+)/)?.[1],
        title: name.attr('title') ?? name.text(),
        href,
        price: card.find('.price-current').first().text(),
        image: card.find('a.item-img img').first().attr('src'),
        mpn: card.find('.item-features li').filter((_, li) => /^\s*Model #/.test($(li).text())).first().text().replace(/^\s*Model #:\s*/, ''),
        inStock: !/out of stock/i.test(card.find('.item-promo, .item-stock').text()),
      }
    })
    const href = $('a.btn[title="Next"]').first().attr('href')
    const u = href && URL.canParse(href, url) ? new URL(href, url) : null
    const next = u && u.host === this.host && listPath(u.href) === listPath(url) && u.pathname !== new URL(url).pathname ? u.href : null
    return toPage(this, category, url, cards, { next })
  },
}
