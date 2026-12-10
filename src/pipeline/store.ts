import { DatabaseSync } from 'node:sqlite'
import type { Category, Currency, Listing, ProductDetail } from '../shared/types.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS listing (
  shop TEXT NOT NULL, sku TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
  currency TEXT NOT NULL, mpn TEXT, ean TEXT, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL DEFAULT '',
  misses INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop, sku)
) STRICT;
CREATE TABLE IF NOT EXISTS price (
  shop TEXT NOT NULL, sku TEXT NOT NULL, at TEXT NOT NULL,
  price INTEGER CHECK (price > 0), in_stock INTEGER,
  PRIMARY KEY (shop, sku, at),
  FOREIGN KEY (shop, sku) REFERENCES listing (shop, sku)
) STRICT;
CREATE TABLE IF NOT EXISTS pending (
  shop TEXT NOT NULL, sku TEXT NOT NULL, at TEXT NOT NULL, price INTEGER NOT NULL,
  PRIMARY KEY (shop, sku)
) STRICT;
CREATE TABLE IF NOT EXISTS detail (
  shop TEXT NOT NULL, sku TEXT NOT NULL, at TEXT NOT NULL, ok INTEGER NOT NULL, mpn TEXT, ean TEXT,
  PRIMARY KEY (shop, sku)
) STRICT;
CREATE TABLE IF NOT EXISTS fx (date TEXT PRIMARY KEY, gbp_eur REAL NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS alert (
  shop TEXT NOT NULL, sku TEXT NOT NULL, pct REAL NOT NULL, at TEXT NOT NULL, PRIMARY KEY (shop, sku)
) STRICT;
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS run (
  id INTEGER PRIMARY KEY, shop TEXT NOT NULL, category TEXT NOT NULL, at TEXT NOT NULL,
  complete INTEGER NOT NULL, count INTEGER NOT NULL, status TEXT NOT NULL
) STRICT;
`
// rowid, not at: a run stamped by a wrong clock must not stay the latest for ever.
const GONE_AFTER = 3
/** An incomplete run cannot tell what left the shop, so a listing it does not show goes once unseen this long. */
const UNSEEN_DAYS = 3
const CURRENT = `
  SELECT l.*, p.price, p.in_stock, coalesce(l.mpn, d.mpn) AS found_mpn, coalesce(l.ean, d.ean) AS found_ean, d.specs AS found_specs FROM listing l
  LEFT JOIN detail d ON d.shop = l.shop AND d.sku = l.sku
  JOIN price p ON p.shop = l.shop AND p.sku = l.sku
   AND p.rowid = (SELECT max(rowid) FROM price WHERE shop = l.shop AND sku = l.sku)`

export type CommitRun = {
  shop: string
  category: Category
  at: string
  complete: boolean
  /** Fully paged but smaller than usual: counts towards the usual size, removes nothing. */
  short: boolean
  /** One page the owner opened in the browser: removes nothing and does not count towards the usual size. */
  page?: boolean
  listings: Listing[]
  /** Seen this run, but with a price not trusted until a later run repeats it. */
  hold: Listing[]
  /** Every sku shown, readable or not. */
  seen: string[]
}
/** specs: the rows of the shop's product page, when it was read (pipeline/lookup.ts). */
export type StoredListing = Listing & { lastSeen: string; specs?: Record<string, string> }
export type HistoryPoint = { at: string; price: number | null; inStock: boolean | null }
export type RunRow = { shop: string; category: string; at: string; complete: number; count: number; status: string }
export type Store = ReturnType<typeof openStore>

const toBit = (b: boolean | null) => (b === null ? null : b ? 1 : 0)
const fromBit = (n: unknown) => (n === null ? null : n === 1)

export function openStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)
  const columns = db.prepare('PRAGMA table_info(listing)').all() as { name: string }[]
  if (!columns.some((c) => c.name === 'last_seen')) {
    db.exec("ALTER TABLE listing ADD COLUMN last_seen TEXT NOT NULL DEFAULT ''; UPDATE listing SET last_seen = first_seen")
  }
  if (!columns.some((c) => c.name === 'image')) db.exec('ALTER TABLE listing ADD COLUMN image TEXT')
  // The product page's specification rows as JSON; null for pages read before specs were kept (T-099), which are read again.
  const detailColumns = db.prepare('PRAGMA table_info(detail)').all() as { name: string }[]
  if (!detailColumns.some((c) => c.name === 'specs')) db.exec('ALTER TABLE detail ADD COLUMN specs TEXT')
  // The euro price a deal alert was posted at (T-194); null for alerts posted before.
  const alertColumns = db.prepare('PRAGMA table_info(alert)').all() as { name: string }[]
  if (!alertColumns.some((c) => c.name === 'price')) db.exec('ALTER TABLE alert ADD COLUMN price INTEGER')

  const upsert = db.prepare(`
    INSERT INTO listing (shop, sku, category, title, url, currency, mpn, ean, first_seen, last_seen, image)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (shop, sku) DO UPDATE SET
      title = excluded.title, url = excluded.url, currency = excluded.currency,
      mpn = excluded.mpn, ean = excluded.ean, last_seen = excluded.last_seen, misses = 0, gone = 0,
      image = coalesce(excluded.image, image)`)
  const latest = db.prepare('SELECT price, in_stock FROM price WHERE shop = ? AND sku = ? ORDER BY rowid DESC LIMIT 1')
  const addPrice = db.prepare(`
    INSERT INTO price (shop, sku, at, price, in_stock) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (shop, sku, at) DO UPDATE SET price = excluded.price, in_stock = excluded.in_stock`)
  const addPending = db.prepare(`
    INSERT INTO pending (shop, sku, at, price) VALUES (?, ?, ?, ?)
    ON CONFLICT (shop, sku) DO UPDATE SET at = excluded.at, price = excluded.price`)
  const dropPending = db.prepare('DELETE FROM pending WHERE shop = ? AND sku = ?')
  const active = db.prepare('SELECT sku FROM listing WHERE shop = ? AND category = ? AND gone = 0')
  const miss = db.prepare(`
    UPDATE listing SET misses = misses + 1, gone = (misses + 1 >= ${GONE_AFTER}) WHERE shop = ? AND sku = ?`)
  const seenAgain = db.prepare('UPDATE listing SET misses = 0 WHERE shop = ? AND sku = ?')
  const activeSince = db.prepare('SELECT sku, last_seen FROM listing WHERE shop = ? AND category = ? AND gone = 0')
  const retire = db.prepare('UPDATE listing SET gone = 1 WHERE shop = ? AND sku = ?')
  const addRun = db.prepare('INSERT INTO run (shop, category, at, complete, count, status) VALUES (?, ?, ?, ?, ?, ?)')

  function commitRun(run: CommitRun): void {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const l of run.listings) {
        upsert.run(l.shop, l.sku, l.category, l.title, l.url, l.currency, l.mpn ?? null, l.ean ?? null, run.at, run.at, l.image ?? null)
        const old = latest.get(l.shop, l.sku) as { price: number | null; in_stock: number | null } | undefined
        const price = l.price ?? old?.price ?? null
        const stock = toBit(l.inStock)
        if (!old || old.price !== price || old.in_stock !== stock) addPrice.run(l.shop, l.sku, run.at, price, stock)
        dropPending.run(l.shop, l.sku)
      }
      for (const l of run.hold) {
        if (l.price !== null) addPending.run(l.shop, l.sku, run.at, l.price)
        seenAgain.run(l.shop, l.sku)
      }
      const seen = new Set([...run.seen, ...[...run.listings, ...run.hold].map((l) => l.sku)])
      if (run.complete) {
        for (const { sku } of active.all(run.shop, run.category) as { sku: string }[]) {
          if (!seen.has(sku)) miss.run(run.shop, sku)
        }
      } else if (!run.short && !run.page) {
        const cutoff = Date.parse(run.at) - UNSEEN_DAYS * 86_400_000
        for (const r of activeSince.all(run.shop, run.category) as { sku: string; last_seen: string }[]) {
          if (!seen.has(r.sku) && Date.parse(r.last_seen) < cutoff) retire.run(run.shop, r.sku)
        }
      }
      const count = run.listings.length + run.hold.length
      addRun.run(run.shop, run.category, run.at, run.complete ? 1 : 0, count, run.page ? 'page' : run.short ? 'short' : 'ok')
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  const listed = (shop: string, category: Category, gone: 0 | 1): StoredListing[] => {
    const rows = db.prepare(`${CURRENT} WHERE l.shop = ? AND l.category = ? AND l.gone = ? ORDER BY l.sku`)
      .all(shop, category, gone) as Record<string, string | number | null>[]
    return rows.map((r) => ({
      shop: r.shop as string, sku: r.sku as string, category: r.category as Category,
      title: r.title as string, url: r.url as string, price: r.price as number | null,
      currency: r.currency as Currency, inStock: fromBit(r.in_stock),
      lastSeen: r.last_seen as string,
      ...(r.image ? { image: r.image as string } : {}),
      ...(r.found_mpn ? { mpn: r.found_mpn as string } : {}), ...(r.found_ean ? { ean: r.found_ean as string } : {}),
      ...(r.found_specs && r.found_specs !== '{}' ? { specs: JSON.parse(r.found_specs as string) as Record<string, string> } : {}),
    }))
  }
  return {
    commitRun,
    /** hold: prices of a rejected run, for the next run to confirm (T-364). */
    recordFailure(f: { shop: string; category: Category; at: string; status: string; hold?: Listing[] }): void {
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const l of f.hold ?? []) if (l.price !== null) addPending.run(l.shop, l.sku, f.at, l.price)
        addRun.run(f.shop, f.category, f.at, 0, 0, f.status)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    current(shop: string, category: Category): StoredListing[] {
      return listed(shop, category, 0)
    },
    /** Listings the shop no longer shows (T-337): the site keeps them, out of stock at their last price. */
    retired(shop: string, category: Category): StoredListing[] {
      return listed(shop, category, 1).map((l) => ({ ...l, inStock: false }))
    },
    history(shop: string, sku: string): HistoryPoint[] {
      const rows = db.prepare('SELECT at, price, in_stock FROM price WHERE shop = ? AND sku = ? ORDER BY rowid')
        .all(shop, sku) as { at: string; price: number | null; in_stock: number | null }[]
      return rows.map((r) => ({ at: r.at, price: r.price, inStock: fromBit(r.in_stock) }))
    },
    /** Last known price of every listing, including removed and out-of-stock ones. */
    lastKnown(shop: string): Map<string, number> {
      const rows = db.prepare(`
        SELECT sku, price FROM price p WHERE shop = ? AND rowid = (
          SELECT max(rowid) FROM price WHERE shop = p.shop AND sku = p.sku AND price IS NOT NULL)`)
        .all(shop) as { sku: string; price: number }[]
      return new Map(rows.map((r) => [r.sku, r.price]))
    },
    pendingOf(shop: string): Map<string, number> {
      const rows = db.prepare('SELECT sku, price FROM pending WHERE shop = ?').all(shop) as { sku: string; price: number }[]
      return new Map(rows.map((r) => [r.sku, r.price]))
    },
    recentCounts(shop: string, category: Category, n: number): number[] {
      const rows = db.prepare(`
        SELECT count FROM run WHERE shop = ? AND category = ? AND (complete = 1 OR status = 'short') ORDER BY id DESC LIMIT ?`)
        .all(shop, category, n) as { count: number }[]
      return rows.map((r) => r.count)
    },
    /** A failed read keeps what an earlier read found. */
    saveDetail(d: { shop: string; sku: string; at: string; ok: boolean } & ProductDetail): void {
      db.prepare(`INSERT INTO detail (shop, sku, at, ok, mpn, ean, specs) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (shop, sku) DO UPDATE SET at = excluded.at, ok = excluded.ok,
          mpn = CASE WHEN excluded.ok THEN excluded.mpn ELSE mpn END, ean = CASE WHEN excluded.ok THEN excluded.ean ELSE ean END,
          specs = CASE WHEN excluded.ok THEN excluded.specs ELSE specs END`)
        .run(d.shop, d.sku, d.at, d.ok ? 1 : 0, d.mpn ?? null, d.ean ?? null, d.ok ? JSON.stringify(d.specs ?? {}) : null)
    },
    /** The listing stored with this address (origin and path), if any. */
    skuAt(shop: string, url: string): string | undefined {
      return (db.prepare('SELECT sku FROM listing WHERE shop = ? AND url = ? LIMIT 1').get(shop, url) as { sku: string } | undefined)?.sku
    },
    /** specs: whether the page's specification rows were kept (pages read before T-099 were not). */
    details(shop: string): Map<string, { at: string; ok: boolean; specs: boolean }> {
      const rows = db.prepare('SELECT sku, at, ok, specs IS NOT NULL AS specs FROM detail WHERE shop = ?').all(shop) as { sku: string; at: string; ok: number; specs: number }[]
      return new Map(rows.map((r) => [r.sku, { at: r.at, ok: r.ok === 1, specs: r.specs === 1 }]))
    },
    saveRates(rates: Record<string, number>): void {
      const add = db.prepare('INSERT INTO fx (date, gbp_eur) VALUES (?, ?) ON CONFLICT (date) DO NOTHING')
      for (const [date, rate] of Object.entries(rates)) add.run(date, rate)
    },
    rates(): Record<string, number> {
      const rows = db.prepare('SELECT date, gbp_eur FROM fx ORDER BY date').all() as { date: string; gbp_eur: number }[]
      return Object.fromEntries(rows.map((r) => [r.date, r.gbp_eur]))
    },
    priceRows(): number {
      return (db.prepare('SELECT count(*) AS n FROM price').get() as { n: number }).n
    },
    firstRunAt(): string | null {
      return (db.prepare('SELECT min(at) AS at FROM run').get() as { at: string | null }).at
    },
    lastAlert(shop: string, sku: string): { pct: number; at: string; price: number | null } | undefined {
      return db.prepare('SELECT pct, at, price FROM alert WHERE shop = ? AND sku = ?').get(shop, sku) as { pct: number; at: string; price: number | null } | undefined
    },
    saveAlert(shop: string, sku: string, pct: number, at: string, price: number | null = null): void {
      db.prepare(`INSERT INTO alert (shop, sku, pct, at, price) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (shop, sku) DO UPDATE SET pct = excluded.pct, at = excluded.at, price = excluded.price`).run(shop, sku, pct, at, price)
    },
    /** A small value kept between runs, such as what the last misc summary covered. */
    setting(key: string): string | undefined {
      return (db.prepare('SELECT value FROM setting WHERE key = ?').get(key) as { value: string } | undefined)?.value
    },
    saveSetting(key: string, value: string): void {
      db.prepare('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value)
    },
    runs(): RunRow[] {
      return db.prepare('SELECT shop, category, at, complete, count, status FROM run ORDER BY id')
        .all() as unknown as RunRow[]
    },
    close(): void {
      db.close()
    },
  }
}
