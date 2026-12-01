# Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** `npm run scrape` collects prices from Overclockers UK, Alternate and Paradigit, stores changes safely and matches them to parts.

**Architecture:** Pure adapters turn HTML into listings; a polite fetcher supplies pages; guards decide what is trustworthy; SQLite keeps changes; a matcher links listings to a trimmed OpenDB catalogue.

**Tech Stack:** Node 24 (native TypeScript, `node:sqlite`, `node:test`), `cheerio`, `robots-parser`, `typescript` for checking only.

**Spec:** docs/superpowers/specs/2026-12-01-price-tracker-design-v2.md (and v1 where it still applies)

## Global Constraints

- User agent exactly `PCPartPriceTracker/0.1 (+https://github.com/DrmdTylr/PCPartScraper)`.
- robots.txt: 404 allows; any other non-200, or a disallow, blocks. Redirects re-check robots.
- 2s minimum between requests to a host; Crawl-delay and Retry-After win if longer. 401/403/429 or a challenge stops the shop.
- Prices are integer minor units in native currency (GBP or EUR). Stored timestamps are UTC ISO.
- Response limit 20 MB, 25s timeout, 4 redirects, https only.
- Tests never use the network. Fixtures are trimmed to the fewest product cards needed.
- No non-null price is stored as 0. New desktop retail parts only.
- `data/`, `.env` and `.vscode/` are never committed.

## Review Focus

- German `1.299,00` and English `1,299.00`: both are 129900.
- A struck-through old price beside the current price: current one is stored.
- `?page=N` ignored by the shop, repeating page 1: stops and marks the crawl incomplete.
- PC sleeps or dies mid-run: no half-written run, no false removals.
- A bundle or laptop part whose title contains a real CPU model: not matched to that CPU.

## Tasks

### Task 1: Types, money and generations
Files: `tsconfig.json`, `package.json`, `src/shared/types.ts`, `src/shared/money.ts`, `src/shared/money.test.ts`
Produces:
- `type Category = 'cpu'|'motherboard'|'ram'|'storage'|'gpu'|'psu'`
- `type Listing = { shop: string; sku: string; category: Category; title: string; url: string; price: number|null; currency: 'GBP'|'EUR'; inStock: boolean|null; mpn?: string; ean?: string }`
- `type Shop = { id: string; name: string; country: 'GB'|'IE'|'DE'; host: string; currency: 'GBP'|'EUR'; vat: number; start: Partial<Record<Category, string[]>>; parse(html: string, url: string, category: Category): { listings: Listing[]; next: string|null } }`
- `parsePrice(text: string): number|null`
- `isExcluded(title: string): boolean`

- [ ] Tests: `parsePrice('1.299,00 €') === 129900`; `('£1,299.00') === 129900`; `('€149') === 14900`; `('249.95') === 24995`; `('ab 99,-') === 9900`; `('') === null`; `('£0.00') === null`. `isExcluded` true for `CPU + Mainboard Bundle`, `B-Ware RTX 4070`, `Refurbished`, `DDR5 SODIMM`; false for `32GB Kit DDR5`
- [ ] See fail, implement, `npm test` and `npx tsc --noEmit` pass, commit

### Task 2: Polite fetcher
Files: `src/pipeline/fetcher.ts`, `src/pipeline/fetcher.test.ts`; reuse the robots and redirect logic from `scripts/probe.mjs`, then delete `scripts/probe*` and `probe.yml`
Produces: `class Refused extends Error`; `createFetcher(opts?: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number }): (url: string, allowedHost: string) => Promise<string>`
- [ ] Port probe tests; add: second same-host request sleeps at least 2000; Crawl-delay 6 sleeps at least 6000; 429 throws `Refused`; title `Just a moment...` throws `Refused`; redirect to another host rejected; body over 20 MB rejected; `http:` rejected
- [ ] See fail, implement, pass, commit

### Task 3: Store
Files: `src/pipeline/store.ts`, `src/pipeline/store.test.ts`
Tables: `listing(shop, sku, category, title, url, currency, mpn, ean, first_seen, misses, gone)`; `price(shop, sku, at, price, in_stock)`; `pending(shop, sku, at, price)`; `run(id, shop, category, at, complete, count, status)`
Produces: `openStore(path): Store` with `commitRun(run: { shop; category; at: string; complete: boolean; listings: Listing[] }): void`, `current(shop, category): Listing[]`, `history(shop, sku): { at: string; price: number|null; inStock: boolean|null }[]`, `recentCounts(shop, category, n: number): number[]`
- [ ] Tests: same run twice adds one price row; out of stock keeps the price; missing in 3 complete runs sets gone, in 3 incomplete runs does not; an error thrown mid-commit leaves the database unchanged; a returning listing clears gone and misses
- [ ] See fail, implement in one transaction, pass, commit

### Task 4: Guards
Files: `src/pipeline/guards.ts`, `src/pipeline/guards.test.ts`
Produces: `checkRun(input: { previous: Listing[]; listings: Listing[]; counts: number[]; complete: boolean; invalid: number }): { accept: Listing[]; hold: Listing[]; complete: boolean; reject: string|null }`
- [ ] Tests: count under 70% of median sets complete false; over 5% invalid rejects; 26% of 20+ listings moving over 10% rejects; median ratio within 0.005 of 1.19, 1.20, 1.21 or 1.23 (or inverse) with 5+ listings rejects; one price at 0.59x or 1.81x is held, 0.6x and 1.8x accepted; a held price repeated within 2% next run is accepted; first run accepts all
- [ ] See fail, implement, pass, commit

### Task 5: Catalogue
Files: `src/catalog/sync.ts`, `src/catalog/sync.test.ts`, generated `catalog/*.json`, `catalog/LICENCE.md`, `catalog/lock.json`
Produces: `type Part = { id: string; category: Category; name: string; brand: string; mpns: string[]; eans: string[]; shopIds: Record<string, string[]>; specs: Record<string, unknown> }`; `isRecent(category: Category, raw: unknown): boolean`; `toPart(category, raw): Part`
Shop IDs kept: `overclockers/uk`, `alternate/de`, `paradigit/ie`, `scan-computer/uk`, `amazon/uk`, `amazon/de`.
Recent: CPU and motherboard sockets AM4, AM5, LGA 1700, LGA 1851; desktop DDR4/DDR5 RAM; GPU chipsets RTX 30/40/50, RX 6000/7000/9000, Arc; all storage and PSUs (no reliable generation field; only parts with a current listing are shown)
- [ ] Tests: RTX 3060, RX 9070 XT, Arc B580 recent; GTX 1080, RX 580, Radeon VII not; LGA 1155 not; SO-DIMM not; EAN with bad check digit dropped, UPC padded to GTIN-14
- [ ] See fail, implement pinned-commit download, run, commit with a field-completeness table in `catalog/COVERAGE.md`

### Task 6: Adapters (one commit each)
Files: `src/adapters/{overclockers,alternate,paradigit}.ts`, tests and `fixtures/<shop>/*.html` for each; `src/adapters/index.ts` exports `shops: Shop[]`
- [ ] For each: read shop terms and record in `docs/terms-review.md`; find listing URLs for all six categories; save trimmed fixtures (normal, out of stock, discounted, last page)
- [ ] Contract test: sku, https URL on the shop's host, integer price, currency, next page, exact values for two known cards, old price ignored
- [ ] See fail, implement, pass, commit

### Task 7: Matcher
Files: `src/match/matcher.ts`, `src/match/matcher.test.ts`, `src/match/overrides.json`
Produces: `match(listing: Listing, catalog: Part[]): { partId: string|null; how: 'override'|'shopId'|'ean'|'mpn'|'model'|'none'|'conflict' }`
Order as listed; `shopId` must agree with the title on category model tokens, otherwise conflict. `model` is CPU only, exact model plus packaging.
- [ ] Tests: each route; `7600` never matches `7600X`; KF never K; tray never boxed; `RTX 4070` never `4070 Ti`; bundle never matches; two signals disagreeing gives conflict
- [ ] See fail, implement, pass, commit

### Task 8: Run it
Files: `src/cli.ts` (`npm run scrape [-- --shop id --category c]`)
- [ ] Test with a fake fetcher: one shop refusing leaves the others stored and exits 1; a second run during an active run exits without writing (lock file with stale-process check)
- [ ] Live: run all three shops twice. Second run adds no price rows for unchanged prices. Compare 20 random prices with their pages
- [ ] Write `docs/foundation-results.md`: listings and match rate per shop and category; hand-check 30 matches, zero wrong allowed

Plan 2 (site, encryption, publishing) is written from these results.
