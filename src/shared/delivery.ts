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
  scan: {
    shopVat: 0.2, shipping: 1259, adjustVat: true, shippingHasVat: true,
    note: 'The shop lists "Eire £12.59" for one parcel up to 30kg, 2-day DPD service; its charges include VAT. The page does not say how VAT is charged for Ireland: assumes Irish VAT, as for Overclockers.',
    source: 'https://www.scan.co.uk/delivery', checked: '2026-12-03',
  },
  'awd-it': {
    shopVat: 0.2, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Its delivery and terms pages do not say whether or at what cost it delivers to Ireland.',
    source: 'https://www.awd-it.co.uk/free-delivery.html', checked: '2026-12-03',
  },
  'laptops-direct': {
    shopVat: 0.23, shipping: null, adjustVat: false, shippingHasVat: true,
    note: 'Listed prices include 23% VAT. The shop says delivery cost depends on size and weight and is worked out at checkout.',
    source: 'https://www.laptopsdirect.ie/help-and-advice/delivery-and-services/delivery', checked: '2026-12-03',
  },
  aquatuning: {
    shopVat: 0.19, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Its terms say delivery within the EU costs extra, but no page found gives the charge to Ireland.',
    source: 'https://www.aquatuning.com/agb', checked: '2026-12-03',
  },
  alternate: {
    shopVat: 0.19, shipping: null, adjustVat: true, shippingHasVat: true,
    note: 'Its delivery page does not say whether it delivers to Ireland.',
    source: 'https://www.alternate.de/HILFE/Versand-Lieferung', checked: '2026-12-01',
  },
}
