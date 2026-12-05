// Shops read through the browser extension (T-074 to T-078).
// Fixtures are synthetic: real page structure (owner's sample pages, 2026-12-04), invented products.
import test from 'node:test'
import assert from 'node:assert/strict'
import { caseking } from './caseking.ts'
import { currysIe, currysUk, nextStart } from './currys.ts'
import { onSite, scraped, shops } from './index.ts'

const caseTile = (o: { pid: string; title: string; price: string; available: string }) => `
  <div class="product h-100 w-100" data-pid="${o.pid}"><div class="product-tile">
    <img src="https://www.caseking.de/dw/image/v2/X/images/data/product/X/${o.pid}/${o.pid}_1.png?sw=200">
    <div class="product-tile-product-name pdp-link"><a class="link d-block" href="/en/thing/${o.pid}.html"> ${o.title} </a></div>
    <div class="price js-price"><span class="sales js-sales"><span class="value" content="${o.price}"><span>${o.price.replace('.', ',')} €</span></span></span></div>
    <div class="product-availability availability-${o.pid}" data-available="${o.available}"></div>
  </div></div>`
const CASE = 'https://www.caseking.de/en/pc-components/graphics-cards'

test('caseking: list tiles only, price with VAT, in stock but not pre-order, ?page= paging', () => {
  const page = caseking.parse(`<div class="product-grid js-product-grid">
      ${caseTile({ pid: 'GCXX-001', title: 'Maker Radeon RX 9999 Graphics Card, 16384 MB GDDR6', price: '749.00', available: 'in-stock' })}
      ${caseTile({ pid: 'GCXX-002', title: 'Maker GeForce RTX 9999 Graphics Card, 8192 MB GDDR7', price: '539.50', available: 'preorder' })}
    </div>
    <div class="swiper-product-recommendations">${caseTile({ pid: 'MEXX-009', title: 'Some RAM kit', price: '99.00', available: 'in-stock' })}</div>
    <a href="https://www.caseking.de/en/pc-components/graphics-cards?page=2" class="page-link selectable">2</a>`, CASE, 'gpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'caseking', sku: 'GCXX-001', category: 'gpu', title: 'Maker Radeon RX 9999 Graphics Card, 16384 MB GDDR6',
    url: 'https://www.caseking.de/en/thing/GCXX-001.html', price: 74900, currency: 'EUR', inStock: true,
    image: 'https://www.caseking.de/dw/image/v2/X/images/data/product/X/GCXX-001/GCXX-001_1.png?sw=200',
  })
  assert.deepEqual(page.listings.map((l) => [l.sku, l.price, l.inStock]), [['GCXX-001', 74900, true], ['GCXX-002', 53950, false]])
  assert.equal(page.next, `${CASE}?page=2`)
})

const currysTile = (o: { pid: string; name: string; price: string; delivery: string; ean?: string }) => {
  const layer = JSON.stringify([{
    availability: [{ availabilityStatus: 'shipping', availabilityType: o.delivery }, { availabilityStatus: 'collect in store', availabilityType: 'collection-available' }],
    id: o.pid, name: o.name, ...(o.ean ? { ean: [o.ean] } : {}),
  }]).replace(/"/g, '&quot;')
  return `<div class="product-item-element plp-productitem-id"><div class="product" data-pid="${o.pid}" data-productdatalayer="${layer}">
    <img src="https://media.currys.biz/i/currysprod/${o.pid}_002?$g-small$&fmt=auto"><img src="https://media.currys.biz/i/currysprod/${o.pid}?$g-small$&fmt=auto">
    <div class="list-product-tile-name desktop-only"><a class="link text-truncate pdpLink" href="/products/thing-${o.pid}.html">${o.name}</a> 4.90 out of 5 stars 4.9/5 51 reviews</div>
    <div class="inner-price"><span class="sales"><span class="value" content="${o.price}">£${o.price}</span></span></div>
  </div></div>`
}
const CURRYS = 'https://www.currys.co.uk/computing/components-and-upgrades/processors'

test('currys: name and barcode from the tile data, home delivery as stock, main picture, ?start= paging', () => {
  const page = currysUk.parse(`
    ${currysTile({ pid: '10000001', name: 'AMD Ryzen 7 9999X3D Processor', price: '334.99', delivery: 'delivery-available', ean: '0730143315289' })}
    ${currysTile({ pid: '10000002', name: 'INTEL Core™ Ultra 7 999K Processor', price: '299.00', delivery: 'delivery-unavailable', ean: '1234' })}
    <a class="page-link" href="https://www.currys.co.uk/computing/components-and-upgrades/processors?start=40&amp;sz=20">3</a>
    <a class="page-link" href="https://www.currys.co.uk/computing/components-and-upgrades/processors?start=20&amp;sz=20">2</a>`, CURRYS, 'cpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'currys-uk', sku: '10000001', category: 'cpu', title: 'AMD Ryzen 7 9999X3D Processor',
    url: 'https://www.currys.co.uk/products/thing-10000001.html', price: 33499, currency: 'GBP', inStock: true,
    ean: '00730143315289', image: 'https://media.currys.biz/i/currysprod/10000001?$g-small$&fmt=auto',
  })
  // A barcode with a wrong check digit is dropped.
  assert.deepEqual(page.listings.map((l) => [l.inStock, l.ean]), [[true, '00730143315289'], [false, undefined]])
  assert.equal(page.next, `${CURRYS}?start=20&sz=20`)
  assert.equal(currysIe.parse('', 'https://www.currys.ie/computing/components-and-upgrades/processors', 'cpu').next, null)
})

test('currys: a later page is placed by its canonical address, since Currys sets the address bar back to the bare list (T-135)', () => {
  const tile = currysTile({ pid: '10000021', name: 'MSI B850 Motherboard', price: '199.99', delivery: 'delivery-available' })
  const links = `
    <a class="page-link page-1" href="${CURRYS}">1</a>
    <a class="page-link page-2" href="${CURRYS}?start=20&amp;sz=20">2</a>
    <a class="page-link page-3" href="${CURRYS}?start=40&amp;sz=20">3</a>`
  const page2 = currysUk.parse(`<link rel="canonical" href="${CURRYS}?start=20&amp;sz=20">${tile}${links}`, CURRYS, 'cpu')
  assert.equal(page2.next, `${CURRYS}?start=40&sz=20`)
  const page1 = currysUk.parse(`<link rel="canonical" href="${CURRYS}">${tile}${links}`, CURRYS, 'cpu')
  assert.equal(page1.next, `${CURRYS}?start=20&sz=20`)
})

test('currys: the page after ?start=20 is the smallest start past it, on the same list only', () => {
  const links = [`${CURRYS}?start=0&sz=20`, `${CURRYS}?start=60&sz=20`, `${CURRYS}?start=40&sz=20`, 'https://www.currys.co.uk/other?start=30']
  assert.equal(nextStart(links, `${CURRYS}?start=20&sz=20`), `${CURRYS}?start=40&sz=20`)
  assert.equal(nextStart(links, `${CURRYS}?start=60&sz=20`), null)
})

test('caseking product page: barcode and maker part number from the line under the name, spec table', () => {
  const d = caseking.parseProduct!(`<script type="application/ld+json">{"@type":"Product","sku":"MEXX-001","mpn":"MEXX-001","gtin":"4895194969037"}</script>
    <div class="d-inline-flex small"><span class="product-attributes-label me-1">SKU</span><span class="product-attributes-value me-3">MEXX-001</span></div>
    <div class="d-inline-flex small"><span class="product-attributes-label me-1">EAN</span><span class="product-attributes-value me-3">4895194969037</span></div>
    <div class="d-inline-flex small"><span class="product-attributes-label me-1">MPN</span><span class="product-attributes-value me-3">KD5XX880-60B280L</span></div>
    <div id="product-detail-content-accordion-body-id-specification"><table>
      <tr><td colspan="2">Memory</td></tr><tr><td>Memory Type</td><td>DDR5</td></tr><tr><td>CL (CAS Latency)</td><td>28</td></tr>
    </table></div>`)
  assert.deepEqual(d, { ean: '04895194969037', mpn: 'KD5XX880-60B280L', specs: { 'Memory Type': 'DDR5', 'CL (CAS Latency)': '28' } })
})

test('currys product page: barcode from the page data, specification rows laid out as divs', () => {
  const row = (k: string, v: string) => `<div class="tech-specification-body"><div class="row">
    <div class="tech-specification-th col-6 col-lg-4">${k}</div><div class="tech-specification-td col-6 col-lg-8"> ${v} </div></div></div>`
  const d = currysUk.parseProduct!(`<script>{"@type":"Product","gtin13":"4895194968382"}</script>
    <div class="tab-content tab-tech-specs"><div class="tech-specification-table">${row('CAS latency', 'CL30')}${row('Memory type', 'DDR5')}</div></div>
    <table><tr><td>Anytime delivery from 7am - 8pm</td><td>£5.99</td></tr></table>`)
  assert.deepEqual(d, { ean: '04895194968382', specs: { 'CAS latency': 'CL30', 'Memory type': 'DDR5' } })
  assert.deepEqual(currysIe.parseProduct!('<script>{"gtin13":"1084044048847"}</script>'), {})
})

test('extension shops are not scraped, and stay off the site while held for the owner\'s check', () => {
  const capture = shops.filter((s) => s.capture).map((s) => s.id).sort()
  assert.deepEqual(capture, ['caseking', 'currys-ie', 'currys-uk'])
  assert.ok(capture.every((id) => !scraped.some((s) => s.id === id)))
  assert.ok(shops.filter((s) => s.held).every((s) => !onSite.includes(s)))
  assert.deepEqual(onSite.filter((s) => s.capture).map((s) => s.id).sort(), capture)
})
