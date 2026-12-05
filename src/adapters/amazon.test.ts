// Synthetic cards with the structure of Amazon's search results.
import test from 'node:test'
import assert from 'node:assert/strict'
import { amazonDe, amazonUk } from './amazon.ts'
import { createMatcher } from '../match/matcher.ts'
import type { Part } from '../catalog/catalog.ts'

const card = (o: { asin: string; title: string; price?: string; old?: string; sponsored?: boolean }) => `
  <div data-component-type="s-search-result" data-asin="${o.asin}">
    <div data-cy="title-recipe">
      <a href="/Some-Thing/dp/${o.asin}/ref=sr_1_4?c=ts&amp;keywords=x">
        <h2 aria-label="${o.sponsored ? 'Sponsored Ad – ' : ''}${o.title}"><span>${o.title}</span></h2>
      </a>
    </div>
    ${o.sponsored ? '<span class="puis-sponsored-label-text">Sponsored</span>' : ''}
    ${o.price ? `<span class="a-price"><span class="a-offscreen">${o.price}</span></span>` : ''}
    ${o.old ? `<span class="a-price a-text-price"><span class="a-offscreen">${o.old}</span></span>` : ''}
  </div>`
const page = (cards: string[], next?: string) =>
  `<main>${cards.join('')}<div data-component-type="s-search-result" data-asin=""></div>
   ${next ? `<a class="s-pagination-next" href="${next}">Next</a>` : '<span class="s-pagination-next s-pagination-disabled">Next</span>'}</main>`
const UK = 'https://www.amazon.co.uk/b?node=430515031'

test('reads the current price, a clean link and the next page', () => {
  const p = amazonUk.parse(page([
    card({ asin: 'B0DKFMSMYK', title: 'AMD RYZEN ™ 7 9800X 3D Desktop Processor', price: '£299.99', old: '£449.99' }),
  ], '/s?k=CPUs&amp;i=computers&amp;rh=n%3A430515031&amp;page=2&amp;xpid=abc'), UK, 'cpu')
  assert.deepEqual(p.listings, [{
    shop: 'amazon-uk', sku: 'B0DKFMSMYK', category: 'cpu', title: 'AMD RYZEN ™ 7 9800X 3D Desktop Processor',
    url: 'https://www.amazon.co.uk/dp/B0DKFMSMYK', price: 29999, currency: 'GBP', inStock: true,
  }])
  assert.equal(p.next, 'https://www.amazon.co.uk/s?k=CPUs&i=computers&rh=n%3A430515031&page=2&xpid=abc')
  assert.equal(p.partial, true)
  assert.equal(p.invalid, 0)
})
test('sponsored results are skipped, empty slots ignored, unpriced are unknown stock', () => {
  const p = amazonUk.parse(page([
    card({ asin: 'B08JLKL3GN', title: 'Liquid cooler', price: '£94.99', sponsored: true }),
    card({ asin: 'B07HYBBJNQ', title: 'AMD Ryzen 3 2200G' }),
  ]), UK, 'cpu')
  assert.deepEqual(p.listings.map((l) => [l.sku, l.price, l.inStock]), [['B07HYBBJNQ', null, null]])
  assert.equal(p.next, null)
  assert.equal(p.invalid, 0)
})
test('German prices, in euro', () => {
  const p = amazonDe.parse(page([card({ asin: 'B0F8KJKC9Y', title: 'ASUS Dual RTX 5070', price: '1.234,56 €' })]), 'https://www.amazon.de/b?node=430161031', 'gpu')
  assert.equal(p.listings[0]?.price, 123456)
  assert.equal(p.listings[0]?.currency, 'EUR')
  assert.equal(p.listings[0]?.url, 'https://www.amazon.de/dp/B0F8KJKC9Y')
})
test('a price in the wrong currency is refused, not stored as euro', () => {
  const p = amazonDe.parse(page([card({ asin: 'B0F8KJKC9Y', title: 'ASUS Dual RTX 5070', price: '747,72 GBP' })]), 'https://www.amazon.de/b?node=430161031', 'gpu')
  assert.equal(p.listings.length, 0)
  assert.equal(p.invalid, 1)
})
test('bad product codes are refused', () => {
  const p = amazonUk.parse(page([card({ asin: 'not-an-asin', title: 'X', price: '£1.00' })]), UK, 'cpu')
  assert.equal(p.invalid, 1)
})
test('Amazon reads 8 pages per category at most', () => {
  assert.equal(amazonUk.maxPages, 8)
  assert.equal(amazonDe.maxPages, 8)
})
test('Amazon.de asks for euro prices', () => assert.match(amazonDe.headers?.cookie ?? '', /i18n-prefs=EUR/))

test('Amazon title spellings still agree with the catalogue', () => {
  const part: Part = {
    id: 'p', category: 'cpu', name: 'AMD Ryzen 7 9800X3D', brand: 'AMD', mpns: [], eans: [],
    shopIds: { 'amazon-uk': ['B0DKFMSMYK'] }, specs: { specifications: { packaging: 'Boxed' } },
  }
  const match = createMatcher([part], {})
  const l = amazonUk.parse(page([card({ asin: 'B0DKFMSMYK', title: 'AMD RYZEN ™ 7 9800X 3D Desktop Processor', price: '£299.99' })]), UK, 'cpu').listings[0]!
  assert.deepEqual(match(l), { partId: 'p', how: 'shopId' })
})

test('a product page gives its barcode and part number', () => {
  const html = `<table id="productDetails_techSpec_section_1">
    <tr><th class="a-color-secondary"> Hersteller-Teilenummer </th><td> &lrm;306-7ZP8B11-CE0 </td></tr>
    <tr><th> Global Trade Identification Number   </th><td> 04711377084284 </td></tr></table>`
  assert.deepEqual(amazonDe.parseProduct!(html), { ean: '04711377084284', mpn: '306-7ZP8B11-CE0' })
  assert.deepEqual(amazonUk.parseProduct!('<table><tr><th>Brand</th><td>MSI</td></tr></table>'), {})
})

test('Amazon.co.uk reads CPU coolers from a search held to Fans & Cooling, whose browse page leads with room fans', () => {
  assert.deepEqual(amazonUk.start.cooler, ['https://www.amazon.co.uk/s?k=cpu+cooler&rh=n%3A430499031'])
  assert.deepEqual(amazonDe.start.cooler, ['https://www.amazon.de/b?node=430204031', 'https://www.amazon.de/b?node=430205031'])
})
