import type { ClockPort, HttpPort } from '../ports/ports'
import { bankUrl } from './banks'
import type { Config } from './config'
import { callHindsight, type HindsightEsito } from './hindsight'
import { cp, strip } from './knowledge-page'
import { dedupKey } from './multibank'
import { isObject } from './recall-filter'
import type { Turn } from './retain-window'

// Candidati del retain (spec/retain/spec.md §7): query, recall sui bank di lettura, doppioni e completamento per
// documento, per il controllo dei doppioni del gate e per il ritiro.

export type Candidate = { id: string; text: string; document_id: string | null; bank: string }
export type CandidatePorts = { http: HttpPort; clock: ClockPort }
export type CandidateConfig = Pick<Config, 'api_base' | 'retain_gate_timeout'>

const MAX_QUERY = 1500
const SEP = '\n\n'
const MAX_RECALLED = 8
const MAX_TOTAL = 40
const MAX_DOC_FACTS = 20
const LIST_TIMEOUT_MS = 5000

// §7 punto 1: inizio del primo turno user e fine dell'ultimo turno assistant, in code point.
export function candidateQuery(turns: readonly Turn[]): string {
  const first = strip(turns.find(t => t[0] === 'user')?.[1] ?? '')
  const last = strip(turns.findLast(t => t[0] === 'assistant')?.[1] ?? '')
  if (first === '' || last === '' || first === last) return cp(first || last).slice(0, MAX_QUERY).join('')
  const f = cp(first)
  const l = cp(last)
  // Budget 1498, metà al primo; l'ultimo prende il resto, poi il primo riprende quello che l'ultimo lascia.
  const budget = MAX_QUERY - SEP.length
  const b = Math.min(l.length, budget - Math.min(f.length, Math.floor(budget / 2)))
  const a = Math.min(f.length, budget - b)
  return f.slice(0, a).join('') + SEP + l.slice(l.length - b).join('')
}

type Recalled = { id: string; text: string; document_id?: string | null }
const isRecalled = (m: unknown): m is Recalled =>
  isObject(m) && typeof m.id === 'string' && typeof m.text === 'string' && (m.document_id === undefined || m.document_id === null || typeof m.document_id === 'string')

// ADR 0018: una risposta fuori formato vale una lista vuota per il bank; una memoria fuori formato si salta (§7 punto 3).
function recalled(r: HindsightEsito): Recalled[] {
  const results = r.ok && isObject(r.data) ? r.data.results : undefined
  return Array.isArray(results) ? results.filter(isRecalled) : []
}

// Gli elementi di un documento intero, oppure null: errore, corpo fuori formato o documento non intero (§7 punto 5).
function listed(r: HindsightEsito): unknown[] | null {
  if (!r.ok || !isObject(r.data)) return null
  const { items, total } = r.data
  if (!Array.isArray(items) || typeof total !== 'number' || !Number.isInteger(total)) return null
  return items.length > MAX_DOC_FACTS || total > items.length ? null : items
}

// Recall in serie sui bank, poi completamento per documento. Non lancia mai: un bank o un documento in errore non
// tolgono gli altri.
export async function findCandidates(ports: CandidatePorts, cfg: CandidateConfig, banks: readonly string[], query: string): Promise<Candidate[]> {
  if (query === '') return []
  const keys = new Set<string>()
  const found: Candidate[] = []
  for (const bank of banks) {
    if (found.length >= MAX_RECALLED) break
    // Senza limit: il server lo ignora e i tipi generati lo rifiutano (§7 punto 2).
    const r = await callHindsight(ports.http, ports.clock, {
      bankUrl: bankUrl(cfg.api_base, bank),
      method: 'post',
      path: '/memories/recall',
      body: { query, types: ['world', 'experience'], include: { entities: null } },
      timeoutMs: cfg.retain_gate_timeout * 1000,
    })
    for (const m of recalled(r)) {
      const k = dedupKey(m.text)
      if (k === '' || keys.has(k)) continue
      if (found.length >= MAX_RECALLED) break
      keys.add(k)
      found.push({ id: m.id, text: m.text, document_id: m.document_id ?? null, bank })
    }
  }
  return complete(ports, cfg, found, keys)
}

// §7 punto 5. Un orologio che rifiuta vale come scadenza passata: il documento resta com'era.
async function complete(ports: CandidatePorts, cfg: CandidateConfig, found: Candidate[], keys: Set<string>): Promise<Candidate[]> {
  const now = async () => {
    try {
      return await ports.clock.now()
    } catch {
      return NaN
    }
  }
  const deadline = (await now()) + cfg.retain_gate_timeout * 1000
  // Stesso document_id da bank diversi: un solo gruppo, sul bank del primo candidato.
  const groups: { doc: string; bank: string; members: Candidate[] }[] = []
  const byDoc = new Map<string, Candidate[]>()
  for (const c of found) {
    const doc = c.document_id ?? ''
    const members = doc === '' ? undefined : byDoc.get(doc)
    if (members) members.push(c)
    else {
      const group = { doc, bank: c.bank, members: [c] }
      groups.push(group)
      if (doc !== '') byDoc.set(doc, group.members)
    }
  }
  const ids = new Set(found.map(c => c.id))
  const out: Candidate[] = []
  let total = found.length
  for (const { doc, bank, members } of groups) {
    out.push(...members)
    if (doc === '') continue
    const left = deadline - (await now())
    if (!(left > 0)) continue
    const items = listed(
      await callHindsight(ports.http, ports.clock, {
        bankUrl: bankUrl(cfg.api_base, bank),
        method: 'get',
        path: '/memories/list',
        query: { document_id: doc, state: 'valid', limit: MAX_DOC_FACTS + 1 },
        timeoutMs: Math.min(left, LIST_TIMEOUT_MS),
      }),
    )
    if (!items) continue
    // Chiavi e id del documento contano subito per i fatti dopo, ma tra i visti entrano solo se il documento entra.
    const docKeys = new Set<string>()
    const docIds = new Set<string>()
    const facts: Candidate[] = []
    for (const f of items) {
      if (!isObject(f) || typeof f.id !== 'string' || (f.text !== undefined && typeof f.text !== 'string')) continue
      const text = f.text ?? ''
      const k = dedupKey(text)
      if (k === '' || keys.has(k) || docKeys.has(k) || ids.has(f.id) || docIds.has(f.id)) continue
      docKeys.add(k)
      docIds.add(f.id)
      facts.push({ id: f.id, text, document_id: typeof f.document_id === 'string' ? f.document_id : null, bank })
    }
    if (total + facts.length > MAX_TOTAL) continue
    out.push(...facts)
    total += facts.length
    for (const k of docKeys) keys.add(k)
    for (const id of docIds) ids.add(id)
  }
  return out
}
