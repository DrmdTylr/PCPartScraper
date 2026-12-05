// The accounts API (src/worker/api.ts). The site uses it only when it was built with VITE_API_URL.
import { createContext, useContext } from 'react'
import type { Build, BuildItem, Item, List, SharedBuild } from '../../worker/api.ts'

export type { Build, BuildItem, Item, List, SharedBuild }
export const API: string | null = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || null

export class LoggedOut extends Error {}

/** body: JSON, or a picture (a Blob) sent as it is. */
export async function call<T>(session: string | null, path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  const raw = body instanceof Blob
  try {
    res = await fetch(`${API}${path}`, {
      method, cache: 'no-store',
      headers: { ...(session ? { authorization: `Bearer ${session}` } : {}), ...(body === undefined ? {} : { 'content-type': raw ? body.type : 'application/json' }) },
      ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
    })
  } catch {
    throw new Error('The accounts server could not be reached. Check your connection and try again.')
  }
  const json = await res.json().catch(() => ({})) as T & { error?: string }
  if (res.status === 401) throw new LoggedOut(json.error ?? 'Not logged in')
  if (!res.ok) throw new Error(json.error ?? `The accounts server answered ${res.status}.`)
  return json
}

export type Account = {
  username: string
  webhook: boolean
  /** The site owner's account: it features builds in All Builds (T-186). */
  owner: boolean
  lists: List[]
  /** null when the accounts server has no builds yet (an older Worker). */
  builds: Build[] | null
  /** Runs a change, then reloads the lists. Errors are shown by the caller. body may be a picture (a Blob). */
  act: (path: string, method: string, body?: unknown) => Promise<unknown>
  /** Reads from the API without changing anything, such as All Builds. */
  read: <T>(path: string) => Promise<T>
  /** A build's picture as an address for <img>, fetched with the session; version is the build's image. */
  picture: (build: number, version: string) => Promise<string>
  setWebhook: (webhook: string | null) => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
  logout: () => Promise<void>
}

export const AccountContext = createContext<Account | null>(null)
/** The logged-in account, or null on a site built without accounts. */
export const useAccount = () => useContext(AccountContext)

/** Every place a part is tracked: the list and the item. */
export const placesOf = (lists: List[], partId: string) =>
  lists.flatMap((list) => list.items.filter((i) => i.kind === 'part' && i.partId === partId).map((item) => ({ list, item })))

export const euroToCents = (text: string): number | null | 'bad' => {
  const t = text.trim().replace(/^€\s*/, '').replace(',', '.')
  if (!t) return null
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return 'bad'
  const cents = Math.round(Number(t) * 100)
  return cents >= 1 ? cents : 'bad'
}
