import type { ClockPort, HttpPort, SessionPort } from '../ports/ports'
import { bankEvent, bankUrl, encodeBank, resolveBanks } from './banks'
import type { Config } from './config'
import { callHindsight } from './hindsight'
import { cp, strip } from './knowledge-page'
import { redact } from './redact'

// Failcheck (spec/knowledge-page-failcheck/spec.md §7, §8 e §11): operazioni fallite dei bank nella finestra.
// In questo ticket solo shadow: niente stato dei «già mostrati» (§7, punto 7), niente avviso, niente store.

const OFFSET_CAP = 1000
const LINE_ERROR_CP = 160

// Testo di oggi (§8), alla lettera; l'emoji è U+26A0 U+FE0F.
const P0 = '## ⚠️ Hindsight — anomalie rilevate\n'
const P1 = "**Retain falliti: memoria NON salvata.** Questi contenuti non sono stati memorizzati e vanno ri-sottomessi (verifica prima il credito OpenAI se l'errore e' RateLimitError):\n"
const P2 = '\n**Task di mantenimento falliti** (di norma si auto-recuperano, nessuna perdita di dati utente):\n'

// Date del §7, punto 5: ISO 8601, frazione di qualsiasi lunghezza, offset Z o ±HH:MM, senza offset UTC.
// Date.parse leggerebbe una data senza offset come ora locale: qui i campi si controllano uno per uno.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})?$/
export function isoDate(v: unknown): number | undefined {
  const m = typeof v === 'string' ? ISO.exec(v) : null
  if (!m) return undefined
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number]
  // setUTCFullYear non sposta gli anni 0–99 nel Novecento, come fa Date.UTC. La frazione vale fino al microsecondo: le
  // prime tre cifre come millisecondi interi, le tre dopo come frazione di millisecondo. Le cifre oltre la sesta non
  // contano: sommate in virgola mobile porterebbero 09:59:59.9999999 a 10:00, oltre il limite.
  const back = new Date(0)
  back.setUTCFullYear(y, mo - 1, d)
  back.setUTCHours(h, mi, s, m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0)
  // Un giorno o un'ora fuori misura (31 febbraio, 24:00) cambiano la data ricostruita.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d
    || back.getUTCHours() !== h || back.getUTCMinutes() !== mi || back.getUTCSeconds() !== s) return undefined
  const z = m[8]
  let offset = 0
  if (z && z !== 'Z') {
    const oh = Number(z.slice(1, 3))
    const om = Number(z.slice(4, 6))
    if (oh > 23 || om > 59) return undefined
    offset = (z[0] === '-' ? -1 : 1) * (oh * 60 + om) * 60_000
  }
  const micro = m[7] ? Number(m[7].slice(3, 6).padEnd(3, '0')) / 1000 : 0
  return back.getTime() + micro - offset
}

// Un record tenuto (§7, punto 4): bank col nome codificato, created alla lettera, task_type o "?", errore dopo il trim.
type Op = { bank: string; created: string; task_type: string; error: string }

// Bank nel log: errore della richiesta come nella knowledge page, più not_object per un JSON che non è un oggetto.
export type BankLog = {
  bank: string
  pages: number
  ops: number
  error?: 'timeout' | 'network' | 'status' | 'json' | 'not_object' | 'format'
  status?: number
}

export type FailcheckEvent = {
  mode: Config['failcheck_mode']
  banks: BankLog[]
  raw: number
  malformed: number
  fresh: number
  crit: number
  maint: number
  outcome: 'none' | 'would_show'
  ms: number
  text?: string
}

export type FailcheckPorts = { http: HttpPort; clock: ClockPort; session: SessionPort }

// Pagine di un bank (§7, punti 2–3), in serie. Restituisce i record grezzi nella finestra, nell'ordine del server.
async function readBank(ports: FailcheckPorts, cfg: Config, url: string, log: BankLog, limitMs: number): Promise<unknown[]> {
  const page = Math.max(1, Math.trunc(cfg.failcheck_page_limit))
  const records: unknown[] = []
  let offset = 0
  while (offset < OFFSET_CAP) {
    const r = await callHindsight(ports.http, ports.clock, {
      bankUrl: url, method: 'get', path: '/operations', query: { status: 'failed', limit: page, offset }, timeoutMs: cfg.failcheck_timeout * 1000,
    })
    log.pages++
    if (!r.ok) {
      log.error = r.kind === 'http' ? 'status' : r.kind
      if (r.status !== undefined) log.status = r.status
      break
    }
    const d = r.data
    if (d === null || typeof d !== 'object' || Array.isArray(d)) {
      log.error = 'not_object'
      log.status = r.status
      break
    }
    const { operations, total } = d as { operations?: unknown; total?: unknown }
    // Lista assente o vuota: fine normale (§7.3). Presente ma non lista: risposta fuori contratto, errore del bank (ADR 0018).
    if (operations !== undefined && !Array.isArray(operations)) {
      log.error = 'format'
      log.status = r.status
      break
    }
    if (!operations?.length) break
    // La lista arriva in ordine di created_at decrescente: il primo record valido più vecchio del limite chiude il bank,
    // e quel record e i seguenti restano fuori.
    const old = operations.findIndex(o => (isoDate((o as { created_at?: unknown } | null)?.created_at) ?? Infinity) < limitMs)
    // Niente spread: con una pagina di centinaia di migliaia di record push(...) supera lo stack.
    for (const o of old === -1 ? operations : operations.slice(0, old)) records.push(o)
    if (old !== -1) break
    offset += operations.length
    if (Number.isInteger(total) && offset >= (total as number)) break
  }
  log.ops = records.length
  return records
}

const RANK: Record<string, number> = { batch_retain: 0, retain: 1 }
// Solo le chiavi proprie: un task_type come constructor non legge Object.prototype.
const rank = (t: string) => (Object.hasOwn(RANK, t) ? (RANK[t] as number) : 9)
const CRIT = new Set(['retain', 'batch_retain'])

// Riga del §7, punto 9; name traduce il nome del bank (nel log: il segnaposto delle credenziali).
// Il testo va solo nel log: redact sull'errore intero, perché dopo il taglio un token a cavallo dei 160 code point non
// avrebbe più la lunghezza che redact riconosce. ICH-244 decide il testo della fascia.
const line = (o: Op, name: (bank: string) => string) =>
  `- ${o.task_type} [bank: ${name(o.bank)}, ${o.created.slice(11, 16)}] — ${cp(redact(o.error)).slice(0, LINE_ERROR_CP).join('')}`

// Avviso del §8 senza P3 e senza righe locali (ICH-245), dai gruppi gravi e di manutenzione; null senza gruppi.
function warning(crit: Op[], maint: Op[], name: (bank: string) => string): string | null {
  if (crit.length + maint.length === 0) return null
  const part = (head: string, groups: Op[]) => (groups.length ? [head + groups.map(g => line(g, name)).join('\n')] : [])
  return [P0, ...part(P1, crit), ...part(P2, maint)].join('\n')
}

// Il controllo intero: null con il flag off. live vale come shadow fino a ICH-244: nessun testo per la fascia.
// Non lancia: ogni errore di un bank resta nel suo BankLog.
export async function failcheck(ports: FailcheckPorts, cfg: Config): Promise<{ event: FailcheckEvent } | null> {
  if (cfg.failcheck_mode === 'off') return null
  const t0 = await ports.clock.now()
  const limitMs = t0 - cfg.failcheck_window_hours * 3_600_000

  // Bank (§7, punto 1): scrittura, poi lettura, senza doppioni di URL; il nome è l'ultimo pezzo dell'URL, cioè il nome
  // codificato. names: nome codificato → nome, nell'ordine.
  const banks = await resolveBanks(cfg, ports.session)
  const names = new Map<string, string>()
  for (const b of [banks.retain_bank, ...banks.recall_banks]) if (!names.has(encodeBank(b))) names.set(encodeBank(b), b)
  // Lo slug può portare credenziali del remote: nel log vale la regola dell'evento bank (ICH-238). In più la codifica
  // nasconde a redact un segreto del nome (password= diventa password%3D): decide redact sul nome non codificato.
  const slugHidden = banks.slug !== null && bankEvent(banks).slug !== banks.slug
  const logName = (bank: string) => {
    const name = names.get(bank) ?? bank
    return (slugHidden && name === banks.slug) || redact(name) !== name ? '[REDACTED]' : bank
  }

  const logs: BankLog[] = [...names.keys()].map(bank => ({ bank, pages: 0, ops: 0 }))
  const perBank = await Promise.all([...names.values()].map((n, i) => readBank(ports, cfg, bankUrl(cfg.api_base, n), logs[i] as BankLog, limitMs)))

  // Record (§7, punto 4) e gruppi (§7, punto 6), nell'ordine dei bank e della prima comparsa.
  let malformed = 0
  const groups = new Map<string, Op>()
  perBank.forEach((records, i) => {
    const bank = (logs[i] as BankLog).bank
    for (const rec of records) {
      const o = (rec ?? {}) as { created_at?: unknown; updated_at?: unknown; task_type?: unknown; error_message?: unknown }
      const created = isoDate(o.created_at)
      if (created === undefined) {
        malformed++
        continue
      }
      // Un updated_at illeggibile vale come assente (punto 5): decide created_at.
      if ((isoDate(o.updated_at) ?? created) < limitMs) continue
      const op: Op = {
        bank,
        created: o.created_at as string,
        task_type: typeof o.task_type === 'string' && o.task_type !== '' ? o.task_type : '?',
        error: typeof o.error_message === 'string' ? strip(o.error_message) : '',
      }
      const key = `${bank}|${op.created}`
      const seen = groups.get(key)
      if (!seen || rank(op.task_type) < rank(seen.task_type)) groups.set(key, op)
    }
  })

  const all = [...groups.values()]
  const crit = all.filter(g => CRIT.has(g.task_type))
  const maint = all.filter(g => !CRIT.has(g.task_type))
  const text = warning(crit, maint, logName)
  const event: FailcheckEvent = {
    mode: cfg.failcheck_mode,
    banks: logs.map(l => ({ ...l, bank: logName(l.bank) })),
    raw: perBank.reduce((n, r) => n + r.length, 0),
    malformed,
    fresh: all.length,
    crit: crit.length,
    maint: maint.length,
    outcome: text === null ? 'none' : 'would_show',
    // Un orologio che rifiuta alla fine dà ms 0, come in fetchWithin: il controllo fatto non si perde.
    ms: (await ports.clock.now().catch(() => t0)) - t0,
    ...(text === null ? {} : { text }),
  }
  return { event }
}
