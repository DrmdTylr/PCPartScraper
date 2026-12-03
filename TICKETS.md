# Tickets

Read at the start of every prompt and checked again before the reply ends.

**How it works:**
- Start of a prompt: pick the ticket the prompt is about, or the top open one if the prompt says "next". Move it to **In progress**.
- End of a prompt: tick finished tickets and move them to **Done** with the date. Add a ticket for anything new that needs doing, such as follow-ups, bugs found or questions for the user.
- One line per ticket: `T-NNN`, then what "done" means. Tickets marked **(ask)** need the user's OK first.

## In progress


## Open

- [ ] T-017 Two scheduled runs on 03 Dec "finished with problems": timeouts and failed fetches across five shops within two minutes (12:08–12:09), which looks like the home connection. The 06:07 run was missed and ran at 11:02 (PC asleep?). Watch the next runs; if it repeats, retry failed categories or wake the PC for the task.
- [ ] T-018 Scan's product-page backfill: about 1,000 unmatched Scan listings still to read at 25 per run (about 10 days). Check match rates around 13 Dec. Do not speed it up with an all-shop `npm run lookup`: a 100-page trial on 03 Dec got HTTP 429 from Alternate.
- [ ] T-013 Listings from shops whose runs are never complete (Amazon) are never marked gone, so anything that drops out of the first 8 pages stays on the site forever. Retire them after a set time unseen (for example 3 days).
- [ ] T-006 Confirm the first Discord alert arrives and looks right (alerts start about 00:00 on 04 Dec).
- [ ] T-012 Browser extension for the shops that refuse the scraper (after the nine shops work).

## Done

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
