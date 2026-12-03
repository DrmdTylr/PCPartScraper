# Price tracker design, v2 (home use)

Replaces the hosting, shops, storage and automation parts of
[v1](2026-12-01-price-tracker-design.md). v1's guards, matching, price meaning, landed estimate,
site pages and filters still apply.

## Owner's decisions

- Non-commercial, home use. Scrape each shop on the owner's list individually.
- React site on GitHub Pages that only the owner can read: data is encrypted before publishing.
- Browser extension for shops that refuse, after the first nine shops work. Built 03 Dec (T-012): `extension/` sends pages to `npm run ingest`; the shops get readers in T-074 to T-079.
- Built natively in one session, with one independent review at the end.
- Unchanged from v1: six categories, recent generations, every 6 hours, price history graphs,
  drops page, Discord alerts, listed/landed price toggle.

## Shops

| Group | Shops |
|---|---|
| First nine | Overclockers UK, Scan, AWD-IT, Amazon.co.uk (GB); CUSTOMPCPARTS, Laptops Direct, Paradigit (IE); Alternate, Aquatuning (DE) |
| To investigate | Amazon.de (answers, no prices found) |
| Extension later | Caseking, CompuMail, ComputerUniverse, Mindfactory, Box, Currys.ie, Currys UK, Newegg UK |
| Unreachable | GameStop.ie (address did not resolve) |

Amazon has its own on/off setting, is never signed in, and is off until the owner confirms the
risk that its conditions prohibit automated collection and it may block the connection.

## Architecture

```
Owner's PC, Task Scheduler every 6h
  scrape each shop -> guards -> SQLite (data/prices.db, never committed)
  -> match to OpenDB -> derive JSON -> gzip + encrypt -> build site
  -> replace gh-pages branch (one commit) -> Discord
Browser: enter unlock code once -> decrypt -> React app
```

- **Scraper:** honest user agent, robots.txt each run, one request at a time per host (2s minimum, or
  Crawl-delay), no evasion. A refusal stops that shop for the run.
- **Storage:** Node's built-in SQLite. A price row is written only when price or stock changes; runs
  are recorded separately so "unchanged" differs from "not checked".
- **Encryption:** random 256-bit key as a generated unlock code, so it cannot be guessed. AES-256-GCM,
  fresh IV per file, file path bound as associated data, gzip first. The PC keeps it in a gitignored
  `.env`; the browser keeps a non-extractable key in IndexedDB, with a Lock button.
- **What stays visible to anyone:** app code, file count, sizes, update times. Not prices, products or shops.
  Shop names do appear in the public source code.
- **Losing the code** makes published data unreadable, but the PC can re-encrypt with a new code.
- **Backup:** an encrypted copy of the database is published too, with a tested restore command.
- **OpenDB:** pinned commit; attribution, licence and changes on the About page; no ads or affiliate links.

## Calls made by the builder

- Node 24 runs TypeScript directly, so the pipeline has no build step; `node:test` for pipeline tests.
- `zod`, the event-file store, Actions scraping and the Awin adapter are dropped as unnecessary.
- React Router is replaced by a small hash router only if the app needs no more than five routes;
  decide in plan 2.

## Delivery

1. **Foundation:** three shops scraped, guarded, stored and matched from the command line.
2. **Site:** derivation, encryption, React UI, graphs, publishing.
3. **Everything else:** remaining six shops, scheduler, 72h soak, Discord, reviews; then the extension.
