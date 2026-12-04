// Shops read through the browser extension (T-074 to T-078).
// Fixtures are synthetic: real page structure (owner's sample pages, 2026-12-04), invented products.
import test from 'node:test'
import assert from 'node:assert/strict'
import { caseking } from './caseking.ts'
import { currysIe, currysUk, nextStart } from './currys.ts'
import { mindfactory } from './mindfactory.ts'
import { neweggUk } from './newegg.ts'
import { onSite, scraped, shops } from './index.ts'
import { isChallenge } from '../pipeline/fetcher.ts'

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

const mfTile = (o: { pid: string; title: string; price: string; shipping: string; word: string; lazy?: boolean }) => {
  const href = `https://www.mindfactory.de/product_info.php/${o.title.replace(/\W+/g, '-')}_${o.pid}.html`
  const pic = `https://image160.macovi.de/images/product_images/160/${o.pid}_0__1.jpg`
  return `<div class="p"><div class="pcontent">
    <a href="${href}" class="p-complete-link visible-xs visible-sm">&nbsp;</a>
    <div class="phover hidden-xs hidden-sm"><a href="${href}" class="phover-complete-link">&nbsp;</a></div>
    <div class="pimg"><img src="${o.lazy ? 'https://cdn.macovi.de/templates/mindfactory_new/images/loading.gif' : pic}" data-src="${pic}"></div>
    <div class="pshipping ${o.shipping}"><span class="${o.shipping}"> ${o.word} </span></div>
    <div class="pname">${o.title}</div>
    <div class="pprice"><span class="text-currency">€</span>&nbsp;${o.price}*</div>
  </div></div>`
}
const MF = 'https://www.mindfactory.de/Hardware/Grafikkarten+(VGA).html'

test('mindfactory: list only, "1.049,-" prices, stock from the shipping class, lazy pictures, /page/N paging', () => {
  const page = mindfactory.parse(`<div class="row hidden-xs">${mfTile({ pid: '1000009', title: 'Top seller', price: '9,-', shipping: 'shipping1', word: 'Lagernd' })}</div>
    <div id="bProducts">
      ${mfTile({ pid: '1000001', title: '16GB Maker Radeon RX 9999 Aktiv PCIe 5.0 x16 (Retail)', price: '1.049,-', shipping: 'shipping1', word: 'Storing' })}
      ${mfTile({ pid: '1000002', title: '12GB Maker GeForce RTX 9999 Aktiv PCIe 5.0 x16 (Retail)', price: '468,88', shipping: 'shipping2', word: 'Verfügbar', lazy: true })}
      ${mfTile({ pid: '1000003', title: '8GB Maker GeForce RTX 9990 Aktiv (Retail)', price: '299,-', shipping: 'shipping3', word: 'Ordered' })}
      <div class="p"><div class="pcontent"><a href="konfigurator.php/bundle/1/prad/79941">Ab in den Konfigurator!</a></div></div>
    </div>
    <a href="https://www.mindfactory.de/Hardware/Grafikkarten+(VGA).html/page/2" aria-label="Nächste Seite">›</a>`, MF, 'gpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.seen, ['1000001', '1000002', '1000003'])
  assert.deepEqual(page.listings[1], {
    shop: 'mindfactory', sku: '1000002', category: 'gpu', title: '12GB Maker GeForce RTX 9999 Aktiv PCIe 5.0 x16 (Retail)',
    url: 'https://www.mindfactory.de/product_info.php/12GB-Maker-GeForce-RTX-9999-Aktiv-PCIe-5-0-x16-Retail-_1000002.html',
    price: 46888, currency: 'EUR', inStock: true, image: 'https://image160.macovi.de/images/product_images/160/1000002_0__1.jpg',
  })
  assert.deepEqual(page.listings.map((l) => [l.price, l.inStock]), [[104900, true], [46888, true], [29900, false]])
  assert.equal(page.next, `${MF}/page/2`)
  assert.equal(mindfactory.parse('<div id="bProducts"></div><a href="https://www.mindfactory.de/Hardware.html" aria-label="Nächste Seite">›</a>', MF, 'gpu').next, null)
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

test('currys: the page after ?start=20 is the smallest start past it, on the same list only', () => {
  const links = [`${CURRYS}?start=0&sz=20`, `${CURRYS}?start=60&sz=20`, `${CURRYS}?start=40&sz=20`, 'https://www.currys.co.uk/other?start=30']
  assert.equal(nextStart(links, `${CURRYS}?start=20&sz=20`), `${CURRYS}?start=40&sz=20`)
  assert.equal(nextStart(links, `${CURRYS}?start=60&sz=20`), null)
})

const neweggCell = (o: { id: string; title: string; price: string; model?: string; out?: boolean }) => `
  <div class="item-cell"><div class="item-container">
    <a href="https://www.newegg.com/global/uk-en/thing/p/${o.id}" class="item-img"><img src="https://c1.neweggimages.com/productimage/nb300/${o.id}.png"></a>
    <div class="item-info"><a href="https://www.newegg.com/global/uk-en/thing/p/${o.id}" class="item-title" title="${o.title}">${o.title}</a>
      ${o.out ? '<p class="item-promo">OUT OF STOCK</p>' : ''}
      <ul class="item-features"><li><strong>Chipset: </strong>x</li>${o.model ? `<li><strong>Model #: </strong>${o.model}</li>` : ''}</ul></div>
    <div class="item-action"><ul class="price"><li class="price-current">${o.price}</li><li class="price-ship">£50.99 Shipping</li></ul></div>
  </div></div>`
const NEWEGG = 'https://www.newegg.com/global/uk-en/GPUs-Video-Graphics-Cards/SubCategory/ID-48?PageSize=96'

test('newegg: own and marketplace ids, model number, out of stock, /Page-N paging that keeps the page size', () => {
  const page = neweggUk.parse(`
    ${neweggCell({ id: 'N82E16814000001', title: 'Maker Radeon RX 9999 16GB GDDR6 Graphics Card', price: '£<strong>778</strong><sup>.79</sup>', model: 'RX9999-O16G' })}
    ${neweggCell({ id: '1Z4-0001-00001', title: 'Maker GeForce RTX 9999 8GB Graphics Card', price: '£<strong>301</strong><sup>.00</sup>', out: true })}
    <a href="https://www.newegg.com/global/uk-en/GPUs-Video-Graphics-Cards/SubCategory/ID-48/Page-2?PageSize=96" class="btn" title="Next">›</a>`, NEWEGG, 'gpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'newegg-uk', sku: 'N82E16814000001', category: 'gpu', title: 'Maker Radeon RX 9999 16GB GDDR6 Graphics Card',
    url: 'https://www.newegg.com/global/uk-en/thing/p/N82E16814000001', price: 77879, currency: 'GBP', inStock: true,
    mpn: 'RX9999-O16G', image: 'https://c1.neweggimages.com/productimage/nb300/N82E16814000001.png',
  })
  assert.deepEqual(page.listings.map((l) => [l.sku, l.inStock]), [['N82E16814000001', true], ['1Z4-0001-00001', false]])
  assert.equal(page.next, 'https://www.newegg.com/global/uk-en/GPUs-Video-Graphics-Cards/SubCategory/ID-48/Page-2?PageSize=96')
  const last = 'https://www.newegg.com/global/uk-en/GPUs-Video-Graphics-Cards/SubCategory/ID-48/Page-2?PageSize=96'
  assert.equal(neweggUk.parse(`<a href="${last}" class="btn" title="Next">›</a>`, last, 'gpu').next, null)
})

test('extension shops are not scraped, and stay off the site while held for the owner\'s check', () => {
  const capture = shops.filter((s) => s.capture).map((s) => s.id).sort()
  assert.deepEqual(capture, ['caseking', 'currys-ie', 'currys-uk', 'mindfactory', 'newegg-uk'])
  assert.ok(capture.every((id) => !scraped.some((s) => s.id === id)))
  assert.ok(shops.filter((s) => s.held).every((s) => !onSite.includes(s)))
})

test('Mindfactory\'s captcha form counts as a challenge page', () => {
  assert.ok(isChallenge('<html><head></head><body><form name="captcha_form" id="captcha_form" action="https://www.mindfactory.de/" method="post">'))
  assert.ok(!isChallenge('<html><head><title>Grafikkarten</title></head><body><form id="search_form">'))
})
