import { describe, expect, test } from 'bun:test'
import { createDebugLog, type LogRow } from '../../src/core/debug-log'
import type { ClockPort, FsPort } from '../../src/ports/ports'

const START = Date.UTC(2026, 10, 16, 23, 59, 59, 5)
const FILE = '/logs/hindsight-mod-2026-11-16-abcdef12.jsonl'
const SECOND = FILE.replace('.jsonl', '-2.jsonl')
const MIB = 1024 * 1024
// Come $.fs: una lettura o una scrittura oltre 4 MiB rifiuta.
const limited = (text: string) => {
  if (Buffer.byteLength(text) > 4 * MIB) throw new Error('over 4 MiB')
  return text
}

function fakes(files = new Map<string, string>()) {
  const calls: string[] = []
  const timers: (() => void)[] = []
  const delays: number[] = []
  let now = START
  const fs: FsPort = {
    read: async p => (calls.push(`read ${p}`), limited(files.get(p) ?? '')),
    write: async (p, t) => void (calls.push(`write ${p}`), files.set(p, limited(t))),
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
    expect(f.files.get(FILE)).toBe(big)
    expect(f.files.get(SECOND)).toContain('"event":"a"')
    f.files.set(SECOND, big)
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

describe('un evento grande passa al file dopo (ICH-546)', () => {
  const rows = (text = '') => text.split('\n').filter(Boolean).map(l => JSON.parse(l))
  const names = (text?: string) => rows(text).map(e => e.event)
  // I byte della riga dell'evento senza il testo: con testo ASCII di n caratteri la riga è di EMPTY + n byte.
  const EMPTY = Buffer.byteLength('{"ts":"2026-11-16T23:59:59.005Z","event":"grande","text":""}\n')

  test('file vicino a 3 MiB e una riga grande: il file resta com era e -2 ha la riga completa', async () => {
    const old = 'x'.repeat(3 * MIB - 10)
    const f = fakes(new Map([[FILE, old]]))
    const log = make(f)
    const text = 'y'.repeat(1.5 * MIB)
    await log.event('grande', { text })
    await log.flush()
    expect(f.files.get(FILE) === old).toBe(true)
    expect(rows(f.files.get(SECOND))[0].text === text).toBe(true)
  })

  test('un totale di 4 MiB esatti resta nel file, un byte in più passa al file dopo', async () => {
    for (const [extra, files] of [[0, [FILE]], [1, [FILE, SECOND]]] as const) {
      const f = fakes(new Map([[FILE, 'x'.repeat(2 * MIB)]]))
      const log = make(f)
      await log.event('grande', { text: 'y'.repeat(2 * MIB - EMPTY + extra) })
      await log.flush()
      expect([...f.files.keys()]).toEqual([...files])
    }
  })

  test('il conto è in byte UTF-8, non in caratteri', async () => {
    const f = fakes(new Map([[FILE, 'x'.repeat(2 * MIB)]]))
    const log = make(f)
    await log.event('grande', { text: '漢'.repeat(900_000) })
    await log.flush()
    expect(f.files.get(FILE)?.length).toBe(2 * MIB)
    expect(names(f.files.get(SECOND))).toEqual(['grande'])
  })

  test('le righe dello stesso buffer passano insieme al file dopo', async () => {
    const old = 'x'.repeat(3 * MIB - 1000)
    const f = fakes(new Map([[FILE, old]]))
    const log = make(f)
    await log.event('prima')
    await log.event('grande', { text: 'y'.repeat(1.5 * MIB) })
    await log.flush()
    expect(f.files.get(FILE) === old).toBe(true)
    expect(names(f.files.get(SECOND))).toEqual(['prima', 'grande'])
  })

  test('un buffer che da solo supera 4 MiB si scrive a gruppi, nell ordine degli eventi', async () => {
    const f = fakes()
    const log = make(f)
    await log.event('a', { text: 'y'.repeat(2.5 * MIB) })
    await log.event('b', { text: 'y'.repeat(2.5 * MIB) })
    await log.event('c')
    await log.flush()
    expect(names(f.files.get(FILE))).toEqual(['a'])
    expect(names(f.files.get(SECOND))).toEqual(['b', 'c'])
  })

  test('molte righe piccole oltre 4 MiB: una scrittura per gruppo, senza perdere righe', async () => {
    const f = fakes()
    const log = make(f)
    for (let n = 0; n < 5000; n++) await log.event('piccola', { n, text: 'y'.repeat(1000) })
    await log.flush()
    expect(f.calls.filter(c => c.startsWith('write'))).toEqual([`write ${FILE}`, `write ${SECOND}`])
    expect([FILE, SECOND].flatMap(p => rows(f.files.get(p))).map(e => e.n)).toEqual(Array.from({ length: 5000 }, (_, n) => n))
  })

  test('una scrittura rifiutata perde solo il suo gruppo', async () => {
    const f = fakes()
    const write = f.fs.write
    let n = 0
    f.fs.write = async (p, t) => (++n === 2 ? Promise.reject(new Error('EIO')) : write(p, t))
    const log = make(f)
    for (const name of ['a', 'b', 'c']) await log.event(name, { text: 'y'.repeat(2.5 * MIB) })
    await log.flush()
    expect([FILE, SECOND].map(p => names(f.files.get(p)))).toEqual([['a'], ['c']])
  })

  test('un evento che da solo supera 4 MiB lascia una riga breve con la sua dimensione, e i vicini restano', async () => {
    const f = fakes()
    const log = make(f)
    await log.event('prima')
    await log.event('grande', { text: 'y'.repeat(4 * MIB - EMPTY + 1) })
    await log.event('dopo')
    await log.flush()
    expect([...f.files.keys()]).toEqual([FILE])
    expect(names(f.files.get(FILE))).toEqual(['prima', 'grande', 'dopo'])
    expect(rows(f.files.get(FILE))[1]).toEqual({ ts: '2026-11-16T23:59:59.005Z', event: 'grande', too_large: 4 * MIB + 1 })
  })

  test('anche la riga breve esce redatta', async () => {
    const f = fakes()
    const log = make(f)
    await log.event(`x password=${'finto'.repeat(3)}`, { text: 'y'.repeat(4 * MIB) })
    await log.flush()
    expect(rows(f.files.get(FILE))[0]).toMatchObject({ event: 'x [REDACTED]', too_large: expect.any(Number) })
  })

  test('una riga di 4 MiB esatti si scrive intera', async () => {
    const f = fakes()
    const log = make(f)
    await log.event('grande', { text: 'y'.repeat(4 * MIB - EMPTY) })
    await log.flush()
    expect(rows(f.files.get(FILE))[0].text?.length).toBe(4 * MIB - EMPTY)
  })

  test('dopo un reload, con -2 già presente, il file 1 non riceve righe anche se ha spazio', async () => {
    const line = '{"ts":"t","event":"vecchia"}\n'
    const f = fakes(new Map([[FILE, line], [SECOND, line]]))
    const log = make(f)
    await log.event('nuova')
    await log.flush()
    expect(f.files.get(FILE)).toBe(line)
    expect(names(f.files.get(SECOND))).toEqual(['vecchia', 'nuova'])
  })
})

describe('eventi dell ultimo file (lastEvents, ICH-587)', () => {
  const line = (event: string) => `{"ts":"t","event":"${event}"}\n`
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

  test('con una continuazione conta quella, anche se il file 1 ha spazio (ICH-546)', async () => {
    expect(await names(make(fakes(new Map([[FILE, line('config')], [SECOND, line('bank')]]))))).toEqual(['bank'])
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

// L'ascoltatore dell'Inspector (§10, spec/ui/spec.md §1).
describe('ascoltatore del log', () => {
  const heard = (f: ReturnType<typeof fakes>, enabled: boolean) => {
    const rows: LogRow[] = []
    return { rows, log: createDebugLog(f.fs, f.clock, { enabled, dir: '/logs' }, 'abcdef1234567890', START, row => rows.push(row)) }
  }
  const SECRET = 'password: abcdefgh'

  test('riceve ogni evento come sta nella riga del file, già redatto', async () => {
    const f = fakes()
    const { rows, log } = heard(f, true)
    await log.event('recall', { query: SECRET, to_ask: [{ text: SECRET }], [SECRET]: 1 })
    await log.event('failcheck', { mode: 'shadow' })
    await log.flush()
    expect(rows).toEqual((f.files.get(FILE) ?? '').trimEnd().split('\n').map(l => JSON.parse(l)))
    expect(rows.map(r => r.event)).toEqual(['recall', 'failcheck'])
    expect(JSON.stringify(rows)).toContain('[REDACTED]')
    expect(JSON.stringify(rows)).not.toContain('abcdefgh')
  })

  test('con il log spento riceve lo stesso gli eventi redatti, senza chiamare fs e senza timer', async () => {
    const f = fakes()
    const { rows, log } = heard(f, false)
    await log.event('recall', { query: SECRET })
    await log.flush()
    expect(rows).toEqual([{ ts: new Date(START).toISOString(), event: 'recall', query: '[REDACTED]' }])
    expect(f.calls).toEqual([])
    expect(f.timers.length).toBe(0)
  })

  test('di un evento oltre 4 MiB riceve la riga breve del file', async () => {
    const f = fakes()
    const { rows, log } = heard(f, true)
    await log.event('grande', { text: 'x'.repeat(4 * MIB) })
    expect(rows).toEqual([{ ts: new Date(START).toISOString(), event: 'grande', too_large: expect.any(Number) }])
  })

  test('un ascoltatore che lancia non toglie la riga al file e non fa rifiutare event', async () => {
    const f = fakes()
    const log = createDebugLog(f.fs, f.clock, { enabled: true, dir: '/logs' }, 'abcdef1234567890', START, () => {
      throw new Error('ascoltatore rotto')
    })
    await log.event('a')
    await log.event('b')
    expect(f.timers.length).toBe(1)
    await log.flush()
    expect((f.files.get(FILE) ?? '').trimEnd().split('\n').map(l => JSON.parse(l).event)).toEqual(['a', 'b'])
  })
})
