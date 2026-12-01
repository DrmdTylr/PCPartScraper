import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

export async function restore(file: string, database: string, key: CryptoKey): Promise<void> {
  if (existsSync(database)) throw new Error(`${database} already exists: move it away first`)
  const bytes = await decrypt(key, PATH, readFileSync(file))
  writeFileSync(database, bytes, { flag: 'wx' })
}
