# Foundation results (2026-12-01)

| Check | Result |
|---|---|
| Full crawl of 3 shops | 5,472 listings, 0 invalid rows, under 6 minutes |
| Second run | 2 new price rows, 1 of them a new product |
| Prices against product pages | 20 of 20 correct |
| Matched to a catalogue part | 2,202 listings (40%) covering 1,753 parts |
| Parts with 2 or more shops | 399 |
| Held as conflicts | 429 |
| Run after the review fixes | 1 new price row; 59 refurbished or modified items now excluded |
| Database size | 2.3 MB |

Matches were hand-checked by name in samples. Errors found on the way (B-grade stock, white and PLUS
variants, RGB and plain RAM, a delidded CPU) became tests and rules. In the last sample of 48, one was
wrong (the delidded CPU, since fixed) and none of the rest was visibly wrong. A name check cannot
prove every variant is right.

## Limits

- **Paradigit:** first page only, about 20 parts per category. Later pages need a script call behind
  reCAPTCHA. Its listings are never marked as removed. Its terms allow copying for personal use, not publishing.
- **60% unmatched or conflicting.** OpenDB lacks many current parts. Power supplies are worst, at about 14% at Alternate and Overclockers.
- **OpenDB identifiers contain errors,** so each match must also agree with the product title.
- Alternate product pages carry part numbers and barcodes, and Overclockers pages carry barcodes
  (its "mpn" field is its own SKU). One cached lookup per unmatched product would raise the match rate.
- A genuine sale moving over 25% of a category is rejected until `npm run scrape -- --shop <id> --category <c> --accept`.

## For the site plan

1. Unmatched listings should still appear as products of their own, with specs read from the title.
2. Fetch part numbers and barcodes once per unmatched product (about 70 minutes, one time).

3. Use `lastSeen` to mark prices as stale, especially at Paradigit.
