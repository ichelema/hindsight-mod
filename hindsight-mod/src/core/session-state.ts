import type { StorePort } from '../ports/ports'

// Stato di sessione in $.store (spec/fondamenta/spec.md §9, ADR 0011): ogni chiave comincia con s:<sessionId>:, la scheda
// s:<sessionId>:meta va nello store prima di ogni altra chiave, le scritture sulla stessa chiave vanno in serie.
// Non lancia mai: un errore dello store torna a chi ha chiamato, che lo scrive nel log.

export type SessionMeta = { startedAt: number; seenAt: number; root: string | null }
export type StoreFailure = { op: 'get' | 'set' | 'delete' | 'keys'; key: string; error: string }
export type StoreResult = { ok: true } | ({ ok: false } & StoreFailure)
export type SessionState = Awaited<ReturnType<typeof openSession>>['state']

const prefix = (id: string) => `s:${id}:`
const metaKeyOf = (id: string) => `${prefix(id)}meta`
const failure = (op: StoreFailure['op'], key: string, e: unknown): StoreFailure => ({
  op,
  key,
  error: e instanceof Error ? e.message : String(e),
})
const isMeta = (v: unknown): v is SessionMeta => typeof v === 'object' && v !== null && typeof (v as SessionMeta).startedAt === 'number'

// Apre lo stato della sessione. Una scheda già nello store (reload della mod) resta com'è: known e il suo startedAt.
export async function openSession(store: StorePort, id: string, fresh: SessionMeta) {
  const metaKey = metaKeyOf(id)
  // Coda per chiave: un'operazione parte quando quella prima sulla stessa chiave è finita. Un reload la riparte vuota.
  const tails = new Map<string, Promise<StoreResult>>()
  let closed = false

  const run = (op: 'set' | 'delete', key: string, work: () => Promise<void>): Promise<StoreResult> => {
    const done = (tails.get(key) ?? Promise.resolve()).then(work).then(
      (): StoreResult => ({ ok: true }),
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
  let known: SessionMeta | undefined
  try {
    const v = await store.get(metaKey)
    if (isMeta(v)) known = v
  } catch (e) {
    errors.push(failure('get', metaKey, e))
  }
  if (known) meta = Promise.resolve<StoreResult>({ ok: true })
  else {
    const r = await ensureMeta()
    if (!r.ok) errors.push(r)
  }

  const closedResult = (op: 'set' | 'delete', key: string): StoreResult => ({ ok: false, op, key, error: 'session closed' })

  const state = {
    // Senza scheda nello store la chiave non si scrive: una chiave senza scheda sarebbe orfana.
    set: async (name: string, value: unknown): Promise<StoreResult> => {
      const key = prefix(id) + name
      if (closed) return closedResult('set', key)
      const m = await ensureMeta()
      if (!m.ok) return m
      // Controllo e accodamento senza attese in mezzo: close() vede in tails ogni scrittura accettata.
      if (closed) return closedResult('set', key)
      return run('set', key, () => store.set(key, value))
    },
    delete: async (name: string): Promise<StoreResult> => {
      const key = prefix(id) + name
      if (closed) return closedResult('delete', key)
      return run('delete', key, () => store.delete(key))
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
