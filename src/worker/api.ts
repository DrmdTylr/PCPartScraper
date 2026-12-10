// The accounts and lists API (T-121, T-148: username and password, anyone may sign up). Runs on Cloudflare Workers with D1; tests and the browser tests run it on Node's SQLite.
// The site and the API are on different sites (github.io, workers.dev). Browsers such as Safari block cookies between
// those, so the session is a token the site sends in the Authorization header, kept in that browser's storage.
import { alertsMember, discordApi, hiddenFor, P, setShown, SHARED_CHANNELS, type Channel } from '../discord/rest.ts'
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
  /** The site's address, ending in "/": only its origin may call the API from a browser. */
  SITE_URL: string
  /** The site's unlock code, given to logged-in accounts. */
  DATA_KEY: string
  /** For the owner's scripts and the scheduled run. */
  ADMIN_TOKEN: string
  /** The owner account's username: the one account that features builds and holds the template builds (T-186). */
  OWNER?: string
  /** The bot that hides and shows shared channels for a person (T-198); without these, the site says it cannot. */
  DISCORD_BOT_TOKEN?: string
  DISCORD_GUILD_ID?: string
}
/** now: for tests. iterations: fewer in tests, so they stay fast. discord: Discord's fetch, for tests. */
export type Deps = { now?: () => number; iterations?: number; discord?: typeof fetch }

export type Item = { id: number; kind: 'part' | 'watch'; category: string; partId: string | null; query: string | null; label: string; target: number | null }
export type List = { id: number; name: string; items: Item[] }
/** quantity: two of one drive count twice. shop: the shop the part is pinned to, or null for the cheapest. */
export type BuildItem = { id: number; category: string; partId: string; label: string; quantity: number; shop: string | null }
/**
 * target: euro cents, or null. shared: when the owner put it in All Builds (T-165), or null while it is theirs alone.
 * image: when its picture was last changed (it is fetched from /builds/<id>/image?v=<image>), or null with none.
 * votes: how many others voted for it. featured: when the owner account featured it (T-186), or null.
 * description: the owner's words about it (T-304), or null with none.
 */
export type Build = { id: number; name: string; target: number | null; shared: string | null; image: string | null; votes: number; featured: string | null; description: string | null; items: BuildItem[] }
/** A template build the scheduled run sends: its budget in euro cents, its name and the builder's parts. */
export type Template = { budget: number; name: string; items: Omit<BuildItem, 'id'>[] }
/** A build in All Builds: whose it is, and whether the reader voted for it. */
export type SharedBuild = Build & { owner: string; mine: boolean; voted: boolean }
/** A person's own alert settings (T-198): each kind on or off, and the % that sets it off. */
export type AlertPrefs = { parts: { on: boolean; pct: number }; builds: { on: boolean; pct: number } }
export const DEFAULT_PREFS: AlertPrefs = { parts: { on: true, pct: 5 }, builds: { on: true, pct: 5 } }
/** The shared channels as one person sees them; null when the site cannot change them, with why. */
export type Notifications = AlertPrefs & { channels: { name: string; label: string; shown: boolean }[] | null; why?: string }
/** builds: absent from a Worker older than builds (T-139). alerts: absent from one older than T-198. */
export type AdminAccount = { id: number; username: string; webhook: string | null; lists: List[]; builds?: Build[]; alerts?: AlertPrefs }

/** Cloudflare Workers allow at most 100,000 PBKDF2 iterations. */
const ITERATIONS = 100_000
const WRONG_PER_15_MIN = 10
const SIGNUPS_PER_HOUR = 5
const SESSION_DAYS = 365
const MAX_LISTS = 50
const MAX_ITEMS = 500
const MAX_BUILDS = 50
const MAX_BUILD_ITEMS = 40
/** A build's description (T-304): a few paragraphs at most. */
const MAX_DESCRIPTION = 2000
/** The site sends pictures as JPEGs of at most 1600 pixels a side; this leaves room for a detailed one. */
const MAX_IMAGE_BYTES = 800_000
const MAX_SHARED = 500
const MAX_TEMPLATES = 20
/** Slots that take several parts; in the rest, a new part takes the place of the one there. */
const MANY = new Set(['ram', 'storage'])
const SHOP_ID = /^[a-z0-9-]{2,40}$/
const WEBHOOK = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d{5,30}\/[\w-]{20,100}$/
const PART_ID = /^[a-z0-9-]{4,64}$/
const USERNAME = /^[A-Za-z0-9_.-]{3,30}$/

class Problem extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type PrefRow = { deal_pct: number; build_pct: number; parts_on: number; builds_on: number; discord_user: string | null }
async function prefsOf(db: D1, accountId: number): Promise<AlertPrefs & { discordUser: string | null }> {
  const r = await db.prepare('SELECT deal_pct, build_pct, parts_on, builds_on, discord_user FROM alert_pref WHERE account_id = ?').bind(accountId).first<PrefRow>()
  if (!r) return { ...DEFAULT_PREFS, discordUser: null }
  return { parts: { on: r.parts_on === 1, pct: r.deal_pct }, builds: { on: r.builds_on === 1, pct: r.build_pct }, discordUser: r.discord_user }
}
/** Saves who a person's #alerts channel is for: the signup check and the owner's "npm run discord -- person" call this. */
export const saveDiscordUser = (db: D1, accountId: number, userId: string | null) =>
  db.prepare('INSERT INTO alert_pref (account_id, discord_user) VALUES (?, ?) ON CONFLICT (account_id) DO UPDATE SET discord_user = excluded.discord_user').bind(accountId, userId).run()
const DISCORD_ID = /^\d{17,20}$/
const pct = (v: unknown, name: string): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 90) throw new Problem(400, `${name} must be a whole number from 1 to 90`)
  return v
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
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}
export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(await derive(password, salt, iterations))}`
}
export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, salt, want] = stored.split('$')
  if (kind !== 'pbkdf2-sha256' || !n || !salt || !want) return false
  const got = b64(await derive(password, unb64(salt), Number(n)))
  let diff = got.length ^ want.length
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i)
  return diff === 0
}
/** Made once, so a wrong username takes as long as a wrong password and does not tell which names exist. */
let dummy: Promise<string> | null = null

const username = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!USERNAME.test(s)) throw new Problem(400, 'A username is 3 to 30 letters, numbers, dots, dashes or underscores')
  return s
}
const password = (v: unknown): string => {
  if (typeof v !== 'string' || v.length < 8 || v.length > 200) throw new Problem(400, 'A password is 8 to 200 characters')
  return v
}

async function newSession(db: D1, accountId: number, now: number): Promise<string> {
  const session = newToken()
  const at = new Date(now).toISOString()
  await db.prepare('INSERT INTO session (token_hash, account_id, created_at, last_seen) VALUES (?, ?, ?, ?)').bind(await hash(session), accountId, at, at).run()
  return session
}
async function attempts(db: D1, key: string, since: number): Promise<number> {
  return (await db.prepare('SELECT count(*) AS n FROM attempt WHERE key = ? AND at > ?').bind(key, new Date(since).toISOString()).first<{ n: number }>())?.n ?? 0
}
const note = (db: D1, key: string, now: number) => db.prepare('INSERT INTO attempt (key, at) VALUES (?, ?)').bind(key, new Date(now).toISOString()).run()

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

type BuildRow = { id: number; name: string; target: number | null; shared: string | null; image: string | null; votes: number; featured: string | null; description: string | null }
const BUILD_COLUMNS = `b.id, b.name, b.target, s.shared_at AS shared, g.updated_at AS image,
  (SELECT count(*) FROM build_vote v WHERE v.build_id = b.id) AS votes, f.featured_at AS featured, n.description
  FROM build b LEFT JOIN build_share s ON s.build_id = b.id LEFT JOIN build_image g ON g.build_id = b.id LEFT JOIN build_feature f ON f.build_id = b.id
  LEFT JOIN build_note n ON n.build_id = b.id`

async function itemsOf<T extends BuildRow>(db: D1, builds: T[]): Promise<(T & { items: BuildItem[] })[]> {
  if (!builds.length) return []
  // One query for every build's parts; D1 takes up to 100 values in one statement, so the ids go in as JSON.
  const items = (await db.prepare(`SELECT id, build_id, category, part_id, label, quantity, shop FROM build_item
    WHERE build_id IN (SELECT value FROM json_each(?)) ORDER BY id`).bind(JSON.stringify(builds.map((b) => b.id))).all<{
    id: number; build_id: number; category: string; part_id: string; label: string; quantity: number; shop: string | null
  }>()).results
  return builds.map((b) => ({
    ...b,
    items: items.filter((i) => i.build_id === b.id).map((i) => ({ id: i.id, category: i.category, partId: i.part_id, label: i.label, quantity: i.quantity, shop: i.shop })),
  }))
}
async function buildsOf(db: D1, accountId: number): Promise<Build[]> {
  return itemsOf(db, (await db.prepare(`SELECT ${BUILD_COLUMNS} WHERE b.account_id = ? ORDER BY b.id`).bind(accountId).all<BuildRow>()).results)
}
/** Every shared build of an account still invited, newest first. */
async function sharedBuilds(db: D1, readerId: number): Promise<SharedBuild[]> {
  const rows = (await db.prepare(`SELECT a.username AS owner, b.account_id, b.id, b.name, b.target, s.shared_at AS shared, g.updated_at AS image,
    (SELECT count(*) FROM build_vote v WHERE v.build_id = b.id) AS votes, f.featured_at AS featured, n.description
    FROM build b JOIN build_share s ON s.build_id = b.id LEFT JOIN build_image g ON g.build_id = b.id LEFT JOIN build_feature f ON f.build_id = b.id
    LEFT JOIN build_note n ON n.build_id = b.id JOIN account a ON a.id = b.account_id
    WHERE a.revoked_at IS NULL ORDER BY s.shared_at DESC, b.id DESC LIMIT ?`).bind(MAX_SHARED).all<BuildRow & { owner: string; account_id: number }>()).results
  const voted = new Set((await db.prepare('SELECT build_id FROM build_vote WHERE account_id = ?').bind(readerId).all<{ build_id: number }>()).results.map((v) => v.build_id))
  return (await itemsOf(db, rows)).map(({ account_id, ...b }) => ({ ...b, mine: account_id === readerId, voted: voted.has(b.id) }))
}
async function ownBuild(db: D1, accountId: number, id: number) {
  const row = await db.prepare('SELECT id FROM build WHERE id = ? AND account_id = ?').bind(id, accountId).first<{ id: number }>()
  if (!row) throw new Problem(404, 'No such build')
}
/** A build its owner shares, from an account still invited: others may see and copy it. */
async function sharedBuild(db: D1, id: number) {
  const row = await db.prepare(`SELECT b.id FROM build b JOIN build_share s ON s.build_id = b.id JOIN account a ON a.id = b.account_id
    WHERE b.id = ? AND a.revoked_at IS NULL`).bind(id).first<{ id: number }>()
  if (!row) throw new Problem(404, 'No such build')
}
const isOwner = (env: Env, username: string) => !!env.OWNER && env.OWNER.toLowerCase() === username.toLowerCase()
const buildItem = (v: unknown): Omit<BuildItem, 'id'> => {
  const i = (v ?? {}) as Record<string, unknown>
  if (typeof i.category !== 'string' || !(CATEGORIES as readonly string[]).includes(i.category)) throw new Problem(400, 'Unknown category')
  if (typeof i.partId !== 'string' || !PART_ID.test(i.partId)) throw new Problem(400, 'Unknown part')
  return { category: i.category, partId: i.partId, label: text(i.label, 'A label', 200), quantity: quantity(i.quantity), shop: pinned(i.shop) }
}
const template = (v: unknown): Template => {
  const t = (v ?? {}) as Record<string, unknown>
  const budget = target(t.budget)
  if (budget === null) throw new Problem(400, 'A template needs a budget')
  if (!Array.isArray(t.items) || t.items.length > MAX_BUILD_ITEMS) throw new Problem(400, `A build holds up to ${MAX_BUILD_ITEMS} parts`)
  const items = t.items.map(buildItem)
  if (new Set(items.map((i) => i.partId)).size !== items.length) throw new Problem(400, 'A part is there twice')
  return { budget, name: text(t.name, 'A build name', 60), items }
}

async function ownBuildItem(db: D1, accountId: number, id: number) {
  const row = await db.prepare('SELECT i.id FROM build_item i JOIN build b ON b.id = i.build_id WHERE i.id = ? AND b.account_id = ?')
    .bind(id, accountId).first<{ id: number }>()
  if (!row) throw new Problem(404, 'No such part in your builds')
}
const quantity = (v: unknown): number => {
  if (v === undefined || v === null) return 1
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 16) throw new Problem(400, 'The quantity is a whole number from 1 to 16')
  return v as number
}
const pinned = (v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string' || !SHOP_ID.test(v)) throw new Problem(400, 'Unknown shop')
  return v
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

async function signedIn(req: Request, env: Env, now: number): Promise<{ id: number; username: string; webhook: string | null; tokenHash: string }> {
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1]
  if (!token) throw new Problem(401, 'Not logged in')
  const tokenHash = await hash(token)
  const row = await env.DB.prepare(`SELECT a.id, a.username, a.webhook, s.last_seen FROM session s JOIN account a ON a.id = s.account_id
    WHERE s.token_hash = ? AND a.revoked_at IS NULL`).bind(tokenHash).first<{ id: number; username: string; webhook: string | null; last_seen: string }>()
  if (!row || now - Date.parse(row.last_seen) > SESSION_DAYS * 86_400_000) throw new Problem(401, 'Not logged in')
  // Written at most once an hour, so reading lists stays cheap.
  if (now - Date.parse(row.last_seen) > 3_600_000) {
    await env.DB.prepare('UPDATE session SET last_seen = ? WHERE token_hash = ?').bind(new Date(now).toISOString(), tokenHash).run()
  }
  return { id: row.id, username: row.username, webhook: row.webhook, tokenHash }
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
      const accounts = (await db.prepare('SELECT id, username, webhook FROM account WHERE revoked_at IS NULL ORDER BY id').all<{ id: number; username: string; webhook: string | null }>()).results
      return { accounts: await Promise.all(accounts.map(async (a): Promise<AdminAccount> => {
        const { discordUser: _, ...alerts } = await prefsOf(db, a.id)
        return { ...a, lists: await listsOf(db, a.id), builds: await buildsOf(db, a.id), alerts }
      })) }
    }
    // A budget's featured build gets its picture (T-317); the next run keeps it, as the build stays the same.
    const templateImage = path.match(/^\/admin\/templates\/(\d{1,9})\/image$/)
    if (templateImage && method === 'PUT') {
      const row = await db.prepare('SELECT build_id FROM build_template WHERE budget = ?').bind(Number(templateImage[1])).first<{ build_id: number }>()
      if (!row) throw new Problem(404, 'No template build has that budget')
      return { image: await savePicture(db, req, row.build_id, now) }
    }
    const b = await body(req)
    if (path === '/admin/templates' && method === 'POST') return { builds: await saveTemplates(db, env, b.templates, now) }
    const name = username(b.username)
    const account = await db.prepare('SELECT id FROM account WHERE username = ?').bind(name).first<{ id: number }>()
    if (!account) throw new Problem(404, 'No account has that username')
    if (path === '/admin/remove' && method === 'POST') {
      await db.batch([
        db.prepare('UPDATE account SET revoked_at = ? WHERE id = ?').bind(new Date(now).toISOString(), account.id),
        db.prepare('DELETE FROM session WHERE account_id = ?').bind(account.id),
      ])
      return { removed: name }
    }
    if (path === '/admin/restore' && method === 'POST') {
      await db.prepare('UPDATE account SET revoked_at = NULL WHERE id = ?').bind(account.id).run()
      return { restored: name }
    }
    if (path === '/admin/password' && method === 'POST') {
      // A reset logs the account out everywhere.
      await db.batch([
        db.prepare('UPDATE account SET password_hash = ? WHERE id = ?').bind(await hashPassword(password(b.password), deps.iterations), account.id),
        db.prepare('DELETE FROM session WHERE account_id = ?').bind(account.id),
      ])
      return { ok: true }
    }
    if (path === '/admin/webhook' && method === 'POST') {
      const webhook = b.webhook === null ? null : text(b.webhook, 'The webhook', 200)
      if (webhook !== null && !WEBHOOK.test(webhook)) throw new Problem(400, 'That is not a Discord webhook address')
      await db.prepare('UPDATE account SET webhook = ? WHERE id = ?').bind(webhook, account.id).run()
      if (typeof b.discordUser === 'string' && DISCORD_ID.test(b.discordUser)) await saveDiscordUser(db, account.id, b.discordUser)
      return { ok: true }
    }
    throw new Problem(404, 'Not found')
  }

  if (path === '/signup' && method === 'POST') {
    const b = await body(req)
    const name = username(b.username)
    const secret = password(b.password)
    const ip = `signup:${req.headers.get('cf-connecting-ip') ?? 'local'}`
    if (await attempts(db, ip, now - 3_600_000) >= SIGNUPS_PER_HOUR) throw new Problem(429, 'Too many sign-ups from here. Try again in an hour.')
    if (await db.prepare('SELECT id FROM account WHERE username = ?').bind(name).first()) throw new Problem(409, 'That username is taken')
    const r = await db.prepare('INSERT INTO account (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT (username) DO NOTHING')
      .bind(name, await hashPassword(secret, deps.iterations), new Date(now).toISOString()).run()
    if (r.meta.changes !== 1) throw new Problem(409, 'That username is taken')
    await note(db, ip, now)
    return { session: await newSession(db, r.meta.last_row_id, now), username: name, dataKey: env.DATA_KEY }
  }

  if (path === '/login' && method === 'POST') {
    const b = await body(req)
    const name = typeof b.username === 'string' ? b.username.trim().slice(0, 30) : ''
    const secret = typeof b.password === 'string' ? b.password.slice(0, 200) : ''
    const key = `login:${name.toLowerCase()}`
    if (await attempts(db, key, now - 15 * 60_000) >= WRONG_PER_15_MIN) throw new Problem(429, 'Too many wrong passwords for this username. Try again in 15 minutes.')
    const account = await db.prepare('SELECT id, username, password_hash FROM account WHERE username = ? AND revoked_at IS NULL').bind(name)
      .first<{ id: number; username: string; password_hash: string }>()
    dummy ??= hashPassword('not a password', deps.iterations)
    const ok = await checkPassword(secret, account?.password_hash ?? await dummy)
    if (!account || !ok) {
      await note(db, key, now)
      throw new Problem(401, 'Wrong username or password')
    }
    return { session: await newSession(db, account.id, now), username: account.username, dataKey: env.DATA_KEY }
  }

  const me = await signedIn(req, env, now)
  if (path === '/me' && method === 'GET') return { username: me.username, dataKey: env.DATA_KEY, webhook: me.webhook !== null, owner: isOwner(env, me.username) }
  if (path === '/me/password' && method === 'POST') {
    const b = await body(req)
    const stored = await db.prepare('SELECT password_hash FROM account WHERE id = ?').bind(me.id).first<{ password_hash: string }>()
    if (!stored || !(await checkPassword(typeof b.current === 'string' ? b.current : '', stored.password_hash))) throw new Problem(400, 'Your current password is not right')
    // Other browsers are logged out; this one stays in.
    await db.batch([
      db.prepare('UPDATE account SET password_hash = ? WHERE id = ?').bind(await hashPassword(password(b.password), deps.iterations), me.id),
      db.prepare('DELETE FROM session WHERE account_id = ? AND token_hash != ?').bind(me.id, me.tokenHash),
    ])
    return { ok: true }
  }
  if (path === '/me' && method === 'PATCH') {
    const b = await body(req)
    const webhook = b.webhook === null || b.webhook === '' ? null : text(b.webhook, 'The webhook', 200)
    if (webhook !== null && !WEBHOOK.test(webhook)) throw new Problem(400, 'That is not a Discord webhook address. Copy it from the channel\'s Integrations settings.')
    await db.prepare('UPDATE account SET webhook = ? WHERE id = ?').bind(webhook, me.id).run()
    return { webhook: webhook !== null }
  }
  if (path === '/me/notifications' && (method === 'GET' || method === 'PATCH')) return notifications(req, env, deps, me, method === 'PATCH')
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

  // Builds (T-139).
  if (path === '/builds' && method === 'GET') return { builds: await buildsOf(db, me.id) }
  if (path === '/builds' && method === 'POST') {
    const b = await body(req)
    const count = await db.prepare('SELECT count(*) AS n FROM build WHERE account_id = ?').bind(me.id).first<{ n: number }>()
    if ((count?.n ?? 0) >= MAX_BUILDS) throw new Problem(400, `You can keep up to ${MAX_BUILDS} builds`)
    const r = await db.prepare('INSERT INTO build (account_id, name, target, created_at) VALUES (?, ?, ?, ?)')
      .bind(me.id, text(b.name, 'A build name', 60), target(b.target), new Date(now).toISOString()).run()
    return { id: r.meta.last_row_id }
  }
  // All Builds (T-165): every account's shared builds, their pictures and votes.
  if (path === '/shared-builds' && method === 'GET') return { builds: await sharedBuilds(db, me.id) }
  const imageMatch = path.match(/^\/builds\/(\d{1,12})\/image$/)
  if (imageMatch && method === 'GET') {
    // Its owner's own, or shared by an account still invited; to anyone else there is no such picture.
    const row = await db.prepare(`SELECT g.data FROM build_image g JOIN build b ON b.id = g.build_id JOIN account a ON a.id = b.account_id
      WHERE g.build_id = ? AND (b.account_id = ? OR (a.revoked_at IS NULL AND EXISTS (SELECT 1 FROM build_share s WHERE s.build_id = b.id)))`)
      .bind(Number(imageMatch[1]), me.id).first<{ data: Uint8Array | ArrayBuffer | number[] }>()
    if (!row) throw new Problem(404, 'No such picture')
    // D1 gives a BLOB as an array of numbers; Node's SQLite as bytes.
    const bytes = new Uint8Array(row.data)
    // Its address changes with each new picture (?v=), so the browser may keep it.
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
  }
  if (imageMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(imageMatch[1])
    await ownBuild(db, me.id, id)
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM build_image WHERE build_id = ?').bind(id).run()
      return { image: null }
    }
    return { image: await savePicture(db, req, id, now) }
  }
  const voteMatch = path.match(/^\/builds\/(\d{1,12})\/vote$/)
  if (voteMatch && (method === 'POST' || method === 'DELETE')) {
    const id = Number(voteMatch[1])
    const build = await db.prepare(`SELECT b.account_id FROM build b JOIN build_share s ON s.build_id = b.id JOIN account a ON a.id = b.account_id
      WHERE b.id = ? AND a.revoked_at IS NULL`).bind(id).first<{ account_id: number }>()
    if (!build) throw new Problem(404, 'No such build')
    if (build.account_id === me.id) throw new Problem(400, 'You cannot vote for your own build')
    if (method === 'POST') {
      await db.prepare('INSERT INTO build_vote (build_id, account_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(id, me.id, new Date(now).toISOString()).run()
    } else await db.prepare('DELETE FROM build_vote WHERE build_id = ? AND account_id = ?').bind(id, me.id).run()
    const votes = await db.prepare('SELECT count(*) AS n FROM build_vote WHERE build_id = ?').bind(id).first<{ n: number }>()
    return { votes: votes?.n ?? 0, voted: method === 'POST' }
  }
  const featureMatch = path.match(/^\/builds\/(\d{1,12})\/feature$/)
  if (featureMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(featureMatch[1])
    await sharedBuild(db, id)
    if (!isOwner(env, me.username)) throw new Problem(403, 'Only the site owner features builds')
    if (method === 'DELETE') await db.prepare('DELETE FROM build_feature WHERE build_id = ?').bind(id).run()
    else await db.prepare('INSERT INTO build_feature (build_id, featured_at) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(id, new Date(now).toISOString()).run()
    return { ok: true }
  }
  const buildMatch = path.match(/^\/builds\/(\d{1,12})(\/items|\/copy)?$/)
  if (buildMatch) {
    const id = Number(buildMatch[1])
    // Anyone may copy a shared build (T-185); everything else is the owner's alone.
    if (buildMatch[2] === '/copy' && method === 'POST') await sharedBuild(db, id).catch(() => ownBuild(db, me.id, id))
    else await ownBuild(db, me.id, id)
    if (!buildMatch[2] && method === 'PATCH') {
      const b = await body(req)
      if ('name' in b) await db.prepare('UPDATE build SET name = ? WHERE id = ?').bind(text(b.name, 'A build name', 60), id).run()
      if ('target' in b) await db.prepare('UPDATE build SET target = ? WHERE id = ?').bind(target(b.target), id).run()
      // The description (T-304): empty removes it.
      if ('description' in b) {
        if (b.description !== null && typeof b.description !== 'string') throw new Problem(400, 'A description is text')
        const words = (b.description ?? '').trim()
        if (words.length > MAX_DESCRIPTION) throw new Problem(400, `A description must be up to ${MAX_DESCRIPTION} characters`)
        if (words) await db.prepare('INSERT INTO build_note (build_id, description) VALUES (?, ?) ON CONFLICT (build_id) DO UPDATE SET description = excluded.description').bind(id, words).run()
        else await db.prepare('DELETE FROM build_note WHERE build_id = ?').bind(id).run()
      }
      if ('shared' in b) {
        if (typeof b.shared !== 'boolean') throw new Problem(400, 'Shared is true or false')
        if (b.shared) await db.prepare('INSERT INTO build_share (build_id, shared_at) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(id, new Date(now).toISOString()).run()
        else await db.batch([db.prepare('DELETE FROM build_share WHERE build_id = ?').bind(id), db.prepare('DELETE FROM build_feature WHERE build_id = ?').bind(id)])
      }
      return { ok: true }
    }
    if (!buildMatch[2] && method === 'DELETE') {
      await db.batch([db.prepare('DELETE FROM build_item WHERE build_id = ?').bind(id), db.prepare('DELETE FROM build WHERE id = ?').bind(id)])
      return { ok: true }
    }
    if (buildMatch[2] === '/copy' && method === 'POST') {
      const b = await body(req)
      const count = await db.prepare('SELECT count(*) AS n FROM build WHERE account_id = ?').bind(me.id).first<{ n: number }>()
      if ((count?.n ?? 0) >= MAX_BUILDS) throw new Problem(400, `You can keep up to ${MAX_BUILDS} builds`)
      const from = await db.prepare('SELECT name, target FROM build WHERE id = ?').bind(id).first<{ name: string; target: number | null }>()
      const name = b.name === undefined ? `Copy of ${from!.name}`.slice(0, 60) : text(b.name, 'A build name', 60)
      const at = new Date(now).toISOString()
      const r = await db.prepare('INSERT INTO build (account_id, name, target, created_at) VALUES (?, ?, ?, ?)').bind(me.id, name, from!.target, at).run()
      await db.prepare(`INSERT INTO build_item (build_id, category, part_id, label, quantity, shop, created_at)
        SELECT ?, category, part_id, label, quantity, shop, ? FROM build_item WHERE build_id = ? ORDER BY id`).bind(r.meta.last_row_id, at, id).run()
      await db.prepare('INSERT INTO build_note (build_id, description) SELECT ?, description FROM build_note WHERE build_id = ?').bind(r.meta.last_row_id, id).run()
      return { id: r.meta.last_row_id }
    }
    if (buildMatch[2] === '/items' && method === 'POST') {
      const b = await body(req)
      const category = b.category
      if (typeof category !== 'string' || !(CATEGORIES as readonly string[]).includes(category)) throw new Problem(400, 'Unknown category')
      if (typeof b.partId !== 'string' || !PART_ID.test(b.partId)) throw new Problem(400, 'Unknown part')
      const label = text(b.label, 'A label', 200)
      const shop = pinned(b.shop)
      const there = await db.prepare('SELECT id, quantity FROM build_item WHERE build_id = ? AND part_id = ?').bind(id, b.partId).first<{ id: number; quantity: number }>()
      // The same memory kit or drive again is one more of it; the CPU, board or case already there stays as it is.
      if (there) {
        if (MANY.has(category) && there.quantity < 16) await db.prepare('UPDATE build_item SET quantity = quantity + 1 WHERE id = ?').bind(there.id).run()
        return { id: there.id }
      }
      const count = await db.prepare('SELECT count(*) AS n FROM build_item WHERE build_id = ?').bind(id).first<{ n: number }>()
      if ((count?.n ?? 0) >= MAX_BUILD_ITEMS) throw new Problem(400, `A build holds up to ${MAX_BUILD_ITEMS} parts`)
      const insert = db.prepare('INSERT INTO build_item (build_id, category, part_id, label, quantity, shop, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, category, b.partId, label, quantity(b.quantity), shop, new Date(now).toISOString())
      // One CPU, cooler, board, card, case and supply: a new one takes the place of the old.
      if (!MANY.has(category)) await db.batch([db.prepare('DELETE FROM build_item WHERE build_id = ? AND category = ?').bind(id, category), insert])
      else await insert.run()
      const row = await db.prepare('SELECT id FROM build_item WHERE build_id = ? AND part_id = ?').bind(id, b.partId).first<{ id: number }>()
      return { id: row!.id }
    }
  }
  const buildItemMatch = path.match(/^\/build-items\/(\d{1,12})$/)
  if (buildItemMatch) {
    const id = Number(buildItemMatch[1])
    await ownBuildItem(db, me.id, id)
    if (method === 'PATCH') {
      const b = await body(req)
      if ('quantity' in b) await db.prepare('UPDATE build_item SET quantity = ? WHERE id = ?').bind(quantity(b.quantity), id).run()
      if ('shop' in b) await db.prepare('UPDATE build_item SET shop = ? WHERE id = ?').bind(pinned(b.shop), id).run()
      return { ok: true }
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM build_item WHERE id = ?').bind(id).run()
      return { ok: true }
    }
  }
  throw new Problem(404, 'Not found')
}

/** Stores the request's JPEG as the build's picture; returns when it was set. */
async function savePicture(db: D1, req: Request, id: number, now: number): Promise<string> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) throw new Problem(413, 'That picture is too big')
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.length > MAX_IMAGE_BYTES) throw new Problem(413, 'That picture is too big')
  // The site always sends a JPEG it made itself; anything else is refused, so nothing but a picture is ever served.
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Problem(400, 'Send the picture as a JPEG')
  const at = new Date(now).toISOString()
  await db.prepare(`INSERT INTO build_image (build_id, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT (build_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).bind(id, bytes.buffer, at).run()
  return at
}

/**
 * The template builds (T-186): for each budget, the owner account's build for it gets the builder's parts and name, and
 * stays shared and featured. A build the owner deleted is made again. Returns the builds' ids by budget.
 */
async function saveTemplates(db: D1, env: Env, list: unknown, now: number): Promise<Record<number, number>> {
  if (!Array.isArray(list) || list.length > MAX_TEMPLATES) throw new Problem(400, `Send up to ${MAX_TEMPLATES} templates`)
  const templates = list.map(template)
  const owner = env.OWNER && await db.prepare('SELECT id FROM account WHERE username = ? COLLATE NOCASE AND revoked_at IS NULL').bind(env.OWNER).first<{ id: number }>()
  if (!owner) throw new Problem(404, 'The owner account does not exist')
  const at = new Date(now).toISOString()
  const out: Record<number, number> = {}
  for (const t of templates) {
    let id = (await db.prepare('SELECT build_id FROM build_template WHERE budget = ?').bind(t.budget).first<{ build_id: number }>())?.build_id
    if (id === undefined) {
      const r = await db.prepare('INSERT INTO build (account_id, name, target, created_at) VALUES (?, ?, ?, ?)').bind(owner.id, t.name, t.budget, at).run()
      id = r.meta.last_row_id
      await db.prepare('INSERT INTO build_template (build_id, budget) VALUES (?, ?)').bind(id, t.budget).run()
    }
    await db.batch([
      db.prepare('UPDATE build SET name = ?, target = ? WHERE id = ?').bind(t.name, t.budget, id),
      db.prepare('INSERT INTO build_share (build_id, shared_at) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(id, at),
      db.prepare('INSERT INTO build_feature (build_id, featured_at) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(id, at),
      db.prepare('DELETE FROM build_item WHERE build_id = ?').bind(id),
      ...t.items.map((i) => db.prepare('INSERT INTO build_item (build_id, category, part_id, label, quantity, shop, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, i.category, i.partId, i.label, i.quantity, i.shop, at)),
    ])
    out[t.budget] = id
  }
  return out
}

/**
 * The Notifications settings (T-198). PATCH may change parts and builds ({ on, pct }) and one shared channel
 * ({ name, shown }); the answer is the settings as they now are. A channel is hidden for a person with a member
 * overwrite on it, found through the member their #alerts channel was made for.
 */
async function notifications(req: Request, env: Env, deps: Required<Deps>, me: { id: number; username: string }, change: boolean): Promise<Notifications> {
  const db = env.DB
  const b = change ? await body(req) : {}
  const kind = (v: unknown, name: string) => {
    const o = (v ?? {}) as Record<string, unknown>
    if (typeof o.on !== 'boolean') throw new Problem(400, `Say whether ${name} alerts are on`)
    return { on: o.on, pct: pct(o.pct, `The ${name} percentage`) }
  }
  if (b.parts !== undefined || b.builds !== undefined) {
    const was = await prefsOf(db, me.id)
    const parts = b.parts === undefined ? was.parts : kind(b.parts, 'part')
    const builds = b.builds === undefined ? was.builds : kind(b.builds, 'build')
    await db.prepare(`INSERT INTO alert_pref (account_id, deal_pct, build_pct, parts_on, builds_on) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET deal_pct = excluded.deal_pct, build_pct = excluded.build_pct, parts_on = excluded.parts_on, builds_on = excluded.builds_on`)
      .bind(me.id, parts.pct, builds.pct, parts.on ? 1 : 0, builds.on ? 1 : 0).run()
  }
  const prefs = await prefsOf(db, me.id)
  const { discordUser: known, ...alerts } = prefs
  if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) {
    if (b.channel !== undefined) throw new Problem(503, 'Channels cannot be changed from the site yet')
    return { ...alerts, channels: null, why: 'Channels cannot be changed from the site yet.' }
  }
  const api = discordApi(env.DISCORD_BOT_TOKEN, deps.discord)
  const all = await api<Channel[]>('GET', `/guilds/${env.DISCORD_GUILD_ID}/channels`)
  let user = known
  if (!user) {
    // Accounts whose channel was made before T-198: the member is read off their #alerts channel, and kept.
    const botId = (await api<{ id: string }>('GET', '/users/@me')).id
    user = alertsMember(all, me.username, botId)
    if (user) await saveDiscordUser(db, me.id, user)
  }
  if (!user) {
    if (b.channel !== undefined) throw new Problem(409, 'Get your alerts channel in #get-alerts first')
    return { ...alerts, channels: null, why: 'Get your own alerts channel in #get-alerts on the Discord server first: then the site knows who you are there.' }
  }
  if (b.channel !== undefined) {
    const o = (b.channel ?? {}) as Record<string, unknown>
    const def = SHARED_CHANNELS.find((c) => c.name === o.name)
    if (!def || typeof o.shown !== 'boolean') throw new Problem(400, 'Say which channel, and whether it is shown')
    const c = all.find((x) => x.type === 0 && x.name === def.name)
    if (!c) throw new Problem(404, `The server has no #${def.name}`)
    await setShown(api, c.id, user, o.shown)
    c.permission_overwrites = (c.permission_overwrites ?? []).filter((x) => x.id !== user)
    if (!o.shown) c.permission_overwrites.push({ id: user, type: 1, allow: '0', deny: String(P.view) })
  }
  const channels = SHARED_CHANNELS.flatMap((def) => {
    const c = all.find((x) => x.type === 0 && x.name === def.name)
    return c ? [{ ...def, shown: !hiddenFor(c, user) }] : []
  })
  return { ...alerts, channels }
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const origin = req.headers.get('origin')
  const site = new URL(env.SITE_URL).origin
  const cors: Record<string, string> = origin === site ? {
    'access-control-allow-origin': site, 'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-max-age': '86400', vary: 'origin',
  } : {}
  const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors },
  })
  // Browsers on any other site are refused; the owner's scripts send no origin.
  if (origin && origin !== site) return reply(403, { error: 'Not allowed from this site' })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  try {
    const out = await route(req, env, { now: deps.now ?? Date.now, iterations: deps.iterations ?? ITERATIONS, discord: deps.discord ?? fetch })
    if (!(out instanceof Response)) return reply(200, out)
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v)
    return out
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { error: e.message })
    console.log(`error: ${(e as Error).message}`)
    return reply(500, { error: 'Something went wrong' })
  }
}
