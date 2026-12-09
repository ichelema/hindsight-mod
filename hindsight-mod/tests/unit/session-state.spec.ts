import { describe, expect, test } from 'bun:test'
import { BEAT_MS, bornState, clearSession, DEAD_MS, heartbeat, lostReporter, openSession, openWithoutCard, startedAtOf, sweeper } from '../../src/core/session-state'
import { collectLost, lostAtEnd, lostText, recordLost } from '../../src/core/ui'
import type { ClockPort, StorePort } from '../../src/ports/ports'
import { versions } from './versions'

const ID = 'abcdef1234567890'
const META = `s:${ID}:meta`
const FRESH = { startedAt: 1000, seenAt: 1000, root: '/w' }

// Store finto: ops registra "<op> <chiave>" all'inizio di ogni chiamata; hold trattiene una chiamata fino a release.
// vget, vset e vdelete: la lettura versionata e le chiamate condizionali (ADR 0036), con le versioni di versions().
function fakeStore(data = new Map<string, unknown>()) {
  const ver = versions(data)
  const ops: string[] = []
  const fail = new Map<string, number>()
  const held = new Map<string, () => void>()
  const hold = new Set<string>()
  const step = async (op: string, key: string) => {
    ops.push(`${op} ${key}`)
    if (hold.has(`${op} ${key}`)) {
      hold.delete(`${op} ${key}`)
      await new Promise<void>(r => held.set(`${op} ${key}`, r))
    }
    const n = fail.get(`${op} ${key}`) ?? 0
    if (n > 0) {
      fail.set(`${op} ${key}`, n - 1)
      throw new Error(`no ${op}`)
    }
  }
  const store: StorePort = {
    get: async k => (await step('get', k), data.get(k)),
    set: async (k, v) => void (await step('set', k), data.set(k, v)),
    delete: async k => void (await step('delete', k), data.delete(k)),
    keys: async () => (await step('keys', '*'), [...data.keys()]),
    getVersioned: async k => (await step('vget', k), ver.port.getVersioned(k)),
    setIf: async (k, v, version) => (await step('vset', k), ver.port.setIf(k, v, version)),
    deleteIf: async (k, version) => (await step('vdelete', k), ver.port.deleteIf(k, version)),
  }
  const release = (call: string) => held.get(call)?.()
  return { store, data, ops, fail, hold, release, bump: ver.bump }
}
const tick = () => new Promise<void>(r => setTimeout(r, 0))
// Apertura con la scheda leggibile: lo stato c'è sempre.
async function open(store: StorePort) {
  const s = await openSession(store, ID, FRESH)
  if (!s.state) throw new Error('stato assente')
  return { ...s, state: s.state }
}

describe('apertura', () => {
  test('la scheda va nello store prima di ogni altra chiave, tutte con il prefisso della sessione', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(s).toMatchObject({ known: false, startedAt: 1000, errors: [] })
    expect(await s.state.set('retain:count', 3)).toEqual({ ok: true })
    expect(f.ops).toEqual([`get ${META}`, `set ${META}`, `set s:${ID}:retain:count`])
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('una scheda già nello store (reload) resta com è', async () => {
    const old = { startedAt: 5, seenAt: 7, root: '/r' }
    const f = fakeStore(new Map([[META, old]]))
    const s = await open(f.store)
    expect(s).toMatchObject({ known: true, startedAt: 5, errors: [] })
    await s.state.set('x', 1)
    expect(f.ops).toEqual([`get ${META}`, `set s:${ID}:x`])
    expect(f.data.get(META)).toEqual(old)
  })

  test('una scheda senza startedAt numerico vale come assente e si riscrive', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, { startedAt: 'ieri' }]]))
    const s = await open(f.store)
    expect(s.known).toBe(false)
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('get che rifiuta: errore restituito, nessuno stato e la scheda già nello store non si riscrive', async () => {
    const old = { startedAt: 5, seenAt: 7, root: '/r' }
    const f = fakeStore(new Map([[META, old]]))
    f.fail.set(`get ${META}`, 1)
    const s = await openSession(f.store, ID, FRESH)
    expect(s).toEqual({ state: undefined, known: false, absent: false, startedAt: 1000, errors: [{ op: 'get', key: META, error: 'no get' }] })
    expect(f.ops).toEqual([`get ${META}`])
    // All'evento dopo la lettura riesce e la sessione è quella nota.
    expect(await open(f.store)).toMatchObject({ known: true, startedAt: 5 })
    expect(f.data.get(META)).toEqual(old)
  })

  for (const partial of [{ startedAt: 5 }, { startedAt: 5, seenAt: 'ieri', root: '/r' }, { startedAt: 5, seenAt: 5, root: 7 }])
  test(`una scheda parziale vale come assente e si riscrive: ${JSON.stringify(partial)}`, async () => {
    const f = fakeStore(new Map<string, unknown>([[META, partial]]))
    expect(await open(f.store)).toMatchObject({ known: false, startedAt: 1000 })
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('una scheda con startedAt fuori dall intervallo di Date vale come assente', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, { startedAt: 9e15, seenAt: 1, root: '/r' }]]))
    expect(await open(f.store)).toMatchObject({ known: false, startedAt: 1000 })
    expect(f.data.get(META)).toEqual(FRESH)
    expect(await open(fakeStore(new Map<string, unknown>([[META, { startedAt: 0, seenAt: 0, root: null }]])).store)).toMatchObject({ known: true, startedAt: 0 })
  })

  test('scheda che non si scrive: errore restituito; la scrittura dopo riprova la scheda prima della chiave', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await open(f.store)
    expect(s.errors).toEqual([{ ok: false, op: 'set', key: META, error: 'no set' }])
    expect(await s.state.set('x', 1)).toEqual({ ok: true })
    expect(f.ops).toEqual([`get ${META}`, `set ${META}`, `set ${META}`, `set s:${ID}:x`])
  })

  test('scheda che non si scrive mai: la chiave non va nello store, nessuna chiave senza scheda', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 9)
    const s = await open(f.store)
    expect(await s.state.set('x', 1)).toEqual({ ok: false, op: 'set', key: META, error: 'no set' })
    expect(f.data.size).toBe(0)
    expect(f.ops).not.toContain(`set s:${ID}:x`)
  })
})

describe('scritture', () => {
  test('due scritture sulla stessa chiave vanno in serie: la seconda parte quando la prima è finita', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set s:${ID}:x`)
    const first = s.state.set('x', 1)
    const second = s.state.set('x', 2)
    await tick()
    expect(f.ops.filter(op => op === `set s:${ID}:x`).length).toBe(1)
    f.release(`set s:${ID}:x`)
    expect(await Promise.all([first, second])).toEqual([{ ok: true }, { ok: true }])
    expect(f.data.get(`s:${ID}:x`)).toBe(2)
  })

  // ADR 0011 punto 3: una domanda cancellata non torna nello store perché la set chiamata prima arriva dopo.
  for (const metaReady of [true, false])
  test(`set e poi delete sulla stessa chiave restano in quest ordine (${metaReady ? 'scheda pronta' : 'scheda da riprovare'})`, async () => {
    const f = fakeStore()
    if (!metaReady) f.fail.set(`set ${META}`, 1)
    const s = await open(f.store)
    const done = await Promise.all([s.state.set('q:1', 'domanda'), s.state.delete('q:1')])
    expect(done).toEqual([{ ok: true }, { ok: true }])
    expect(f.ops.filter(op => op.endsWith(':q:1'))).toEqual([`set s:${ID}:q:1`, `delete s:${ID}:q:1`])
    expect(f.data.has(`s:${ID}:q:1`)).toBe(false)
  })

  test('delete e poi set sulla stessa chiave restano in quest ordine', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    await Promise.all([s.state.delete('q:1'), s.state.set('q:1', 'domanda')])
    expect(f.ops.filter(op => op.endsWith(':q:1'))).toEqual([`delete s:${ID}:q:1`, `set s:${ID}:q:1`])
    expect(f.data.get(`s:${ID}:q:1`)).toBe('domanda')
  })

  test('meta è riservata: set e delete generiche non toccano la scheda', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(await s.state.set('meta', { startedAt: 'x' })).toEqual({ ok: false, op: 'set', key: META, error: 'reserved key' })
    expect(await s.state.delete('meta')).toEqual({ ok: false, op: 'delete', key: META, error: 'reserved key' })
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('chiavi diverse non si aspettano', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set s:${ID}:x`)
    void s.state.set('x', 1)
    expect(await s.state.set('y', 2)).toEqual({ ok: true })
    f.release(`set s:${ID}:x`)
  })

  test('set e delete che rifiutano non lanciano: l esito torna a chi chiama e la coda va avanti', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.fail.set(`set s:${ID}:x`, 1)
    f.fail.set(`delete s:${ID}:x`, 1)
    expect(await s.state.set('x', 1)).toEqual({ ok: false, op: 'set', key: `s:${ID}:x`, error: 'no set' })
    expect(await s.state.set('x', 2)).toEqual({ ok: true })
    expect(await s.state.delete('x')).toEqual({ ok: false, op: 'delete', key: `s:${ID}:x`, error: 'no delete' })
    expect(await s.state.delete('x')).toEqual({ ok: true })
    expect(f.data.has(`s:${ID}:x`)).toBe(false)
  })

  test('dopo un reload la coda riparte vuota: una scrittura ferma non blocca lo stato nuovo', async () => {
    const f = fakeStore()
    const before = await open(f.store)
    f.hold.add(`set s:${ID}:x`)
    void before.state.set('x', 1)
    await tick()
    const after = await open(f.store)
    expect(await after.state.set('x', 2)).toEqual({ ok: true })
    f.release(`set s:${ID}:x`)
  })
})

// Il contatore del retain (spec/retain/spec.md §6): lettura e scrittura nella coda della chiave (ICH-252).
describe('aggiornamento (update)', () => {
  const KEY = `s:${ID}:retain`
  const inc = (prev: unknown) => (typeof prev === 'number' ? prev : 0) + 1

  test('legge, calcola e scrive la chiave con il prefisso, e restituisce il valore', async () => {
    const f = fakeStore(new Map([[KEY, 4]]))
    const s = await open(f.store)
    expect(await s.state.update('retain', inc)).toEqual({ value: 5, errors: [] })
    expect(f.ops.slice(-2)).toEqual([`get ${KEY}`, `set ${KEY}`])
    expect(f.data.get(KEY)).toBe(5)
  })

  test('due aggiornamenti insieme non si perdono: il secondo legge quando il primo ha scritto', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set ${KEY}`)
    const first = s.state.update('retain', inc)
    const second = s.state.update('retain', inc)
    await tick()
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`get ${KEY}`, `set ${KEY}`])
    f.release(`set ${KEY}`)
    expect((await Promise.all([first, second])).map(r => r.value)).toEqual([1, 2])
    expect(f.data.get(KEY)).toBe(2)
  })

  test('un aggiornamento aspetta una set della stessa chiave già in coda', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set ${KEY}`)
    const set = s.state.set('retain', 10)
    const up = s.state.update('retain', inc)
    await tick()
    f.release(`set ${KEY}`)
    await set
    expect((await up).value).toBe(11)
  })

  test('una lettura che rifiuta vale come chiave assente: valore calcolato e l errore, la chiave nello store non cambia', async () => {
    const f = fakeStore(new Map([[KEY, 4]]))
    const s = await open(f.store)
    f.fail.set(`get ${KEY}`, 1)
    expect(await s.state.update('retain', inc)).toEqual({ value: 1, errors: [{ op: 'get', key: KEY, error: 'no get' }] })
    expect(f.ops).not.toContain(`set ${KEY}`)
    expect(f.data.get(KEY)).toBe(4)
    expect(await s.state.update('retain', inc)).toEqual({ value: 5, errors: [] })
  })

  test('una scrittura che rifiuta restituisce lo stesso il valore calcolato, con l errore; la coda va avanti', async () => {
    const f = fakeStore(new Map([[KEY, 4]]))
    const s = await open(f.store)
    f.fail.set(`set ${KEY}`, 1)
    expect(await s.state.update('retain', inc)).toEqual({ value: 5, errors: [{ op: 'set', key: KEY, error: 'no set' }] })
    expect(f.data.get(KEY)).toBe(4)
    expect(await s.state.update('retain', inc)).toEqual({ value: 5, errors: [] })
  })

  test('senza scheda nello store la chiave non si scrive: valore calcolato e l errore della scheda', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 2)
    const s = await open(f.store)
    expect(await s.state.update('retain', inc)).toEqual({ value: 1, errors: [{ op: 'set', key: META, error: 'no set' }] })
    expect(f.data.has(KEY)).toBe(false)
  })

  test('dopo seal niente letture né scritture: valore da una chiave assente e l errore', async () => {
    const f = fakeStore(new Map([[KEY, 4]]))
    const s = await open(f.store)
    await s.state.seal()
    expect(await s.state.update('retain', inc)).toEqual({ value: 1, errors: [{ op: 'set', key: KEY, error: 'session closed' }] })
    expect(f.ops).not.toContain(`get ${KEY}`)
  })
})

describe('lettura e cancellazione (take)', () => {
  const KEY = `s:${ID}:q:1`

  test('legge e cancella la chiave, e restituisce il valore', async () => {
    const f = fakeStore(new Map([[KEY, { kind: 'save' }]]))
    const s = await open(f.store)
    expect(await s.state.take('q:1')).toEqual({ value: { kind: 'save' } })
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`vget ${KEY}`, `vdelete ${KEY}`])
    expect(f.data.has(KEY)).toBe(false)
  })

  // ADR 0036, regola 3: con la versione 0 la cancellazione condizionale risponde vero anche senza chiave.
  test('chiave assente: valore undefined, nessuna cancellazione, nemmeno condizionale', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(await s.state.take('q:1')).toEqual({ value: undefined })
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`vget ${KEY}`])
  })

  test('due take insieme: il secondo trova la chiave assente senza leggere lo store, anche prima che il primo abbia cancellato', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.hold.add(`vdelete ${KEY}`)
    const first = s.state.take('q:1')
    expect(await s.state.take('q:1')).toEqual({ value: undefined })
    await tick()
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`vget ${KEY}`, `vdelete ${KEY}`])
    f.release(`vdelete ${KEY}`)
    expect(await first).toEqual({ value: 'domanda' })
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`vget ${KEY}`, `vdelete ${KEY}`])
  })

  test('una take arrivata con una set della stessa chiave in corso (la domanda rimessa dopo una POST fallita) trova la chiave assente; dopo la set la prende', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set ${KEY}`)
    const set = s.state.set('q:1', 'rimessa')
    expect(await s.state.take('q:1')).toEqual({ value: undefined })
    await tick()
    f.release(`set ${KEY}`)
    await set
    expect(f.ops).not.toContain(`vget ${KEY}`)
    expect(f.data.get(KEY)).toBe('rimessa')
    expect(await s.state.take('q:1')).toEqual({ value: 'rimessa' })
    expect(f.data.has(KEY)).toBe(false)
  })

  test('una set chiamata dopo una take in corso aspetta la take: la chiave rimessa resta', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.hold.add(`vget ${KEY}`)
    const take = s.state.take('q:1')
    const set = s.state.set('q:1', 'rimessa')
    await tick()
    expect(f.ops).not.toContain(`set ${KEY}`)
    f.release(`vget ${KEY}`)
    expect(await take).toEqual({ value: 'domanda' })
    await set
    expect(f.data.get(KEY)).toBe('rimessa')
  })

  test('una lettura che rifiuta: l errore, nessun valore, la chiave resta; la coda va avanti', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.fail.set(`vget ${KEY}`, 1)
    expect(await s.state.take('q:1')).toEqual({ error: { op: 'get', key: KEY, error: 'no vget' } })
    expect(f.ops).not.toContain(`vdelete ${KEY}`)
    expect(await s.state.take('q:1')).toEqual({ value: 'domanda' })
  })

  test('una cancellazione che rifiuta: l errore, nessun valore, la chiave resta a chi riprova', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.fail.set(`vdelete ${KEY}`, 1)
    expect(await s.state.take('q:1')).toEqual({ error: { op: 'delete', key: KEY, error: 'no vdelete' } })
    expect(f.data.get(KEY)).toBe('domanda')
    expect(await s.state.take('q:1')).toEqual({ value: 'domanda' })
  })

  test('una lettura versionata senza versione numerica (il valore nudo): l errore della lettura, nessuna cancellazione, la chiave resta', async () => {
    const f = fakeStore(new Map([[KEY, { kind: 'save' }]]))
    const s = await open({ ...f.store, getVersioned: async k => f.data.get(k) as never })
    expect(await s.state.take('q:1')).toEqual({ error: { op: 'get', key: KEY, error: '$.store senza versioni' } })
    expect(f.ops).not.toContain(`vdelete ${KEY}`)
    expect(f.data.get(KEY)).toEqual({ kind: 'save' })
  })

  // ADR 0036, regola 2: la condizione che non regge non è un errore. Vale come chiave già presa, e la chiave resta.
  test('una set normale di un altro processo fra lettura e cancellazione: valore undefined senza errore, il valore nuovo resta', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.hold.add(`vdelete ${KEY}`)
    const take = s.state.take('q:1')
    await tick()
    f.data.set(KEY, 'riscritta')
    f.release(`vdelete ${KEY}`)
    expect(await take).toEqual({ value: undefined })
    expect(f.data.get(KEY)).toBe('riscritta')
  })

  // Il finto come lo store vero (spike ICH-654): ogni scrittura dalla porta cambia la versione, anche con lo stesso
  // valore, e dopo delete e set la versione è nuova (niente ABA).
  for (const [label, write] of [
    ['una set normale dello stesso valore', (f: ReturnType<typeof fakeStore>) => f.store.set(KEY, 'domanda')],
    ['delete e set dello stesso valore', async (f: ReturnType<typeof fakeStore>) => (await f.store.delete(KEY), await f.store.set(KEY, 'domanda'))],
  ] as const)
    test(`${label} dalla porta fra lettura e cancellazione: il gettone vecchio non regge, la chiave resta`, async () => {
      const f = fakeStore(new Map([[KEY, 'domanda']]))
      const s = await open(f.store)
      f.hold.add(`vdelete ${KEY}`)
      const take = s.state.take('q:1')
      await tick()
      await write(f)
      f.release(`vdelete ${KEY}`)
      expect(await take).toEqual({ value: undefined })
      expect(f.data.get(KEY)).toBe('domanda')
    })

  test('una versione cambiata senza scritture fra lettura e cancellazione (falso conflitto): valore undefined, la chiave resta e la take dopo la prende', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    f.hold.add(`vdelete ${KEY}`)
    const take = s.state.take('q:1')
    await tick()
    f.bump(KEY)
    f.release(`vdelete ${KEY}`)
    expect(await take).toEqual({ value: undefined })
    expect(f.data.get(KEY)).toBe('domanda')
    expect(await s.state.take('q:1')).toEqual({ value: 'domanda' })
    expect(f.data.has(KEY)).toBe(false)
  })

  test('due stati della stessa sessione (due istanze della mod), il secondo legge prima che il primo cancelli: uno solo prende il valore', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const a = await open(f.store)
    const b = await open(f.store)
    f.hold.add(`vdelete ${KEY}`)
    const first = a.state.take('q:1')
    await tick()
    expect(await b.state.take('q:1')).toEqual({ value: 'domanda' })
    f.release(`vdelete ${KEY}`)
    expect(await first).toEqual({ value: undefined })
    expect(f.ops.filter(op => op.endsWith(KEY))).toEqual([`vget ${KEY}`, `vdelete ${KEY}`, `vget ${KEY}`, `vdelete ${KEY}`])
    expect(f.data.has(KEY)).toBe(false)
  })

  test('dopo seal niente letture né cancellazioni: session closed', async () => {
    const f = fakeStore(new Map([[KEY, 'domanda']]))
    const s = await open(f.store)
    await s.state.seal()
    expect(await s.state.take('q:1')).toEqual({ error: { op: 'delete', key: KEY, error: 'session closed' } })
    expect(f.ops).not.toContain(`vget ${KEY}`)
    expect(f.data.get(KEY)).toBe('domanda')
  })

  test('la scheda è riservata', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(await s.state.take('meta')).toEqual({ error: { op: 'delete', key: META, error: 'reserved key' } })
    expect(f.data.has(META)).toBe(true)
  })
})

describe('nascita (bornState)', () => {
  const session = (surfaces: string[] | Error) => ({
    surfaces: async () => {
      if (surfaces instanceof Error) throw surfaces
      return surfaces
    },
    root: async () => '/w',
  })

  test('senza interfaccia (claude -p) nessuna chiamata allo store', async () => {
    const f = fakeStore()
    expect(await bornState(f.store, session([]), ID, 1000, true)).toEqual({ state: undefined, known: false, absent: false, startedAt: 1000, stored: false, errors: [] })
    expect(f.ops).toEqual([])
  })

  test('superfici che rifiutano: nessuna chiamata allo store, si riprova all evento dopo', async () => {
    const f = fakeStore()
    expect((await bornState(f.store, session(new Error('no')), ID, 1000, true)).state).toBeUndefined()
    expect(f.ops).toEqual([])
  })

  test('turno di un subagente: solo la lettura della scheda, nessuna scrittura', async () => {
    const f = fakeStore()
    expect(await bornState(f.store, session(['terminal']), ID, 1000, false)).toMatchObject({ state: undefined, known: false, stored: false })
    const old = fakeStore(new Map([[META, { startedAt: 5, seenAt: 5, root: '/r' }]]))
    expect(await bornState(old.store, session(['terminal']), ID, 1000, false)).toMatchObject({ state: undefined, known: true, startedAt: 5, stored: true })
    expect([...f.ops, ...old.ops]).toEqual([`get ${META}`, `get ${META}`])
  })

  test('con un interfaccia la scheda nasce con la radice della sessione', async () => {
    const f = fakeStore()
    const born = await bornState(f.store, session(['desktop']), ID, 1000, true)
    expect(born).toMatchObject({ known: false, startedAt: 1000, stored: true, errors: [] })
    expect(born.state).toBeDefined()
    expect(f.data.get(META)).toEqual({ startedAt: 1000, seenAt: 1000, root: '/w' })
  })

  test('senza stato (claude -p, subagente senza scheda) startedAt è l inizio passato da chi chiama, per il file del log (ICH-573)', async () => {
    expect((await bornState(fakeStore().store, session([]), ID, 2000, true, 1000)).startedAt).toBe(1000)
    expect((await bornState(fakeStore().store, session(['terminal']), ID, 2000, false, 1000)).startedAt).toBe(1000)
    const old = fakeStore(new Map([[META, { startedAt: 5, seenAt: 1500, root: '/r' }]]))
    expect((await bornState(old.store, session(['terminal']), ID, 2000, false, 1000)).startedAt).toBe(5)
  })

  test('nascita più tardi: startedAt è l inizio passato da chi chiama, seenAt l ora dell evento', async () => {
    const f = fakeStore()
    await bornState(f.store, session(['desktop']), ID, 2000, true, 1000)
    expect(f.data.get(META)).toEqual({ startedAt: 1000, seenAt: 2000, root: '/w' })
  })

  test('absent solo con lo store letto e nessuna scheda valida, né viva né morta (ICH-587)', async () => {
    const dead = 1000 - DEAD_MS - 1
    const card = (seenAt: number) => new Map<string, unknown>([[META, { startedAt: 5, seenAt, root: '/r' }], [`s:${ID}:q:1`, 'domanda']])
    const failing = (data: Map<string, unknown>, call: string) => {
      const f = fakeStore(data)
      f.fail.set(call, 1)
      return f
    }
    const absent = async (f: ReturnType<typeof fakeStore>, main = true, surfaces: string[] | Error = ['terminal']) =>
      (await bornState(f.store, session(surfaces), ID, 1000, main)).absent
    for (const main of [true, false]) {
      expect(await absent(fakeStore(), main)).toBe(true)
      expect(await absent(fakeStore(new Map<string, unknown>([[META, 'non una scheda']])), main)).toBe(true)
      expect(await absent(fakeStore(card(1000)), main)).toBe(false)
      expect(await absent(fakeStore(card(dead)), main)).toBe(false)
      expect(await absent(failing(new Map(), `get ${META}`), main)).toBe(false)
    }
    // Una scheda morta anche quando la sua pulizia non riesce.
    expect(await absent(failing(card(dead), 'keys *'))).toBe(false)
    expect(await absent(failing(card(dead), `delete s:${ID}:q:1`))).toBe(false)
    // Senza interfaccia: nel ramo principale la mod non legge lo store, nel turno di un subagente legge solo la scheda.
    for (const main of [true, false]) {
      expect(await absent(fakeStore(), main, [])).toBe(false)
      expect(await absent(fakeStore(), main, new Error('no'))).toBe(false)
    }
  })

  test('dopo /clear: la pulizia della sessione vecchia e la nascita della nuova lasciano solo la scheda nuova', async () => {
    const f = fakeStore()
    const old = await bornState(f.store, session(['terminal']), 'vecchia', 1000, true)
    await old.state?.set('q:1', 'domanda')
    await old.state?.close()
    await bornState(f.store, session(['terminal']), 'nuova', 2000, true)
    expect([...f.data.keys()]).toEqual(['s:nuova:meta'])
  })
})

describe('sessione aperta senza scheda (openWithoutCard, ICH-587)', () => {
  // Gli eventi del log dal più recente; refused è la riga che la mod scrive quando lo store rifiuta la scheda.
  const ev = (event: string) => ({ ts: 't', event })
  const refused = { ts: 't', event: 'store_error', ok: false, op: 'set', key: META, error: 'store over 4 MiB' }

  test('un rifiuto della scheda dopo l ultimo session_start e senza session_end: aperta, anche senza session_start nel file', () => {
    expect(openWithoutCard([ev('bank'), refused, ev('config'), ev('session_start')], ID)).toBe(true)
    expect(openWithoutCard([ev('config'), refused], ID)).toBe(true)
  })

  test('session_end dopo il rifiuto, o il rifiuto di un giro prima del session_start: chiusa', () => {
    expect(openWithoutCard([ev('session_end'), refused, ev('session_start')], ID)).toBe(false)
    expect(openWithoutCard([ev('bank'), ev('session_start'), refused], ID)).toBe(false)
  })

  test('senza rifiuto della scheda: chiusa, anche con il rifiuto di un altra chiave, di un altra sessione o di una delete', () => {
    expect(openWithoutCard([ev('bank'), ev('config'), ev('session_start')], ID)).toBe(false)
    expect(openWithoutCard([{ ...refused, key: `s:${ID}:q:1` }], ID)).toBe(false)
    expect(openWithoutCard([{ ...refused, key: 's:altra:meta' }], ID)).toBe(false)
    expect(openWithoutCard([{ ...refused, op: 'delete' }], ID)).toBe(false)
    expect(openWithoutCard([], ID)).toBe(false)
  })
})

describe('fine sessione', () => {
  test('close aspetta le scritture accettate, cancella le chiavi della sessione (la scheda per ultima) e rifiuta le nuove', async () => {
    const f = fakeStore(new Map([['s:altra:meta', FRESH]]))
    const s = await open(f.store)
    await s.state.set('q:1', 'domanda')
    f.hold.add(`set s:${ID}:x`)
    const pending = s.state.set('x', 1)
    await tick()
    const closing = s.state.close()
    await tick()
    expect(f.ops).not.toContain('keys *')
    f.release(`set s:${ID}:x`)
    expect(await pending).toEqual({ ok: true })
    expect(await closing).toEqual([])
    expect([...f.data.keys()]).toEqual(['s:altra:meta'])
    expect(f.ops.slice(-4)).toEqual(['keys *', `delete s:${ID}:q:1`, `delete s:${ID}:x`, `delete ${META}`])
    expect(await s.state.set('y', 1)).toEqual({ ok: false, op: 'set', key: `s:${ID}:y`, error: 'session closed' })
    expect(await s.state.delete('y')).toEqual({ ok: false, op: 'delete', key: `s:${ID}:y`, error: 'session closed' })
    expect(f.data.has(`s:${ID}:y`)).toBe(false)
  })

  test('una scrittura chiamata prima di close e in attesa della scheda finisce, poi close la cancella', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await open(f.store)
    f.hold.add(`set ${META}`)
    const late = s.state.set('x', 1)
    const closing = s.state.close()
    await tick()
    f.release(`set ${META}`)
    expect(await late).toEqual({ ok: true })
    expect(await closing).toEqual([])
    expect(f.data.size).toBe(0)
  })

  test('seal aspetta un battito in volo, non cancella niente e rifiuta le scritture nuove (ICH-579)', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set ${META}`)
    const beat = s.state.beat(2000)
    await tick()
    let sealed = false
    const sealing = s.state.seal().then(() => (sealed = true))
    await tick()
    expect(sealed).toBe(false)
    f.release(`set ${META}`)
    expect(await beat).toEqual({ ok: true })
    await sealing
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 2000 })
    expect(f.ops).not.toContain('keys *')
    expect(await s.state.beat(3000)).toEqual({ ok: false, op: 'set', key: META, error: 'session closed' })
    expect(await s.state.set('x', 1)).toEqual({ ok: false, op: 'set', key: `s:${ID}:x`, error: 'session closed' })
    expect(await clearSession(f.store, ID)).toEqual([])
    expect(f.data.size).toBe(0)
  })

  test('clearSession: keys e delete che rifiutano tornano come errori; una chiave rimasta tiene la sua scheda', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, FRESH], [`s:${ID}:a`, 1], [`s:${ID}:b`, 2]]))
    f.fail.set('keys *', 1)
    expect(await clearSession(f.store, ID)).toEqual([{ op: 'keys', key: `s:${ID}:*`, error: 'no keys' }])
    f.fail.set(`delete s:${ID}:a`, 1)
    expect(await clearSession(f.store, ID)).toEqual([{ op: 'delete', key: `s:${ID}:a`, error: 'no delete' }])
    expect([...f.data.keys()]).toEqual([META, `s:${ID}:a`])
    expect(await clearSession(f.store, ID)).toEqual([])
    expect(f.data.size).toBe(0)
  })

  // Store lento (ICH-571): ogni delete sposta avanti di 10 ms l'orologio della scadenza.
  function slowStore(n: number) {
    const f = fakeStore(new Map<string, unknown>([[META, FRESH], ...Array.from({ length: n }, (_, i): [string, unknown] => [`s:${ID}:k${i}`, i])]))
    const clock = { t: 0, now: async () => clock.t, sleep: async (ms: number) => void (clock.t += ms) }
    const store: StorePort = { ...f.store, delete: async k => (await f.store.delete(k), void (clock.t += 10)) }
    return { ...f, store, clock }
  }

  test('clearSession con la scadenza: dopo deadline nessuna delete nuova, le chiavi rimaste tengono la scheda (ICH-571)', async () => {
    const f = slowStore(160)
    expect(await clearSession(f.store, ID, { clock: f.clock, deadline: 1000 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 61 keys left' }])
    expect(f.ops.filter(op => op.startsWith('delete'))).toHaveLength(100)
    expect(f.data.size).toBe(61)
    expect(f.data.has(META)).toBe(true)
    // La pulizia dopo, senza scadenza, toglie il resto.
    expect(await clearSession(f.store, ID)).toEqual([])
    expect(f.data.size).toBe(0)
  })

  test('clearSession con la scadenza già passata non cancella niente; la scadenza sulla scheda lascia solo lei', async () => {
    const f = slowStore(2)
    expect(await clearSession(f.store, ID, { clock: f.clock, deadline: 0 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 3 keys left' }])
    expect(f.ops).toEqual(['keys *'])
    expect(await clearSession(f.store, ID, { clock: f.clock, deadline: 20 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 1 keys left' }])
    expect([...f.data.keys()]).toEqual([META])
  })

  test('clearSession con un orologio che rifiuta vale come scadenza passata', async () => {
    const f = slowStore(1)
    const clock = { now: () => Promise.reject(new Error('no clock')), sleep: async () => {} }
    expect(await clearSession(f.store, ID, { clock, deadline: 1000 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 2 keys left' }])
    expect(f.data.size).toBe(2)
  })

  test('close passa la scadenza a clearSession', async () => {
    const f = slowStore(3)
    const s = await openSession(f.store, ID, FRESH)
    expect(await s.state?.close({ clock: f.clock, deadline: 10 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 3 keys left' }])
    expect(f.data.has(META)).toBe(true)
  })

  test('close con la scadenza non aspetta oltre la scadenza una scrittura in volo che non risponde, e non cancella niente', async () => {
    const f = slowStore(1)
    const s = await open(f.store)
    f.hold.add(`set s:${ID}:x`)
    const pending = s.state.set('x', 1)
    await tick()
    expect(await s.state.close({ clock: f.clock, deadline: 1000 })).toEqual([{ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 2 keys left' }])
    expect(f.clock.t).toBe(1000)
    expect(f.ops.filter(op => op.startsWith('delete'))).toEqual([])
    f.release(`set s:${ID}:x`)
    expect(await pending).toEqual({ ok: true })
    expect(f.data.has(META)).toBe(true)
  })

  test('clearSession non tocca una sessione con un id che ne prolunga un altro', async () => {
    const f = fakeStore(new Map<string, unknown>([[`s:${ID}0:meta`, FRESH]]))
    expect(await clearSession(f.store, ID)).toEqual([])
    expect(f.data.size).toBe(1)
  })

  test('startedAtOf: l inizio dalla scheda; undefined senza scheda, con una scheda non valida o con get che rifiuta (ICH-570)', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, FRESH], ['s:altra:meta', { startedAt: 'ieri' }]]))
    expect(await startedAtOf(f.store, ID)).toBe(1000)
    expect(await startedAtOf(f.store, 'assente')).toBeUndefined()
    expect(await startedAtOf(f.store, 'altra')).toBeUndefined()
    f.fail.set(`get ${META}`, 1)
    expect(await startedAtOf(f.store, ID)).toBeUndefined()
  })
})

// Battito e sessioni morte (§9, ICH-241): orologio finto, i periodi di every li fa scattare il test.
function fakeClock(start: number) {
  const timers: { ms: number; fn: () => void; cancelled: boolean }[] = []
  let now = start
  const clock: ClockPort = {
    now: async () => now,
    sleep: async () => undefined,
    after: () => ({ cancel() {} }),
    every: (ms, fn) => {
      const t = { ms, fn, cancelled: false }
      timers.push(t)
      return { cancel: () => void (t.cancelled = true) }
    },
  }
  // Fa passare ms e chiama i timer attivi, come un periodo di $.clock.every.
  const advance = async (ms: number) => {
    now += ms
    for (const t of timers) if (!t.cancelled) t.fn()
    for (let i = 0; i < 5; i++) await tick()
  }
  return { clock, timers, advance }
}

describe('battito', () => {
  test('ogni 60 s seenAt va all ora del battito, nella coda della scheda', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    const c = fakeClock(1000)
    const errors: unknown[] = []
    heartbeat(c.clock, s.state, e => errors.push(e))
    expect(c.timers.map(t => t.ms)).toEqual([BEAT_MS])
    await c.advance(BEAT_MS)
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1000 + BEAT_MS })
    await c.advance(BEAT_MS)
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1000 + 2 * BEAT_MS })
    expect(errors).toEqual([])
  })

  test('un battito aspetta la scrittura della scheda già in coda', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await open(f.store)
    f.hold.add(`set ${META}`)
    const late = s.state.set('x', 1)
    await tick()
    const beat = s.state.beat(9000)
    await tick()
    expect(f.ops.filter(op => op === `set ${META}`).length).toBe(2)
    f.release(`set ${META}`)
    expect(await late).toEqual({ ok: true })
    expect(await beat).toEqual({ ok: true })
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 9000 })
  })

  test('dopo un reload lo stato nuovo trova la scheda e il battito riparte da lì', async () => {
    const f = fakeStore()
    const first = await open(f.store)
    heartbeat(fakeClock(1000).clock, first.state, () => undefined)
    // Reload: la mod riparte, $.clock.every di prima è fermo.
    const again = await open(f.store)
    expect(again.known).toBe(true)
    const c = fakeClock(1000 + 3 * BEAT_MS)
    heartbeat(c.clock, again.state, () => undefined)
    await c.advance(BEAT_MS)
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1000 + 4 * BEAT_MS })
  })

  test('un battito che rifiuta va a onError; dopo close il battito non scrive più', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    const c = fakeClock(1000)
    const errors: unknown[] = []
    heartbeat(c.clock, s.state, e => errors.push(e))
    f.fail.set(`set ${META}`, 1)
    await c.advance(BEAT_MS)
    expect(errors).toEqual([{ ok: false, op: 'set', key: META, error: 'no set' }])
    await s.state.close()
    await c.advance(BEAT_MS)
    expect(f.data.size).toBe(0)
    expect(errors.at(-1)).toEqual({ ok: false, op: 'set', key: META, error: 'session closed' })
  })

  test('la scheda riscritta dopo un rifiuto porta l ultimo seenAt, non quello della nascita', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 2)
    const s = await open(f.store)
    expect(await s.state.beat(5000)).toMatchObject({ ok: false })
    expect(await s.state.set('x', 1)).toEqual({ ok: true })
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 5000 })
  })

  test('un battito riuscito rimette la scheda: la set dopo non la riscrive', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await open(f.store)
    expect(await s.state.beat(5000)).toEqual({ ok: true })
    await s.state.set('x', 1)
    expect(f.ops.filter(op => op === `set ${META}`).length).toBe(2)
  })

  // Battito di un evento (ICH-578): conta solo se lo store ha un battito di più di BEAT_MS.
  const metaSets = (f: ReturnType<typeof fakeStore>) => f.ops.filter(op => op === `set ${META}`).length

  test('con il timer fermo (periodo rifiutato) un evento dopo più di 60 s aggiorna seenAt', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(await s.state.beat(1000 + BEAT_MS + 1, true)).toEqual({ ok: true })
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1000 + BEAT_MS + 1 })
  })

  test('con un battito di 60 s o meno l evento non scrive: né dopo la nascita, né dopo il timer, né con l orologio indietro', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    expect(await s.state.beat(1000 + BEAT_MS, true)).toEqual({ ok: true })
    await s.state.beat(5000)
    expect(await s.state.beat(5000 + BEAT_MS, true)).toEqual({ ok: true })
    expect(await s.state.beat(10, true)).toEqual({ ok: true })
    expect(metaSets(f)).toBe(2)
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 5000 })
  })

  test('dopo un reload conta la scheda trovata nello store', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, FRESH]]))
    const s = await open(f.store)
    await s.state.beat(1000 + BEAT_MS, true)
    expect(f.ops).not.toContain(`set ${META}`)
    await s.state.beat(1000 + BEAT_MS + 1, true)
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1000 + BEAT_MS + 1 })
  })

  test('un battito del timer già in coda conta: l evento subito dopo non scrive', async () => {
    const f = fakeStore()
    const s = await open(f.store)
    f.hold.add(`set ${META}`)
    const timer = s.state.beat(1000 + 2 * BEAT_MS)
    const event = s.state.beat(1000 + 2 * BEAT_MS + 1, true)
    await tick()
    f.release(`set ${META}`)
    expect(await timer).toEqual({ ok: true })
    expect(await event).toEqual({ ok: true })
    expect(metaSets(f)).toBe(2)
  })

  test('un battito rifiutato non conta: l evento dopo scrive, anche con la scheda della nascita mai scritta', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 2)
    const s = await openSession(f.store, ID, FRESH)
    if (!s.state) throw new Error('stato assente')
    expect(await s.state.beat(1001, true)).toMatchObject({ ok: false })
    expect(await s.state.beat(1002, true)).toEqual({ ok: true })
    expect(f.data.get(META)).toEqual({ ...FRESH, seenAt: 1002 })
  })
})

describe('sessioni morte', () => {
  const NOW = 100 * DEAD_MS
  const meta = (seenAt: number) => ({ startedAt: 1, seenAt, root: '/w' })

  test('appena sotto la soglia la sessione è viva, appena sopra è morta', async () => {
    const f = fakeStore(new Map<string, unknown>([
      ['s:viva:meta', meta(NOW - DEAD_MS)],
      ['s:morta:meta', meta(NOW - DEAD_MS - 1)],
    ]))
    expect(await sweeper()(f.store, ID, NOW)).toEqual({ sessions: 1, keys: 1, lost: [{ sessionId: 'morta', n: 0 }], errors: [] })
    expect([...f.data.keys()]).toEqual(['s:viva:meta'])
  })

  test('una seconda ricerca entro un minuto non fa niente; dopo un minuto sì', async () => {
    const f = fakeStore()
    const sweep = sweeper()
    expect(await sweep(f.store, ID, NOW)).toMatchObject({ sessions: 0 })
    f.data.set('s:morta:meta', meta(0))
    const ops = f.ops.length
    expect(await sweep(f.store, ID, NOW + 59_999)).toBeUndefined()
    expect(f.ops.length).toBe(ops)
    expect(await sweep(f.store, ID, NOW + 60_000)).toMatchObject({ sessions: 1 })
  })

  test('conta le domande aperte, cancella tutte le chiavi della sessione morta (la scheda per ultima) e le orfane', async () => {
    const f = fakeStore(new Map<string, unknown>([
      ['s:morta:meta', meta(0)],
      ['s:morta:q:1', 'a'],
      ['s:morta:q:2', 'b'],
      ['s:morta:retain:count', 3],
      ['s:orfana:q:9', 'c'],
      ['s:rotta:meta', { startedAt: 'ieri' }],
      ['fc:abc', 1],
      ['ui:lost:x', { n: 1 }],
      [META, meta(0)],
      [`s:${ID}:q:1`, 'mia'],
    ]))
    const r = await sweeper()(f.store, ID, NOW)
    expect(r).toEqual({
      sessions: 3,
      keys: 6,
      lost: [{ sessionId: 'morta', n: 2 }, { sessionId: 'orfana', n: 1 }, { sessionId: 'rotta', n: 0 }],
      errors: [],
    })
    // fc:, ui:lost: e la sessione corrente restano; la scheda vecchia della sessione corrente la tratta openSession.
    expect([...f.data.keys()]).toEqual(['fc:abc', 'ui:lost:x', META, `s:${ID}:q:1`])
    expect(f.ops.filter(op => op.startsWith('delete s:morta'))).toEqual(['delete s:morta:q:1', 'delete s:morta:q:2', 'delete s:morta:retain:count', 'delete s:morta:meta'])
  })

  test('una delete che rifiuta torna come errore, la scheda resta e la ricerca dopo la finisce', async () => {
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:altra:meta', meta(0)]]))
    f.fail.set('delete s:morta:q:1', 1)
    const r = await sweeper()(f.store, ID, NOW)
    // sessions conta solo la sessione pulita fino alla scheda; lost ha anche quella rimasta, per il primo conteggio.
    expect(r).toEqual({ sessions: 1, keys: 1, lost: [{ sessionId: 'morta', n: 1 }, { sessionId: 'altra', n: 0 }], errors: [{ op: 'delete', key: 's:morta:q:1', error: 'no delete' }] })
    expect([...f.data.keys()]).toEqual(['s:morta:meta', 's:morta:q:1'])
    expect(await sweeper()(f.store, ID, NOW)).toMatchObject({ sessions: 1, keys: 2, errors: [] })
    expect(f.data.size).toBe(0)
  })

  test('le domande perse passano una volta per morte: la pulizia a metà non le ripete, una seconda morte sì', async () => {
    const calls: [string, number][] = []
    const report = lostReporter(async (_store, id, n) => void calls.push([id, n]))
    const sweep = sweeper()
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:morta:q:2', 'b'], ['s:morta:q:3', 'c']]))
    f.fail.set('delete s:morta:q:3', 2)
    // Prima ricerca: q:3 resta con la scheda; la seconda la ritrova con una domanda sola e non la ripassa.
    await sweep(f.store, ID, NOW, report)
    await sweep(f.store, ID, NOW + 60_000, report)
    await sweep(f.store, ID, NOW + 120_000, report)
    expect(f.data.size).toBe(0)
    expect(calls).toEqual([['morta', 3]])
    // Lo stesso id muore di nuovo dopo la pulizia completa (claude --resume, poi un altro crash).
    f.data.set('s:morta:meta', meta(0))
    f.data.set('s:morta:q:9', 'd')
    await sweep(f.store, ID, NOW + 180_000, report)
    expect(calls).toEqual([['morta', 3], ['morta', 1]])
  })

  // Terza review di ICH-264, #2: con la porta vera della UI, un secondo processo che pulisce la stessa morte dopo una
  // pulizia a metà non scrive il suo conteggio più piccolo sopra il totale.
  test('due processi sulla stessa morte, il primo con la pulizia a metà: il conteggio resta il totale', async () => {
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:morta:q:2', 'b'], ['s:morta:q:3', 'c']]))
    f.fail.set('delete s:morta:q:3', 1)
    await sweeper()(f.store, ID, NOW, lostReporter(recordLost))
    expect([...f.data.keys()]).toEqual(['s:morta:meta', 's:morta:q:3', 'ui:lost:morta:0'])
    await sweeper()(f.store, ID, NOW, lostReporter(recordLost))
    expect([...f.data.entries()]).toEqual([['ui:lost:morta:0', { n: 3 }]])
  })

  test('il conteggio passa all interfaccia con la vita della morte: il seenAt della scheda morta, nessuno per un orfana', async () => {
    const calls: [string, number, number | undefined][] = []
    const report = lostReporter(async (_store, id, n, life) => void calls.push([id, n, life]))
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(5)], ['s:morta:q:1', 'a'], ['s:orfana:q:1', 'b']]))
    await sweeper()(f.store, ID, NOW, report)
    expect(calls).toEqual([['morta', 1, 5], ['orfana', 1, undefined]])
    // Alla nascita (claude --resume dopo un crash) la vita è quella della scheda morta dello stesso id.
    const g = fakeStore(new Map<string, unknown>([[META, meta(7)], [`s:${ID}:q:1`, 'domanda']]))
    await openSession(g.store, ID, { startedAt: NOW, seenAt: NOW, root: '/w' }, report)
    expect(calls.at(-1)).toEqual([ID, 1, 7])
  })

  // Finding #4 della terza review di ICH-264: con una chiave per id, una morte nuova con lo stesso numero di domande
  // di un conteggio non raccolto non scriveva niente. Con una chiave per morte (ICH-650) le due restano.
  test('una morte nuova dello stesso id con lo stesso n di un conteggio non raccolto: due chiavi, la raccolta consegna la somma', async () => {
    const report = lostReporter(recordLost)
    const sweep = sweeper()
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:morta:q:2', 'b']]))
    await sweep(f.store, ID, NOW, report)
    // Lo stesso id riprende senza fascia e muore di nuovo con due domande.
    f.data.set('s:morta:meta', meta(1000))
    f.data.set('s:morta:q:3', 'c')
    f.data.set('s:morta:q:4', 'd')
    await sweep(f.store, ID, NOW + 60_000, report)
    expect([...f.data.entries()]).toEqual([['ui:lost:morta:0', { n: 2 }], ['ui:lost:morta:1000', { n: 2 }]])
    const texts: string[] = []
    expect(await collectLost(f.store, async text => (texts.push(text), { ok: true }))).toEqual({ sessions: 2, n: 4, errors: [] })
    expect([texts, f.data.size]).toEqual([[lostText(4)], 0])
  })

  test('una morte nuova dello stesso id scritta durante la raccolta, dopo la consegna: la raccolta non la cancella e quella dopo la consegna', async () => {
    const report = lostReporter(recordLost)
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:morta:q:2', 'b']]))
    await sweeper()(f.store, ID, NOW, report)
    const texts: string[] = []
    // Fra la consegna e la rilettura lo stesso id, ripreso, muore di nuovo con due domande, e un'altra ricerca lo pulisce.
    const deliver = async (text: string) => {
      texts.push(text)
      f.data.set('s:morta:meta', meta(1000))
      f.data.set('s:morta:q:3', 'c')
      f.data.set('s:morta:q:4', 'd')
      await sweeper()(f.store, ID, NOW, report)
      return { ok: true } as const
    }
    expect(await collectLost(f.store, deliver)).toEqual({ sessions: 1, n: 2, errors: [] })
    expect([...f.data.entries()]).toEqual([['ui:lost:morta:1000', { n: 2 }]])
    expect(await collectLost(f.store, async text => (texts.push(text), { ok: true }))).toEqual({ sessions: 1, n: 2, errors: [] })
    expect([texts, f.data.size]).toEqual([[lostText(2), lostText(2)], 0])
  })

  // Una sessione orfana non ha una vita: session.end e la ricerca delle sessioni morte scrivono la stessa chiave, e la
  // seconda non scrive sotto il conteggio della prima.
  test('sessione orfana: session.end e la ricerca delle sessioni morte usano tutte e due ui:lost:<id>, con la regola del più grande', async () => {
    const f = fakeStore(new Map<string, unknown>([['s:orfana:q:1', 'a'], ['s:orfana:q:2', 'b']]))
    expect(await lostAtEnd(f.store, 'orfana')).toEqual({ errors: [], unsaved: false })
    expect(f.ops).toEqual(['keys *', 'get s:orfana:ui:exit', 'get s:orfana:meta', 'vget ui:lost:orfana', 'vset ui:lost:orfana'])
    // La pulizia di session.end non è arrivata: le chiavi della sessione le trova la ricerca.
    const before = f.ops.length
    expect(await sweeper()(f.store, ID, NOW, lostReporter(recordLost))).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: 'orfana', n: 2 }], errors: [] })
    expect(f.ops.slice(before).filter(op => op.includes('ui:lost'))).toEqual(['vget ui:lost:orfana'])
    expect([...f.data.entries()]).toEqual([['ui:lost:orfana', { n: 2 }]])
  })

  // Seconda review di ICH-264, #3: la deduplica vale per una morte, non per l'id.
  test('una seconda morte dello stesso id passa anche se un altra sessione ha finito la pulizia della prima', async () => {
    const calls: string[] = []
    const reporter = (who: string) => lostReporter(async (_store, id, n) => void calls.push(`${who} ${id}:${n}`))
    const [x, y] = [reporter('x'), reporter('y')]
    const [sweepX, sweepY] = [sweeper(), sweeper()]
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:morta:q:2', 'b']]))
    f.fail.set('delete s:morta:q:2', 1)
    // x lascia la pulizia a metà e ricorda la morte; y la finisce.
    await sweepX(f.store, ID, NOW, x)
    await sweepY(f.store, ID, NOW, y)
    expect(f.data.size).toBe(0)
    // Lo stesso id riprende e muore di nuovo: la scheda morta ha un altro seenAt.
    f.data.set('s:morta:meta', meta(1000))
    f.data.set('s:morta:q:9', 'c')
    await sweepX(f.store, ID, NOW + 60_000, x)
    expect(calls).toEqual(['x morta:2', 'y morta:1', 'x morta:1'])
    expect(f.data.size).toBe(0)
  })

  // Review di ICH-264, #1: prima il conteggio all'interfaccia, poi le delete; un conteggio non salvato non va via con
  // le domande.
  test('l interfaccia riceve il conteggio prima delle delete; se non lo salva, le chiavi restano e la ricerca dopo riprova', async () => {
    const refused = { op: 'set', key: 'ui:lost:morta', error: 'store pieno' } as const
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)], ['s:morta:q:1', 'a'], ['s:altra:meta', meta(0)]]))
    const calls: string[] = []
    let refuse = true
    const report = lostReporter(async (_store, id, n) => {
      calls.push(`${id}:${n} dopo ${f.ops.filter(op => op.startsWith('delete')).length} delete`)
      return refuse && id === 'morta' ? refused : undefined
    })
    const sweep = sweeper()
    // La ricerca non forza la pulizia (ICH-653 vale solo alla nascita): con il rifiuto le chiavi restano.
    expect(await sweep(f.store, ID, NOW, report)).toEqual({ sessions: 1, keys: 1, lost: [{ sessionId: 'morta', n: 1, refused, life: 0 }, { sessionId: 'altra', n: 0 }], errors: [] })
    expect([...f.data.keys()]).toEqual(['s:morta:meta', 's:morta:q:1'])
    refuse = false
    expect(await sweep(f.store, ID, NOW + 60_000, report)).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: 'morta', n: 1 }], errors: [] })
    expect(f.data.size).toBe(0)
    expect(calls).toEqual(['morta:1 dopo 0 delete', 'altra:0 dopo 0 delete', 'morta:1 dopo 1 delete'])
  })

  // ICH-653 (decisione dell'utente del 2026-12-07): alla nascita un conteggio rifiutato non ferma la pulizia. Prima la
  // sessione restava senza stato a ogni evento e, con lo store pieno, le chiavi del processo morto non andavano mai via.
  test('alla nascita, se l interfaccia non salva il conteggio del processo morto: la pulizia cancella lo stesso, riprova il conteggio dopo le delete e restituisce il rifiuto con la vita', async () => {
    const old = meta(NOW - DEAD_MS - 1)
    const f = fakeStore(new Map<string, unknown>([[META, old], [`s:${ID}:q:1`, 'domanda']]))
    const refused = { op: 'set', key: `ui:lost:${ID}:${old.seenAt}`, error: 'store pieno' } as const
    const calls: string[] = []
    const report = lostReporter(async (_store, id, n) => (calls.push(`${id}:${n} dopo ${f.ops.filter(op => op.startsWith('delete')).length} delete`), refused))
    const fresh = { startedAt: NOW, seenAt: NOW, root: '/w' }
    const s = await openSession(f.store, ID, fresh, report)
    expect(s.state).toBeDefined()
    expect(s).toMatchObject({ known: false, absent: false, errors: [] })
    expect(s.swept).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1, retried: refused, refused, life: old.seenAt }], errors: [] })
    expect(calls).toEqual([`${ID}:1 dopo 0 delete`, `${ID}:1 dopo 2 delete`])
    expect([...f.data.entries()]).toEqual([[META, fresh]])
  })

  // Lo store pieno rifiuta la chiave nuova di ui:lost:; le delete del processo morto liberano lo spazio.
  test('alla nascita con lo store pieno: il conteggio rifiutato prima delle delete passa dopo, con la porta vera della UI', async () => {
    const old = meta(NOW - DEAD_MS - 1)
    const f = fakeStore(new Map<string, unknown>([[META, old], [`s:${ID}:q:1`, 'domanda']]))
    const key = `ui:lost:${ID}:${old.seenAt}`
    f.fail.set(`vset ${key}`, 1)
    const s = await openSession(f.store, ID, { startedAt: NOW, seenAt: NOW, root: '/w' }, lostReporter(recordLost))
    expect(s.state).toBeDefined()
    expect(s.swept).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1, retried: { op: 'set', key, error: 'no vset' } }], errors: [] })
    expect(f.data.get(key)).toEqual({ n: 1 })
  })

  test('alla nascita con il conteggio rifiutato due volte e una delete rifiutata: niente stato; l evento dopo finisce la pulizia senza un altro conteggio', async () => {
    const old = meta(NOW - DEAD_MS - 1)
    const f = fakeStore(new Map<string, unknown>([[META, old], [`s:${ID}:q:1`, 'domanda'], [`s:${ID}:q:2`, 'altra']]))
    f.fail.set(`delete s:${ID}:q:2`, 1)
    const refused = { op: 'set', key: `ui:lost:${ID}:${old.seenAt}`, error: 'store pieno' } as const
    let calls = 0
    const report = lostReporter(async () => (calls++, refused))
    const fresh = { startedAt: NOW, seenAt: NOW, root: '/w' }
    const s = await openSession(f.store, ID, fresh, report)
    expect(s.state).toBeUndefined()
    expect(s.swept).toEqual({
      sessions: 0,
      keys: 1,
      lost: [{ sessionId: ID, n: 2, retried: refused, refused, life: old.seenAt }],
      errors: [{ op: 'delete', key: `s:${ID}:q:2`, error: 'no delete' }],
    })
    expect([...f.data.keys()]).toEqual([META, `s:${ID}:q:2`])
    // Il conteggio della prima lettura è già tornato a chi chiama: l'evento dopo non lo ripete.
    const again = await openSession(f.store, ID, fresh, report)
    expect(again.state).toBeDefined()
    expect(again.swept).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1 }], errors: [] })
    expect(calls).toBe(2)
    expect([...f.data.entries()]).toEqual([[META, fresh]])
  })

  // ICH-653 (decisione dell'utente del 2026-12-07): session.end senza conteggio segna la scheda morta (endLife). Prima un
  // claude --resume entro 10 minuti riusava lo stato, con le domande della vita finita, e la ricerca aspettava 10 minuti.
  test('dopo una fine senza conteggio la nascita dello stesso id un minuto dopo conta e cancella le domande della vita finita; la ricerca di un altra sessione pure', async () => {
    const at = NOW
    const marked = at - DEAD_MS - 1
    const ended = () => {
      const f = fakeStore(new Map<string, unknown>([[META, meta(at)], [`s:${ID}:q:1`, 'domanda']]))
      f.fail.set(`vset ui:lost:${ID}:${at}`, 1)
      return f
    }
    const f = ended()
    expect(await lostAtEnd(f.store, ID, () => false, at)).toMatchObject({ unsaved: true })
    expect(f.data.get(META)).toEqual(meta(marked))
    const fresh = { startedAt: at + 60_000, seenAt: at + 60_000, root: '/w' }
    const s = await openSession(f.store, ID, fresh, lostReporter(recordLost))
    expect(s.state).toBeDefined()
    expect(s).toMatchObject({ known: false, swept: { sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1 }], errors: [] } })
    expect([...f.data.entries()]).toEqual([[`ui:lost:${ID}:${marked}`, { n: 1 }], [META, fresh]])
    const g = ended()
    await lostAtEnd(g.store, ID, () => false, at)
    expect(await sweeper()(g.store, 'altra', at + 60_000, lostReporter(recordLost))).toEqual({ sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1 }], errors: [] })
    expect([...g.data.entries()]).toEqual([[`ui:lost:${ID}:${marked}`, { n: 1 }]])
  })

  test('un orologio tornato indietro non ferma la ricerca', async () => {
    const f = fakeStore()
    const sweep = sweeper()
    expect(await sweep(f.store, ID, NOW)).toMatchObject({ sessions: 0 })
    f.data.set('s:morta:meta', meta(0))
    expect(await sweep(f.store, ID, NOW - 3_600_000)).toMatchObject({ sessions: 1 })
  })

  test('keys o get che rifiutano: errore restituito, niente cancellato', async () => {
    const f = fakeStore(new Map<string, unknown>([['s:morta:meta', meta(0)]]))
    f.fail.set('keys *', 1)
    expect(await sweeper()(f.store, ID, NOW)).toEqual({ sessions: 0, keys: 0, lost: [], errors: [{ op: 'keys', key: 's:*', error: 'no keys' }] })
    f.fail.set('get s:morta:meta', 1)
    expect(await sweeper()(f.store, ID, NOW)).toEqual({ sessions: 0, keys: 0, lost: [], errors: [{ op: 'get', key: 's:morta:meta', error: 'no get' }] })
    expect(f.data.size).toBe(1)
  })

  // Commento della review di ICH-240 su ICH-241: claude --resume dopo un crash riusa l'id.
  test('alla nascita una scheda dello stesso id senza battito da più di 10 minuti è di un processo morto', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, meta(NOW - DEAD_MS - 1)], [`s:${ID}:q:1`, 'domanda']]))
    const s = await openSession(f.store, ID, { startedAt: NOW, seenAt: NOW, root: '/w' })
    expect(s).toMatchObject({ known: false, startedAt: NOW, errors: [], swept: { sessions: 1, keys: 2, lost: [{ sessionId: ID, n: 1 }], errors: [] } })
    expect([...f.data.entries()]).toEqual([[META, { startedAt: NOW, seenAt: NOW, root: '/w' }]])
  })

  test('alla nascita una delete rifiutata nella pulizia del processo morto: nessuno stato, scheda vecchia; l evento dopo finisce', async () => {
    const old = meta(NOW - DEAD_MS - 1)
    const f = fakeStore(new Map<string, unknown>([[META, old], [`s:${ID}:q:1`, 'domanda']]))
    f.fail.set(`delete s:${ID}:q:1`, 1)
    const fresh = { startedAt: NOW, seenAt: NOW, root: '/w' }
    const s = await openSession(f.store, ID, fresh)
    expect(s).toEqual({
      state: undefined,
      known: false,
      absent: false,
      startedAt: NOW,
      errors: [],
      swept: { sessions: 0, keys: 0, lost: [{ sessionId: ID, n: 1 }], errors: [{ op: 'delete', key: `s:${ID}:q:1`, error: 'no delete' }] },
    })
    expect([...f.data.entries()]).toEqual([[META, old], [`s:${ID}:q:1`, 'domanda']])
    const again = await openSession(f.store, ID, fresh)
    expect(again).toMatchObject({ known: false, errors: [], swept: { sessions: 1, keys: 2, errors: [] } })
    expect(again.state).toBeDefined()
    expect([...f.data.entries()]).toEqual([[META, fresh]])
  })

  test('alla nascita una scheda dello stesso id con un battito recente resta (reload)', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, meta(NOW - DEAD_MS)], [`s:${ID}:q:1`, 'domanda']]))
    const s = await openSession(f.store, ID, { startedAt: NOW, seenAt: NOW, root: '/w' })
    expect(s).toMatchObject({ known: true, startedAt: 1, swept: undefined })
    expect(f.data.size).toBe(2)
  })

  test('nel turno di un subagente una scheda di un processo morto non fa una sessione nota', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, meta(NOW - DEAD_MS - 1)]]))
    const born = await bornState(f.store, { surfaces: async () => ['terminal'], root: async () => '/w' }, ID, NOW, false)
    expect(born).toMatchObject({ known: false, startedAt: NOW, stored: true })
  })

  test('nascita con la scheda di un processo morto e keys che rifiuta: nessuno stato, si riprova all evento dopo', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, meta(0)]]))
    f.fail.set('keys *', 1)
    const s = await openSession(f.store, ID, { startedAt: NOW, seenAt: NOW, root: '/w' })
    expect(s).toMatchObject({ state: undefined, errors: [{ op: 'keys', key: `s:${ID}:*`, error: 'no keys' }] })
    expect(f.data.get(META)).toEqual(meta(0))
  })
})
