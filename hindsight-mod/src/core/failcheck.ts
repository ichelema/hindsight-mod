import type { ClockPort, HttpPort, SessionPort, StorePort } from '../ports/ports'
import { bankEvent, bankUrl, encodeBank, resolveBanks } from './banks'
import type { Config } from './config'
import { callHindsight } from './hindsight'
import { cp, strip } from './knowledge-page'
import { redact } from './redact'
import { failure, type StoreFailure, type StoreResult } from './session-state'

// Failcheck (spec/knowledge-page-failcheck/spec.md §7–§11): operazioni fallite dei bank nella finestra e marker locali
// (retain non arrivati, reranker degradato). shadow: legge i marker, niente avviso e nessuna scrittura nello store.
// live: i «già mostrati» in fc:seen:, l'avviso nella fascia e i passi da 1 a 5 del §10.

const OFFSET_CAP = 1000
const LINE_ERROR_CP = 160

// Testo di oggi (§8), alla lettera; l'emoji è U+26A0 U+FE0F.
const P0 = '## ⚠️ Hindsight — anomalie rilevate\n'
const P1 = "**Retain falliti: memoria NON salvata.** Questi contenuti non sono stati memorizzati e vanno ri-sottomessi (verifica prima il credito OpenAI se l'errore e' RateLimitError):\n"
const P2 = '\n**Task di mantenimento falliti** (di norma si auto-recuperano, nessuna perdita di dati utente):\n'
const P3 = (n: number, first: string, last: string, msg: string) =>
  `\n**Reranker degradato (fail-open attivo):** ${n} recall senza rerank neurale tra le ${first} e le ${last} UTC — ultimo evento: ${msg}. Il recall funziona ma in ordine RRF (qualita' ridotta). Controlla stato/crediti Voyage (VOYAGE_API_KEY) e /tmp/hs.log.`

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
  // Retain locali nell'avviso, eventi del reranker nella finestra, P3 nell'avviso (§9).
  local: number
  rr_events: number
  rr_notify: boolean
  outcome: 'none' | 'would_show' | 'shown' | 'delivery_failed' | 'state_failed'
  // Il passo del §10 fermato da un rifiuto, con state_failed.
  step?: 2 | 3 | 4 | 5
  ms: number
  text?: string
}

// store: le chiavi fc: (senza s:, restano dopo la sessione); shadow le legge soltanto. deliver: il passo 1, l'avviso
// nella fascia della sessione (s:<id>:fc:open e invalidate); lo scrive chi conosce la sessione. Solo live lo usa.
// sessionId: la sessione del controllo, per la sua chiave fc:rr: (passi 4 e 5).
export type FailcheckPorts = {
  http: HttpPort
  clock: ClockPort
  session: SessionPort
  store: StorePort
  deliver: (text: string) => Promise<StoreResult>
  sessionId: string
}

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
const clip = (text: string, r: Render) => cp(r.error(text)).slice(0, LINE_ERROR_CP).join('')
const hhmm = (ts: string) => ts.slice(11, 16)
const line = (o: Op, r: Render) => `- ${o.task_type} [bank: ${r.name(o.bank)}, ${hhmm(o.created)}] — ${clip(o.error, r)}`

// Marker locali (§9): un retain non arrivato e gli eventi del reranker di tutte le sessioni nella finestra.
type Local = { key: string; ts: string; msg: string }
type Rerank = { n: number; first: string; last: string; msg: string }
const localLine = (l: Local, r: Render) => `- retain [locale, ${hhmm(l.ts)}] — ${clip(l.msg, r)}`

// Avviso del §8: P1 con le righe del server e poi quelle locali, P2, P3; null senza niente da segnalare.
function warning(crit: Op[], maint: Op[], locals: Local[], rr: Rerank | null, r: Render): string | null {
  const crits = [...crit.map(g => line(g, r)), ...locals.map(l => localLine(l, r))]
  if (crits.length + maint.length === 0 && !rr) return null
  const part = (head: string, rows: string[]) => (rows.length ? [head + rows.join('\n')] : [])
  const p3 = rr ? [P3(rr.n, hhmm(rr.first), hhmm(rr.last), clip(rr.msg, r))] : []
  return [P0, ...part(P1, crits), ...part(P2, maint.map(g => line(g, r))), ...p3].join('\n')
}

// Chiavi del failcheck, senza s:, comuni a tutte le sessioni e a tutti i progetti (§9, §10). Già mostrati: una chiave
// per gruppo; il nome codificato del bank non contiene |.
const SEEN = 'fc:seen:'
const LOCAL = 'fc:local:'
const RR = 'fc:rr:'
const RR_NOTIFIED = 'fc:rr-notified'
// I ts di un valore fc:rr: come lo store lo restituisce; un valore fuori forma non ne ha.
const tsList = (v: unknown): unknown[] => {
  const ts = (v as { ts?: unknown } | null | undefined)?.ts
  return Array.isArray(ts) ? ts : []
}
// Le chiavi sono comuni a tutti i progetti, la finestra è del progetto: le cancellazioni dei scaduti usano la finestra,
// ma almeno CLEAN_MIN_HOURS, così un progetto con una finestra corta non toglie le chiavi a quelli con il default
// (decisioni dell'utente del 2026-11-23: fc:seen: con ICH-244, marker locali con ICH-245).
const CLEAN_MIN_HOURS = 24
const cleanLimit = (now: number, cfg: Config) => now - Math.max(cfg.failcheck_window_hours, CLEAN_MIN_HOURS) * 3_600_000
// ts dei marker: AAAA-MM-GGTHH:MM:SSZ.
const stamp = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`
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
  // Chiavi e marker dello store, in live e in shadow. In live una lettura che rifiuta salta il prompt senza scrivere
  // niente (decisione dell'utente del 2026-11-23): le anomalie restano e compaiono al prompt dopo. Vale anche per un
  // marker, così il passo 4 non cancella una chiave fc:rr: che non ha contato. In shadow il marker non letto manca.
  let keys: string[] = []
  const values = new Map<string, unknown>()
  let unread = false
  try {
    keys = await ports.store.keys()
    const wanted = keys.filter(k => k.startsWith(LOCAL) || k.startsWith(RR) || k === RR_NOTIFIED)
    const got = await Promise.allSettled(wanted.map(k => ports.store.get(k)))
    got.forEach((g, i) => {
      const key = wanted[i] as string
      if (g.status === 'fulfilled') values.set(key, g.value)
      else {
        errors.push(failure('get', key, g.reason))
        unread = true
      }
    })
  } catch (e) {
    errors.push(failure('keys', 'fc:*', e))
    unread = true
  }
  const cleanLimitMs = cleanLimit(t0, cfg)
  // Un valore undefined è una chiave che un'altra sessione ha cancellato dopo keys(): non c'è più.
  const read = (prefix: string) =>
    [...values].filter(([k, v]) => k.startsWith(prefix) && v !== undefined).map(([key, v]) => ({ key, v: (v ?? {}) as { ts?: unknown; msg?: unknown } }))
  const str = (v: unknown) => (typeof v === 'string' ? v : '')

  // Retain locali (§9): nell'avviso quelli nella finestra o con un ts illeggibile, in ordine di ts; cancellati i
  // scaduti. Fra la finestra e il limite della pulizia un marker non si mostra e resta, per i progetti con il default.
  const locals = read(LOCAL).map(({ key, v }) => ({ key, ts: str(v.ts), msg: str(v.msg), ms: isoDate(v.ts) }))
  const shownLocal: Local[] = locals.filter(l => l.ms === undefined || l.ms >= limitMs).sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0))
  const oldLocal = locals.filter(l => l.ms !== undefined && l.ms < cleanLimitMs).map(l => l.key)

  // Reranker (§9): i ts di tutte le chiavi fc:rr: nella finestra; il messaggio è quello della chiave con il ts più
  // recente (a pari ts la prima). Una chiave senza ts dopo il limite della pulizia è scaduta.
  const rrKeys = keys.filter(k => k.startsWith(RR))
  const rrRead = read(RR).map(({ key, v }) => ({
    key,
    msg: str(v.msg),
    ts: tsList(v).flatMap(t => {
      const ms = isoDate(t)
      return ms === undefined ? [] : [{ t: t as string, ms }]
    }),
  }))
  const oldRr = rrRead.filter(k => !k.ts.some(x => x.ms >= cleanLimitMs)).map(k => k.key)
  const events = rrRead.flatMap(k => k.ts.filter(x => x.ms >= limitMs).map(x => ({ ...x, msg: k.msg })))
  const notified = isoDate(values.get(RR_NOTIFIED))
  const rrNotify = events.length > 0 && (notified === undefined || notified < limitMs)
  let rerank: Rerank | null = null
  if (rrNotify) {
    // reduce tiene il primo evento a pari ms.
    const first = events.reduce((a, b) => (b.ms < a.ms ? b : a))
    const last = events.reduce((a, b) => (b.ms > a.ms ? b : a))
    rerank = { n: events.length, first: first.t, last: last.t, msg: last.msg }
  }

  // live: via i gruppi già mostrati (§7, punto 7). In shadow no: lo store è comune ai progetti, e uno in live scrive
  // fc:seen:.
  const seen = new Set(live ? keys : [])
  const all = [...groups.values()].filter(g => !seen.has(seenKey(g)))
  const crit = all.filter(g => CRIT.has(g.task_type))
  const maint = all.filter(g => !CRIT.has(g.task_type))
  const text = warning(crit, maint, shownLocal, rerank, { name: logName, error: redact })

  let outcome: FailcheckEvent['outcome'] = text === null ? 'none' : 'would_show'
  let step: FailcheckEvent['step']
  // Passi del §10: al primo rifiuto la mod si ferma. Prima l'avviso, poi lo stato: un errore porta al massimo a un
  // avviso ripetuto al prompt dopo, mai a un'anomalia persa.
  const failed = async (n: 2 | 3 | 4 | 5, op: 'set' | 'delete', key: string, work: () => Promise<void>) => {
    try {
      await work()
      return false
    } catch (e) {
      errors.push(failure(op, key.startsWith(SEEN) ? logSeenKey(key) : key, e))
      step = n
      return true
    }
  }
  const del = (n: 3 | 4 | 5, key: string) => failed(n, 'delete', key, () => ports.store.delete(key))
  // La chiave fc:rr: della sessione del controllo (ICH-597): recordRerankDegraded può scriverla dopo la lettura. In
  // serie con lui la mod la rilegge e toglie solo i ts letti all'inizio: un evento nuovo resta. Le chiavi delle altre
  // sessioni si cancellano intere, senza condizione (ADR 0011; l'ADR 0036 lascia fuori questo caso).
  const dropRr = async (n: 4 | 5, key: string) => {
    if (key !== `${RR}${ports.sessionId}`) return del(n, key)
    const refused = await inRrQueue(() => dropRead(ports.store, key, tsList(values.get(key))))
    if (!refused) return false
    errors.push(refused)
    step = n
    return true
  }
  // Passo 5, a ogni controllo live con lo store leggibile, anche senza avviso (decisione dell'utente del 2026-11-23):
  // le chiavi lette prima del passo 2, perché quelle appena scritte sono nella finestra. Una data illeggibile di
  // fc:seen: resta. Poi i marker locali scaduti; le chiavi fc:rr: scadute solo se il passo 4 non le ha già tolte tutte.
  const clean = async (rrGone: boolean) => {
    const oldSeen = keys.filter(k => k.startsWith(SEEN) && (isoDate(seenCreated(k)) ?? Infinity) < cleanLimitMs)
    for (const key of [...oldSeen, ...oldLocal]) if (await del(5, key)) return false
    if (!rrGone) for (const key of oldRr) if (await dropRr(5, key)) return false
    return true
  }
  const deliver = async (bandText: string): Promise<FailcheckEvent['outcome']> => {
    const r = await ports.deliver(bandText)
    if (!r.ok) {
      errors.push({ op: r.op, key: r.key, error: r.error })
      return 'delivery_failed'
    }
    for (const g of all) if (await failed(2, 'set', seenKey(g), () => ports.store.set(seenKey(g), true))) return 'state_failed'
    for (const l of shownLocal) if (await del(3, l.key)) return 'state_failed'
    if (rerank) {
      if (await failed(4, 'set', RR_NOTIFIED, () => ports.store.set(RR_NOTIFIED, stamp(t0)))) return 'state_failed'
      for (const key of rrKeys) if (await dropRr(4, key)) return 'state_failed'
    }
    return (await clean(rerank !== null)) ? 'shown' : 'state_failed'
  }
  // Il testo della fascia, solo in live: stesse anomalie di text, quindi null insieme a text.
  const bandText = live ? warning(crit, maint, shownLocal, rerank, BAND) : null
  if (bandText !== null) outcome = unread ? 'delivery_failed' : await deliver(bandText)
  else if (live && !unread && !(await clean(false))) outcome = 'state_failed'

  const event: FailcheckEvent = {
    mode: cfg.failcheck_mode,
    banks: logs.map(l => ({ ...l, bank: logName(l.bank) })),
    raw: perBank.reduce((n, r) => n + r.length, 0),
    malformed,
    fresh: all.length,
    crit: crit.length,
    maint: maint.length,
    local: shownLocal.length,
    rr_events: events.length,
    rr_notify: rrNotify,
    outcome,
    ...(step === undefined ? {} : { step }),
    // Un orologio che rifiuta alla fine dà ms 0, come in fetchWithin: il controllo fatto non si perde.
    ms: (await ports.clock.now().catch(() => t0)) - t0,
    ...(text === null ? {} : { text }),
  }
  return { event, errors }
}

// Marker locali (§9), per i moduli di retain e recall. Scrivono solo con failcheck_mode live in una sessione con
// un'interfaccia (fondamenta §9). Non lanciano: un rifiuto torna a chi chiama, che lo scrive nel log.
export type MarkerPorts = { store: StorePort; clock: ClockPort; session: SessionPort }
async function writable(ports: MarkerPorts, cfg: Config) {
  if (cfg.failcheck_mode !== 'live') return false
  try {
    return (await ports.session.surfaces()).length > 0
  } catch {
    return false
  }
}

// Un retain della mod non arrivato al server: una chiave per evento, con un id casuale contro due eventi nello stesso
// secondo.
export async function recordRetainNotArrived(ports: MarkerPorts, cfg: Config, msg: string): Promise<StoreFailure | undefined> {
  if (!(await writable(ports, cfg))) return
  let key = `${LOCAL}*`
  try {
    const ts = stamp(await ports.clock.now())
    key = `${LOCAL}${ts}:${Math.random().toString(36).slice(2, 10)}`
    await ports.store.set(key, { ts, msg })
  } catch (e) {
    return failure('set', key, e)
  }
}

// Un recall con il reranker degradato: un ts per messaggio, lo stesso per tutti, in fc:rr:<sessionId>. Via i ts più
// vecchi del limite della pulizia; in msg l'ultimo messaggio. Solo questa sessione scrive la sua chiave, e un processo
// ha una sessione alla volta: una coda per processo mette in serie lettura e scrittura. Con la lettura rifiutata la
// chiave riparte dai ts nuovi: l'evento non si perde, si perde solo il conteggio di prima. Nella stessa coda il failcheck
// toglie dalla chiave della sessione i ts che ha contato (dropRead, ICH-597).
let rrQueue: Promise<unknown> = Promise.resolve()
function inRrQueue<T>(work: () => Promise<T>): Promise<T> {
  const done = rrQueue.then(work)
  rrQueue = done.catch(() => undefined)
  return done
}
// Toglie dalla chiave i ts letti, uno per uno, e quelli illeggibili, come recordRerankDegraded: senza ts rimasti cancella
// la chiave, altrimenti la riscrive con quelli nuovi. Una chiave già sparita resta com'è. Un rifiuto torna con
// l'operazione che ha rifiutato.
async function dropRead(store: StorePort, key: string, read: readonly unknown[]): Promise<StoreFailure | undefined> {
  let op: StoreFailure['op'] = 'get'
  try {
    const v = (await store.get(key)) as { msg?: unknown } | null | undefined
    if (v === undefined) return
    const before = tsList(v).length
    const left = tsList(v).filter(t => isoDate(t) !== undefined)
    for (const t of read) {
      const i = left.indexOf(t)
      if (i !== -1) left.splice(i, 1)
    }
    if (left.length === before && before > 0) return
    op = left.length === 0 ? 'delete' : 'set'
    if (left.length === 0) await store.delete(key)
    else await store.set(key, { ts: left, msg: v?.msg })
  } catch (e) {
    return failure(op, key, e)
  }
}
export function recordRerankDegraded(ports: MarkerPorts, cfg: Config, sessionId: string, messages: readonly string[]): Promise<StoreFailure | undefined> {
  const work = async (): Promise<StoreFailure | undefined> => {
    if (messages.length === 0 || !(await writable(ports, cfg))) return
    const key = `${RR}${sessionId}`
    try {
      const now = await ports.clock.now()
      let before: unknown[] = []
      let refused: StoreFailure | undefined
      try {
        before = tsList(await ports.store.get(key))
      } catch (e) {
        refused = failure('get', key, e)
      }
      const limitMs = cleanLimit(now, cfg)
      const kept = before.filter(t => (isoDate(t) ?? -Infinity) >= limitMs)
      const ts = stamp(now)
      await ports.store.set(key, { ts: [...kept, ...messages.map(() => ts)], msg: messages.at(-1) })
      return refused
    } catch (e) {
      return failure('set', key, e)
    }
  }
  return inRrQueue(work)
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
// name: il nome della lista nello stato di sessione; la UI ne tiene una seconda per l'avviso delle domande perse
// (spec/ui/spec.md §11).
export const OPEN = 'fc:open'
export const openKey = (id: string, name = OPEN) => `s:${id}:${name}`
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(t => typeof t === 'string')
export function openBand(name = OPEN) {
  const key = (id: string) => openKey(id, name)
  let queue: Promise<unknown> = Promise.resolve()
  let known: { id: string; texts: string[] } | undefined
  const inQueue = <T>(work: () => Promise<T>): Promise<T> => {
    const done = queue.then(work)
    queue = done.catch(() => undefined)
    return done
  }
  const load = async (store: StorePort, id: string) => {
    if (known?.id !== id) {
      const v = await store.get(key(id))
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
          return { ok: false, ...failure('get', key(id), e) }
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
          await store.delete(key(id))
        } catch (e) {
          return failure('delete', key(id), e)
        }
      }),
  }
}
