# Tickets

Read at the start of every prompt and checked again before the reply ends.

**How it works:**
- Start of a prompt: pick the ticket the prompt is about, or the top open one if the prompt says "next". Move it to **In progress**.
- End of a prompt: tick finished tickets and move them to **Done** with the date. Add a ticket for anything new that needs doing, such as follow-ups, bugs found or questions for the user.
- A ticket that cannot be done before a given day goes under **Waiting on a date**, below a heading for that day.
- One line per ticket: `T-NNN`, then what "done" means. Tickets marked **(ask)** need the user's OK first.

## In progress

- [ ] T-012 Browser extension for the shops that refuse the scraper. Plan agreed 03 Dec: pages the owner opens plus a "Visit my list" button, Chrome/Edge MV3, a local ingest server that runs the adapters; first shops Caseking, Mindfactory, Currys.ie, Currys UK, Box, Newegg UK. Done when T-073 to T-078 are done.

## Open

- [ ] T-089 Two Prime cards sit inside TUF products, put there by the catalogue match before T-087/T-088: Amazon.co.uk's "ASUS Prime Radeon RX 9070 OC Edition … EVO" (B0FMS9XQF7) in the RX 9070 TUF Gaming OC, and Paradigit's "ASUS Prime Radeon RX 9060 XT O16G" in the RX 9060 XT TUF Gaming OC. Find why they match and keep a card's line (Prime, TUF, Dual) apart.
- [ ] T-090 **(ask)** 47 repeated version labels are left (24 memory, 20 card, 3 drive), all of two kinds the joins keep apart on purpose: one shop lists the version twice under two of its own numbers (Scan's two "Swift Triple Fan Gaming" listings), or two catalogue parts with different part numbers read alike (Corsair Vengeance RGB 2x16GB 6000 CL36 has three, revisions of one kit). Show the part number in the label when two versions read alike, or leave them?
- [ ] T-074 Caseking through the extension: samples, adapter, tests, one visit pass; owner's OK before its first publish.
- [ ] T-075 Mindfactory through the extension (as T-074).
- [ ] T-076 Currys.ie and Currys UK through the extension (as T-074).
- [ ] T-077 Box through the extension (as T-074).
- [ ] T-078 Newegg UK through the extension (as T-074).
- [ ] T-079 CompuMail and ComputerUniverse through the extension (after T-074 to T-078).
- [ ] T-080 Landed prices to Ireland for the extension shops (as T-015).
- [ ] T-081 **(ask)** Extension shops are read only when the owner browses or clicks "Visit my list", so their prices age. The site already greys prices not seen for 24 hours and leaves them out of drops. Is that enough, or should they be hidden after some days?
- [ ] T-082 **(ask)** Register the "PC part prices ingest" logon task (`scripts/schedule-ingest.ps1`), or keep starting the server by hand with `npm run ingest`. Then load `extension/` unpacked and paste the token (`extension/README.md`).


## Waiting on a date

### 04 Dec

- [ ] T-064 Check that the 06:07 run on 04 Dec ran on time with the PC asleep (task.log, and Kernel-Power wake events). If the PC does not wake, check BIOS wake settings or turn off Fast Startup and hibernate. A full shutdown never wakes.
- [ ] T-006 Confirm the first Discord alert arrives and looks right (alerts start about 00:00 on 04 Dec).
- [ ] T-048 Search on a category page now looks only at the new short names, so words dropped from them (form factor, socket, "Graphics Card", words after the fifth model word) no longer match. Check after the 04 Dec publish whether that is missed; if so, publish the original name for search too.
- [ ] T-069 After the 04 Dec 06:07 run, check that part cards show the shops' pictures (they come in as each shop is read again) and that none are blocked by the page's security policy (browser console). Check `misc parts:` in the run log and that a Discord misc summary arrives when one appears.

### 06 Dec

- [ ] T-053 Around 06 Dec, check the Amazon product-page lookups: how many Amazon.de pages gave a barcode, how many listings then joined another shop's or matched the catalogue, and whether Amazon refused any (the lookup stops a shop on a refusal). Amazon.co.uk pages show no barcode, only the maker's part number; if that rarely matches, stop reading UK pages.

### 13 Dec

- [ ] T-018 Scan's product-page backfill: about 1,000 unmatched Scan listings still to read at 25 per run (about 10 days). Check match rates around 13 Dec. Do not speed it up with an all-shop `npm run lookup`: a 100-page trial on 03 Dec got HTTP 429 from Alternate.

## Done

- [x] T-091 Category cards reworked. Five cards a row from 1280 px. The search is a small rounded box right of Sort by. The picture is the top half of each card, with a grey picture icon when there is none or it fails to load. Names keep two lines and end in an ellipsis, so prices line up. Card specs per category: CPU adds integrated graphics, motherboard adds memory type, GPU shows manufacturer and memory, storage shows capacity, type and per TB, PSU shows wattage and efficiency; more than two specs sit in two columns. A small chart shows every shop's recent prices on one scale, in the part page's shop colours, and the foot shows only the number of shops. Checked with screenshots, the type check, 538 tests and 42 browser tests. (04 Dec)
- [x] T-087 Drives with a heatsink are kept apart from the same drive without one. The code join put them together on a shared model code (Crucial P310, Lexar NM790, SanDisk 850P, Klevv C925G): a heatsink now counts as a version marker there. Alternate's "Graphen-Kühlkörper" on TEAMGROUP G50, G70 PRO and NV5000 is the graphene label every one of those drives has, not a heatsink, so those listings stay together. Laptops Direct's "990 PRO 4TB" is rightly inside the 990 PRO with Heatsink: its barcode is that drive's. (04 Dec)
- [x] T-088 Repeated version labels outside PSUs 69 → 47 (on today's data 62 → 47; cards 36 → 20, memory 24 → 24, drives 2 → 3). Fixed: a TDP guessed from the chip disagreed with the catalogue's real figure and kept a card from joining its other listings (now filled after the joins); a white card whose title alone says White is labelled White (not an ICE card, already white); RGB lighting no longer counts as a colour that disagrees, within one family only (the code join stays strict: a G.Skill CL26 and CL30 kit share the code TZ5NRW); "SATA III" in Scan's drive titles read as a version marker III and kept 38 drives from joining their other shops; a drive made in two sizes says which (Crucial P310 M.2-2230 and M.2-2280). Products: cards 910 → 890, drives 1,074 → 1,036; supplies, memory and boards unchanged. The 47 left are T-090. T-087 and T-088 committed as `17b6ad7`. (04 Dec)
- [x] T-084 to T-086 Families for graphics cards, memory and drives, checked by hand on today's data. Cards: maker, chip, memory and line; versions by OC, colour, V2/Rev, RGB and fan count; title filler (Ray-Tracing, Graphics, SFF, the chip's name) ignored. Memory: maker, kit size, sticks, speed, latency and line; versions by colour and RGB, black said. Drives: maker, type, capacity and line; versions Heatsink (read from the whole title, as naming cuts "with Heatsink") and PS5. Label words in one order. Outside supplies a family needs two different labels (a drive listed twice is not two versions). Today: 139 card, 256 memory and 29 drive families; the same-label join made 1373 cards 910 products (one card from several shops), all checked. PSU families unchanged. (03 Dec)
- [x] T-072 Owner's answer: PSU repeated labels stay as they are; families are switched on for GPU, RAM and storage next, each with its own key (T-084 to T-086). (03 Dec)
- [x] T-083 Site restyle. Dark mode moved off navy to neutral graphite. Amber is now the one accent in both themes: dark text on amber buttons, a darker amber-brown for links, focus rings and selected outlines in light mode. Headings and big prices use Archivo's wide axis. A "Part prices" wordmark is in the header. Box headings are no longer in tracked capitals. Checked with screenshots (light and dark at 1440 px, light at 360 px), the type check, 528 tests and 42 browser tests. (03 Dec)
- [x] T-073 Extension groundwork. `extension/` (Chrome/Edge MV3, loaded unpacked) sends shop pages to a local server, `npm run ingest` (127.0.0.1:4182, token in `data/ingest-token`, log in `data/logs/ingest.log`). The server runs them through the same adapters, guards and store as the scraper. A page the owner opens is stored as one page that removes nothing and does not count towards the usual size; the Status page says "One page opened in the browser". "Visit my list" reads each category page by page, 10–20 s apart, in one tab, and is stored like a scraper run, so listings it stops showing go after three visits. A bot check or HTTP error stops that shop; Stop or closing the tab keeps what was read. Product pages add barcodes to stored listings. Shops without a reader yet save pages as samples (`data/samples/`). Shops marked `capture` are skipped by the cycle, `npm run scrape` and `npm run lookup`. Crawl paging moved into an accumulator that both use (existing tests unchanged). Checked: 528 tests, type check, the server's token and host checks by hand, and the extension loaded in Chromium (popup in light and dark, a page sent and kept as a sample). The full visit is covered by unit tests only, until a shop has a reader. Terms note added. Committed as `cffe915`. (03 Dec)

- [x] T-062 Published everything up to `2dc3cb6` from a clean copy of that commit (the other session's uncommitted extension work left out): 7,037 products, 105 data files; the live site serves the new build. The site check now allows PNG assets (the logos). Pushed to `gh-pages` only; `main` not pushed. Tier counts on the day's data: 284 of 1,095 PSUs had a tier with the old sheet, 412 of 1,085 with the new one before T-071's joins. (03 Dec)
- [x] T-071 PSU families tidied: an unmarked listing next to a white one from the same shop is the black one (Lian Li RS Hub, EDGE V2 USB Hub); a year is in a label only when the family has several (Focus GX-750 "2024 V4" and "V4" are one); joins refuse two series of one maker as the tier sheet names them (the CORE GX-850 White listing left Focus GX-850 for CORE GX); "12" in a tier row no longer matches the 12 of 1200W (Pure Power 13 M 1200W: A to B, and its shops now join); fanless only when a name or title says so (the catalogue marked Dark Power 14, Toughpower GT, SF600 and others, whose fans stop at low load); "WHITE" in labels reads White. Also: "80 Plus White" is plain 80+ (the "80+ White" option is gone; 4 supplies, none with a family to take a grade from), and a version that only says 80+ takes its family's grade. On today's data: supplies 1,047 → 1,019, families 136 → 132, repeated labels 45 → 33. Committed as `0ee4436`, `c328a8a`. (03 Dec)
- [x] T-065 to T-068 PSU families: one supply written several ways is one family (the wattage in a model, hyphens, repeated words and stray marks are ignored: Focus GX-750 V4 = Focus GX V4, CORE GX-850-V2 = CORE GX V2, TUF Gaming 1000G and "TUF Gaming Gaming" = TUF Gaming, NZXT C1200's ".1-" gone); labels name the colour when versions differ in it (RGB aside) and a wattage is never a year (X Mighty 2000); a version that disagrees with the rest no longer keeps the others of its group apart; the same Amazon code on both Amazon stores is one part; tier naming parts as short as "12" or "M" count only next to the series name (Alternate's Pure Power 13 M had tier A as a "12 M"; all six shops' 750W are now one part, tier B); the two SX 1000W White listings OpenDB gives to the SP1000P White are unmatched by an override of "none". On today's data: supplies 1,098 → 1,047, cards 832 → 766, repeated labels within a family 131 → 45. The rest is T-071. Committed as `6680f26`. (03 Dec)
- [x] T-070 Maker tiles show the owner's logos (AMD, Intel, NVIDIA, ASUS, Gigabyte, MSI, ASRock, Palit), with dark-mode copies whose black lettering is light; other makers show their name. Committed as `afd3e7a`. (03 Dec)
- [x] T-036 Dropped: checking for new tier sheet versions is not needed (owner, 03 Dec).
- [x] T-022 Owner's review of the filters: Shop, Shop country and Deals are now at the top of the panel; Memory slots always shows 16 bars (1 to 16); the SPL tiers sit side by side in one row and wrap only when the panel is too narrow for six. The logos are T-070. Committed as `3d13c7f`. (03 Dec)
- [x] T-040 Each misc part now says why ("Manufacturer: not on the list or not recognised", "Chipset: \"B76\" is not one of the options"). The site lists every misc part across all categories at `#/misc` (footer link "Misc parts") with its shops and reasons. After each publish, the run logs the misc count and, when misc parts appear that the last run did not have, sends a Discord summary: count per category, the commonest reasons, and a link to the page. There are no misc parts on today's data, so nothing is sent yet. Committed as `7fcbefc`. (03 Dec)
- [x] T-047 Part cards show the shop's picture at the top, linked from the shop (owner's choice), with no referrer sent; cards without one show none. All nine shops' pictures are read from their category pages (checked against live pages on 03 Dec) and kept with each listing; the page's security policy allows only the shops' own picture hosts, and a test keeps it in step with the adapters. Terms note added. Pictures appear as each shop is read again. Also fixed the About page e2e check left stale by T-063. Committed as `65ab4a9`. (03 Dec)
- [x] T-051 Supplies take efficiency and modularity from catalogue supplies of the same maker, series (model words, colour aside) and wattage, when those all agree. On today's data: no efficiency 323 → 261 of about 1,100 supplies, no modularity 719 → 553. Committed as `959bb93`. (03 Dec)
- [x] T-061 The tier sheet's missing licence is fine for this site (owner, 03 Dec).

- [x] T-059 Checked the PSU families by hand (146 families, 420 versions on today's data). Fixed: a white supply was read as 80+ White ("A850GL WHITE - 850W 80 Plus Gold"); 13 supplies were affected, and the 4 left are really 80+ White. Other problems are T-065 to T-068. Committed as `6f38711`. (03 Dec)
- [x] T-054 78 catalogue boards are written "B450 M S2H" or "X570 I AORUS"; the model now keeps the chipset ("B450M S2H", "X570I AORUS"). No board model starts with a stray M or I. Committed as `be03847`. (03 Dec)
- [x] T-013 When a run does not get through a shop's whole list (Amazon), listings in that shop and category not seen for 3 days are marked gone; a gone listing comes back when it is seen again. Runs with fewer listings than usual still remove nothing. Nothing is old enough yet (tracking began 02 Dec), so the first ones go around 05 Dec. Committed as `9f74f70`. (03 Dec)
- [x] T-058 The "PSU Universal PCIe Cable" titles (3 Scan listings) are left out as cables. Committed as `9f74f70`. (03 Dec)

- [x] T-017 The task now wakes the PC from sleep (`-WakeToRun`) and runs through `scripts/run-cycle.ps1`, which keeps the PC awake until the run ends and waits for the network after a wake. A run started by hand finished cleanly (19:17–19:24). The 06:07 run on 03 Dec was missed because the PC was asleep 00:31–10:58. (03 Dec)
- [x] T-063 Switched the PSU tiers to the updated sheet: 1,106 rated units from the main list, maker names matched across spellings (1STPLAYER, FSP Group), plain "RM" no longer matches RM850x, "Gen N" optional. Tests updated to the new list's tiers. (03 Dec)
- [x] T-060 Committed T-057 as `465ae04` and published the site: 7,319 products, 105 data files. Saved links to PSU listings joined into another version now show "Part not found". Not pushed to `origin/main` (not asked). (03 Dec)

- [x] T-057 Versions of one supply are one card on the PSU page ("N versions", the first in the current order, so the cheapest when sorted by price) and the part page has a Versions list (label, shops, price; cheapest first). A family is the same maker, wattage and core model once version words (year, colour, SHIFT, V2, ATX 3.1…) are taken out; the label is those words plus a year in the name and any efficiency or modularity that differs within the family. Versions with the same label are joined as one part with several shops (same rules as the code merge): 1,363 → 1,095 supplies, 833 cards. Part numbers with a region code (CP-9020285-UK / -EU / -NA) now match the same catalogue part. PSUs only, as the owner chose. Not committed or published. (03 Dec)

- [x] T-056 Committed T-050, T-052 and T-055 as `540a14e` and published the site: 7,587 products, 105 data files. Saved links to CPUs and listings that were merged into another product now show "Part not found". Not pushed to `origin/main` (not asked). (03 Dec)

- [x] T-055 Part pages follow the owner's screenshot: on the left, folding "General specifications" (every spec in two columns, "Unknown" where not known) and "Product information" (maker, model, category, shops, tracked since); on the right, a category tag, the name, a box with the category's key facts, the best price in green with its shop and "Open at shop", the shops table (availability tag, last checked, estimate to Ireland, price, "Go to shop" per shop), then the price history. On a phone the left panels go below and each shop is a small block. Variants left out as asked; the picture waits on T-047. Not committed or published. (03 Dec)

- [x] T-052 The same part from several shops is one listing more often. (1) Listings with the same maker, key facts (PSU wattage; GPU chip and memory; board chipset and memory; RAM type, size and speed; drive capacity) and a model code (A750GL, GX-1000, UD1300GM) join when nothing they say disagrees: specs, filter options such as colour or modularity, version markers (V4, II, OC PLUS), no shop twice, at most one catalogue part. A code on more than four products is ignored. 7,974 → 7,606 products; PSUs with 2+ shops 68 → 122. Joined listings fill each other's gaps, so names gain efficiency and modularity. (2) Amazon product pages are now read for listings the catalogue does not match (25 per store per run, once each), for the barcode ("Global Trade Identification Number", Amazon.de only) and part number; the owner allowed this and the terms note says so. Not committed or published. (03 Dec)

- [x] T-050 Card names show the maker and facts in bold and the model words plain (`model` is published with each part). RAM that does not say how many sticks is named 1x<size>. CPU names are maker, series and model number only, and CPUs with the same name are one part with every shop (the catalogue part with most offers keeps its id; 171 CPUs, was about 320; links saved to the others break). "PC" and "PSU" are dropped from supply models. Not committed or published. (03 Dec)

- [x] T-049 Committed the cards and new names as `7dd97f1` and published the site: 8,125 products, 105 data files. Shop-title leftovers ("Dual-Channel", "C30", "EXPO/XMP", read speeds, "PCI-Express") are taken out of names first. Not pushed to `origin/main` (not asked). (03 Dec)

- [x] T-046 Category pages show parts as cards (name, price and shop, drop and lowest badges, two or three specs, shop count, trend) in place of the table; sorting is the "Sort by" menu at every width. Names follow the owner's scheme (`src/derive/naming.ts`, tested): CPU maker, series, name; board maker, chipset, memory type, WiFi, model; RAM maker, modules x size, type, speed, model; drive maker, capacity, form factor, type, model; GPU maker, chipset, memory, memory type, model; PSU maker, wattage, efficiency, modularity, model. Model is what is left of the name, at most five words. Shows on the site at the next publish. (03 Dec)

- [x] T-045 Committed the misc fixes (T-038 to T-044) as `1c9b619` and published the site: 8,125 products, 105 data files. Not pushed to `origin/main` (not asked). (03 Dec)

- [x] T-044 Misc drives 120 → 0 (1,489 → 1,363). Fixed: catalogue "SATA 3.0 Gb/s" reads as SATA III, "M.2 22330" as 2230, Seagate ranges (SkyHawk, IronWolf, BarraCuda, FireCuda, Exos) and Ultrastar (WD) without the maker. Out of scope: Phison Pascari, Ultrastar DC, Seagate Enterprise/Constellation, E3.S/EDSFF, adapters; the scope check now also covers catalogue drives (so SAS ones go). Drives from makers not on the list are left out, as for PSUs and RAM. Also removed: 9 WD Ultrastar DC SATA drives and a Constellation ES.3 that were not misc. Tests added. (03 Dec)

- [x] T-043 Misc RAM 54 → 0 (2,049 → 2,002 kits). "Viper" reads as Patriot (9 Amazon kits). "R-DIMM" counts as registered, so all four V-Color workstation kits (256GB–1TB) are out of scope. Memory from a maker not on the list is left out at publish time, as for PSUs (43 kits). Tests added. (03 Dec)

- [x] T-042 Misc PSUs 56 → 0 (1,495 → 1,448 supplies). "In-Win" and "FSP1200-…" read as In Win and FSP; Noctua and CWT added to the maker list. A supply from a maker not on the list is now left out at publish time (budget brands, UPS units, server and network supplies). Spares for office PCs ("Kompatibel mit Lenovo …", "for DELL Optiplex") are out of scope. Tests added. (03 Dec)

- [x] T-041 Misc GPUs 22 → 0. "DDR6/DDR7" on cards reads as GDDR6/GDDR7; a type that does not exist ("GDDR16") is unknown, not misc. MSI's naming (VENTUS, GAMING TRIO, SUPRIM, INSPIRE, SHADOW 2X/3X, "8G GAMING", "LP E 6G") is MSI; "DUAL OC/EVO" is ASUS; plain "Intel Arc …" is Intel. SOYO and Khadas cards are out of scope. Tests added. (03 Dec)

- [x] T-039 Misc motherboards 5 → 0. The ASUS PRIME B760M-K D4's catalogue chipset typo ("B76") now gives way to the name (B760). Amazon titles without a maker: "<chipset> GAMING PLUS" and "<chipset> GAMING WIFI" are MSI (owner confirmed), "Aura Sync" is ASUS. Tests added. (03 Dec)

- [x] T-038 Ryzen 1000 and 2000 chips are out of scope (owner's call: too old, not added to the filters). `inScope` in `src/derive/specs.ts` drops them for shop listings and catalogue parts, with tests. They leave the site at the next publish. Any other too-old parts seen later get removed the same way. (03 Dec)

- [x] T-037 Ticking Misc now shows only the misc parts (other makers and types); unticked, they stay hidden. Its count is how many misc parts match the other filters. Committed and published. (03 Dec)
- [x] T-023 Committed everything as `80beb15`, pushed to `origin/main`, and published the site: 8,358 products, 105 data files. (03 Dec)
- [x] T-026 Scope stays small and now also applies to parts matched to the catalogue: CPUs on AM4/AM5/LGA 1700/LGA 1851, motherboards on those sockets, DDR4/DDR5 RAM, and GPUs from RTX 30 to 50, RX 6000 to 9000 and Arc (the owner kept RTX 30 and RX 6000). Older cards such as the GTX 16 series and catalogue EPYC/A-series CPUs are out. (03 Dec)
- [x] T-027 Option counts are back: small grey numbers on checklists, the "Show all" list, tiles and swatches. (03 Dec)
- [x] T-034 SPL Tier List filter for PSUs (A–F tiles, coloured), from the Cultists Network sheet, revision 17.0g (March 2023), CC BY-NC-SA 4.0, credited with the changes noted on the About page. `node scripts/spl-tiers.mjs` refreshes `src/shared/spl-tiers.json`. A supply gets a tier only when maker, series and wattage fit and every matching row agrees; a different efficiency grade or a newer generation (II, III, V2) rules a row out. 379 of 1,495 supplies have a tier; the rest are newer than the sheet or not on it. The tier also shows on the PSU's page. (03 Dec)
- [x] T-035 Motherboard Chipset filter is back, after Socket: 31 chipsets for AM5, LGA 1851, LGA 1700 and AM4, newest first; any other chipset goes under Misc. 1,844 of 1,846 catalogue boards are placed (the other two are catalogue typos). (03 Dec)
- [x] T-025 Storage filters copy the owner's screenshots: Price, Manufacturer (owner's makers, busiest first, duplicate spellings such as WD / WD_BLACK / Western Digital merged), Type (SSD, HDD, SSHD tiles), Capacity (slider), Form factor, Interface (current connections only), NVMe. 120 of 1,489 drives are misc (makers not on the list, older connections). Also fixed: "SATA 6 Gb/s" read as a 6 GB capacity, French "2To" and Synology "-16T" sizes, and diskless NAS boxes and M.2 slot cards listed as drives. (03 Dec)
- [x] T-033 PSU filters copy the owner's screenshots: Manufacturer (owner's 107 makers, busiest first), Wattage (slider), Modularity (tiles), Efficiency, Form Factor, Length (slider), Fanless, Colors (swatches); the ATX 3 filter is gone. Supplies from other makers go under the shared Misc box. Filter rules done and tested (16 of 3,312 catalogue supplies are misc, mostly names without a maker, which shop titles usually fill). (03 Dec)
- [x] T-032 RAM filters copy the owner's screenshots: Manufacturer (owner's 49 makers, busiest 8 first), Type, Capacity and Modules (tiles), Speed (slider), Colors (swatches), RGB, CAS Latency (slider), Form Factor, Height (slider), ECC, Registered, Heat Spreader. Kits from other makers or with other values go under the shared Misc box. Filter rules done and tested (1 of 4,390 catalogue kits is misc). (03 Dec)
- [x] T-029 GPU filters copy the owner's screenshots: Chipset Manufacturer (logo tiles), Manufacturer (tiles, 4 then Show all), Colors (swatches), Chipset, Memory, TDP and Length (sliders; TDP filled from the chip's usual figure), Memory Type, Interface, Cooling. Cards with a maker or value outside the lists go under the shared Misc box (T-031). Filter rules done and tested. (03 Dec)
- [x] T-031 Motherboard filters are the owner's list (Price, Manufacturer tiles from the owner's maker list, Form factor tiles, Socket, Memory type, Memory slots and Max memory sliders, WiFi, Colour swatches, ECC, RAID, BIOS Flashback, Clear CMOS), current generations only; parts from other makers are hidden unless a "Misc" box at the bottom of the filters is ticked. (03 Dec)

- [x] T-024 CPU filters are the owner's list: In stock, Price, Manufacturer (logo tiles), Socket, Total cores and TDP (sliders, filled from titles where the catalogue is blank), Series (e.g. "Ryzen 7 9000", "Core i5 14th Gen"), Microarchitecture, Integrated graphics (one name per chip), Memory type (LGA 1700 counts as both), Includes cooler. The filter panel copies the screenshots in the site's light and dark colours: folding sections with help notes, Collapse all, two-handle sliders, "Show all" opening a searchable list. (03 Dec)

- [x] T-020 Power supplies are PSUs only: PSU cables, 12VHPWR adapters, mains extension leads, UPS units, chargers and DC/PoE adapters are left out (80 listings on 03 Dec; one real PSU, titled only "… 2000W 230V UK Cable", is lost). CPUs also leave out contact frames, coolers and CPU trays. (03 Dec)
- [x] T-021 Filters have fixed options chosen per category, and each part is put into one at publish time from the catalogue, its name and every shop's title. No more "Unknown", wattages as brands, or "RYZEN 5" next to "Ryzen 5". PSU modularity is now known for 404 parts (was 156). (03 Dec)

- [x] T-019 Pushed the new-shops and docs commits; `origin/main` is at `7aa7cdc`. A plain `git push` can hang on the sign-in prompt; push to `https://DrmdTylr@github.com/DrmdTylr/PCPartScraper.git` with `-c credential.interactive=false`. (03 Dec)

- [x] T-014 Product-page lookups for Scan (part number), Aquatuning (barcode and part number) and Laptops Direct (barcode). Trial: Scan motherboards 21→31%, CPUs 49→54%; Laptops Direct motherboards 10→52%, GPUs 5→27%, PSUs 44→67%; Aquatuning PSUs 0→11%. AWD-IT pages carry no extra ids. (03 Dec)
- [x] T-016 Committed the new shops, terms notes and ticket file. (03 Dec)

- [x] T-015 Delivery to Ireland: Scan £12.59 per parcel (landed prices on). AWD-IT, Laptops Direct and Aquatuning publish no charge to Ireland (shown only at checkout), so they stay without landed prices, with the reason noted. (03 Dec)

- [x] T-009 Dropped: the owner does not need CUSTOMPCPARTS. (03 Dec)

- [x] T-007 Scan adapter, crawled live from home: 2,315 listings, all six categories. (02 Dec)
- [x] T-008 AWD-IT adapter, crawled live: 1,815 listings. Its pager links one page past the end; a short page now counts as the last. (02 Dec)
- [x] T-010 Laptops Direct (.ie) adapter, crawled live: 204 listings. Stock is filled in by a script, so it shows as unknown. (02 Dec)
- [x] T-011 Aquatuning adapter (motherboards, graphics cards, power supplies only; it sells no CPUs, RAM or drives), crawled live: 64 listings. (02 Dec)

- [x] T-004 Checked 20 sampled Amazon matches and all 52 matched by part number or model: none wrong. Three OpenDB parts carry another product's part number; the matcher's title check still picks the right part. (02 Dec)

- [x] T-001 First scheduled run worked: log shows 7,161 products published at 12:13, live site Last-Modified 12:14. (02 Dec)
- [x] T-002 Pushed the 3 commits to `origin/main`. (02 Dec)
- [x] T-003 Amazon decisions added to `docs/terms-review.md`. (02 Dec)
- [x] T-005 Deleted 4,010 Amazon listings unseen since the first crawl, with their 4,012 prices; backup at `data/backup/prices-before-T005.db`. The site drops them at the next publish. (02 Dec)

- [x] Amazon.co.uk and Amazon.de adapters, live on the site. (02 Dec)
- [x] 6-hourly Windows task "PC part prices". (02 Dec)
- [x] Unattended publishing signs in as DrmdTylr. (02 Dec)
- [x] Discord drop alerts. (02 Dec)
- [x] This ticket file, with hooks that load it before each prompt and check it after. (02 Dec)
