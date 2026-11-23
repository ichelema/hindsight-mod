import type { ClockPort, HttpPort, SessionPort, StorePort } from '../ports/ports'
import { bankEvent, bankUrl, encodeBank, resolveBanks } from './banks'
import type { Config } from './config'
import { callHindsight } from './hindsight'
import { cp, strip } from './knowledge-page'
import { redact } from './redact'
import { failure, type StoreFailure, type StoreResult } from './session-state'

// Failcheck (spec/knowledge-page-failcheck/spec.md §7, §8, §10 e §11): operazioni fallite dei bank nella finestra.
// shadow: niente stato, niente avviso, niente store. live: i «già mostrati» in fc:seen:, l'avviso nella fascia (§10).
// Marker locali, reranker e passi 3 e 4 arrivano con ICH-245.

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
  error?: 'timeout' | 'network' | 'status' | 'json' | 'invalid' | 'not_object' | 'format'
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
  outcome: 'none' | 'would_show' | 'shown' | 'delivery_failed' | 'state_failed'
  // Il passo del §10 fermato da un rifiuto, con state_failed.
  step?: 2 | 5
  ms: number
  text?: string
}

// store: le chiavi fc:seen: (senza s:, restano dopo la sessione). deliver: il passo 1, l'avviso nella fascia della
// sessione (s:<id>:fc:open e invalidate); lo scrive chi conosce la sessione. Solo live li usa.
export type FailcheckPorts = { http: HttpPort; clock: ClockPort; session: SessionPort; store: StorePort; deliver: (text: string) => Promise<StoreResult> }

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

// Riga del §7, punto 9. Nella fascia il nome codificato e l'errore com'è, come il testo di oggi. Nel log name è il
// segnaposto delle credenziali, e redact va sull'errore intero: dopo il taglio un token a cavallo dei 160 code point
// non avrebbe più la lunghezza che redact riconosce.
type Render = { name: (bank: string) => string; error: (e: string) => string }
const BAND: Render = { name: b => b, error: e => e }
const line = (o: Op, r: Render) =>
  `- ${o.task_type} [bank: ${r.name(o.bank)}, ${o.created.slice(11, 16)}] — ${cp(r.error(o.error)).slice(0, LINE_ERROR_CP).join('')}`

// Avviso del §8 senza P3 e senza righe locali (ICH-245), dai gruppi gravi e di manutenzione; null senza gruppi.
function warning(crit: Op[], maint: Op[], r: Render): string | null {
  if (crit.length + maint.length === 0) return null
  const part = (head: string, groups: Op[]) => (groups.length ? [head + groups.map(g => line(g, r)).join('\n')] : [])
  return [P0, ...part(P1, crit), ...part(P2, maint)].join('\n')
}

// Già mostrati (§10): una chiave per gruppo; il nome codificato del bank non contiene |.
const SEEN = 'fc:seen:'
const SEEN_MIN_HOURS = 24
const seenKey = (o: Op) => `${SEEN}${o.bank}|${o.created}`
const seenCreated = (key: string) => key.slice(key.indexOf('|') + 1)
// Il nome codificato di encodeBank tornato com'era; una sequenza che non si decodifica resta com'è.
const decoded = (bank: string) => {
  try {
    return decodeURIComponent(bank)
  } catch {
    return bank
  }
}

// Il controllo intero: null con il flag off. Non lancia: ogni errore di un bank resta nel suo BankLog, ogni errore dello
// store torna in errors.
export async function failcheck(ports: FailcheckPorts, cfg: Config): Promise<{ event: FailcheckEvent; errors: StoreFailure[] } | null> {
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
  // Un bank fuori da names (una chiave fc:seen: di un altro progetto) si decodifica per redact.
  const logName = (bank: string) => {
    const name = names.get(bank) ?? decoded(bank)
    return (slugHidden && name === banks.slug) || redact(name) !== name ? '[REDACTED]' : bank
  }
  // Una chiave fc:seen: nel log: il bank come in logName, così un segreto del remote non entra in store_error.
  const logSeenKey = (key: string) => `${SEEN}${logName(key.slice(SEEN.length, key.indexOf('|')))}${key.slice(key.indexOf('|'))}`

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

  const live = cfg.failcheck_mode === 'live'
  const errors: StoreFailure[] = []
  // live: via i gruppi già mostrati (§7, punto 7). Una lettura che rifiuta salta il prompt senza scrivere niente
  // (decisione dell'utente del 2026-11-23): le anomalie restano sul server e compaiono al prompt dopo.
  let keys: string[] = []
  let unread = false
  if (live) {
    try {
      keys = await ports.store.keys()
    } catch (e) {
      errors.push(failure('keys', `${SEEN}*`, e))
      unread = true
    }
  }
  const seen = new Set(keys)
  const all = [...groups.values()].filter(g => !seen.has(seenKey(g)))
  const crit = all.filter(g => CRIT.has(g.task_type))
  const maint = all.filter(g => !CRIT.has(g.task_type))
  const text = warning(crit, maint, { name: logName, error: redact })

  let outcome: FailcheckEvent['outcome'] = text === null ? 'none' : 'would_show'
  let step: FailcheckEvent['step']
  // Passi del §10 (1, 2 e 5; 3 e 4 con ICH-245): al primo rifiuto la mod si ferma. Prima l'avviso, poi lo stato: un
  // errore porta al massimo a un avviso ripetuto al prompt dopo, mai a un'anomalia persa.
  const failed = async (n: 2 | 5, op: 'set' | 'delete', key: string, work: () => Promise<void>) => {
    try {
      await work()
      return false
    } catch (e) {
      errors.push(failure(op, logSeenKey(key), e))
      step = n
      return true
    }
  }
  // Passo 5, a ogni controllo live con lo store leggibile, anche senza avviso (decisione dell'utente del 2026-11-23):
  // le chiavi lette prima del passo 2, perché quelle appena scritte sono nella finestra. Una data illeggibile resta.
  // Le chiavi sono comuni a tutti i progetti: la pulizia usa la finestra del progetto, ma almeno SEEN_MIN_HOURS, così un
  // progetto con una finestra corta non toglie le chiavi a quelli con il default (decisione dell'utente del 2026-11-23).
  const seenLimitMs = t0 - Math.max(cfg.failcheck_window_hours, SEEN_MIN_HOURS) * 3_600_000
  const clean = async () => {
    for (const key of keys)
      if (key.startsWith(SEEN) && (isoDate(seenCreated(key)) ?? Infinity) < seenLimitMs && (await failed(5, 'delete', key, () => ports.store.delete(key)))) return false
    return true
  }
  const deliver = async (bandText: string): Promise<FailcheckEvent['outcome']> => {
    const r = await ports.deliver(bandText)
    if (!r.ok) {
      errors.push({ op: r.op, key: r.key, error: r.error })
      return 'delivery_failed'
    }
    for (const g of all) if (await failed(2, 'set', seenKey(g), () => ports.store.set(seenKey(g), true))) return 'state_failed'
    return (await clean()) ? 'shown' : 'state_failed'
  }
  // Il testo della fascia, solo in live: stessi gruppi di text, quindi null insieme a text.
  const bandText = live ? warning(crit, maint, BAND) : null
  if (bandText !== null) outcome = unread ? 'delivery_failed' : await deliver(bandText)
  else if (live && !unread && !(await clean())) outcome = 'state_failed'

  const event: FailcheckEvent = {
    mode: cfg.failcheck_mode,
    banks: logs.map(l => ({ ...l, bank: logName(l.bank) })),
    raw: perBank.reduce((n, r) => n + r.length, 0),
    malformed,
    fresh: all.length,
    crit: crit.length,
    maint: maint.length,
    outcome,
    ...(step === undefined ? {} : { step }),
    // Un orologio che rifiuta alla fine dà ms 0, come in fetchWithin: il controllo fatto non si perde.
    ms: (await ports.clock.now().catch(() => t0)) - t0,
    ...(text === null ? {} : { text }),
  }
  return { event, errors }
}

// Righe della fascia (§8): ogni avviso diviso su "\n", con le righe vuote; fra due avvisi una riga vuota. La riga 0 di
// ogni avviso perde "## " ed è tutta in grassetto; nelle altre ogni tratto **…** è in grassetto senza asterischi.
// Una riga vuota è una lista senza pezzi.
// Tetto del disegno (decisione dell'utente del 2026-11-23, review di ICH-244): Claude Code non disegna una fascia oltre
// 100.000 caratteri serializzati, contati su tutte le righe e con la struttura dell'albero, e «Chiudi» sparirebbe. Oltre
// max caratteri di testo l'ultima riga dice quante righe restano. Il testo nello store resta intero.
export const BAND_CHARS = 20_000
export type Piece = { text: string; bold: boolean }
export function bandRows(texts: readonly string[], max = BAND_CHARS): Piece[][] {
  const rows: Piece[][] = []
  texts.forEach((t, i) => {
    if (i > 0) rows.push([])
    t.split('\n').forEach((row, j) => rows.push(j === 0 ? [{ text: row.replace(/^## /, ''), bold: true }] : pieces(row)))
  })
  let used = 0
  const cut = rows.findIndex(row => (used += row.reduce((n, p) => n + p.text.length, 0)) > max)
  return cut === -1 ? rows : [...rows.slice(0, cut), [{ text: `… altre ${rows.length - cut} righe`, bold: false }]]
}
const pieces = (row: string): Piece[] =>
  row.split(/\*\*(.+?)\*\*/).flatMap((text, k) => (text === '' ? [] : [{ text, bold: k % 2 === 1 }]))

// Avvisi aperti della sessione (§8): s:<id>:fc:open, una lista di testi che scrive solo la sessione stessa. Le
// operazioni vanno in serie; la lista in memoria è l'ultima che lo store ha accettato, e dopo un reload si rilegge.
export const OPEN = 'fc:open'
export const openKey = (id: string) => `s:${id}:${OPEN}`
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(t => typeof t === 'string')
export function openBand() {
  let queue: Promise<unknown> = Promise.resolve()
  let known: { id: string; texts: string[] } | undefined
  const inQueue = <T>(work: () => Promise<T>): Promise<T> => {
    const done = queue.then(work)
    queue = done.catch(() => undefined)
    return done
  }
  const load = async (store: StorePort, id: string) => {
    if (known?.id !== id) {
      const v = await store.get(openKey(id))
      known = { id, texts: isTexts(v) ? v : [] }
    }
    return known.texts
  }
  return {
    // Gli avvisi da disegnare; una lettura che rifiuta disegna niente e riprova al disegno dopo.
    texts: (store: StorePort, id: string): Promise<string[]> => inQueue(() => load(store, id)).catch(() => []),
    // Passo 1 del §10: un avviso nuovo sotto quelli aperti. set scrive la lista come chiave della sessione. Senza la
    // lista di prima (lettura rifiutata) niente scrittura: sovrascriverla perderebbe gli avvisi aperti.
    add: (store: StorePort, id: string, text: string, set: (texts: string[]) => Promise<StoreResult>): Promise<StoreResult> =>
      inQueue(async () => {
        let texts: string[]
        try {
          texts = await load(store, id)
        } catch (e) {
          return { ok: false, ...failure('get', openKey(id), e) }
        }
        const next = [...texts, text]
        const r = await set(next)
        if (r.ok) known = { id, texts: next }
        return r
      }),
    // «Chiudi»: via tutti gli avvisi aperti. La fascia si svuota anche se la delete rifiuta; il rifiuto torna.
    close: (store: StorePort, id: string): Promise<StoreFailure | undefined> =>
      inQueue(async () => {
        known = { id, texts: [] }
        try {
          await store.delete(openKey(id))
        } catch (e) {
          return failure('delete', openKey(id), e)
        }
      }),
  }
}
