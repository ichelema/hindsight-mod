import type { SessionPort, StorePort } from '../ports/ports'

// Stato di sessione in $.store (spec/fondamenta/spec.md §9, ADR 0011): ogni chiave comincia con s:<sessionId>:, la scheda
// s:<sessionId>:meta va nello store prima di ogni altra chiave, le scritture sulla stessa chiave vanno in serie.
// Non lancia mai: un errore dello store torna a chi ha chiamato, che lo scrive nel log.

export type SessionMeta = { startedAt: number; seenAt: number; root: string | null }
export type StoreFailure = { op: 'get' | 'set' | 'delete' | 'keys'; key: string; error: string }
export type StoreResult = { ok: true } | ({ ok: false } & StoreFailure)
export type SessionState = NonNullable<Awaited<ReturnType<typeof openSession>>['state']>

const prefix = (id: string) => `s:${id}:`
const META = 'meta'
const metaKeyOf = (id: string) => prefix(id) + META
const failure = (op: StoreFailure['op'], key: string, e: unknown): StoreFailure => ({
  op,
  key,
  error: e instanceof Error ? e.message : String(e),
})
// La forma intera della scheda, con una data che il log sa scrivere: un startedAt fuori dall'intervallo di Date farebbe
// lanciare toISOString a ogni evento. Una scheda diversa vale come assente e si riscrive.
const isMeta = (v: unknown): v is SessionMeta => {
  if (typeof v !== 'object' || v === null) return false
  const { startedAt, seenAt, root } = v as SessionMeta
  return typeof startedAt === 'number' && Number.isFinite(new Date(startedAt).getTime()) && typeof seenAt === 'number' && (root === null || typeof root === 'string')
}

async function readMeta(store: StorePort, id: string): Promise<{ meta?: SessionMeta; error?: StoreFailure }> {
  try {
    const v = await store.get(metaKeyOf(id))
    return isMeta(v) ? { meta: v } : {}
  } catch (e) {
    return { error: failure('get', metaKeyOf(id), e) }
  }
}

// Stato alla nascita della sessione (§9): solo con un'interfaccia e fuori dai turni dei subagenti (ADR 0006).
// main a false (turno di un subagente): solo la lettura della scheda, per riconoscere una sessione già nota dopo un reload.
// Senza state niente stato per ora: il primo evento del loop principale con un'interfaccia riprova.
// stored: lo store può avere chiavi della sessione, quindi session.end le cancella.
// startedAt: l'inizio della sessione per una scheda nuova; nella nascita più tardi (interfaccia arrivata dopo l'avvio) è
// quello del log già aperto, mentre seenAt è l'ora dell'evento.
export async function bornState(store: StorePort, session: Pick<SessionPort, 'surfaces' | 'root'>, id: string, now: number, main: boolean, startedAt = now) {
  const none = { state: undefined, known: false, startedAt: now, stored: false, errors: [] as StoreFailure[] }
  if (!main) {
    const { meta, error } = await readMeta(store, id)
    return { ...none, known: meta !== undefined, startedAt: meta?.startedAt ?? now, stored: meta !== undefined || error !== undefined, errors: error ? [error] : [] }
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
  return { ...(await openSession(store, id, { startedAt, seenAt: now, root })), stored: true }
}

// Apre lo stato della sessione. Una scheda già nello store (reload della mod) resta com'è: known e il suo startedAt.
// Una scheda che non si legge non si riscrive: niente state, e chi chiama riprova all'evento dopo.
export async function openSession(store: StorePort, id: string, fresh: SessionMeta) {
  const metaKey = metaKeyOf(id)
  const read = await readMeta(store, id)
  if (read.error) return { state: undefined, known: false, startedAt: fresh.startedAt, errors: [read.error] }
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

  // La scrittura della scheda, in corso o riuscita; dopo un rifiuto la scrittura dopo riprova.
  let meta: Promise<StoreResult> | undefined
  const ensureMeta = () =>
    (meta ??= run('set', metaKey, () => store.set(metaKey, fresh)).then(r => {
      if (!r.ok) meta = undefined
      return r
    }))

  const errors: StoreFailure[] = []
  const known = read.meta
  if (known) meta = Promise.resolve<StoreResult>({ ok: true })
  else {
    const r = await ensureMeta()
    if (!r.ok) errors.push(r)
  }

  // La scheda la scrive solo il ciclo di vita della sessione: set o delete di meta romperebbero l'ancora delle altre chiavi.
  // Dopo close() nessuna operazione nuova; quelle già in coda le aspetta close().
  const refused = (op: 'set' | 'delete', name: string): StoreResult | undefined =>
    closed || name === META ? { ok: false, op, key: prefix(id) + name, error: closed ? 'session closed' : 'reserved key' } : undefined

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
    // Fine sessione: nessuna scrittura nuova, attesa di quelle accettate, poi la cancellazione di tutte le chiavi.
    close: async (): Promise<StoreFailure[]> => {
      closed = true
      await Promise.all(tails.values())
      return clearSession(store, id)
    },
  }
  return { state, known: known !== undefined, startedAt: known?.startedAt ?? fresh.startedAt, errors }
}

// Cancella le chiavi s:<id>:, la scheda per ultima e solo se le altre sono andate via: una chiave rimasta tiene la sua
// scheda, e la pulizia delle sessioni morte (ICH-241) la toglie più tardi invece di trovarla orfana.
export async function clearSession(store: StorePort, id: string): Promise<StoreFailure[]> {
  let keys: string[]
  try {
    keys = await store.keys()
  } catch (e) {
    return [failure('keys', `${prefix(id)}*`, e)]
  }
  const own = prefix(id)
  const metaKey = metaKeyOf(id)
  const errors: StoreFailure[] = []
  const remove = async (key: string) => {
    try {
      await store.delete(key)
    } catch (e) {
      errors.push(failure('delete', key, e))
    }
  }
  for (const key of keys) if (key.startsWith(own) && key !== metaKey) await remove(key)
  if (errors.length === 0 && keys.includes(metaKey)) await remove(metaKey)
  return errors
}
