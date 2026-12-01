# PC part price tracker: Ireland, UK, Europe

> Approved design, 2026-12-01. Changed after approval: Megekko (crawler policy), and Caseking, Box, Coolblue and Proshop (refuse the honest user agent) are excluded. Current list: docs/terms-review.md.

## Context

A React site on GitHub Pages that tracks prices of recent CPUs, motherboards, RAM, storage, GPUs and PSUs, graphs their history, and surfaces parts that drop in value. It is a **price checker, not a PC builder**: no build list, no compatibility checks.

The repo is empty (`DrmdTylr/PCPartScraper`, public, `main`, no commits). Node 24 is installed; `gh` is not.

### Your decisions
| Topic | Decision |
|---|---|
| Shops | Those that permit scraping, plus official feeds later. No bypassing of blocks |
| Licence | Hobby first. Feed adapter is built but stays off until BuildCores permits it or the spec source is replaced |
| Coverage | Recent ~3 generations: AM4/AM5, LGA1700/1851, DDR4/DDR5, RTX 30+, RX 6000+, Arc |
| Price | Toggle: shop price in EUR (default) or estimated cost delivered to Ireland |
| Refresh | Every 6 hours |
| Drops | Drops home page, badges, drop filter, Discord alerts |

### My calls (change any of them)
- New desktop retail parts only: no used, refurbished, laptop or server parts, or bundles.
- TypeScript, one npm package, no database or server. Vite + React, React Router `HashRouter` (so deep links work on Pages), `zod`, `cheerio`, Vitest, Playwright.
- Charting library is chosen under the `dataviz` skill in task 4D.
- I read "price drops" as falls on the same shop's listing, so currency movement or a new shop can't fake one.

### Findings that shape the design
- One test request per shop, from your home connection:

| Shop | Country | Listing data seen |
|---|---|---|
| Overclockers UK, Caseking | UK, DE | JSON-LD product lists, `?page=N` |
| Scan | UK | `data-price` attributes, no part numbers |
| Box | UK | JSON-LD, AMD part numbers visible |
| LDLC | FR | JSON-LD, `/pageN/` |
| Coolblue | NL | JSON-LD (now excluded) |
| Proshop, Alternate | DE | Prices in HTML, `?pn=` / `?page=` |
| MemoryC | **IE** | Home page only tested; 6s crawl delay, no query strings |

- **Ireland is thin.** Elara, Currys.ie, Harvey Norman, GreenIT and CustomPC refused; Komplett.ie didn't respond. MemoryC is the only Irish candidate until feeds are on.
- **Biggest risk:** GitHub's servers may be refused where your home IP was not. Task 1 tests this before anything else is built.
- A permissive robots.txt is not the same as permission in a shop's terms. Task 1 reviews both.
- **PCPartPicker refused my request**, so the filter list below comes from general knowledge, supported by secondary sources, not a live check. Its site will not be scraped or copied.
- BuildCores OpenDB has about 20,000 records in our six categories (pre-filter), with part numbers. CC BY-NC-SA 4.0: requires attribution, non-commercial use and sharing alike.
- Amazon is left out: secondary sources say its API terms don't allow price-history storage.

## Architecture

```
GitHub Actions (17 */6 * * *)
  scrape, one job per shop -> guards -> events on `data` branch
                                   -> match to catalogue -> derive JSON
                                   -> build React app -> deploy to Pages -> Discord
```

```
src/shared/     schema.ts (zod), money, landedCost
src/pipeline/   fetcher, robots, guards, store, derive, fx, discord
src/adapters/   one file per shop, plus awin.ts (disabled)
src/match/      matcher, normalisers, overrides.json
src/web/        pages, components, filter config per category
catalog/        trimmed OpenDB specs, lock file, licence notice
config/         shops, shipping/tax (dated), alert thresholds, voids.json
fixtures/ e2e/ .github/workflows/
```

### Data
- **History:** one append-only event file per run on the orphan `data` branch (`events/YYYY/MM/<time>-<runId>.jsonl`), plus a run manifest and monthly checkpoint. Records changes only, keeping git small.
- Events are keyed by **shop listing**, in native currency and integer pence/cents. Product matching happens at build time, so fixing a match repairs its history.
- The public site gets a small index per category and one history file per part. Derived files are never committed.

### Scraper rules
- Honestly named user agent linking to the repo (no personal details), robots.txt re-read each run, one rate limit per host, Crawl-delay and Retry-After honoured.
- A 403 or challenge disables that shop: no proxies, browser spoofing or CAPTCHA solving. No self-hosted runner on this public repo.

### Guards before saving
| Problem | Response |
|---|---|
| Listing count under 70% of normal, or partial/repeated pages | Accept prices seen; infer no removals |
| Over 25% of listings move over 10%, or a VAT-sized shift | Quarantine that shop's run |
| Single price outside 0.6x to 1.8x | Hold until the next run confirms it |
| Out of stock | Keep history; exclude from best price, drops and lows |
| Missing listing | Remove only after 3 complete runs |
| Over 5% invalid rows | Reject that category |

One shop failing never blocks the others. `config/voids.json` cancels bad events without rewriting history.

### Matching
Order: manual override, EAN, brand + part number, strict model key, otherwise the quarantine report. No automatic fuzzy matching. Boxed, tray and MPK CPUs stay separate; GPU, RAM and motherboard variants normally need a part number. Unmatched Scan items may get one cached product-page lookup if permitted.

### Price meaning
- **Drop:** same listing, native currency, in stock at both ends; minimum €5. Ranked by the smaller of the fall since window start and the fall against its 30-day median, so short-lived price rises don't create deals.
- **Windows:** 24h, 7d, 30d, 90d; "insufficient history" when too young.
- **Lowest:** shown as "lowest since tracking began (date)", after 30 days of data.
- **FX:** European Central Bank rates via frankfurter.dev, stored by date and used historically.
- **Landed estimate:** EU: `(net + net shipping) x 1.23`. UK: goods (net only where the shop is confirmed to remove VAT), plus shipping and duty, times 1.23, plus handling. No estimate if Irish shipping is unknown. Duty and low-value import rules are checked against Revenue before release.

## Site

- **Drops (home):** ranked falls with window tabs.
- **Category:** left filter panel, sortable table, search, pagination; filters kept in the URL. Opens as a drawer on mobile.
- **Part:** current price per shop, history graph by shop, range selector, specs, shop links.
- **Status:** last update and health per shop. **About:** method, attribution, estimate caveats.

### Filters
**All categories:** price range, shop, country, in stock, brand, dropped by at least X% in a window, at tracked low, colour where known.

| Category | Filters |
|---|---|
| CPU | Series, socket, microarchitecture, family, cores, threads, base/boost clock, L2/L3 cache, TDP, integrated graphics, SMT, ECC, cooler included, packaging |
| Motherboard | Socket, chipset, form factor, memory type/max/slots, PCIe slots, M.2 slots, SATA ports, USB headers, ethernet speed, WiFi, RAID, ECC, back-connect |
| RAM | Type, speed, total capacity, modules, CL, voltage, EXPO/XMP, ECC/registered, heat spreader, RGB, price/GB |
| Storage | Type, capacity, form factor, interface, NVMe, cache, RPM, price/TB |
| GPU | Chip maker, chipset, VRAM size/type, bus, clocks, TDP, length, slot width, cooling, power connectors, display outputs |
| PSU | Wattage, form factor, efficiency, modularity, length, fanless, PCIe/12VHPWR/12V-2x6/EPS/SATA connectors |

Filters appear only if catalogue data supports them; parts with missing values sit under "Unknown" rather than being hidden. Task 2B reports how complete each field is.

## Plugins: where each is used

Every relevant plugin has a job. Several overlap, so one leads to avoid repeated reviews.

| Stage | Skills / plugins |
|---|---|
| Process | `superpowers` (design doc, writing-plans, git worktrees, executing-plans, TDD, systematic-debugging, verification); `ponytail` against over-building |
| Coordination | `ai-dev-team` workflow-engine, model-selection, review-tier; its `arch`, `data`, `legal` roles for contracts, pipeline, and terms/licence review |
| Domain and architecture | `mattpocock-skills` domain-modeling and codebase-design; `engineering` architecture (short decision records) |
| Backend | `backend-design` think-before-coding, idempotency, error handling, observability, security, boring-by-default |
| Test | `mattpocock-skills` tdd; `engineering` testing-strategy; `ai-dev-team` e2e |
| UI design | `frontend-design` leads; `ui-consistency` finding-patterns, planning, implementing, verifying; `dataviz` for graphs; `design` ux-copy; `design-skills` interaction-design |
| UI check | `ui-design-review` review then polish; `design` accessibility-review; built-in `run` |
| Code check | `code-review` per branch; `pr-review-toolkit` silent-failure-hunter and type-design-analyzer (pipeline), pr-test-analyzer; `code-simplifier` once |
| Security | `claude-security` scan before release; `backend-design` security-reviewer on the workflow |
| Release and docs | `engineering` deploy-checklist and documentation; `claude-code-setup` recommender; `claude-api` not needed |

Not used: `reverse-engineering` / REA (reversing shop internals breaks the permitted-only rule), `animatedwebs` (a data-dense table doesn't need video heroes), Figma, Slack, Linear, Datadog and similar (not signed in and not needed), `design-superpowers` and `feature-dev` (duplicate the chosen leads). Approving this plan approves the agents named above; parallel agents are used only for task 3's independent shops and task 2's separate tracks.

## Tasks

0. **Set up.** Save this as the design doc in `docs/superpowers/specs/`, write the detailed plan with `superpowers:writing-plans`, first commit on `main`, then a feature branch. Commit explicitly by path; keep `.vscode/` (it holds account details) out of git.
1. **Probe (go/no-go).** Minimal workflow: one listing page per shop from GitHub, recording robots result, status and parseable count; terms review. **Stop and show you the surviving shops.** Fewer than 3 means we revisit the hosting of the scraper together.
2. **Foundation.** Scaffold, CI, licences; freeze schemas. Then in parallel:
   - A. Fetcher, robots, rate limiter
   - B. OpenDB sync pinned to a commit, generation filter, field-completeness report
   - C. Event store, replay, guards
   - D. FX and landed cost
3. **Shops and matcher.** First 3: Overclockers UK, Caseking, Scan (or survivors). Then matcher, overrides, quarantine report.
4. **Product.** A. Derive drops, lows and indexes. B. UI shell and design tokens. C. Filters and category table. D. Part page graph. E. Drops, Status and About pages.
5. **Automate.** Scrape, commit, build, deploy workflow; read-only scrape jobs; actions pinned by SHA; commit serialisation; stale-data check and handling of GitHub's 60-day schedule disable.
6. **Soak.** 72 hours live, alerts off; fix false drops.
7. **Discord.** At-least-once outbox, deduplication, 72h cooldown, 10-alert cap per run then digest, mentions disabled, secret exposed only to the alert step. New shops seed silently.
8. **Finish.** Remaining surviving shops; disabled Awin adapter; security, accessibility and UI reviews; README.

**Needed from you:** set repo Settings > Pages > Source to GitHub Actions (task 1/5); add the `DISCORD_WEBHOOK_URL` secret (task 7); apply to Awin whenever you like. I'll confirm with you before the first push and before making the site live.

## Verification

- **Unit:** saved, trimmed fixture pages for every adapter; a fault test per guard; `replay(events)` gives expected state and is idempotent; hand-calculated landed costs; drop windows on a fake clock.
- **Matcher:** hand-labelled set must have zero wrong matches; coverage reported per shop and category.
- **Security:** hostile product names and URLs render as text or are rejected (https, host allow-list); CSP in place.
- **End to end:** Playwright on the built site under `/PCPartScraper/`: deep link, filter URL state, sort, price toggle, graph, missing history, mobile drawer, keyboard use.
- **Live:** run workflow twice; second unchanged run adds no price events; manually check 20 prices across shops against their pages; send a test Discord message and confirm a rerun doesn't repeat it.
- CI never touches shops; only the scheduled and manual workflows do.
