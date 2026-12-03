// Sends shop pages to the tracker's ingest server (npm run ingest) and runs "Visit my list".
// The visit runs only after a click, in one tab, one page at a time, 10 to 20 seconds apart.
// It never clicks, fills in or solves anything on a page: a check or refusal stops that shop.
const SERVER = 'http://127.0.0.1:4182'
const QUEUE_MAX = 20

const local = chrome.storage.local
const session = chrome.storage.session

async function call(path, body) {
  const { token = '' } = await local.get('token')
  const res = await fetch(`${SERVER}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-token': token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const value = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(value.error ?? `HTTP ${res.status}`), { status: res.status })
  return value
}

const shopOf = (plan, url) => {
  const u = new URL(url)
  return plan.find((s) => u.host === s.host)
}

async function note(shopId, status, listings) {
  const { shops = {} } = await local.get('shops')
  shops[shopId] = { at: new Date().toISOString(), status, listings: listings ?? shops[shopId]?.listings ?? 0 }
  await local.set({ shops })
}

async function count(listings) {
  const day = new Date().toISOString().slice(0, 10)
  const { today = { day, n: 0 } } = await local.get('today')
  const n = (today.day === day ? today.n : 0) + listings
  await local.set({ today: { day, n } })
  await chrome.action.setBadgeText({ text: n ? String(n) : '' })
}

/** A page the owner opened. Queued while the server is not running. */
async function capture(page, sample) {
  try {
    const r = await call('/page', { url: page.url, html: page.html, sample })
    if ('listings' in r) await count(r.listings)
    await flush()
    return r
  } catch (e) {
    if (e.status) throw e
    const { queue = [] } = await local.get('queue')
    queue.push({ ...page, sample })
    await local.set({ queue: queue.slice(-QUEUE_MAX) })
    return { queued: true }
  }
}

async function flush() {
  const { queue = [] } = await local.get('queue')
  if (!queue.length) return
  await local.set({ queue: [] })
  for (const p of queue) {
    const r = await call('/page', { url: p.url, html: p.html, sample: p.sample }).catch(() => null)
    if (r && 'listings' in r) await count(r.listings)
  }
}

// ---- Visit my list ----

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const pause = () => 10_000 + Math.random() * 10_000

async function startVisit() {
  const { plan } = await planNow()
  const todo = plan.filter((s) => s.ready).flatMap((s) => s.categories.map((category) => ({ shop: s.id, category })))
  if (!todo.length) return { error: 'No shop has an adapter yet.' }
  const tab = await chrome.tabs.create({ active: false, url: 'about:blank' })
  const visit = { id: crypto.randomUUID(), tab: tab.id, todo, stopped: [], current: null, pages: 0 }
  await session.set({ visit })
  await nextCategory(visit)
  return { started: true }
}

async function nextCategory(visit) {
  for (;;) {
    const job = visit.todo.shift()
    if (!job) return endVisit(visit, 'finished')
    if (visit.stopped.includes(job.shop)) continue
    visit.current = job
    await session.set({ visit })
    const { url } = await call('/visit', { visit: visit.id, ...job })
    if (!url) continue
    await chrome.tabs.update(visit.tab, { url })
    return
  }
}

async function endVisit(visit, why) {
  await call('/end', { visit: visit.id }).catch(() => {})
  await session.remove('visit')
  await local.set({ lastVisit: { at: new Date().toISOString(), why, pages: visit.pages } })
  await chrome.tabs.remove(visit.tab).catch(() => {})
}

async function visitPage(visit, page) {
  const job = visit.current
  if (!job) return
  visit.pages++
  if (page.status >= 400) {
    // The tab saw a refusal: what was read of this category is kept, the shop is left for this visit.
    await call('/end', { visit: visit.id }).catch(() => {})
    visit.stopped.push(job.shop)
    await note(job.shop, `refused: HTTP ${page.status}`)
    return nextCategory(visit)
  }
  const r = await call('/page', { url: page.url, html: page.html, visit: visit.id })
  if (r.stop) {
    visit.stopped.push(job.shop)
    await note(job.shop, `refused: ${r.stop}`)
    return nextCategory(visit)
  }
  await count(r.listings ?? 0)
  await note(job.shop, 'ok', r.listings)
  await session.set({ visit })
  if (!r.next) return nextCategory(visit)
  await sleep(pause())
  const { visit: still } = await session.get('visit')
  if (still?.id === visit.id) await chrome.tabs.update(visit.tab, { url: r.next })
}

async function planNow() {
  try {
    return { plan: (await call('/plan')).shops }
  } catch (e) {
    return { plan: [], error: e.status === 401 ? 'The token is wrong: paste it from data/ingest-token.' : 'The tracker is not running: start it with npm run ingest.' }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const run = async () => {
    if (msg.type === 'page' && sender.tab) {
      const { visit } = await session.get('visit')
      if (visit && sender.tab.id === visit.tab) return visitPage(visit, msg)
      if (sender.tab.incognito) return
      const { capture: on = false, samples = false } = await local.get(['capture', 'samples'])
      if (!on && !samples) return
      if (msg.status >= 400) return
      const { plan } = await planNow()
      const shop = shopOf(plan, msg.url)
      const r = await capture(msg, samples)
      if (shop && r.stop) await note(shop.id, `refused: ${r.stop}`)
      else if (shop && 'listings' in r) await note(shop.id, 'page', r.listings)
      return
    }
    if (msg.type === 'plan') return planNow()
    if (msg.type === 'visit') return startVisit().catch((e) => ({ error: e.message }))
    if (msg.type === 'stop') {
      const { visit } = await session.get('visit')
      if (visit) await endVisit(visit, 'stopped')
      return { stopped: true }
    }
  }
  run().then(reply, (e) => reply({ error: e.message }))
  return true
})

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { visit } = await session.get('visit')
  if (visit && visit.tab === tabId) {
    await session.remove('visit')
    await call('/end', { visit: visit.id }).catch(() => {})
    await local.set({ lastVisit: { at: new Date().toISOString(), why: 'tab closed', pages: visit.pages } })
  }
})
