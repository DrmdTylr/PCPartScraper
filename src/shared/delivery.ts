import type { Delivery } from './landed.ts'

/** Checked by reading each shop's own page. Anything unconfirmed stays unknown. */
export const delivery: Record<string, Delivery> = {
  overclockers: {
    shopVat: 0.2, shipping: 1999, adjustVat: true, shippingHasVat: false,
    note: 'The shop says: "We ship to Ireland with VAT included, so once you make your purchase there\'s no additional charges or customs fees." One parcel. Assumes it charges Irish VAT.',
    source: 'https://www.overclockers.co.uk/delivery', checked: '2026-12-01',
  },
  paradigit: {
    shopVat: 0.23, shipping: 995, adjustVat: false, shippingHasVat: true,
    note: 'Flat delivery fee on all orders. Listed prices already include 23% VAT.',
    source: 'https://www.paradigit.ie/customer-service/shopping-at-paradigit/how-can-i-have-my-order-delivered-or-collected/', checked: '2026-12-01',
  },
  'amazon-uk': {
    shopVat: 0.2, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Delivery to Ireland depends on the seller and is not checked.', source: 'https://www.amazon.co.uk/', checked: '2026-12-02',
  },
  'amazon-de': {
    shopVat: 0.19, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Delivery to Ireland depends on the seller and is not checked.', source: 'https://www.amazon.de/', checked: '2026-12-02',
  },
  alternate: {
    shopVat: 0.19, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Its delivery page does not say whether it delivers to Ireland.',
    source: 'https://www.alternate.de/HILFE/Versand-Lieferung', checked: '2026-12-01',
  },
}
