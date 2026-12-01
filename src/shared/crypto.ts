// Runs in Node and in the browser.
const IV_BYTES = 12

/** A random 256-bit unlock code: too long to guess, so no password stretching is needed. */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace('=', '')
}

export async function importKey(code: string, forEncrypting = false): Promise<CryptoKey> {
  const text = code.trim()
  if (!/^[A-Za-z0-9_-]{43}$/.test(text)) throw new Error('That is not an unlock code: it should be 43 characters.')
  const bytes = Uint8Array.from(atob(`${text.replaceAll('-', '+').replaceAll('_', '/')}=`), (c) => c.charCodeAt(0))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, forEncrypting ? ['encrypt', 'decrypt'] : ['decrypt'])
}

async function pipe(data: BufferSource, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const piped = new Blob([data]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

/** The path is bound in, so files cannot be swapped for one another. */
const params = (iv: Uint8Array<ArrayBuffer>, path: string) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(path) })

export async function encrypt(key: CryptoKey, path: string, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const sealed = await crypto.subtle.encrypt(params(iv, path), key, await pipe(data, new CompressionStream('gzip')))
  const out = new Uint8Array(IV_BYTES + sealed.byteLength)
  out.set(iv)
  out.set(new Uint8Array(sealed), IV_BYTES)
  return out
}

export async function decrypt(key: CryptoKey, path: string, file: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = Uint8Array.from(file)
  const open = await crypto.subtle.decrypt(params(bytes.slice(0, IV_BYTES), path), key, bytes.slice(IV_BYTES))
  return pipe(open, new DecompressionStream('gzip'))
}
