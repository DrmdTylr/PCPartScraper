# Tickets

Read at the start of every prompt and checked again before the reply ends.

**How it works:**
- Start of a prompt: pick the ticket the prompt is about, or the top open one if the prompt says "next". Move it to **In progress**.
- End of a prompt: tick finished tickets and move them to **Done** with the date. Add a ticket for anything new that needs doing, such as follow-ups, bugs found or questions for the user.
- One line per ticket: `T-NNN`, then what "done" means. Tickets marked **(ask)** need the user's OK first.

## In progress

## Open

- [ ] T-060 Check that the 06:07 run on 04 Dec ran on time with the PC asleep (task.log, and Kernel-Power wake events). If the PC does not wake, check BIOS wake settings or turn off Fast Startup and hibernate. A full shutdown never wakes.

- [ ] T-058 Corsair "Elite Premium Universal PCIe Cable" listings (Scan) are on the site as 600W supplies; T-020's cable filter misses them. Leave them out.
- [ ] T-059 Check the PSU families by hand after publishing (142 families, 404 versions): wrong versions grouped, or the same supply split under two labels. The catalogue calls both RM750x SHIFT supplies non-modular, which shows in their labels. Switch on other categories once PSUs look right (`GROUPED` in `src/derive/families.ts`).

- [ ] T-053 Around 06 Dec, check the Amazon product-page lookups: how many Amazon.de pages gave a barcode, how many listings then joined another shop's or matched the catalogue, and whether Amazon refused any (the lookup stops a shop on a refusal). Amazon.co.uk pages show no barcode, only the maker's part number; if that rarely matches, stop reading UK pages.
- [ ] T-054 One catalogue board name drops its model prefix ("Gigabyte A520 DDR4 M K V2" for the A520M K V2), as the catalogue writes it oddly. Fix if more turn up.

- [ ] T-051 **(ask)** After merging by model code, 401 of 1,363 PSUs still have no efficiency in the name and 972 no modularity (was 442 / 1,048 of 1,448). Nearly all are shop listings the catalogue does not match whose titles do not say it (Alternate: 359 / 439 of 439; AWD-IT and Overclockers write the grade but almost never modularity; Paradigit and Aquatuning neither). Only 4 catalogue supplies lack efficiency (Xilence XP500R6, XP600R6, Tecnoware Free Silent, Corsair RM650e: the catalogue leaves it blank). Owner picks a fix: read it from the shop's product page, take it from a catalogue supply of the same maker, series and wattage, or leave it.

- [ ] T-047 Part cards on category pages get a picture at the top, as in the owner's screenshot (an empty space is not kept for it yet). Needs a source for images (shop listing images or the catalogue) and a decision on storing or linking them.
- [ ] T-048 Search on a category page now looks only at the new short names, so words dropped from them (form factor, socket, "Graphics Card", words after the fifth model word) no longer match. Check after publishing whether that is missed; if so, publish the original name for search too.

- [ ] T-040 **(ask)** Nothing flags new misc parts as they appear. Owner picks how: a misc list (part, shop, which filter put it there) in each run's log and `npm run report`, and/or a Discord message when the count rises.

- [ ] T-036 Tiers come from SPL's PSU Tier List (psutierlist.org sheet, version 3.0 of 01 Dec 2026). Check now and then for a new version and rerun `node scripts/spl-tiers.mjs` (and update SPL_REVISION in About.tsx; a test checks they agree).
- [ ] T-061 **(ask)** The new tier sheet states no licence, unlike the old CC BY-NC-SA list. Fine for the private home site? Ask the authors (discord.gg/psutierlist) before sharing the site more widely.
- [ ] T-062 Publish the new tiers (data rebuild and site publish), then compare how many PSUs carry a tier before and after.
- [ ] T-022 **(ask)** Owner reviews the chosen filter options in `src/shared/filters.ts` (brands, chipsets, size and speed groups) once they are live, and says what to add, drop or regroup.
- [ ] T-018 Scan's product-page backfill: about 1,000 unmatched Scan listings still to read at 25 per run (about 10 days). Check match rates around 13 Dec. Do not speed it up with an all-shop `npm run lookup`: a 100-page trial on 03 Dec got HTTP 429 from Alternate.
- [ ] T-013 Listings from shops whose runs are never complete (Amazon) are never marked gone, so anything that drops out of the first 8 pages stays on the site forever. Retire them after a set time unseen (for example 3 days).
- [ ] T-006 Confirm the first Discord alert arrives and looks right (alerts start about 00:00 on 04 Dec).
- [ ] T-012 Browser extension for the shops that refuse the scraper (after the nine shops work).

## Done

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
