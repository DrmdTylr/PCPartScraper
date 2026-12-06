# Retailer terms review (2026-12-01)

Automated keyword search of published terms for scraping clauses. Not legal advice and not a full reading.

| Shop | Result |
|---|---|
| Overclockers UK, Scan, Alternate | No scraping clause found in the page searched |
| LDLC | Inconclusive: the page yielded too little text |
| MemoryC | Not reviewed. MemoryC's robots.txt blocks AI crawlers, so a person should read its terms |
| Caseking, Box, Coolblue, Proshop | **Excluded.** Refused the project's honestly named user agent (HTTP 403, 2026-12-01), though they answered an earlier differently named one |
| Megekko | **Excluded.** `/info/scrapers` permits at most one automated request per hour |

Paradigit (2026-12-01): keyword search only. Terms allow copying content for personal use; publishing is not allowed. No scraping clause found.

## AWD-IT, Laptops Direct, Aquatuning (2026-12-02)

The same keyword search (scrap, crawl, robot, spider, automat, data mining, harvest), with the same limits.

| Shop | Page searched | Result |
|---|---|---|
| AWD-IT | `/terms-and-conditions` | No scraping clause found. robots.txt blocks every query except `?p=` page numbers, so the adapter uses only those |
| Laptops Direct (.ie) | `/content/terms-and-conditions`, which redirects to `/help-and-advice/terms/commercial` | No scraping clause found. Only these commercial terms were searched |
| Aquatuning | `/agb` (aquatuning.de now redirects to aquatuning.com) | No scraping clause found. robots.txt asks AI crawlers to stay out and signals `ai-train=no`; this tracker trains nothing and uses its own user agent, which robots.txt allows |

All three robots.txt files allow the category pages the adapters read.

CUSTOMPCPARTS: custompcparts.ie is a buying-guide site that sells nothing, so it was not added. Waiting for the owner to confirm which shop was meant.

## Amazon.co.uk and Amazon.de (2026-12-02)

Amazon's Conditions of Use exclude data mining, robots and similar data-gathering tools from the licence to use the site. The owner read this and **accepted the risk** for home use, on these limits:

- **Category pages, and a few product pages.** The scraper reads the browse pages for each category (`/b?node=…`). Since 2026-12-03 the owner also allows product pages (`/dp/<ASIN>`), on these limits: only for listings the catalogue does not match, each page read once (a failed read is retried after 7 days), at most 25 pages per Amazon store per run (`lookupsPerShop` in `src/cycle.ts`; the other shops get 50 since 2026-12-05, T-105), and only the barcode (Global Trade Identification Number), maker's part number and the specification rows (product overview and technical details) are kept. The barcode and part number put the same part from several shops on one listing; since 2026-12-04 (T-099, at the owner's request) the specification rows fill specs the catalogue lacks on the part's page. Customer reviews and sales rank are not used. Until 2026-12-03 the limit was category pages only.
- **One search page, for Amazon.co.uk's CPU coolers** (since 2026-12-05, T-163, the owner's choice). Amazon.co.uk has no CPU cooler node: coolers sit straight in Fans & Cooling (430499031), whose browse page leads with room fans. The scraper reads `/s?k=cpu+cooler&rh=n%3A430499031`, a search held to that node, on the same limits as a category page. robots.txt allows `/s?`.
- **At most 8 pages per category** on each run (`maxPages: 8` in `src/adapters/amazon.ts`), about 180 listings per category. The first run, before the limit, read every page of CPUs and motherboards; those 4,010 extra listings were deleted on 2026-12-02 (T-005).
- **Runs every 6 hours**, with the same polite fetcher, user agent and robots.txt check as the other shops.
- **Amazon.de sends the cookie `i18n-prefs=EUR`**, so prices come in euros and are not converted into the visitor's currency.
- Adverts are skipped, and stored links are the plain `/dp/<ASIN>` address with no tracking.
- Amazon search results are capped and reordered, so a missing listing is never taken to mean the product was removed (`partial: true`).

## Product pictures, all shops (2026-12-03)

The owner chose to show each shop's own picture on the part cards (T-047). Pictures are **linked, not copied**: the site stores only the picture's address, read from the same category pages it already reads, and the visitor's browser loads it from the shop (or its image server: `m.media-amazon.com`, `aquatuning.shop-cdn.com`). The page sends no referrer, so shops do not learn the site's address, and its content security policy allows pictures only from the shops' own hosts. The site stays private and non-commercial. If a shop objects to its pictures being shown this way, drop its hosts from `img-src` in `src/web/index.html` and its picture selector from its adapter.

## Shops read through the browser extension (2026-12-03, T-012)

Caseking, Currys.ie and Currys UK refuse the scraper, or were left for the extension, so the scraper does not read them. The owner chose to read them in their own Chrome or Edge with the extension in `extension/`, on these limits:

- **Pages the owner opens.** With "Send shop pages I open" switched on, a category or product page the owner opens is sent to the tracker on this PC (`npm run ingest`, listening on 127.0.0.1 only). Nothing is sent from incognito windows.
- **"Visit my list", only on a click and while the owner is at the PC.** It opens the shop's category pages one at a time in one tab, 10 to 20 seconds apart, up to the adapter's page limit, and stops when the owner presses Stop or closes the tab or window.
- **No getting around a refusal.** The extension never clicks, fills in or solves anything on a page. A bot check, a block page or an HTTP error stops that shop for the rest of the visit.
- **The same data as the other shops.** The same adapters read the same fields (title, price, stock, link, picture address, and the barcode, part number and specification table from product pages). Pictures are linked, not copied, and the site stays private.
- **Before any of these shops' prices are first published,** the owner is asked again (T-074 to T-078).

No terms review has been done for these shops yet. Each shop's ticket should search its terms as for the shops above.

## PassMark benchmark tables (2026-12-06, T-207)

Pages: cpubenchmark.net (`/multithread/`, `/cpu_value_alltime.html`) and videocardbenchmark.net (`/high_end_gpus.html`, `/mid_range_gpus.html`, `/gpu_value.html`). Terms read in full: passmark.com/legal/disclaimer.php ("Terms of use for this website").

- **Terms forbid publishing the scores without permission.** "Information on the Site may not be reproduced in whole or in part for general publication or commercial purposes without the permission of the Host." Copying is allowed only "for your personal, non-commercial use or use within your organisation". This tracker's site is public on GitHub Pages, which is general publication.
- The chart pages carry the comment "CPU Benchmark data. Copyrighted by Passmark Software. Do not copy these charts or the information they contain."
- robots.txt allows the pages (cpubenchmark.net: `Allow: /`, `Content-Signal: search=yes,ai-train=no,use=reference`; videocardbenchmark.net blocks only private folders), but that does not lift the copyright terms.
- Written permission from PassMark (passmark.com, Contact Us) is the route if the owner wants these scores on the site.

**Permission (2026-12-06, T-213):** the owner asked PassMark, and PassMark said yes: the scores may be shown, credited and linked, since this is a private, non-commercial hobby site with a small audience. Scores only; PassMark's prices are not used.
