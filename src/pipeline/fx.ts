import type { Store } from './store.ts'

/** Adds European Central Bank GBP to EUR rates since the last one stored. */
export async function updateRates(store: Store, now: string, doFetch: typeof fetch = fetch): Promise<void> {
  const last = Object.keys(store.rates()).at(-1)
  const from = last ?? new Date(Date.parse(now) - 30 * 86_400_000).toISOString().slice(0, 10)
  const res = await doFetch(`https://api.frankfurter.dev/v1/${from}..?base=GBP&symbols=EUR`, { signal: AbortSignal.timeout(25_000) })
  if (!res.ok) throw new Error(`exchange rates: HTTP ${res.status}`)
  const body = (await res.json()) as { rates?: Record<string, { EUR?: unknown }> }
  if (!body.rates) throw new Error('exchange rates: unexpected reply')
  const rates: Record<string, number> = {}
  for (const [date, r] of Object.entries(body.rates)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || typeof r.EUR !== 'number' || r.EUR < 0.8 || r.EUR > 2) {
      throw new Error(`exchange rates: implausible value for ${date}`)
    }
    rates[date] = r.EUR
  }
  store.saveRates(rates)
}
