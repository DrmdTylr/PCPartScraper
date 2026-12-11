// A new build before it is saved (T-318, T-407): the New Build page shows it, the AI Builder's parts or those chosen one
// by one, and it is saved only with Save As. Kept for the tab only, as the choosing is.
import { useSyncExternalStore } from 'react'
import type { Account, BuildItem } from './data/account.ts'

export type Draft = { name: string; items: BuildItem[] }
const KEY = 'draft'
const listeners = new Set<() => void>()
let cached: { raw: string | null; value: Draft | null } = { raw: null, value: null }
function read(): Draft | null {
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(KEY)
  } catch { /* storage blocked: no draft */ }
  if (raw !== cached.raw) cached = { raw, value: raw ? JSON.parse(raw) as Draft : null }
  return cached.value
}
export function setDraft(value: Draft | null): void {
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value))
    else sessionStorage.removeItem(KEY)
  } catch { /* storage blocked */ }
  for (const f of listeners) f()
}
export const useDraft = (): Draft | null => useSyncExternalStore((f) => {
  listeners.add(f)
  return () => listeners.delete(f)
}, read)

/** The name a new build has until Save As names it. */
export const NEW_NAME = 'New Build'

/**
 * Adds a part to the new build (T-407), or with fresh to a new build of its own (T-408). A CPU, board, card and so on
 * takes the place of the one there; memory and storage are added beside it.
 */
export function addToDraft(category: string, partId: string, label: string, fresh = false): void {
  const d = (fresh ? null : read()) ?? { name: NEW_NAME, items: [] }
  const kept = category === 'ram' || category === 'storage' ? d.items : d.items.filter((i) => i.category !== category)
  const id = Math.min(0, ...d.items.map((i) => i.id)) - 1
  setDraft({ ...d, items: [...kept, { id, category, partId, label, quantity: 1, shop: null }] })
}

/** A draft from the builder's parts; its items get ids below zero, as they are not saved yet. */
export const draftOf = (name: string, items: Omit<BuildItem, 'id'>[]): Draft => ({ name, items: items.map((i, n) => ({ ...i, id: -1 - n })) })

/**
 * The account's act, with the build-item changes (quantity, shop, remove) made to the draft instead of the server,
 * so the New Build page's rows work on it as on a saved build.
 */
export function draftAccount(account: Account, draft: Draft): Account {
  return {
    ...account,
    act: async (path, method, body) => {
      const id = Number(/^\/build-items\/(-\d+)$/.exec(path)?.[1])
      if (!id) return account.act(path, method, body)
      if (method === 'DELETE') setDraft({ ...draft, items: draft.items.filter((i) => i.id !== id) })
      else setDraft({ ...draft, items: draft.items.map((i) => (i.id === id ? { ...i, ...(body as Partial<BuildItem>) } : i)) })
      return {}
    },
  }
}

/** Saves the draft's parts into the build given (a new one), and drops the draft. */
export async function saveDraft(account: Account, build: number, draft: Draft): Promise<void> {
  for (const i of draft.items) await account.act(`/builds/${build}/items`, 'POST', { category: i.category, partId: i.partId, label: i.label, quantity: i.quantity, shop: i.shop })
  setDraft(null)
}
