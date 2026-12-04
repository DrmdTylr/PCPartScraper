import { load } from 'cheerio'
import type { Shop } from '../shared/types.ts'
import { toPage } from './page.ts'

const at = (...names: string[]) => names.map((n) => `https://www.mindfactory.de/Hardware/${n}.html`)

/** The list's own address without its /page/N. */
const listPath = (url: string) => new URL(url).pathname.replace(/\/page\/\d+$/, '')

/** Read through the browser extension (T-075). Pages run on as …/Grafikkarten+(VGA).html/page/2. */
export const mindfactory: Shop = {
  id: 'mindfactory',
  name: 'Mindfactory',
  country: 'DE',
  host: 'www.mindfactory.de',
  imageHosts: ['image160.macovi.de'],
  currency: 'EUR',
  vat: 0.19,
  capture: true,
  held: true,
  start: {
    cpu: at('Prozessoren+(CPU)'),
    motherboard: at('Mainboards'),
    ram: at('Arbeitsspeicher+(RAM)'),
    storage: at('Solid+State+Drives+(SSD)', 'Festplatten+(HDD)'),
    gpu: at('Grafikkarten+(VGA)'),
    psu: at('Netzteile+~+USVs+(PSU)'),
  },
  parse(html, url, category) {
    const $ = load(html)
    // The list is #bProducts; its tiles without a name are adverts for the PC configurator.
    const cards = $('#bProducts div.p').filter((_, e) => $(e).find('.pname').length > 0).toArray().map((e) => {
      const card = $(e)
      const href = card.find('a.phover-complete-link, a.p-complete-link').first().attr('href')
      return {
        sku: href?.match(/_(\d+)\.html/)?.[1],
        title: card.find('.pname').first().text(),
        href,
        price: card.find('.pprice').first().text(),
        // Pictures below the first rows load lazily: src is a spinner until then, data-src the picture.
        image: card.find('.pimg img').first().attr('data-src') ?? card.find('.pimg img').first().attr('src'),
        // shipping1 is "Lagernd" (in the warehouse), shipping2 "Verfügbar" (at the supplier, sent in days),
        // shipping3 "Bestellt" (on order). The wording is sometimes English ("Storing", "Ordered"), the class is not.
        inStock: /\bshipping[12]\b/.test(card.find('.pshipping').attr('class') ?? ''),
      }
    })
    const href = $('a[aria-label="Nächste Seite"]').first().attr('href')
    const u = href && URL.canParse(href, url) ? new URL(href, url) : null
    const next = u && u.host === this.host && listPath(u.href) === listPath(url) && u.href !== url ? u.href : null
    return toPage(this, category, url, cards, { next })
  },
}
