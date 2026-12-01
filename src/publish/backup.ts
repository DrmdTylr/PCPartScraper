import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { decrypt, encrypt } from '../shared/crypto.ts'

const PATH = 'backup.bin'

/** An encrypted, consistent copy of the database, taken while it may be in use. */
export async function backup(database: string, key: CryptoKey): Promise<Uint8Array> {
  const dir = mkdtempSync(join(tmpdir(), 'prices-'))
  try {
    const copy = join(dir, 'copy.db')
    const db = new DatabaseSync(database)
    try {
      db.prepare('VACUUM INTO ?').run(copy)
    } finally {
      db.close()
    }
    return await encrypt(key, PATH, Uint8Array.from(readFileSync(copy)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Nothing else may have the database open. Never replaces an existing one. */
export async function restore(file: string, database: string, key: CryptoKey): Promise<void> {
  // SQLite would replay another database's -wal file into the restored one.
  const inTheWay = [database, `${database}-wal`, `${database}-shm`].filter((f) => existsSync(f)).map((f) => basename(f))
  if (inTheWay.length) throw new Error(`${inTheWay.join(', ')} already exists: move all of prices.db, prices.db-wal and prices.db-shm away together first`)
  const part = `${database}.restoring`
  try {
    writeFileSync(part, await decrypt(key, PATH, readFileSync(file)))
    const db = new DatabaseSync(part)
    try {
      const result = Object.values(db.prepare('PRAGMA integrity_check').get() ?? {})[0]
      if (result !== 'ok') throw new Error('the backup is damaged')
      db.prepare('SELECT count(*) FROM listing').get()
      db.exec('PRAGMA journal_mode = DELETE')
    } finally {
      db.close()
    }
    renameSync(part, database)
  } finally {
    for (const f of [part, `${part}-wal`, `${part}-shm`]) rmSync(f, { force: true })
  }
}
