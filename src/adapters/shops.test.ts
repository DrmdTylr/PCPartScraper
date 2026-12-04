// Fixtures are synthetic: real page structure (Scan, AWD-IT, Laptops Direct, Aquatuning, 2026-12-02), invented products.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aquatuning } from './aquatuning.ts'
import { awdIt } from './awd-it.ts'
import { laptopsDirect } from './laptops-direct.ts'
import { paradigit } from './paradigit.ts'
import { scan } from './scan.ts'

const scanCard = (o: { wpid: string; ln: string; title: string; price: string; stock: 'in' | 'out'; extra?: string }) => `
  <li class="${o.extra ?? ''} product" data-description="${o.title}" data-price="${o.price}" data-wpid="${o.wpid}">
    <div><a href="/products/thing-${o.ln}" class="image"><img alt="x"></a>
    <div class="wishlistheart" data-productcode="${o.ln}" data-price="${o.price}"></div>
    <span class="details"><span class="description"><a href="/products/thing-${o.ln}"><span>${o.title}</span><span class="superList">Short name</span></a></span>
    <span class="linkNo">LN${o.ln}</span></span>
    <div class="priceAvailability"><span class="price"><small>&#163;</small>1.<small>00</small></span>
      <span class="${o.stock} stock" title="x">${o.stock === 'in' ? 'In stock' : 'Item due tomorrow'}</span></div></div>
  </li>`
const SCAN = 'https://www.scan.co.uk/shop/computer-hardware/cpu-amd-desktop/all'

test('scan: LN number, long title, price, stock; skips 3XS systems; one page per category', () => {
  const page = scan.parse(`<ul class="product-group">
    ${scanCard({ wpid: '3700001', ln: '100001', title: 'AMD Ryzen 5 1234X, AM5, 6 Core', price: '1499.99', stock: 'in' })}
    ${scanCard({ wpid: '3700002', ln: '100002', title: 'Intel Core i5 9999, LGA1851', price: '189.5', stock: 'out' })}
    ${scanCard({ wpid: '3700003', ln: '100003', title: '3XS Ryzen upgrade kit', price: '999.99', stock: 'in', extra: 'configurable-system' })}
  </ul>`, SCAN, 'cpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'scan', sku: '100001', category: 'cpu', title: 'AMD Ryzen 5 1234X, AM5, 6 Core',
    url: 'https://www.scan.co.uk/products/thing-100001', price: 149999, currency: 'GBP', inStock: true,
  })
  assert.deepEqual(page.listings.map((l) => [l.sku, l.price, l.inStock]), [['100001', 149999, true], ['100002', 18950, false]])
  assert.equal(page.next, null)
})

const awdItem = (o: { id: string; title: string; price: string; stock: string }) => `
  <li class="item product product-item"><div class="product-item-info">
    <strong class="product name product-item-name"><a class="product-item-link" href="https://www.awd-it.co.uk/thing-${o.id}.html"> ${o.title} </a></strong>
    <div class="price-box price-final_price" data-product-id="${o.id}">
      <span data-price-amount="${o.price}" data-price-type="finalPrice" class="price-wrapper price-including-tax"><span class="price">£${o.price}</span></span>
      <span data-price-amount="1.00" data-price-type="basePrice" class="price-wrapper price-excluding-tax"></span>
    </div>
    <div class="stock-status ${o.stock}" title="x"><span>x</span></div>
  </div></li>`
const AWD = 'https://www.awd-it.co.uk/components/cpu-processors.html'

test('awd-it: price with VAT, part number from the title, stock, ?p= paging; ignores menu items', () => {
  const page = awdIt.parse(`<div class="menu"><div class="product-item"><a class="product-item-link" href="https://www.awd-it.co.uk/menu.html">Menu thing</a></div></div>
    <ol class="products list items product-items">
      ${awdItem({ id: '51490', title: 'AMD Ryzen 5 1234X Six Core 5.4GHz CPU - Retail - 100-100001234WOF', price: '157.99', stock: 'available' })}
      ${awdItem({ id: '51491', title: 'AMD Ryzen 5 1111F Six Core Processor - Retail', price: '80', stock: 'unavailable' })}
    </ol>
    <a href="https://www.awd-it.co.uk/components/cpu-processors.html?p=2">2</a><a href="https://www.awd-it.co.uk/deals.html?p=3">3</a>`, AWD, 'cpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'awd-it', sku: '51490', category: 'cpu', title: 'AMD Ryzen 5 1234X Six Core 5.4GHz CPU - Retail - 100-100001234WOF',
    url: 'https://www.awd-it.co.uk/thing-51490.html', price: 15799, currency: 'GBP', inStock: true, mpn: '100-100001234WOF',
  })
  assert.deepEqual(page.listings.map((l) => [l.sku, l.inStock, l.mpn]), [['51490', true, '100-100001234WOF'], ['51491', false, undefined]])
  assert.equal(page.next, `${AWD}?p=2`)
  assert.equal(awdIt.parse('<ol></ol><a href="?p=1">1</a>', `${AWD}?p=2`, 'cpu').next, null)
})

test('awd-it: a short page is the last, though the shop links one page further', () => {
  const pager = (amount: string, p: number) =>
    `<p class="toolbar-amount" id="toolbar-amount">Items ${amount} Page</p><a class="action next" href="${AWD}?p=${p}">Next</a>`
  // Its total counts hidden products: page 11 holds 25 of 32 yet says "of 354" and links to a page 12.
  assert.equal(awdIt.parse(pager('321 - 345 of 354', 12), `${AWD}?p=11`, 'gpu').next, null)
  assert.equal(awdIt.parse(pager('289 - 320 of 354', 11), `${AWD}?p=10`, 'gpu').next, `${AWD}?p=11`)
  assert.equal(awdIt.parse(pager('1 - 32 of 112', 2), AWD, 'cpu').next, `${AWD}?p=2`)
  assert.equal(awdIt.parse(pager('1 - 20 of 30', 2), AWD, 'cpu').next, null)
})

const ldBox = (o: { id: string; title: string; mpn: string; price: string }) => `
  <div aria-label="found product" role="listitem" data-cnstrc-item-id="${o.id}" data-cnstrc-item-price="1" class="OfferBox b-row">
    <div class="OfferBoxProdInfo"><div class="OfferBoxTitle">
      <h3><a class="offerboxtitle productHref_${o.id}" href="/thing-${o.id}/version.asp" title="${o.title}">${o.title}</a></h3>
      <div><p class="margin-y-0">SKU: <span>${o.mpn}</span></p></div>
    </div></div>
    <div class="OfferBoxPrice"><span class="strikethrough"> €172.17 </span>
      <span class="offerprice"><span id="offerprice-${o.id}" data-related="null">${o.price}</span></span>
      <div class="Availability" id="availability_${o.id}"></div></div>
  </div>`
const LD = 'https://www.laptopsdirect.ie/ct/components/processors'

test('laptops direct: offer price, maker part number, unknown stock, ?pageNumber= paging', () => {
  const page = laptopsDirect.parse(`${ldBox({ id: '1715377', title: 'AMD Ryzen 5 1234 6 Core AM4 Processor', mpn: '100-100001234BOX', price: '€1,154.97' })}
    <a href="/ct/components/processors?pageNumber=2">2</a><a href="/ct/components/processors?pageNumber=3">3</a>`, LD, 'cpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings, [{
    shop: 'laptops-direct', sku: '1715377', category: 'cpu', title: 'AMD Ryzen 5 1234 6 Core AM4 Processor',
    url: 'https://www.laptopsdirect.ie/thing-1715377/version.asp', price: 115497, currency: 'EUR', inStock: null, mpn: '100-100001234BOX',
  }])
  assert.equal(page.next, `${LD}?pageNumber=2`)
})

const aqBox = (o: { id: string; title: string; price: string; stock: 'stockg' | 'stockr'; kind?: string }) => `
  <div class="product--box ${o.kind ?? 'box--basic'}" data-page-index="1" data-ordernumber="${o.id}">
    <div class="product--info">
      <a href="https://www.aquatuning.com/gehaeuse-hardware/grafikkarten/nvidia/thing-${o.id}" class="product--title" title="${o.title}"> ${o.title} </a>
      <div class="delivery"><span class="${o.stock}"><i class="fas fa-circle"></i> x</span></div>
      <div class="product--price"><span class="price--default is--nowrap"> ${o.price}&nbsp;&euro; * </span></div>
    </div>
  </div>`
const AQ = 'https://www.aquatuning.com/gehaeuse-hardware/grafikkarten/'

test('aquatuning: German price, stock colour, ?p= paging; skips promotion boxes', () => {
  const page = aquatuning.parse(`${aqBox({ id: '1000001', title: 'ACME GeForce RTX 9999 16GB', price: '1.448,90', stock: 'stockg' })}
    ${aqBox({ id: '1000002', title: 'ACME GeForce RTX 1111 8GB', price: '339,00', stock: 'stockr' })}
    ${aqBox({ id: '1000003', title: 'Promotion', price: '1,00', stock: 'stockg', kind: 'box--emotion' })}
    <a href="/gehaeuse-hardware/grafikkarten/?p=2">2</a>`, AQ, 'gpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'aquatuning', sku: '1000001', category: 'gpu', title: 'ACME GeForce RTX 9999 16GB',
    url: 'https://www.aquatuning.com/gehaeuse-hardware/grafikkarten/nvidia/thing-1000001', price: 144890, currency: 'EUR', inStock: true,
  })
  assert.deepEqual(page.listings.map((l) => [l.sku, l.price, l.inStock]), [['1000001', 144890, true], ['1000002', 33900, false]])
  assert.equal(page.next, `${AQ}?p=2`)
})

test('product pages: Scan part number; Aquatuning barcode and part number; Laptops Direct barcode', () => {
  assert.deepEqual(scan.parseProduct!(`<div class="linkModelNo"><span class="linkNo"><strong itemprop="sku"> LN100001 </strong></span>
    <span class="manufacturerCode"> MPN: <strong itemprop="mpn"> 100-100001234WOF </strong></span></div>`), { mpn: '100-100001234WOF' })
  assert.deepEqual(scan.parseProduct!('<h1>No code</h1>'), {})
  assert.deepEqual(aquatuning.parseProduct!(`<meta itemprop="gtin13" content="4006381333931"/>
    <td>Hersteller-Nr.:</td><td><meta itemprop="supplierID" content="ACME-123-XYZ" /><span itemprop="suppliernumber">ACME-123-XYZ</span></td>`),
  { ean: '04006381333931', mpn: 'ACME-123-XYZ' })
  assert.deepEqual(aquatuning.parseProduct!('<p></p>'), {})
  assert.deepEqual(laptopsDirect.parseProduct!('<script type="application/ld+json">{"gtin13": "4006381333931", "mpn": "X"}</script>'), { ean: '04006381333931' })
})

// Trimmed from real product pages, values as the pages gave them.
test('product pages: AWD-IT barcode, part number and Features tables', () => {
  const html = `<div class="product-info-barcode"><div class="product-barcode"><strong class="type">EAN</strong>
    <span class="value">0730143312745</span></div></div>
    <script>{"c2c_gtin":"0730143312745","c2c_mpn":"100-100000059WOF","c2c_modelnumber":"100-100000059WOF "}</script>
    <div id="features"><table class="specs-table custom-table"><tr class="table-row"><td class="table-title">SKU</td><td class="table-value">566-6A6-770</td></tr></table>
    <table class="specs-table custom-table">
      <tr class="table-row"><td class="table-title">Number of Cores</td><td class="table-value">16</td></tr>
      <tr class="table-row"><td class="table-title">CPU Base Clock</td><td class="table-value">3.4GHz</td></tr>
      <tr class="table-row"><td class="table-title">GPU Boost Clock</td><td class="table-value">N/A</td></tr>
      <tr class="table-row"><td class="table-title">Socket Type</td><td class="table-value">Socket AM4</td></tr>
    </table></div>`
  assert.deepEqual(awdIt.parseProduct!(html), {
    ean: '00730143312745', mpn: '100-100000059WOF',
    specs: { 'Number of Cores': '16', 'CPU Base Clock': '3.4GHz', 'Socket Type': 'Socket AM4' },
  })
  // No barcode block: the page data's.
  assert.deepEqual(awdIt.parseProduct!('<script>{"c2c_gtin":"4719072448233","c2c_mpn":"GT 710 2GD3H LP"}</script>'), { ean: '04719072448233' })
  assert.deepEqual(awdIt.parseProduct!('<p></p>'), {})
})

test('product pages: Paradigit barcode, part number and specification rows laid out as divs', () => {
  const row = (label: string, value: string) => `<div class="row"><div class="col-xs-6 no-padding" style="display: flex;">
    <div class="feature-title"></div><div class="">${label}</div></div><div class="col-xs-6">${value}</div></div>`
  const html = `<div class="productdetail_specifications readmore_collapse_specifications"><div class="row"></div>
    <div class="row"><div class="col-xs-6 no-padding"><div class="basicfeature-title"> Brand: </div></div><div class="col-xs-6"> Seagate </div></div>
    <div class="row"><div class="col-xs-6 no-padding"><div class="basicfeature-title"> Product number: </div></div><div class="col-xs-6"> 20808015 </div></div>
    <div class="row"><div class="col-xs-6 no-padding"><div class="basicfeature-title"> Product number manufacturer: </div></div><div class="col-xs-6"> ST2000LM015 </div></div>
    <div class="row"><div class="col-xs-6 no-padding"><div class="basicfeature-title"> EAN / Barcode: </div></div><div class="col-xs-6"> 0763649110997 </div></div>
    <div class="featuregroup-title"><h3>Storage</h3></div>
    ${row('Hard disk capacity:', '2 TB')}${row('Hard disk size:', '2.5"')}${row('RoHS compliance:', '<span class="specification-yes"></span>')}
    </div>`
  assert.deepEqual(paradigit.parseProduct!(html), {
    ean: '00763649110997', mpn: 'ST2000LM015',
    specs: { Brand: 'Seagate', 'Hard disk capacity': '2 TB', 'Hard disk size': '2.5"', 'RoHS compliance': 'Yes' },
  })
  assert.deepEqual(paradigit.parseProduct!('<p></p>'), {})
})
