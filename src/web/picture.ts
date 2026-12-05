// Build pictures (T-165): made small in the browser before they are sent, and fetched with the session to be shown.
import { useEffect, useState } from 'react'
import type { Account } from './data/account.ts'

/** The longest side sent, and the most the accounts server takes (src/worker/api.ts allows 800,000 bytes). */
const LONGEST = 1600
const MOST = 780_000

/** Any picture the browser can open, as a JPEG of at most 1600 pixels a side; it is turned the way the camera held it. */
export async function toJpeg(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('That file is not a picture this browser can open. Try a JPEG or PNG.')
  }
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  // A see-through PNG gets a dark background rather than black edges.
  ctx.fillStyle = '#1e1e24'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.85, 0.75, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
    if (blob && blob.size <= MOST) return blob
  }
  throw new Error('That picture could not be made small enough to send. Try another.')
}

/** The address of a build's picture, once fetched; undefined while it loads or when there is none. */
export function usePicture(account: Account, build: number, version: string | null): string | undefined {
  const [src, setSrc] = useState<{ key: string; url: string } | null>(null)
  const key = `${build}|${version}`
  useEffect(() => {
    if (!version) return
    let live = true
    account.picture(build, version).then((url) => live && setSrc({ key, url }), () => undefined)
    return () => { live = false }
  }, [key])
  return version && src?.key === key ? src.url : undefined
}
