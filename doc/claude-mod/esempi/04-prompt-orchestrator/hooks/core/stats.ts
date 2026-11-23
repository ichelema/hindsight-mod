// Statistiche d'uso e snapshot persistente. Funzioni pure sui tipi del contratto
// di stato (types/index.d.ts).
//
// Perche' uno snapshot: `$.state` si azzera su /clear, /resume e /branch, ma noi
// vogliamo che le statistiche (e l'ultimo esito della composizione) sopravvivano.
// Dopo ogni modifica l'adapter ne scrive una copia in `$.store` e, quando arriva
// `classic.SessionStart`, la rilegge. Poiche' `$.store` e' un file JSON condiviso
// e modificabile a mano, il parsing e' DIFENSIVO: tutto cio' che non torna viene
// scartato invece di propagarsi nello stato.

import type { PromptOrchestratorSections, PromptOrchestratorUsage, PromptOrchestratorUsageEntry } from '../../types'
import type { SkippedItem, UsedItem } from './expander'

export const MAX_USAGE_ENTRIES = 60
const MAX_KEY_CHARS = 300

export const EMPTY_USAGE: PromptOrchestratorUsage = {
  entries: [],
  prompts: 0,
  skipped: 0,
  restoredFrom: 'none',
  restoredAt: 0,
}

/**
 * Aggiunge al conteggio cio' che un prompt ha espanso o rifiutato. Le voci sono un
 * array (non un oggetto indicizzato dal nome): i nomi vengono dall'utente e dai
 * file, e `__proto__` come chiave sarebbe un guaio. I token "sconosciuti" non si
 * contano come rifiuti: `!important` o `#123` sono testo normale.
 */
export function recordUsage(
  usage: PromptOrchestratorUsage,
  run: { used: readonly UsedItem[]; skipped: readonly SkippedItem[] },
  now: number,
): PromptOrchestratorUsage {
  let entries = usage.entries
  for (const u of run.used) {
    const key = `${u.kind}:${u.name}`.slice(0, MAX_KEY_CHARS)
    const prev = entries.find(e => e.key === key)
    const entry: PromptOrchestratorUsageEntry = { key, count: (prev?.count ?? 0) + 1, lastAt: now }
    entries = [entry, ...entries.filter(e => e.key !== key)]
  }
  if (entries.length > MAX_USAGE_ENTRIES) entries = entries.slice(0, MAX_USAGE_ENTRIES)
  const refused = run.skipped.filter(s => s.reason !== 'unknown').length
  return {
    ...usage,
    entries,
    prompts: usage.prompts + (run.used.length > 0 ? 1 : 0),
    skipped: usage.skipped + refused,
  }
}

export type Snapshot = {
  v: 1
  usage: PromptOrchestratorUsage
  sections: PromptOrchestratorSections | null
  savedAt: number
}

export function toSnapshot(usage: PromptOrchestratorUsage, sections: PromptOrchestratorSections | null, now: number): Snapshot {
  return { v: 1, usage, sections, savedAt: now }
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1e9

const RESTORED = ['none', 'startup', 'resume', 'clear', 'fork', 'compact'] as const
const ACTIONS = ['added', 'replaced', 'kept', 'removed', 'untouched', 'unavailable'] as const

/** Da un valore sconosciuto (letto da $.store) a uno snapshot valido, o `undefined`. */
export function parseSnapshot(raw: unknown): Snapshot | undefined {
  if (!isRecord(raw) || raw.v !== 1) return undefined
  const u = raw.usage
  if (!isRecord(u) || !Array.isArray(u.entries)) return undefined

  const entries: PromptOrchestratorUsageEntry[] = []
  for (const e of u.entries.slice(0, MAX_USAGE_ENTRIES)) {
    if (!isRecord(e) || typeof e.key !== 'string' || e.key.length === 0 || e.key.length > MAX_KEY_CHARS) continue
    if (!isCount(e.count) || typeof e.lastAt !== 'number' || !Number.isFinite(e.lastAt)) continue
    if (entries.some(x => x.key === e.key)) continue
    entries.push({ key: e.key, count: e.count, lastAt: e.lastAt })
  }
  const restoredFrom = (RESTORED as readonly unknown[]).includes(u.restoredFrom) ? (u.restoredFrom as PromptOrchestratorUsage['restoredFrom']) : 'none'
  const usage: PromptOrchestratorUsage = {
    entries,
    prompts: isCount(u.prompts) ? u.prompts : 0,
    skipped: isCount(u.skipped) ? u.skipped : 0,
    restoredFrom,
    restoredAt: typeof u.restoredAt === 'number' && Number.isFinite(u.restoredAt) ? u.restoredAt : 0,
  }

  let sections: PromptOrchestratorSections | null = null
  const s = raw.sections
  if (isRecord(s) && Array.isArray(s.ids) && typeof s.mode === 'string' && (ACTIONS as readonly unknown[]).includes(s.action)) {
    sections = {
      at: typeof s.at === 'number' && Number.isFinite(s.at) ? s.at : 0,
      mode: s.mode.slice(0, 20),
      ids: s.ids.filter((x): x is string => typeof x === 'string').slice(0, 40).map(x => x.slice(0, 100)),
      action: s.action as PromptOrchestratorSections['action'],
      source: typeof s.source === 'string' ? s.source.slice(0, 300) : '',
      chars: isCount(s.chars) ? s.chars : 0,
      isTruncated: s.isTruncated === true,
      note: typeof s.note === 'string' ? s.note.slice(0, 200) : '',
    }
  }
  const savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : 0
  return { v: 1, usage, sections, savedAt }
}
