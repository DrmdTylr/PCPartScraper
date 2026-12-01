// Fixtures are synthetic: real page structure, invented products.
import test from 'node:test'
import assert from 'node:assert/strict'
import { alternate } from './alternate.ts'
import { overclockers } from './overclockers.ts'
import { paradigit } from './paradigit.ts'

const ocTile = (o: { sku: string; title: string; old?: string; price?: string; stock: string; desc?: string; href?: string }) => `
  <div class="product h-100 w-100" data-pid="${o.sku}">
    <div class="product-tile" data-tracking-product-tile="{&quot;price&quot;:241.66}">
      <div class="product-tile-product-name"><a class="link" href="${o.href ?? `/thing/${o.sku}.html`}"> ${o.title} </a></div>
      <div class="product-short-description small"> ${o.desc ?? ''} </div>
      <div class="price js-price"><span>
        ${o.old ? `<span class="sales-original"><del><span class="strike-through list"><span class="value" content="${o.old}"></span></span></del></span>` : ''}
        ${o.price ? `<span class="sales js-sales"><span class="value" content="${o.price}"></span></span>` : ''}
      </span></div>
      <div class="product-availability" data-available="${o.stock}"></div>
    </div>
  </div>`
const ocPage = (tiles: string[], pages: number[] = []) => `<main>${tiles.join('')}
  ${pages.map((p) => `<a class="page-link" href="https://www.overclockers.co.uk/pc-components/processors?page=${p}">${p}</a>`).join('')}</main>`
const OC = 'https://www.overclockers.co.uk/pc-components/processors'

test('overclockers: current inc-VAT price, part number, stock and next page', () => {
  const page = overclockers.parse(ocPage([
    ocTile({ sku: 'PRO-AMD-00001', title: 'AMD Ryzen 5 1234X &amp; Cooler', old: '314.99', price: '289.99', stock: 'in-stock', desc: '100-100000001WOF, 8 Core with 16 Threads' }),
    ocTile({ sku: 'PRO-INT-00002', title: 'Intel Core i5 9999', price: '1249.5', stock: 'pre-order', desc: 'Great value, 6 Cores' }),
  ], [2, 5]), OC, 'cpu')
  assert.equal(page.invalid, 0)
  assert.deepEqual(page.listings[0], {
    shop: 'overclockers', sku: 'PRO-AMD-00001', category: 'cpu', title: 'AMD Ryzen 5 1234X & Cooler',
    url: 'https://www.overclockers.co.uk/thing/PRO-AMD-00001.html', price: 28999, currency: 'GBP', inStock: true,
    mpn: '100-100000001WOF',
  })
  assert.equal(page.listings[1]?.price, 124950)
  assert.equal(page.listings[1]?.inStock, false)
  assert.equal(page.listings[1]?.mpn, undefined)
  assert.equal(page.next, `${OC}?page=2`)
})

test('overclockers: last page has no next', () => {
  const tile = ocTile({ sku: 'A-1', title: 'X', price: '1.00', stock: 'in-stock' })
  assert.equal(overclockers.parse(ocPage([tile], [1, 4]), `${OC}?page=5`, 'cpu').next, null)
})

test('overclockers: no price while out of stock is valid, in stock is invalid', () => {
  const page = overclockers.parse(ocPage([
    ocTile({ sku: 'A-1', title: 'X', stock: 'out-of-stock' }), ocTile({ sku: 'A-2', title: 'Y', stock: 'in-stock' }),
  ]), OC, 'cpu')
  assert.deepEqual(page.listings.map((l) => [l.sku, l.price, l.inStock]), [['A-1', null, false]])
  assert.equal(page.invalid, 1)
})

test('off-site and script links are invalid; bundles are skipped silently', () => {
  const page = overclockers.parse(ocPage([
    ocTile({ sku: 'A-1', title: 'X', price: '5', stock: 'in-stock', href: 'https://evil.test/x' }),
    ocTile({ sku: 'A-2', title: 'X', price: '5', stock: 'in-stock', href: 'javascript:alert(1)' }),
    ocTile({ sku: 'A-3', title: 'CPU and board bundle', price: '5', stock: 'in-stock' }),
  ]), OC, 'cpu')
  assert.equal(page.listings.length, 0)
  assert.equal(page.invalid, 2)
})

const altBox = (id: string, name: string, sub: string, price: string, colour: string) => `
  <a href="/ACME/Thing/html/product/${id}" class="card productBox boxCounter">
    <div class="product-name font-weight-bold"><span>ACME</span> ${name}</div>
    <span class="product-name-sub">${sub}</span>
    <span class="text-muted line-through">€ 9.999,00</span>
    <span class="price ">${price}</span>
    <div class="delivery-info"><span style="color:var(--availability-${colour});">text</span></div>
  </a>`
const ALT = 'https://www.alternate.de/CPUs'

test('alternate: German prices, title parts, stock colour and next page', () => {
  const page = alternate.parse(`${altBox('100000001', 'Fast 1234X, Prozessor', 'Boxed-Version', '€ 1.448,00', 'GREEN')}
    ${altBox('100000002', 'Slow 99', 'Tray', '€ 139,90', 'YELLOW')}
    <a href="/CPUs?page=1">1</a><a href="/CPUs?page=2">2</a><a href="/CPUs?page=8">8</a>`, ALT, 'cpu')
  assert.deepEqual(page.listings[0], {
    shop: 'alternate', sku: '100000001', category: 'cpu', title: 'ACME Fast 1234X, Prozessor Boxed-Version',
    url: 'https://www.alternate.de/ACME/Thing/html/product/100000001', price: 144800, currency: 'EUR', inStock: true,
  })
  assert.equal(page.listings[1]?.price, 13990)
  assert.equal(page.listings[1]?.inStock, false)
  assert.equal(page.next, `${ALT}?page=2`)
})

test('part numbers inside titles are picked up', () => {
  const ram = alternate.parse(altBox('1', 'DIMM 32 GB DDR5-6000 (2x 16 GB) Dual-Kit, Arbeitsspeicher, CMH32GX5M2B6000C36W, Vengeance', '', '€ 1,00', 'GREEN'), ALT, 'ram')
  assert.equal(ram.listings[0]?.mpn, 'CMH32GX5M2B6000C36W')
  const oc = overclockers.parse(ocPage([ocTile({ sku: 'A-1', title: 'Kingston 32GB (2x16GB) DDR4 3600MHz Kit (KF436C16RB1K2/32)', price: '5', stock: 'in-stock', desc: 'Fast memory' })]), OC, 'ram')
  assert.equal(oc.listings[0]?.mpn, 'KF436C16RB1K2/32')
  const none = alternate.parse(altBox('1', 'DIMM 32 GB DDR5-6000, Arbeitsspeicher', '', '€ 1,00', 'GREEN'), ALT, 'ram')
  assert.equal(none.listings[0]?.mpn, undefined)
  const speed = overclockers.parse(ocPage([ocTile({ sku: 'A-1', title: 'Kit (2x16GB) DDR5', price: '5', stock: 'in-stock', desc: 'DDR5-6000, fast' })]), OC, 'ram')
  assert.equal(speed.listings[0]?.mpn, undefined)
})

test('alternate: upgrade kits are skipped', () => {
  assert.equal(alternate.parse(altBox('1', 'Aufrüst-Kit Ryzen', 'x', '€ 1,00', 'GREEN'), ALT, 'cpu').listings.length, 0)
})

const parBox = (id: string, title: string, mpn: string, price: string, colour = '#2FB502') => `
  <div class="product-container listproduct">
    <h3><a href="/thing/${id}/product"><span title="${title}"> ${title} </span></a></h3>
    <span class="productlist-stock"><span style="color: ${colour};">Expected delivery</span></span>
    <div class="productitem-numbers"><p><span>${id}</span> | <span>${mpn}</span></p></div>
    <div class="productlist-prijsblok"><div class="productlist-adviceprice">999.99</div>
      <div class="productlist-huidigeprijs">${price}</div><div class="productlist-exclbtw">703.24 excl. VAT</div></div>
  </div>`

test('paradigit: price, part number, and always partial', () => {
  const page = paradigit.parse(`${parBox('80000001', 'ACME Radeon 1', 'AB-12345-X', '864.99')}
    ${parBox('80000001', 'ACME Radeon 1', 'AB-12345-X', '864.99')}
    ${parBox('80000002', 'ACME Radeon 2', 'AB-2', '1,299.00', '#FF0000')}
    <a backbone-pager="" page="2">2</a>`, 'https://www.paradigit.ie/components/graphics-cards/', 'gpu')
  assert.deepEqual(page.listings[0], {
    shop: 'paradigit', sku: '80000001', category: 'gpu', title: 'ACME Radeon 1',
    url: 'https://www.paradigit.ie/thing/80000001/product', price: 86499, currency: 'EUR', inStock: true, mpn: 'AB-12345-X',
  })
  assert.equal(page.listings.at(-1)?.price, 129900)
  assert.equal(page.listings.at(-1)?.inStock, false)
  assert.equal(page.next, null)
  assert.equal(page.partial, true)
})
