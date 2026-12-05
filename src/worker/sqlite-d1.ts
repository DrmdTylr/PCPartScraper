// D1's interface over Node's SQLite, for tests and the browser tests. D1 checks foreign keys, so this does too.
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { D1, D1Statement } from './api.ts'

export function sqliteD1(path = ':memory:'): D1 {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const statement = (sql: string, values: SQLInputValue[] = []): D1Statement => ({
    // D1 stores an ArrayBuffer as a BLOB; Node's SQLite takes bytes.
    bind: (...v) => statement(sql, v.map((x) => (x === undefined ? null : x instanceof ArrayBuffer ? new Uint8Array(x) : x)) as SQLInputValue[]),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
    run: async () => {
      const r = db.prepare(sql).run(...values)
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }
    },
  })
  return {
    prepare: (sql) => statement(sql),
    batch: async (list) => {
      db.exec('BEGIN')
      try {
        const out = []
        for (const s of list) out.push(await s.run())
        db.exec('COMMIT')
        return out
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}
