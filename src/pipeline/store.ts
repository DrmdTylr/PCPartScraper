import { DatabaseSync } from 'node:sqlite'
import type { Category, Currency, Listing } from '../shared/types.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS listing (
  shop TEXT NOT NULL, sku TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
  currency TEXT NOT NULL, mpn TEXT, ean TEXT, first_seen TEXT NOT NULL,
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
CREATE TABLE IF NOT EXISTS run (
  id INTEGER PRIMARY KEY, shop TEXT NOT NULL, category TEXT NOT NULL, at TEXT NOT NULL,
  complete INTEGER NOT NULL, count INTEGER NOT NULL, status TEXT NOT NULL
) STRICT;
`
const GONE_AFTER = 3
const CURRENT = `
  SELECT l.*, p.price, p.in_stock FROM listing l
  JOIN price p ON p.shop = l.shop AND p.sku = l.sku
   AND p.at = (SELECT max(at) FROM price WHERE shop = l.shop AND sku = l.sku)`

export type CommitRun = {
  shop: string
  category: Category
  at: string
  complete: boolean
  listings: Listing[]
  /** Seen this run, but with a price not trusted until a later run repeats it. */
  hold: Listing[]
}
export type HistoryPoint = { at: string; price: number | null; inStock: boolean | null }
export type RunRow = { shop: string; category: string; at: string; complete: number; count: number; status: string }
export type Store = ReturnType<typeof openStore>

const toBit = (b: boolean | null) => (b === null ? null : b ? 1 : 0)
const fromBit = (n: unknown) => (n === null ? null : n === 1)

export function openStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)

  const upsert = db.prepare(`
    INSERT INTO listing (shop, sku, category, title, url, currency, mpn, ean, first_seen)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (shop, sku) DO UPDATE SET
      category = excluded.category, title = excluded.title, url = excluded.url, currency = excluded.currency,
      mpn = coalesce(excluded.mpn, mpn), ean = coalesce(excluded.ean, ean), misses = 0, gone = 0`)
  const latest = db.prepare('SELECT price, in_stock FROM price WHERE shop = ? AND sku = ? ORDER BY at DESC LIMIT 1')
  const addPrice = db.prepare('INSERT INTO price (shop, sku, at, price, in_stock) VALUES (?, ?, ?, ?, ?)')
  const addPending = db.prepare(`
    INSERT INTO pending (shop, sku, at, price) VALUES (?, ?, ?, ?)
    ON CONFLICT (shop, sku) DO UPDATE SET at = excluded.at, price = excluded.price`)
  const dropPending = db.prepare('DELETE FROM pending WHERE shop = ? AND sku = ?')
  const active = db.prepare('SELECT sku FROM listing WHERE shop = ? AND category = ? AND gone = 0')
  const miss = db.prepare(`
    UPDATE listing SET misses = misses + 1, gone = (misses + 1 >= ${GONE_AFTER}) WHERE shop = ? AND sku = ?`)
  const seenAgain = db.prepare('UPDATE listing SET misses = 0, gone = 0 WHERE shop = ? AND sku = ?')
  const addRun = db.prepare('INSERT INTO run (shop, category, at, complete, count, status) VALUES (?, ?, ?, ?, ?, ?)')

  function commitRun(run: CommitRun): void {
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const l of run.listings) {
        upsert.run(l.shop, l.sku, l.category, l.title, l.url, l.currency, l.mpn ?? null, l.ean ?? null, run.at)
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
      if (run.complete) {
        const seen = new Set([...run.listings, ...run.hold].map((l) => l.sku))
        for (const { sku } of active.all(run.shop, run.category) as { sku: string }[]) {
          if (!seen.has(sku)) miss.run(run.shop, sku)
        }
      }
      const count = run.listings.length + run.hold.length
      addRun.run(run.shop, run.category, run.at, run.complete ? 1 : 0, count, 'ok')
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }

  return {
    commitRun,
    recordFailure(f: { shop: string; category: Category; at: string; status: string }): void {
      addRun.run(f.shop, f.category, f.at, 0, 0, f.status)
    },
    current(shop: string, category: Category): Listing[] {
      const rows = db.prepare(`${CURRENT} WHERE l.shop = ? AND l.category = ? AND l.gone = 0 ORDER BY l.sku`)
        .all(shop, category) as Record<string, string | number | null>[]
      return rows.map((r) => ({
        shop: r.shop as string, sku: r.sku as string, category: r.category as Category,
        title: r.title as string, url: r.url as string, price: r.price as number | null,
        currency: r.currency as Currency, inStock: fromBit(r.in_stock),
        ...(r.mpn ? { mpn: r.mpn as string } : {}), ...(r.ean ? { ean: r.ean as string } : {}),
      }))
    },
    history(shop: string, sku: string): HistoryPoint[] {
      const rows = db.prepare('SELECT at, price, in_stock FROM price WHERE shop = ? AND sku = ? ORDER BY at')
        .all(shop, sku) as { at: string; price: number | null; in_stock: number | null }[]
      return rows.map((r) => ({ at: r.at, price: r.price, inStock: fromBit(r.in_stock) }))
    },
    pendingOf(shop: string, category: Category): Map<string, number> {
      const rows = db.prepare(`
        SELECT p.sku, p.price FROM pending p JOIN listing l ON l.shop = p.shop AND l.sku = p.sku
        WHERE p.shop = ? AND l.category = ?`).all(shop, category) as { sku: string; price: number }[]
      return new Map(rows.map((r) => [r.sku, r.price]))
    },
    recentCounts(shop: string, category: Category, n: number): number[] {
      const rows = db.prepare(`
        SELECT count FROM run WHERE shop = ? AND category = ? AND complete = 1 ORDER BY id DESC LIMIT ?`)
        .all(shop, category, n) as { count: number }[]
      return rows.map((r) => r.count)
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
