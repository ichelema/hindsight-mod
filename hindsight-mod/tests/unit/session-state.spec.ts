import { describe, expect, test } from 'bun:test'
import { clearSession, openSession } from '../../src/core/session-state'
import type { StorePort } from '../../src/ports/ports'

const ID = 'abcdef1234567890'
const META = `s:${ID}:meta`
const FRESH = { startedAt: 1000, seenAt: 1000, root: '/w' }

// Store finto: ops registra "<op> <chiave>" all'inizio di ogni chiamata; hold trattiene una chiamata fino a release.
function fakeStore(data = new Map<string, unknown>()) {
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
  }
  const release = (call: string) => held.get(call)?.()
  return { store, data, ops, fail, hold, release }
}
const tick = () => new Promise<void>(r => setTimeout(r, 0))

describe('apertura', () => {
  test('la scheda va nello store prima di ogni altra chiave, tutte con il prefisso della sessione', async () => {
    const f = fakeStore()
    const s = await openSession(f.store, ID, FRESH)
    expect(s).toMatchObject({ known: false, startedAt: 1000, errors: [] })
    expect(await s.state.set('retain:count', 3)).toEqual({ ok: true })
    expect(f.ops).toEqual([`get ${META}`, `set ${META}`, `set s:${ID}:retain:count`])
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('una scheda già nello store (reload) resta com è', async () => {
    const old = { startedAt: 5, seenAt: 7, root: '/r' }
    const f = fakeStore(new Map([[META, old]]))
    const s = await openSession(f.store, ID, FRESH)
    expect(s).toMatchObject({ known: true, startedAt: 5, errors: [] })
    await s.state.set('x', 1)
    expect(f.ops).toEqual([`get ${META}`, `set s:${ID}:x`])
    expect(f.data.get(META)).toEqual(old)
  })

  test('una scheda senza startedAt numerico vale come assente e si riscrive', async () => {
    const f = fakeStore(new Map<string, unknown>([[META, { startedAt: 'ieri' }]]))
    const s = await openSession(f.store, ID, FRESH)
    expect(s.known).toBe(false)
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('get che rifiuta: errore restituito, la scheda si scrive lo stesso', async () => {
    const f = fakeStore()
    f.fail.set(`get ${META}`, 1)
    const s = await openSession(f.store, ID, FRESH)
    expect(s.errors).toEqual([{ op: 'get', key: META, error: 'no get' }])
    expect(f.data.get(META)).toEqual(FRESH)
  })

  test('scheda che non si scrive: errore restituito; la scrittura dopo riprova la scheda prima della chiave', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await openSession(f.store, ID, FRESH)
    expect(s.errors).toEqual([{ ok: false, op: 'set', key: META, error: 'no set' }])
    expect(await s.state.set('x', 1)).toEqual({ ok: true })
    expect(f.ops).toEqual([`get ${META}`, `set ${META}`, `set ${META}`, `set s:${ID}:x`])
  })

  test('scheda che non si scrive mai: la chiave non va nello store, nessuna chiave senza scheda', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 9)
    const s = await openSession(f.store, ID, FRESH)
    expect(await s.state.set('x', 1)).toEqual({ ok: false, op: 'set', key: META, error: 'no set' })
    expect(f.data.size).toBe(0)
    expect(f.ops).not.toContain(`set s:${ID}:x`)
  })
})

describe('scritture', () => {
  test('due scritture sulla stessa chiave vanno in serie: la seconda parte quando la prima è finita', async () => {
    const f = fakeStore()
    const s = await openSession(f.store, ID, FRESH)
    f.hold.add(`set s:${ID}:x`)
    const first = s.state.set('x', 1)
    const second = s.state.set('x', 2)
    await tick()
    expect(f.ops.filter(op => op === `set s:${ID}:x`).length).toBe(1)
    f.release(`set s:${ID}:x`)
    expect(await Promise.all([first, second])).toEqual([{ ok: true }, { ok: true }])
    expect(f.data.get(`s:${ID}:x`)).toBe(2)
  })

  test('chiavi diverse non si aspettano', async () => {
    const f = fakeStore()
    const s = await openSession(f.store, ID, FRESH)
    f.hold.add(`set s:${ID}:x`)
    void s.state.set('x', 1)
    expect(await s.state.set('y', 2)).toEqual({ ok: true })
    f.release(`set s:${ID}:x`)
  })

  test('set e delete che rifiutano non lanciano: l esito torna a chi chiama e la coda va avanti', async () => {
    const f = fakeStore()
    const s = await openSession(f.store, ID, FRESH)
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
    const before = await openSession(f.store, ID, FRESH)
    f.hold.add(`set s:${ID}:x`)
    void before.state.set('x', 1)
    await tick()
    const after = await openSession(f.store, ID, FRESH)
    expect(await after.state.set('x', 2)).toEqual({ ok: true })
    f.release(`set s:${ID}:x`)
  })
})

describe('fine sessione', () => {
  test('close aspetta le scritture accettate, cancella le chiavi della sessione (la scheda per ultima) e rifiuta le nuove', async () => {
    const f = fakeStore(new Map([['s:altra:meta', FRESH]]))
    const s = await openSession(f.store, ID, FRESH)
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

  test('una scrittura in attesa della scheda quando arriva close non entra nello store', async () => {
    const f = fakeStore()
    f.fail.set(`set ${META}`, 1)
    const s = await openSession(f.store, ID, FRESH)
    f.hold.add(`set ${META}`)
    const late = s.state.set('x', 1)
    await tick()
    const closing = s.state.close()
    f.release(`set ${META}`)
    expect(await late).toEqual({ ok: false, op: 'set', key: `s:${ID}:x`, error: 'session closed' })
    await closing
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

  test('clearSession non tocca una sessione con un id che ne prolunga un altro', async () => {
    const f = fakeStore(new Map<string, unknown>([[`s:${ID}0:meta`, FRESH]]))
    expect(await clearSession(f.store, ID)).toEqual([])
    expect(f.data.size).toBe(1)
  })
})
