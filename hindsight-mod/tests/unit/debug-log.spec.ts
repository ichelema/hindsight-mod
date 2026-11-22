import { describe, expect, test } from 'bun:test'
import { createDebugLog } from '../../src/core/debug-log'
import type { ClockPort, FsPort } from '../../src/ports/ports'

const START = Date.UTC(2026, 10, 16, 23, 59, 59, 5)
const FILE = '/logs/hindsight-mod-2026-11-16-abcdef12.jsonl'

function fakes(files = new Map<string, string>()) {
  const calls: string[] = []
  const timers: (() => void)[] = []
  const delays: number[] = []
  let now = START
  const fs: FsPort = {
    read: async p => (calls.push(`read ${p}`), files.get(p) ?? ''),
    write: async (p, t) => void (calls.push(`write ${p}`), files.set(p, t)),
    stat: async p => (calls.push(`stat ${p}`), { size: Buffer.byteLength(files.get(p) ?? ''), mtimeMs: 0 }),
    exists: async p => (calls.push(`exists ${p}`), files.has(p)),
  }
  const clock: ClockPort = {
    now: async () => now,
    sleep: async () => undefined,
    after: (ms, fn) => {
      delays.push(ms)
      timers.push(fn)
      return { cancel: () => timers.splice(timers.indexOf(fn), 1) }
    },
    every: () => ({ cancel: () => undefined }),
  }
  const tick = (ms: number) => (now += ms)
  const fire = async () => {
    for (const fn of timers.splice(0)) fn()
    await new Promise(r => setTimeout(r, 0))
  }
  return { fs, clock, files, calls, timers, delays, tick, fire }
}

const make = (f: ReturnType<typeof fakes>, enabled = true) =>
  createDebugLog(f.fs, f.clock, { enabled, dir: '/logs' }, 'abcdef1234567890', START)

describe('log di debug', () => {
  test('riga JSON con ts ISO UTC con millisecondi e Z, senza escape dei caratteri non ASCII', async () => {
    const f = fakes()
    const log = make(f)
    f.tick(1000)
    await log.event('session_start', { session_id: 'abcdef1234567890', luogo: 'città' })
    await log.flush()
    const text = f.files.get(FILE) ?? ''
    expect(text).toBe('{"ts":"2026-11-17T00:00:00.005Z","event":"session_start","session_id":"abcdef1234567890","luogo":"città"}\n')
  })

  test('il file prende la data UTC di inizio della sessione e i primi 8 caratteri dell id', async () => {
    const f = fakes()
    const log = make(f)
    f.tick(86_400_000)
    await log.event('x')
    await log.flush()
    expect([...f.files.keys()]).toEqual([FILE])
  })

  test('il buffer va nel file solo dopo 1 s, con un solo timer per più eventi', async () => {
    const f = fakes()
    const log = make(f)
    await log.event('a')
    await log.event('b')
    expect(f.calls).toEqual([])
    expect(f.timers.length).toBe(1)
    expect(f.delays).toEqual([1000])
    await f.fire()
    expect(f.files.get(FILE)?.split('\n').filter(Boolean).map(l => JSON.parse(l).event)).toEqual(['a', 'b'])
  })

  test('flush scrive subito, cancella il timer e aggiunge le righe al file esistente', async () => {
    const f = fakes(new Map([[FILE, '{"ts":"t","event":"vecchia"}\n']]))
    const log = make(f)
    await log.event('nuova')
    await log.flush()
    expect(f.timers.length).toBe(0)
    expect(f.files.get(FILE)).toStartWith('{"ts":"t","event":"vecchia"}\n{"ts":')
    expect(f.files.get(FILE)).toContain('"event":"nuova"')
  })

  test('flush in serie: due scritture insieme non perdono righe', async () => {
    const f = fakes()
    const log = make(f)
    await log.event('a')
    const first = log.flush()
    await log.event('b')
    await Promise.all([first, log.flush()])
    expect(f.files.get(FILE)?.split('\n').filter(Boolean).length).toBe(2)
  })

  test('un file oltre 3 MiB non riceve più righe: il log continua in -2, poi in -3', async () => {
    const big = 'x'.repeat(3 * 1024 * 1024 + 1)
    const f = fakes(new Map([[FILE, big]]))
    const log = make(f)
    await log.event('a')
    await log.flush()
    const second = FILE.replace('.jsonl', '-2.jsonl')
    expect(f.files.get(FILE)).toBe(big)
    expect(f.files.get(second)).toContain('"event":"a"')
    f.files.set(second, big)
    await log.event('b')
    await log.flush()
    expect(f.files.get(FILE.replace('.jsonl', '-3.jsonl'))).toContain('"event":"b"')
  })

  test('un file di 3 MiB esatti riceve ancora righe', async () => {
    const f = fakes(new Map([[FILE, 'x'.repeat(3 * 1024 * 1024)]]))
    const log = make(f)
    await log.event('a')
    await log.flush()
    expect(f.files.get(FILE)).toContain('"event":"a"')
  })

  test('un errore di write si ignora e il log continua', async () => {
    const f = fakes()
    const write = f.fs.write
    f.fs.write = async () => Promise.reject(new Error('EACCES'))
    const log = make(f)
    await log.event('persa')
    await log.flush()
    f.fs.write = write
    await log.event('dopo')
    await log.flush()
    expect(f.files.get(FILE)).toContain('"event":"dopo"')
  })

  test('un orologio che rifiuta non fa lanciare event', async () => {
    const f = fakes()
    f.clock.now = async () => Promise.reject(new Error('no'))
    const log = make(f)
    await log.event('a')
    await log.flush()
    expect(f.calls).toEqual([])
  })

  test('ogni stringa dell evento arriva redatta nella riga scritta, anche nei campi annidati', async () => {
    const f = fakes()
    const log = make(f)
    const secret = `password=${'finto'.repeat(3)}`
    await log.event('x', { testo: `prima ${secret} dopo`, dentro: { lista: [secret, 3], [secret]: 'chiave' } })
    await log.flush()
    const text = f.files.get(FILE) ?? ''
    expect(text).not.toContain('finto')
    expect(JSON.parse(text)).toMatchObject({ event: 'x', testo: 'prima [REDACTED] dopo', dentro: { lista: ['[REDACTED]', 3], '[REDACTED]': 'chiave' } })
  })

  test('un oggetto ciclico non fa lanciare event e non scrive la riga', async () => {
    const f = fakes()
    const log = make(f)
    const c: Record<string, unknown> = {}
    c.self = c
    await log.event('ciclo', { c })
    await log.event('dopo')
    await log.flush()
    expect(f.files.get(FILE)?.split('\n').filter(Boolean).map(l => JSON.parse(l).event)).toEqual(['dopo'])
  })

  test('log spento: nessuna chiamata a fs e nessun timer', async () => {
    const f = fakes()
    const log = make(f, false)
    await log.event('a')
    await log.flush()
    expect(f.calls).toEqual([])
    expect(f.timers.length).toBe(0)
  })
})

describe('eventi dell ultimo file (lastEvents, ICH-587)', () => {
  const line = (event: string) => `{"ts":"t","event":"${event}"}\n`
  const SECOND = FILE.replace('.jsonl', '-2.jsonl')
  const names = async (log: ReturnType<typeof make>) => (await log.lastEvents())?.map(e => e.event)

  test('senza file: undefined, con una sola exists', async () => {
    const f = fakes()
    expect(await make(f).lastEvents()).toBeUndefined()
    expect(f.calls).toEqual([`exists ${FILE}`])
  })

  test('gli eventi del file dal più recente, con i loro campi', async () => {
    const f = fakes(new Map([[FILE, `${line('session_start')}{"ts":"t","event":"store_error","op":"set"}\n${line('bank')}`]]))
    expect(await make(f).lastEvents()).toEqual([
      { ts: 't', event: 'bank' },
      { ts: 't', event: 'store_error', op: 'set' },
      { ts: 't', event: 'session_start' },
    ])
  })

  test('con le continuazioni: l ultimo file, e la riga dopo va dove andava', async () => {
    const full = `${'x'.repeat(3 * 1024 * 1024)}\n${line('config')}`
    expect(await names(make(fakes(new Map([[FILE, full], [SECOND, line('bank')]]))))).toEqual(['bank'])
    // Un file pieno senza il successivo è l'ultimo; la sua prima riga non è un evento e si salta.
    const f = fakes(new Map([[FILE, full]]))
    const log = make(f)
    expect(await names(log)).toEqual(['config'])
    await log.event('a')
    await log.flush()
    expect(f.files.get(FILE)).toBe(full)
    expect(f.files.get(SECOND)).toContain('"event":"a"')
  })

  test('una riga in mezzo che non è un evento si salta', async () => {
    expect(await names(make(fakes(new Map([[FILE, `${line('a')}rotta\nnull\n${line('b')}`]]))))).toEqual(['b', 'a'])
  })

  for (const [name, text] of [
    ['non JSON', `${line('bank')}{"ts":"t","event":"ba`],
    ['JSON senza event', `${line('bank')}{"ts":"t"}\n`],
    ['JSON che non è un oggetto', `${line('bank')}null\n`],
    ['assente (file vuoto)', ''],
  ] as const)
  test(`un ultima riga ${name}: undefined`, async () => {
    expect(await make(fakes(new Map([[FILE, text]]))).lastEvents()).toBeUndefined()
  })

  test('una lettura che rifiuta: undefined, senza lanciare', async () => {
    const f = fakes(new Map([[FILE, line('bank')]]))
    f.fs.read = async () => Promise.reject(new Error('EACCES'))
    expect(await make(f).lastEvents()).toBeUndefined()
  })

  test('log spento: undefined e nessuna chiamata a fs', async () => {
    const f = fakes(new Map([[FILE, line('bank')]]))
    expect(await make(f, false).lastEvents()).toBeUndefined()
    expect(f.calls).toEqual([])
  })
})
