import robotsParser from 'robots-parser'

export const USER_AGENT = 'PCPartPriceTracker/0.1 (+https://github.com/DrmdTylr/PCPartScraper)'
const MIN_GAP = 2000
const MAX_BYTES = 20 * 1024 * 1024
// Mindfactory's bot check is a bare captcha form with no title.
const CHALLENGE = /<title>\s*(verifying your connection|just a moment|access denied|attention required)|<form[^>]+id="captcha_form"/i

/** A bot check or block page in place of the page asked for. */
export const isChallenge = (html: string) => CHALLENGE.test(html)

/** The shop does not want this request made. Never retried or worked around. */
export class Refused extends Error {}

type Robots = { allows(url: string): boolean; gap: number }
type Host = { queue: Promise<unknown>; readyAt: number; gap: number; refused?: Refused; robots?: Robots }
type Options = {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}
export type Get = (url: string, allowedHost: string, headers?: Record<string, string>) => Promise<string>

async function readBody(res: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (res.body) {
    for await (const chunk of res.body) {
      size += chunk.byteLength
      if (size > MAX_BYTES) throw new Error('response too large')
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Milliseconds to wait, from seconds or an HTTP date. */
function retryAfter(res: Response, now: number): number {
  const value = res.headers.get('retry-after')
  if (!value) return 0
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now
  return ms > 0 ? ms : 0
}

export function createFetcher(opts: Options = {}): Get {
  const doFetch = opts.fetch ?? fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = opts.now ?? Date.now
  const hosts = new Map<string, Host>()

  async function request(host: Host, url: string, extra: Record<string, string> = {}): Promise<Response> {
    const wait = host.readyAt - now()
    if (wait > 0) await sleep(wait)
    try {
      return await doFetch(url, {
        headers: { ...extra, 'user-agent': USER_AGENT },
        redirect: 'manual',
        signal: AbortSignal.timeout(25_000),
      })
    } finally {
      host.readyAt = now() + host.gap
    }
  }

  async function loadRobots(host: Host, origin: string): Promise<Robots> {
    const robotsUrl = `${origin}/robots.txt`
    let at = robotsUrl
    let res = await request(host, at)
    for (let i = 0; i < 5 && res.status >= 300 && res.status < 400; i++) {
      const location = res.headers.get('location')
      if (!location) break
      at = new URL(location, at).href
      if (!at.startsWith('https:')) break
      res = await request(host, at)
    }
    if (res.status === 404) return { allows: () => true, gap: MIN_GAP }
    if (res.status !== 200) throw new Refused(`robots.txt returned ${res.status}`)
    const text = await readBody(res)
    if (/^\s*</.test(text)) throw new Refused('robots.txt is a web page, probably a challenge')
    const rules = robotsParser(robotsUrl, text)
    const delay = rules.getCrawlDelay(USER_AGENT) ?? 0
    if (delay > 60) throw new Refused(`Crawl-delay of ${delay}s is too slow to be useful`)
    return {
      allows: (u) => rules.isAllowed(u, USER_AGENT) !== false,
      gap: Math.max(MIN_GAP, delay * 1000),
    }
  }

  async function load(host: Host, start: string, allowedHost: string, extra: Record<string, string>): Promise<string> {
    if (host.refused) throw host.refused
    let url = start
    let retried = false
    for (let hop = 0; hop <= 4; ) {
      const u = new URL(url)
      if (u.protocol !== 'https:' || u.host !== allowedHost || u.username || u.password) {
        throw new Error(`unexpected protocol or host: ${u.origin}`)
      }
      if (!host.robots) {
        host.robots = await loadRobots(host, u.origin)
        host.gap = host.robots.gap
        host.readyAt = now() + host.gap
      }
      if (!host.robots.allows(url)) throw new Refused(`robots.txt disallows ${u.pathname}`)

      const res = await request(host, url, extra)
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).href
        hop++
        continue
      }
      if ([401, 403, 429].includes(res.status)) throw (host.refused = new Refused(`HTTP ${res.status}`))
      const after = retryAfter(res, now())
      if (after > 120_000) throw (host.refused = new Refused(`asked to wait ${Math.round(after / 1000)}s`))
      if (after > 0) host.readyAt = now() + Math.max(host.gap, after)
      if (res.status === 503 && after > 0 && !retried) {
        retried = true
        continue
      }
      if (res.status !== 200) throw new Error(`HTTP ${res.status} for ${u.pathname}`)
      const body = await readBody(res)
      if (CHALLENGE.test(body)) throw (host.refused = new Refused('challenge page'))
      return body
    }
    throw new Error('too many redirects')
  }

  return (url, allowedHost, extra = {}) => {
    const host = hosts.get(allowedHost) ?? { queue: Promise.resolve(), readyAt: 0, gap: MIN_GAP }
    hosts.set(allowedHost, host)
    const result = host.queue.then(() => load(host, url, allowedHost, extra))
    host.queue = result.catch(() => {})
    return result
  }
}
