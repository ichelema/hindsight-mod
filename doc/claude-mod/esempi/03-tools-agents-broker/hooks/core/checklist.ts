// Checklist per lavori in piu passi. Una chiave per lista (`c:<nome>`): la lista e
// l'unita di scrittura, quindi due liste diverse non si pestano mai. Dentro la
// stessa lista la modifica e leggi-modifica-riscrivi con verifica (mutateKey), che
// riduce ma non elimina la corsa tra processi.

import { LIMITS } from './config'
import { KEY, keysWith, mutateKey } from './storage'
import type { Storage } from './storage'
import { base36, fnv1a } from './text'

export type ChecklistItem = { id: string; text: string; done: boolean; at: number; doneAt: number | null }
export type Checklist = { name: string; items: ChecklistItem[]; updatedAt: number }

export function readChecklist(raw: unknown, name: string): Checklist | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.items)) return undefined
  const items: ChecklistItem[] = []
  for (const entry of r.items) {
    if (typeof entry !== 'object' || entry === null) continue
    const e = entry as Record<string, unknown>
    if (typeof e.id !== 'string' || typeof e.text !== 'string') continue
    items.push({
      id: e.id,
      text: e.text,
      done: e.done === true,
      at: typeof e.at === 'number' ? e.at : 0,
      doneAt: typeof e.doneAt === 'number' ? e.doneAt : null,
    })
  }
  return { name, items, updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 0 }
}

const normalized = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** Id di una voce: hash di lista e testo, cosi riaggiungere la stessa voce non la duplica. */
function itemId(list: string, text: string, salt: number): string {
  return base36(fnv1a(`${list}|${normalized(text)}${salt === 0 ? '' : `#${salt}`}`), 7)
}

export type AddOutcome =
  | { kind: 'ok'; added: ChecklistItem[]; duplicates: number; overflow: number; list: Checklist }
  | { kind: 'error'; message: string }

export async function addItems(storage: Storage, name: string, texts: readonly string[], now: number): Promise<AddOutcome> {
  const existing = await keysWith(storage, KEY.listPrefix)
  if (!existing.includes(KEY.list(name)) && existing.length >= LIMITS.checklistLists) {
    return { kind: 'error', message: `there are already ${LIMITS.checklistLists} checklists; finish or reuse one of them (checklist_list shows them)` }
  }
  return mutateKey<AddOutcome>(storage, KEY.list(name), current => {
    const list = readChecklist(current, name) ?? { name, items: [], updatedAt: now }
    const items = [...list.items]
    const added: ChecklistItem[] = []
    let duplicates = 0
    let overflow = 0
    for (const text of texts) {
      if (items.some(item => normalized(item.text) === normalized(text))) {
        duplicates += 1
        continue
      }
      if (items.length >= LIMITS.checklistItemsPerList) {
        overflow += 1
        continue
      }
      let salt = 0
      while (items.some(item => item.id === itemId(name, text, salt))) salt += 1
      const item: ChecklistItem = { id: itemId(name, text, salt), text, done: false, at: now, doneAt: null }
      items.push(item)
      added.push(item)
    }
    const next: Checklist = { name, items, updatedAt: added.length > 0 ? now : list.updatedAt }
    return { next, value: { kind: 'ok', added, duplicates, overflow, list: next } }
  })
}

export type CheckOutcome = { kind: 'ok'; item: ChecklistItem; list: Checklist } | { kind: 'missing-list' } | { kind: 'missing-item' }

export async function checkItem(storage: Storage, name: string, id: string, done: boolean, now: number): Promise<CheckOutcome> {
  return mutateKey<CheckOutcome>(storage, KEY.list(name), current => {
    const list = readChecklist(current, name)
    if (list === undefined) return { next: undefined, value: { kind: 'missing-list' } }
    const item = list.items.find(candidate => candidate.id === id)
    if (item === undefined) return { next: undefined, value: { kind: 'missing-item' } }
    const updated: ChecklistItem = { ...item, done, doneAt: done ? now : null }
    const next: Checklist = { ...list, items: list.items.map(candidate => (candidate.id === id ? updated : candidate)), updatedAt: now }
    return { next, value: { kind: 'ok', item: updated, list: next } }
  })
}

export async function loadChecklist(storage: Storage, name: string): Promise<Checklist | undefined> {
  return readChecklist(await storage.get(KEY.list(name)), name)
}

export type ListSummary = { name: string; open: number; total: number }

export async function summarizeLists(storage: Storage): Promise<ListSummary[]> {
  const keys = await keysWith(storage, KEY.listPrefix)
  const out: ListSummary[] = []
  for (const key of keys) {
    const name = key.slice(KEY.listPrefix.length)
    const list = readChecklist(await storage.get(key), name)
    if (list !== undefined) out.push({ name, open: list.items.filter(item => !item.done).length, total: list.items.length })
  }
  return out
}

/** Tutte le checklist, intere (per l'export). */
export async function loadAllChecklists(storage: Storage): Promise<Checklist[]> {
  const keys = (await keysWith(storage, KEY.listPrefix)).sort()
  const out: Checklist[] = []
  for (const key of keys) {
    const list = readChecklist(await storage.get(key), key.slice(KEY.listPrefix.length))
    if (list !== undefined) out.push(list)
  }
  return out
}
