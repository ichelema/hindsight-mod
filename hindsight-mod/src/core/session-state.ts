import type { ClockPort, SessionPort, StorePort, Timer } from '../ports/ports'

// Stato di sessione in $.store (spec/fondamenta/spec.md §9, ADR 0011): ogni chiave comincia con s:<sessionId>:, la scheda
// s:<sessionId>:meta va nello store prima di ogni altra chiave, le scritture sulla stessa chiave vanno in serie.
// Non lancia mai: un errore dello store torna a chi ha chiamato, che lo scrive nel log.

export type SessionMeta = { startedAt: number; seenAt: number; root: string | null }
export type StoreFailure = { op: 'get' | 'set' | 'delete' | 'keys'; key: string; error: string }
export type StoreResult = { ok: true } | ({ ok: false } & StoreFailure)
export type SessionState = NonNullable<Awaited<ReturnType<typeof openSession>>['state']>
// Esito di una pulizia: sessioni e chiavi cancellate, domande aperte di ogni sessione (per l'avviso, ADR 0007), errori.
// refused: l'interfaccia non ha salvato il conteggio di quella sessione, con life, la vita della morte. Nella ricerca le
// chiavi della sessione restano nello store; alla nascita (ICH-653) sono già cancellate, e il conteggio resta a chi chiama.
// retried: alla nascita, il rifiuto arrivato prima delle delete, dopo il quale la pulizia è andata avanti.
export type Swept = {
  sessions: number
  keys: number
  lost: { sessionId: string; n: number; refused?: StoreFailure; life?: number; retried?: StoreFailure }[]
  errors: StoreFailure[]
}

// Battito e soglia della sessione morta: decisione dell'utente D3 (§9).
export const BEAT_MS = 60_000
export const DEAD_MS = 10 * 60_000
const SWEEP_MS = 60_000
const isDead = (meta: SessionMeta, now: number) => now - meta.seenAt > DEAD_MS

const prefix = (id: string) => `s:${id}:`
const META = 'meta'
const metaKeyOf = (id: string) => prefix(id) + META
export const failure = (op: StoreFailure['op'], key: string, e: unknown): StoreFailure => ({
  op,
  key,
  error: e instanceof Error ? e.message : String(e),
})
// La lettura versionata di una chiave che un altro processo può scrivere prima della scrittura o della cancellazione
// (ADR 0036): la versione letta è il gettone che la chiamata condizionale restituisce allo store. Un rifiuto dello
// store torna come rifiuto della lettura. Anche una risposta senza versione numerica (per esempio da un Claude Code
// senza versioni, prima della 2.1.335, se risponde il valore nudo): non vale come chiave assente (review di ICH-676, #6).
export async function readVersioned(store: StorePort, key: string): Promise<{ value: unknown; version: number } | StoreFailure> {
  try {
    const read = await store.getVersioned(key)
    return typeof read?.version === 'number' ? read : failure('get', key, new Error('$.store senza versioni'))
  } catch (e) {
    return failure('get', key, e)
  }
}
// Una data che il log sa scrivere: un valore fuori dall'intervallo di Date farebbe lanciare toISOString a ogni evento.
export const isDate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(new Date(v).getTime())
// La forma intera della scheda. Una scheda diversa vale come assente e si riscrive.
const isMeta = (v: unknown): v is SessionMeta => {
  if (typeof v !== 'object' || v === null) return false
  const { startedAt, seenAt, root } = v as SessionMeta
  return isDate(startedAt) && typeof seenAt === 'number' && (root === null || typeof root === 'string')
}

async function readMeta(store: StorePort, id: string): Promise<{ meta?: SessionMeta; error?: StoreFailure }> {
  try {
    const v = await store.get(metaKeyOf(id))
    return isMeta(v) ? { meta: v } : {}
  } catch (e) {
    return { error: failure('get', metaKeyOf(id), e) }
  }
}

// L'inizio della sessione id dalla sua scheda; undefined senza una scheda valida o con una lettura che rifiuta.
export const startedAtOf = async (store: StorePort, id: string): Promise<number | undefined> => (await readMeta(store, id)).meta?.startedAt

// La vita della sessione id per le domande perse (spec/ui/spec.md §11, ICH-650): il seenAt della sua scheda, come lo
// legge la ricerca delle sessioni morte (Dead.life); undefined senza una scheda valida (sessione orfana).
export async function lifeOf(store: StorePort, id: string): Promise<{ life?: number; error?: StoreFailure }> {
  const { meta, error } = await readMeta(store, id)
  return error ? { error } : { life: meta?.seenAt }
}

// La fine di una vita senza conteggio (ICH-653, decisione dell'utente del 2026-12-07): session.end non ha salvato il
// conteggio delle domande perse, e le chiavi della sessione restano con la scheda. La scheda si riscrive con un seenAt
// più vecchio di DEAD_MS, così la nascita dello stesso id (claude --resume) e la ricerca di ogni altra sessione la
// trattano subito come un processo morto (conteggio, avviso e pulizia), invece di riusare lo stato con le domande della
// vita finita. La forma della scheda resta. Niente scrittura senza una scheda valida, con una scheda già morta a now
// (una pulizia della nascita rimasta a metà ha già il conteggio sotto il suo seenAt) o con stop vero. Restituisce il
// rifiuto dello store.
export async function endLife(store: StorePort, id: string, now: number, stop: () => boolean | Promise<boolean> = () => false): Promise<StoreFailure | undefined> {
  const { meta, error } = await readMeta(store, id)
  if (error) return error
  if (!meta || isDead(meta, now) || (await stop())) return undefined
  try {
    await store.set(metaKeyOf(id), { ...meta, seenAt: Math.min(meta.seenAt, now) - DEAD_MS - 1 })
  } catch (e) {
    return failure('set', metaKeyOf(id), e)
  }
}

// Tutte le chiavi dello store; pattern è la chiave dell'errore (s:<id>:* o s:*).
async function readKeys(store: StorePort, pattern: string): Promise<{ keys: string[]; error?: undefined } | { keys?: undefined; error: StoreFailure }> {
  try {
    return { keys: await store.keys() }
  } catch (e) {
    return { error: failure('keys', pattern, e) }
  }
}

// Stato alla nascita della sessione (§9): solo con un'interfaccia e fuori dai turni dei subagenti (ADR 0006).
// main a false (turno di un subagente): solo la lettura della scheda, per riconoscere una sessione già nota dopo un reload.
// Senza state niente stato per ora: il primo evento del loop principale con un'interfaccia riprova.
// stored: lo store può avere chiavi della sessione, quindi session.end le cancella.
// absent: lo store letto non ha una scheda valida della sessione, né viva né morta (ICH-587); false senza interfaccia,
// anche nel turno di un subagente, o con la lettura che rifiuta.
// startedAt: l'inizio della sessione senza una scheda valida, per una scheda nuova e per il file del log (anche senza
// stato); alla nascita è quello dato da Claude Code (ICH-573), nella nascita più tardi (interfaccia arrivata dopo
// l'avvio) è quello del log già aperto. seenAt è sempre l'ora dell'evento.
export async function bornState(store: StorePort, session: Pick<SessionPort, 'surfaces' | 'root'>, id: string, now: number, main: boolean, startedAt = now, lost?: LostReporter) {
  const none = { state: undefined, known: false, absent: false, startedAt, stored: false, errors: [] as StoreFailure[], swept: undefined as Swept | undefined }
  if (!main) {
    const { meta, error } = await readMeta(store, id)
    // La scheda di un processo morto (stesso id con --resume) non fa della sessione una sessione nota.
    const known = meta !== undefined && !isDead(meta, now)
    // absent solo con un'interfaccia, come nel ramo principale: senza (claude -p) la mod non legge il log.
    const absent = meta === undefined && error === undefined && (await session.surfaces().then(s => s.length > 0, () => false))
    return {
      ...none,
      known,
      absent,
      startedAt: known ? meta.startedAt : startedAt,
      stored: meta !== undefined || error !== undefined,
      errors: error ? [error] : [],
    }
  }
  try {
    if ((await session.surfaces()).length === 0) return none
  } catch {
    return none
  }
  let root: string | null = null
  try {
    root = await session.root()
  } catch {
    // la scheda si scrive lo stesso, senza radice
  }
  return { ...(await openSession(store, id, { startedAt, seenAt: now, root }, lost)), stored: true }
}

// La sessione id è ancora aperta senza scheda (ICH-587): negli eventi del suo log, dal più recente, un rifiuto della
// scrittura della scheda (store_error set, alla nascita o a un battito) viene prima di session_start e di session_end.
// È il reload di una sessione con lo store pieno. Una sessione finita senza session_end e poi ripresa (crash, reload e
// /exit senza eventi) non ha quel rifiuto dopo il suo session_start.
export function openWithoutCard(events: readonly Record<string, unknown>[], id: string): boolean {
  for (const e of events) {
    if (e.event === 'session_start' || e.event === 'session_end') return false
    if (e.event === 'store_error' && e.op === 'set' && e.key === metaKeyOf(id)) return true
  }
  return false
}

// Apre lo stato della sessione. Una scheda già nello store (reload della mod) resta com'è: known e il suo startedAt.
// Una scheda che non si legge non si riscrive: niente state, e chi chiama riprova all'evento dopo.
// Una scheda dello stesso id senza battito da più di DEAD_MS è di un processo morto (claude --resume dopo un crash):
// le sue chiavi si cancellano e si contano come quelle di una sessione morta (swept), poi nasce una scheda nuova.
// absent: nello store non c'era una scheda valida, né viva né morta. fresh.seenAt è l'ora dell'evento.
export async function openSession(store: StorePort, id: string, fresh: SessionMeta, lost?: LostReporter) {
  const metaKey = metaKeyOf(id)
  const read = await readMeta(store, id)
  if (read.error) return { state: undefined, known: false, absent: false, startedAt: fresh.startedAt, errors: [read.error] }
  let known = read.meta
  let swept: Swept | undefined
  if (known && isDead(known, fresh.seenAt)) {
    const { keys, error } = await readKeys(store, `${prefix(id)}*`)
    if (error) return { state: undefined, known: false, absent: false, startedAt: fresh.startedAt, errors: [error] }
    // force (ICH-653): un conteggio che l'interfaccia non salva non ferma la nascita. Con lo store pieno le delete
    // liberano lo spazio per il conteggio; un rifiuto rimasto torna in swept.lost, a chi chiama.
    swept = await sweepKeys(store, [{ id, life: known.seenAt }], keys, lost, true)
    // Una delete rifiutata lascia la scheda vecchia (clearKeys): niente stato, e l'evento dopo rifà la pulizia invece
    // di mettere le chiavi rimaste del processo morto sotto una scheda viva.
    if (swept.errors.length > 0) return { state: undefined, known: false, absent: false, startedAt: fresh.startedAt, errors: [], swept }
    known = undefined
  }
  // Coda per chiave: un'operazione parte quando quella prima sulla stessa chiave è finita. Un reload la riparte vuota.
  const tails = new Map<string, Promise<StoreResult>>()
  let closed = false

  const run = (op: 'set' | 'delete', key: string, work: () => Promise<StoreResult | void>): Promise<StoreResult> => {
    const done = (tails.get(key) ?? Promise.resolve()).then(work).then(
      (r): StoreResult => r ?? { ok: true },
      (e): StoreResult => ({ ok: false, ...failure(op, key, e) }),
    )
    tails.set(key, done)
    void done.then(() => tails.get(key) === done && tails.delete(key))
    return done
  }

  // La scheda com'è nello store, o come ci andrà: il battito ne cambia seenAt.
  let card: SessionMeta = known ?? fresh
  // seenAt dell'ultima scheda che lo store ha accettato (o trovata all'apertura): il battito di un evento lo confronta.
  let beaten = known?.seenAt
  // La scrittura della scheda, in corso o riuscita; dopo un rifiuto la scrittura dopo riprova, con l'ultimo seenAt.
  let meta: Promise<StoreResult> | undefined
  const ensureMeta = () =>
    (meta ??= run('set', metaKey, async () => {
      await store.set(metaKey, card)
      beaten = card.seenAt
    }).then(r => {
      if (!r.ok) meta = undefined
      return r
    }))

  const errors: StoreFailure[] = []
  if (known) meta = Promise.resolve<StoreResult>({ ok: true })
  else {
    const r = await ensureMeta()
    if (!r.ok) errors.push(r)
  }

  // La scheda la scrive solo il ciclo di vita della sessione: set o delete di meta romperebbero l'ancora delle altre chiavi.
  // Dopo seal() o close() nessuna operazione nuova; quelle già in coda le aspettano seal() e close().
  const refused = (op: 'set' | 'delete', name: string): StoreResult | undefined =>
    closed || name === META ? { ok: false, op, key: prefix(id) + name, error: closed ? 'session closed' : 'reserved key' } : undefined
  // Nessuna scrittura nuova e attesa di quelle accettate, senza cancellare niente. Le operazioni in coda non rifiutano mai.
  const seal = async (): Promise<void> => {
    closed = true
    await Promise.all(tails.values())
  }

  const state = {
    // Il posto nella coda si prende subito, prima dell'attesa della scheda: una delete chiamata dopo non passa davanti.
    // Senza scheda nello store la chiave non si scrive: una chiave senza scheda sarebbe orfana.
    set: async (name: string, value: unknown): Promise<StoreResult> => {
      const key = prefix(id) + name
      return (
        refused('set', name) ??
        run('set', key, async () => {
          const m = await ensureMeta()
          if (!m.ok) return m
          await store.set(key, value)
        })
      )
    },
    delete: async (name: string): Promise<StoreResult> => {
      const key = prefix(id) + name
      return refused('delete', name) ?? run('delete', key, () => store.delete(key))
    },
    // Lettura, calcolo e scrittura nella coda della chiave (il contatore del retain, spec/retain/spec.md §6): due
    // aggiornamenti della stessa chiave non si perdono a vicenda. Una lettura rifiutata vale come chiave assente, e la
    // chiave non si riscrive: un errore passeggero non azzera il valore nello store. Il valore calcolato torna sempre,
    // anche con la lettura o la scrittura rifiutate o la sessione chiusa, insieme agli errori.
    update: async <T>(name: string, next: (prev: unknown) => T): Promise<{ value: T; errors: StoreFailure[] }> => {
      const key = prefix(id) + name
      const errors: StoreFailure[] = []
      let out: { value: T } | undefined
      const r =
        refused('set', name) ??
        (await run('set', key, async () => {
          let prev: unknown
          try {
            prev = await store.get(key)
          } catch (e) {
            errors.push(failure('get', key, e))
            out = { value: next(undefined) }
            return
          }
          out = { value: next(prev) }
          const m = await ensureMeta()
          if (!m.ok) return m
          await store.set(key, out.value)
        }))
      if (!r.ok) errors.push({ op: r.op, key: r.key, error: r.error })
      return { value: (out ??= { value: next(undefined) }).value, errors }
    },
    // Lettura e cancellazione nella coda della chiave (la risposta a una domanda, spec/retain/spec.md §13, ADR 0011):
    // chi arriva secondo trova la chiave assente (value undefined). Vale come assente anche la chiave che all'arrivo ha
    // un'operazione in corso: un'altra take, o la set che rimette la domanda dopo una POST fallita, che la persona non
    // ha ancora visto tornare. Una lettura o una cancellazione rifiutata, o la sessione chiusa, danno l'errore senza
    // valore: la chiave resta a chi riprova.
    // Fra due istanze della mod (un reload che rilegge il modulo) la coda non è comune: la lettura è versionata e la
    // cancellazione condizionale (ADR 0036). Se la chiave non è più a quella versione, un altro l'ha presa o riscritta:
    // vale come assente, e la chiave rimasta la prende la pressione dopo. Una chiave assente non si cancella: con la
    // versione 0 la cancellazione risponde vero anche senza chiave.
    take: async (name: string): Promise<{ value: unknown; error?: undefined } | { value?: undefined; error: StoreFailure }> => {
      const key = prefix(id) + name
      let value: unknown
      const no = refused('delete', name)
      if (!no && tails.has(key)) return { value: undefined }
      const r =
        no ??
        (await run('delete', key, async () => {
          // Una lettura rifiutata, anche per una risposta senza versione, non vale come domanda già presa.
          const read = await readVersioned(store, key)
          if ('error' in read) return { ok: false, ...read }
          if (read.value !== undefined && (await store.deleteIf(key, read.version))) value = read.value
        }))
      return r.ok ? { value } : { error: { op: r.op, key: r.key, error: r.error } }
    },
    // Il battito (§9): seenAt all'ora now, nella coda della scheda. Riscrive la scheda intera, quindi la rimette anche
    // dopo un rifiuto o dopo una pulizia sbagliata di un'altra sessione (sessione ferma, PC sospeso).
    // ifStale (il battito di un evento, ICH-578): niente scrittura se lo store ha un battito di BEAT_MS o meno, anche
    // con l'orologio indietro. Il confronto sta nella coda: un battito del timer già in coda conta.
    beat: async (now: number, ifStale = false): Promise<StoreResult> => {
      if (closed) return { ok: false, op: 'set', key: metaKey, error: 'session closed' }
      const r = await run('set', metaKey, async () => {
        if (ifStale && beaten !== undefined && now - beaten <= BEAT_MS) return
        card = { ...card, seenAt: now }
        await store.set(metaKey, card)
        beaten = now
      })
      if (r.ok) meta = Promise.resolve(r)
      return r
    },
    // Sessione sostituita da un id nuovo prima del suo session.end (ICH-579): la pulizia resta a session.end.
    seal,
    // Fine sessione: nessuna scrittura nuova, attesa di quelle accettate, poi la cancellazione di tutte le chiavi,
    // fino alla scadenza until (session.end). Con until anche l'attesa finisce alla scadenza: dopo, clearSession non
    // cancella niente, e la scheda resta alla ricerca delle sessioni morte. Un orologio o uno sleep che rifiutano
    // valgono come scadenza passata.
    close: async (until?: Until): Promise<StoreFailure[]> => {
      const sealing = seal()
      if (until && tails.size > 0) {
        const left = until.deadline - (await until.clock.now().catch(() => until.deadline))
        if (left > 0) await Promise.race([sealing, until.clock.sleep(left).catch(() => undefined)])
      } else await sealing
      return clearSession(store, id, until)
    },
  }
  return { state, known: known !== undefined, absent: read.meta === undefined, startedAt: known?.startedAt ?? fresh.startedAt, errors, swept }
}

// Un battito all'ora dell'orologio. Un rifiuto dello store va a onError; un orologio che rifiuta salta il battito.
export const beatNow = (clock: ClockPort, state: SessionState, onError: (f: StoreFailure) => void, ifStale = false): Promise<void> =>
  clock
    .now()
    .then(now => state.beat(now, ifStale))
    .then(r => void (r.ok || onError(r)), () => undefined)

// Battito ogni BEAT_MS (§9). Un reload ferma $.clock.every: chi chiama lo riavvia al primo evento dopo il reload.
export function heartbeat(clock: ClockPort, state: SessionState, onError: (f: StoreFailure) => void): Timer {
  return clock.every(BEAT_MS, () => void beatNow(clock, state, onError))
}

// Scadenza di una pulizia (ICH-571): dall'ora deadline nessuna delete nuova. Lo store esegue le delete una alla volta
// e ognuna riscrive il file intero (a 4 MiB 6–14 ms, a volte quasi 1 s): una delete già partita non si ferma.
export type Until = { clock: Pick<ClockPort, 'now' | 'sleep'>; deadline: number }

// Cancella le chiavi s:<id>: che stanno in keys, la scheda per ultima e solo se le altre sono andate via: una chiave
// rimasta tiene la sua scheda, e la pulizia delle sessioni morte la toglie più tardi invece di trovarla orfana.
// Con until, passata la scadenza le chiavi rimaste (scheda compresa) restano e tornano come un errore deadline.
async function clearKeys(store: StorePort, id: string, keys: string[], until?: Until) {
  const own = prefix(id)
  const metaKey = metaKeyOf(id)
  const errors: StoreFailure[] = []
  let deleted = 0
  const remove = async (key: string) => {
    try {
      await store.delete(key)
      deleted++
    } catch (e) {
      errors.push(failure('delete', key, e))
    }
  }
  // Un orologio che rifiuta vale come scadenza passata: meglio lasciare le chiavi alla ricerca che sforare il budget.
  const past = async () => until !== undefined && (await until.clock.now().catch(() => Infinity)) >= until.deadline
  const order = [...keys.filter(k => k.startsWith(own) && k !== metaKey), ...(keys.includes(metaKey) ? [metaKey] : [])]
  for (const [i, key] of order.entries()) {
    if (key === metaKey && errors.length > 0) break
    if (await past()) {
      errors.push({ op: 'delete', key: `${own}*`, error: `deadline: ${order.length - i} keys left` })
      break
    }
    await remove(key)
  }
  return { deleted, errors }
}

export async function clearSession(store: StorePort, id: string, until?: Until): Promise<StoreFailure[]> {
  const { keys, error } = await readKeys(store, `${prefix(id)}*`)
  return error ? [error] : (await clearKeys(store, id, keys, until)).errors
}

// Pulizia delle sessioni dead: conta le domande aperte (s:<id>:q:), passa il conteggio all'interfaccia (lost) e solo
// dopo cancella tutte le chiavi s:<id>: (review di ICH-264, #1): se l'interfaccia non salva il conteggio, le chiavi
// restano e la pulizia dopo riprova, così l'avviso non va via con le domande.
// sessions conta solo le sessioni pulite fino alla scheda; lost ha ogni sessione trovata: anche quella che una delete
// rifiutata lascia per la ricerca dopo e, con refused, quella che l'interfaccia non ha salvato.
// life: il seenAt della scheda morta, che dice quale vita dell'id è morta; undefined per una sessione orfana.
// force (solo alla nascita dello stesso id, ICH-653, decisione dell'utente del 2026-12-07): un conteggio rifiutato non
// ferma la pulizia, che cancella lo stesso e poi riprova il conteggio, perché le delete liberano spazio a uno store
// pieno. Senza force (la ricerca) le chiavi restano, e la ricerca dopo riprova.
type Dead = { id: string; life?: number }
async function sweepKeys(store: StorePort, dead: Dead[], keys: string[], lost?: LostReporter, force = false): Promise<Swept> {
  const out: Swept = { sessions: 0, keys: 0, lost: [], errors: [] }
  for (const { id, life } of dead) {
    const n = keys.filter(k => k.startsWith(`${prefix(id)}q:`)).length
    const first = await lost?.save(store, id, n, life)
    if (first && !force) {
      out.lost.push({ sessionId: id, n, refused: first, life })
      continue
    }
    const r = await clearKeys(store, id, keys)
    const refused = first && (await lost?.save(store, id, n, life))
    lost?.done(id, r.errors.length > 0, life)
    if (r.errors.length === 0) out.sessions++
    out.keys += r.deleted
    out.errors.push(...r.errors)
    out.lost.push({ sessionId: id, n, ...(first && { retried: first }), ...(refused && { refused, life }) })
  }
  return out
}

// Passa le domande perse di una pulizia all'interfaccia (spec/ui/spec.md §11), una volta per morte di una sessione e
// con il conteggio della prima lettura: una delete rifiutata lascia la sessione alla pulizia dopo, che la ritrova con
// meno domande. save gira prima della cancellazione e restituisce il rifiuto dell'interfaccia (record non lancia); alla
// nascita, dopo un rifiuto, gira di nuovo dopo la cancellazione (ICH-653). done gira dopo: l'id resta in memoria solo
// finché la cancellazione è a metà (partial); dopo la pulizia completa una nuova morte dello stesso id (claude --resume,
// poi un altro crash) si passa di nuovo. Un reload dimentica gli id: una ripetizione costa meno di un avviso perso.
// Con l'id resta in memoria la vita morta (life, il seenAt della sua scheda): se un'altra sessione finisce la pulizia e
// l'id muore di nuovo, la scheda morta ha un altro seenAt e il conteggio passa (seconda review di ICH-264, #3). Due
// morti senza scheda (orfane) non si distinguono, e la seconda non passa. record riceve anche life: il conteggio va
// sotto la chiave di quella morte (ICH-650).
export type LostReporter = ReturnType<typeof lostReporter>
export function lostReporter(record: (store: StorePort, sessionId: string, n: number, life?: number) => Promise<StoreFailure | undefined>) {
  const pending = new Map<string, number | undefined>()
  return {
    save: async (store: StorePort, sessionId: string, n: number, life?: number) =>
      pending.has(sessionId) && pending.get(sessionId) === life ? undefined : record(store, sessionId, n, life),
    done: (sessionId: string, partial: boolean, life?: number) => void (partial ? pending.set(sessionId, life) : pending.delete(sessionId)),
  }
}

// Ricerca delle sessioni morte (§9): al massimo una ogni SWEEP_MS per processo; un reload ne crea una nuova.
// Morta: scheda con seenAt più vecchio di DEAD_MS. Orfana (chiavi s:<id>: senza una scheda valida): vale come morta.
// La sessione ownId non si tocca: la sua scheda vecchia la tratta openSession. Le chiavi senza s: (fc:, ui:lost:) restano.
// undefined: nessuna ricerca, perché l'ultima è di meno di SWEEP_MS fa. Un orologio tornato indietro (now < last) non
// ferma la ricerca fino al ritorno dell'ora di prima.
export function sweeper() {
  let last: number | undefined
  return async (store: StorePort, ownId: string, now: number, lost?: LostReporter): Promise<Swept | undefined> => {
    if (last !== undefined && now >= last && now - last < SWEEP_MS) return undefined
    last = now
    const { keys, error } = await readKeys(store, 's:*')
    if (error) return { sessions: 0, keys: 0, lost: [], errors: [error] }
    const all = new Set(keys)
    const ids = new Set<string>()
    for (const key of keys) {
      const end = key.indexOf(':', 2)
      if (key.startsWith('s:') && end > 2) ids.add(key.slice(2, end))
    }
    ids.delete(ownId)
    const dead: Dead[] = []
    const errors: StoreFailure[] = []
    for (const id of ids) {
      if (!all.has(metaKeyOf(id))) {
        dead.push({ id })
        continue
      }
      const { meta, error } = await readMeta(store, id)
      if (error) errors.push(error)
      else if (!meta || isDead(meta, now)) dead.push({ id, life: meta?.seenAt })
    }
    const out = await sweepKeys(store, dead, keys, lost)
    out.errors.unshift(...errors)
    return out
  }
}
