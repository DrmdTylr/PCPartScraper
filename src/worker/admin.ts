// Calls the accounts API as the owner (scheduled run and "npm run accounts"). Needs WORKER_URL and ADMIN_TOKEN in .env.
import type { AdminAccount } from './api.ts'

export type Admin = { url: string; token: string }
export const adminFromEnv = (): Admin | null =>
  process.env.WORKER_URL && process.env.ADMIN_TOKEN ? { url: process.env.WORKER_URL.replace(/\/+$/, ''), token: process.env.ADMIN_TOKEN } : null

export async function adminCall<T>(a: Admin, path: string, body?: unknown, doFetch: typeof fetch = fetch): Promise<T> {
  const res = await doFetch(`${a.url}/admin/${path}`, {
    method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const json = await res.json().catch(() => ({})) as T & { error?: string }
  if (!res.ok) throw new Error(`the accounts API answered ${res.status}: ${json.error ?? ''}`)
  return json
}

export const accounts = async (a: Admin, doFetch?: typeof fetch) => (await adminCall<{ accounts: AdminAccount[] }>(a, 'accounts', undefined, doFetch)).accounts
