// Synthetic cards with each shop's image markup as seen on 03 Dec 2026; invented products.
import test from 'node:test'
import assert from 'node:assert/strict'
import { amazonUk } from './amazon.ts'
import { alternate } from './alternate.ts'
import { aquatuning } from './aquatuning.ts'
import { awdIt } from './awd-it.ts'
import { laptopsDirect } from './laptops-direct.ts'
import { overclockers } from './overclockers.ts'
import { paradigit } from './paradigit.ts'
import { scan } from './scan.ts'
import { toPage } from './page.ts'
import type { Page } from '../shared/types.ts'

const image = (p: Page) => p.listings[0]?.image

test('each shop: the card picture is kept as a link', () => {
  assert.equal(image(scan.parse(`<li class="product" data-wpid="1"><img class="image-std" src="https://www.scan.co.uk/images/products/to/1.jpg">
    <img class="image-xl" src="https://www.scan.co.uk/images/products/xlarge/1-xl-a.jpg">
    <div class="wishlistheart" data-productcode="100001"></div><span class="description"><a href="/products/x"><span>PSU</span></a></span>
    <div class="priceAvailability"><span class="in stock"></span></div></li>`.replace('data-wpid="1"', 'data-wpid="1" data-price="10"'), 'https://www.scan.co.uk/shop/x/all', 'psu')),
  'https://www.scan.co.uk/images/products/to/1.jpg')

  assert.equal(image(alternate.parse(`<a href="/x/html/product/1" class="productBox"><img src="/p/200x200/1/1/x@@1.jpg" class="productPicture img-fluid">
    <img src="/resources/pix/icons/star.svg"><div class="product-name">PSU</div><span class="price">€ 1,00</span></a>`, 'https://www.alternate.de/Netzteile', 'psu')),
  'https://www.alternate.de/p/200x200/1/1/x@@1.jpg')

  assert.equal(image(amazonUk.parse(`<div data-component-type="s-search-result" data-asin="B0DKFMSMYK"><img class="s-image" src="https://m.media-amazon.com/images/I/61HC._AC_UY218_.jpg">
    <h2 aria-label="PSU"><span>PSU</span></h2><span class="a-price"><span class="a-offscreen">£1.00</span></span></div>`, 'https://www.amazon.co.uk/b?node=1', 'psu')),
  'https://m.media-amazon.com/images/I/61HC._AC_UY218_.jpg')

  assert.equal(image(aquatuning.parse(`<div class="product--box box--basic" data-ordernumber="1000001">
    <img class="im-lazy" src="https://aquatuning.shop-cdn.com/media/image/92/1_400x400..png" srcset="data:image/gif;base64,R0lGOD">
    <a href="https://www.aquatuning.com/x/thing-1" class="product--title">PSU</a><div class="delivery"><span class="stockg"></span></div>
    <span class="price--default">1,00&nbsp;&euro;</span></div>`, 'https://www.aquatuning.com/x/', 'psu')),
  'https://aquatuning.shop-cdn.com/media/image/92/1_400x400..png')

  assert.equal(image(awdIt.parse(`<li class="item product product-item"><img class="product-image-photo" src="https://www.awd-it.co.uk/media/catalog/product/g/m/x.jpg?optimize=high&amp;height=426">
    <a class="product-item-link" href="https://www.awd-it.co.uk/x.html">PSU</a><div class="price-box" data-product-id="51490">
    <span data-price-amount="1.00" data-price-type="finalPrice"></span></div><div class="stock-status available"></div></li>`, 'https://www.awd-it.co.uk/x.html', 'psu')),
  'https://www.awd-it.co.uk/media/catalog/product/g/m/x.jpg?optimize=high&height=426')

  assert.equal(image(laptopsDirect.parse(`<div class="OfferBox" data-cnstrc-item-id="1820095"><img id="productImage_1820095" class="offerImage" src="/Images/90YE00S1_1_Classic.png?v=5">
    <img src="/Images/ASUS.jpg?v=0" alt="ASUS logo"><div class="OfferBoxTitle"><a class="offerboxtitle" href="/x/version.asp">PSU</a></div>
    <span class="offerprice"><span id="offerprice-1820095">€1.00</span></span></div>`, 'https://www.laptopsdirect.ie/ct/x', 'psu')),
  'https://www.laptopsdirect.ie/Images/90YE00S1_1_Classic.png?v=5')

  assert.equal(image(overclockers.parse(`<div class="product" data-pid="A-1"><img src="https://www.overclockers.co.uk/dw/image/v2/X/images/data/product/14/1.jpg?sw=200" title="PSU">
    <img src="/on/demandware.static/-/x/images/thumbnail/80plus/80Gold.svg" alt="efficiency label">
    <div class="product-tile-product-name"><a href="/x/A-1.html">PSU</a></div><span class="js-sales"><span class="value" content="1"></span></span>
    <div class="product-availability" data-available="in-stock"></div></div>`, 'https://www.overclockers.co.uk/x', 'psu')),
  'https://www.overclockers.co.uk/dw/image/v2/X/images/data/product/14/1.jpg?sw=200')

  assert.equal(image(paradigit.parse(`<div class="product-container"><img class="lazy img-responsive" data-original="/picture/21822949/380/300" src="/img/product-image-placeholder.png">
    <h3><a href="/x/80000001/product">PSU</a></h3><div class="productlist-huidigeprijs">1.00</div></div>`, 'https://www.paradigit.ie/x/', 'psu')),
  'https://www.paradigit.ie/picture/21822949/380/300')
})

test('a picture from another site, not https, or a placeholder is left out', () => {
  const shop = { id: 's', host: 'www.s.test', currency: 'GBP' as const, imageHosts: ['cdn.s.test'] }
  const card = (img: string) => ({ sku: '1', title: 'PSU', href: '/x', price: '1.00', inStock: true, image: img })
  const at = (img: string) => toPage(shop, 'psu', 'https://www.s.test/list', [card(img)], { next: null }).listings[0]?.image
  assert.equal(at('/a.jpg'), 'https://www.s.test/a.jpg')
  assert.equal(at('https://cdn.s.test/a.jpg'), 'https://cdn.s.test/a.jpg')
  assert.equal(at('https://evil.test/a.jpg'), undefined)
  assert.equal(at('http://www.s.test/a.jpg'), undefined)
  assert.equal(at('data:image/gif;base64,R0lGOD'), undefined)
  assert.equal(at(''), undefined)
})
