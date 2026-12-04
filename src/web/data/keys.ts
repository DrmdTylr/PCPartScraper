// Remembers the unlock key in this browser. The key object cannot be exported.
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('part-prices', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('keys')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('keys', mode)
      const req = act(tx.objectStore('keys'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

// Private windows may refuse storage: the code is then asked for each time.
export const loadKey = (): Promise<CryptoKey | undefined> =>
  run<CryptoKey | undefined>('readonly', (s) => s.get('key') as IDBRequest<CryptoKey | undefined>).catch(() => undefined)
export const saveKey = (key: CryptoKey): Promise<unknown> => run('readwrite', (s) => s.put(key, 'key')).catch(() => undefined)
export const forgetKey = (): Promise<unknown> => run('readwrite', (s) => s.delete('key')).catch(() => undefined)

// The login session's token (T-122), kept beside the key.
export const loadSession = (): Promise<string | undefined> =>
  run<string | undefined>('readonly', (s) => s.get('session') as IDBRequest<string | undefined>).catch(() => undefined)
export const saveSession = (token: string): Promise<unknown> => run('readwrite', (s) => s.put(token, 'session')).catch(() => undefined)
export const forgetSession = (): Promise<unknown> => run('readwrite', (s) => s.delete('session')).catch(() => undefined)
