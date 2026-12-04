// The accounts and lists API (T-121). Runs on Cloudflare Workers with D1; tests and the browser tests run it on Node's SQLite.
// The site and the API are on different sites (github.io, workers.dev). Browsers such as Safari block cookies between
// those, so the session is a token the site sends in the Authorization header, kept in that browser's storage.
import { CATEGORIES } from '../shared/types.ts'

export interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>
}
export interface D1 {
  prepare(sql: string): D1Statement
  batch(statements: D1Statement[]): Promise<unknown[]>
}
export type Env = {
  DB: D1
  /** The site's address, ending in "/": login links open it, and only its origin may call the API. */
  SITE_URL: string
  /** The site's unlock code, given to logged-in accounts. */
  DATA_KEY: string
  /** For the owner's scripts and the scheduled run. */
  ADMIN_TOKEN: string
  RESEND_API_KEY?: string
  MAIL_FROM?: string
}
export type Deps = { now?: () => number; send?: (to: string, link: string, env: Env) => Promise<void> }

export type Item = { id: number; kind: 'part' | 'watch'; category: string; partId: string | null; query: string | null; label: string; target: number | null }
export type List = { id: number; name: string; items: Item[] }
export type AdminAccount = { id: number; email: string; webhook: string | null; lists: List[] }

const LINK_MINUTES = 15
const LINKS_PER_HOUR = 5
const SESSION_DAYS = 365
const MAX_LISTS = 50
const MAX_ITEMS = 500
const WEBHOOK = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d{5,30}\/[\w-]{20,100}$/
const PART_ID = /^[a-z0-9-]{4,64}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/

class Problem extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const bytesToHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const hash = async (token: string) => bytesToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
/** Same time whatever matches, so the admin token cannot be guessed a letter at a time. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hash(a), hash(b)])
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return diff === 0 && b.length > 0
}
export const normalEmail = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '')

/** Resend's API. Without a key no mail is sent: the owner makes links with "npm run accounts -- link". */
async function sendWithResend(to: string, link: string, env: Env): Promise<void> {
  if (!env.RESEND_API_KEY) return
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM ?? 'Part prices <onboarding@resend.dev>', to: [to], subject: 'Your login link for Part prices',
      text: `Open this link to log in to Part prices:\n\n${link}\n\nIt works once, within ${LINK_MINUTES} minutes. If you did not ask for it, ignore this email.`,
    }),
  })
  if (!res.ok) console.log(`login mail not sent: Resend answered ${res.status}`)
}

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > 10_000) throw new Problem(413, 'Too much data')
  try {
    const v = JSON.parse(text || '{}') as unknown
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  } catch { /* falls through */ }
  throw new Problem(400, 'Send JSON')
}
const text = (v: unknown, name: string, max: number): string => {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!s || s.length > max) throw new Problem(400, `${name} must be 1 to ${max} characters`)
  return s
}
const target = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 10_000_000) throw new Problem(400, 'The target is a whole number of cents, up to €100,000')
  return v as number
}

async function listsOf(db: D1, accountId: number): Promise<List[]> {
  const lists = (await db.prepare('SELECT id, name FROM list WHERE account_id = ? ORDER BY id').bind(accountId).all<{ id: number; name: string }>()).results
  const items = (await db.prepare(`SELECT i.id, i.list_id, i.kind, i.category, i.part_id, i.query, i.label, i.target FROM list_item i
    JOIN list l ON l.id = i.list_id WHERE l.account_id = ? ORDER BY i.id`).bind(accountId).all<{
    id: number; list_id: number; kind: 'part' | 'watch'; category: string; part_id: string | null; query: string | null; label: string; target: number | null
  }>()).results
  return lists.map((l) => ({
    ...l,
    items: items.filter((i) => i.list_id === l.id).map((i) => ({ id: i.id, kind: i.kind, category: i.category, partId: i.part_id, query: i.query, label: i.label, target: i.target })),
  }))
}

/** A list or item belongs to the account, or it does not exist as far as the caller can tell. */
async function ownList(db: D1, accountId: number, id: number) {
  const row = await db.prepare('SELECT id FROM list WHERE id = ? AND account_id = ?').bind(id, accountId).first<{ id: number }>()
  if (!row) throw new Problem(404, 'No such list')
}
async function ownItem(db: D1, accountId: number, id: number) {
  const row = await db.prepare('SELECT i.id FROM list_item i JOIN list l ON l.id = i.list_id WHERE i.id = ? AND l.account_id = ?')
    .bind(id, accountId).first<{ id: number }>()
  if (!row) throw new Problem(404, 'No such item')
}

async function makeLink(env: Env, accountId: number, now: number): Promise<string> {
  const token = newToken()
  await env.DB.prepare('INSERT INTO login_link (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await hash(token), accountId, new Date(now).toISOString(), new Date(now + LINK_MINUTES * 60_000).toISOString()).run()
  return `${env.SITE_URL}#/login/${token}`
}

async function signedIn(req: Request, env: Env, now: number): Promise<{ id: number; email: string; webhook: string | null; tokenHash: string }> {
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1]
  if (!token) throw new Problem(401, 'Not logged in')
  const tokenHash = await hash(token)
  const row = await env.DB.prepare(`SELECT a.id, a.email, a.webhook, s.last_seen FROM session s JOIN account a ON a.id = s.account_id
    WHERE s.token_hash = ? AND a.revoked_at IS NULL`).bind(tokenHash).first<{ id: number; email: string; webhook: string | null; last_seen: string }>()
  if (!row || now - Date.parse(row.last_seen) > SESSION_DAYS * 86_400_000) throw new Problem(401, 'Not logged in')
  // Written at most once an hour, so reading lists stays cheap.
  if (now - Date.parse(row.last_seen) > 3_600_000) {
    await env.DB.prepare('UPDATE session SET last_seen = ? WHERE token_hash = ?').bind(new Date(now).toISOString(), tokenHash).run()
  }
  return { id: row.id, email: row.email, webhook: row.webhook, tokenHash }
}

async function route(req: Request, env: Env, deps: Required<Deps>): Promise<unknown> {
  const url = new URL(req.url)
  const path = url.pathname.replace(/\/+$/, '')
  const method = req.method
  const now = deps.now()
  const db = env.DB

  // The owner's scripts and the scheduled run.
  if (path.startsWith('/admin/')) {
    const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await sameSecret(token, env.ADMIN_TOKEN))) throw new Problem(401, 'Not allowed')
    if (path === '/admin/accounts' && method === 'GET') {
      const accounts = (await db.prepare('SELECT id, email, webhook FROM account WHERE revoked_at IS NULL ORDER BY id').all<{ id: number; email: string; webhook: string | null }>()).results
      return { accounts: await Promise.all(accounts.map(async (a): Promise<AdminAccount> => ({ ...a, lists: await listsOf(db, a.id) }))) }
    }
    const b = await body(req)
    const email = normalEmail(b.email)
    if (!EMAIL.test(email)) throw new Problem(400, 'That is not an email address')
    if (path === '/admin/invite' && method === 'POST') {
      await db.prepare('INSERT INTO account (email, created_at) VALUES (?, ?) ON CONFLICT (email) DO UPDATE SET revoked_at = NULL')
        .bind(email, new Date(now).toISOString()).run()
      return { invited: email }
    }
    const account = await db.prepare('SELECT id FROM account WHERE email = ?').bind(email).first<{ id: number }>()
    if (!account) throw new Problem(404, 'No account has that email')
    if (path === '/admin/remove' && method === 'POST') {
      await db.batch([
        db.prepare('UPDATE account SET revoked_at = ? WHERE id = ?').bind(new Date(now).toISOString(), account.id),
        db.prepare('DELETE FROM session WHERE account_id = ?').bind(account.id),
        db.prepare('DELETE FROM login_link WHERE account_id = ?').bind(account.id),
      ])
      return { removed: email }
    }
    if (path === '/admin/link' && method === 'POST') return { link: await makeLink(env, account.id, now) }
    if (path === '/admin/webhook' && method === 'POST') {
      const webhook = b.webhook === null ? null : text(b.webhook, 'The webhook', 200)
      if (webhook !== null && !WEBHOOK.test(webhook)) throw new Problem(400, 'That is not a Discord webhook address')
      await db.prepare('UPDATE account SET webhook = ? WHERE id = ?').bind(webhook, account.id).run()
      return { ok: true }
    }
    throw new Problem(404, 'Not found')
  }

  if (path === '/login' && method === 'POST') {
    const mailReady = Boolean(env.RESEND_API_KEY) || deps.send !== sendWithResend
    const email = normalEmail((await body(req)).email)
    const account = EMAIL.test(email)
      ? await db.prepare('SELECT id FROM account WHERE email = ? AND revoked_at IS NULL').bind(email).first<{ id: number }>() : null
    // The answer is the same for any address, so it does not tell who is invited.
    if (account) {
      const recent = await db.prepare('SELECT count(*) AS n FROM login_link WHERE account_id = ? AND created_at > ?')
        .bind(account.id, new Date(now - 3_600_000).toISOString()).first<{ n: number }>()
      if ((recent?.n ?? 0) < LINKS_PER_HOUR && mailReady) await deps.send(email, await makeLink(env, account.id, now), env)
    }
    // Says whether mail can be sent at all, the same for any address, so the screen can tell people to ask the owner.
    return { sent: true, mail: mailReady }
  }

  if (path === '/session' && method === 'POST') {
    const token = (await body(req)).token
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) throw new Problem(400, 'That login link is not complete')
    const tokenHash = await hash(token)
    const link = await db.prepare(`SELECT l.account_id, l.expires_at, l.used_at, a.email FROM login_link l JOIN account a ON a.id = l.account_id
      WHERE l.token_hash = ? AND a.revoked_at IS NULL`).bind(tokenHash).first<{ account_id: number; expires_at: string; used_at: string | null; email: string }>()
    if (!link || link.used_at || Date.parse(link.expires_at) < now) throw new Problem(400, 'That login link has expired or was already used. Ask for a new one.')
    // Only one request can mark the link used, even if two arrive together.
    const used = await db.prepare('UPDATE login_link SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').bind(new Date(now).toISOString(), tokenHash).run()
    if (used.meta.changes !== 1) throw new Problem(400, 'That login link has expired or was already used. Ask for a new one.')
    const session = newToken()
    const at = new Date(now).toISOString()
    await db.prepare('INSERT INTO session (token_hash, account_id, created_at, last_seen) VALUES (?, ?, ?, ?)').bind(await hash(session), link.account_id, at, at).run()
    return { session, email: link.email, dataKey: env.DATA_KEY }
  }

  const me = await signedIn(req, env, now)
  if (path === '/me' && method === 'GET') return { email: me.email, dataKey: env.DATA_KEY, webhook: me.webhook !== null }
  if (path === '/me' && method === 'PATCH') {
    const b = await body(req)
    const webhook = b.webhook === null || b.webhook === '' ? null : text(b.webhook, 'The webhook', 200)
    if (webhook !== null && !WEBHOOK.test(webhook)) throw new Problem(400, 'That is not a Discord webhook address. Copy it from the channel\'s Integrations settings.')
    await db.prepare('UPDATE account SET webhook = ? WHERE id = ?').bind(webhook, me.id).run()
    return { webhook: webhook !== null }
  }
  if (path === '/logout' && method === 'POST') {
    await db.prepare('DELETE FROM session WHERE token_hash = ?').bind(me.tokenHash).run()
    return { ok: true }
  }
  if (path === '/lists' && method === 'GET') return { lists: await listsOf(db, me.id) }
  if (path === '/lists' && method === 'POST') {
    const name = text((await body(req)).name, 'A list name', 60)
    const count = await db.prepare('SELECT count(*) AS n FROM list WHERE account_id = ?').bind(me.id).first<{ n: number }>()
    if ((count?.n ?? 0) >= MAX_LISTS) throw new Problem(400, `You can keep up to ${MAX_LISTS} lists`)
    const r = await db.prepare('INSERT INTO list (account_id, name, created_at) VALUES (?, ?, ?)').bind(me.id, name, new Date(now).toISOString()).run()
    return { id: r.meta.last_row_id }
  }
  const listMatch = path.match(/^\/lists\/(\d{1,12})(\/items)?$/)
  if (listMatch) {
    const id = Number(listMatch[1])
    await ownList(db, me.id, id)
    if (!listMatch[2] && method === 'PATCH') {
      await db.prepare('UPDATE list SET name = ? WHERE id = ?').bind(text((await body(req)).name, 'A list name', 60), id).run()
      return { ok: true }
    }
    if (!listMatch[2] && method === 'DELETE') {
      await db.batch([db.prepare('DELETE FROM list_item WHERE list_id = ?').bind(id), db.prepare('DELETE FROM list WHERE id = ?').bind(id)])
      return { ok: true }
    }
    if (listMatch[2] && method === 'POST') {
      const b = await body(req)
      const kind = b.kind
      const category = b.category
      if (kind !== 'part' && kind !== 'watch') throw new Problem(400, 'An item is a part or a watch')
      if (typeof category !== 'string' || !(CATEGORIES as readonly string[]).includes(category)) throw new Problem(400, 'Unknown category')
      const partId = kind === 'part' ? b.partId : null
      if (kind === 'part' && (typeof partId !== 'string' || !PART_ID.test(partId))) throw new Problem(400, 'Unknown part')
      const query = kind === 'watch' ? (typeof b.query === 'string' ? b.query.replace(/^\?/, '').slice(0, 2000) : '') : null
      const count = await db.prepare('SELECT count(*) AS n FROM list_item i JOIN list l ON l.id = i.list_id WHERE l.account_id = ?').bind(me.id).first<{ n: number }>()
      if ((count?.n ?? 0) >= MAX_ITEMS) throw new Problem(400, `You can track up to ${MAX_ITEMS} items`)
      const r = await db.prepare(`INSERT INTO list_item (list_id, kind, category, part_id, query, label, target, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (list_id, part_id) DO UPDATE SET target = excluded.target, label = excluded.label`)
        .bind(id, kind, category, partId, query, text(b.label, 'A label', 200), target(b.target), new Date(now).toISOString()).run()
      return { id: r.meta.last_row_id }
    }
  }
  const itemMatch = path.match(/^\/items\/(\d{1,12})$/)
  if (itemMatch) {
    const id = Number(itemMatch[1])
    await ownItem(db, me.id, id)
    if (method === 'PATCH') {
      const b = await body(req)
      if ('target' in b) await db.prepare('UPDATE list_item SET target = ? WHERE id = ?').bind(target(b.target), id).run()
      if ('label' in b) await db.prepare('UPDATE list_item SET label = ? WHERE id = ?').bind(text(b.label, 'A label', 200), id).run()
      return { ok: true }
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM list_item WHERE id = ?').bind(id).run()
      return { ok: true }
    }
  }
  throw new Problem(404, 'Not found')
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const origin = req.headers.get('origin')
  const site = new URL(env.SITE_URL).origin
  const cors: Record<string, string> = origin === site ? {
    'access-control-allow-origin': site, 'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE', 'access-control-max-age': '86400', vary: 'origin',
  } : {}
  const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors },
  })
  // Browsers on any other site are refused; the owner's scripts send no origin.
  if (origin && origin !== site) return reply(403, { error: 'Not allowed from this site' })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  try {
    return reply(200, await route(req, env, { now: deps.now ?? Date.now, send: deps.send ?? sendWithResend }))
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { error: e.message })
    console.log(`error: ${(e as Error).message}`)
    return reply(500, { error: 'Something went wrong' })
  }
}
