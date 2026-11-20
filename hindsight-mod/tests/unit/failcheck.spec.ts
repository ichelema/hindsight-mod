import { describe, expect, test } from 'bun:test'
import { resolveConfig } from '../../src/core/config'
import { failcheck, isoDate } from '../../src/core/failcheck'
import type { ClockPort, SessionRepo } from '../../src/ports/ports'

// Spec knowledge page e failcheck §7, §8, §11 e «Decisioni sui test» (failcheck, solo shadow: ICH-243).

const NOW = Date.UTC(2026, 10, 20, 10) // 2026-11-20T10:00Z: con 24 h il limite è 2026-11-19T10:00Z
const BASE = 'http://127.0.0.1:8888/v1/default/banks'

// Un record del server; created e updated sono stringhe alla lettera, assenti se undefined.
type Rec = { created_at?: unknown; updated_at?: unknown; task_type?: unknown; error_message?: unknown }
const op = (created: unknown, task_type: unknown = 'consolidation', error_message: unknown = 'boom', updated?: unknown): Rec =>
  ({ created_at: created, task_type, error_message, ...(updated === undefined ? {} : { updated_at: updated }) })

// Risposta del server finto per (bank, offset, limit): una pagina, un corpo grezzo, rete o scadenza.
type Reply = { operations?: unknown; total?: unknown } | { status: number; text: string } | 'network' | 'timeout'
type Server = (bank: string, offset: number, limit: number) => Reply

// Tempo virtuale: lo sleep della scadenza finisce solo se la richiesta è una 'timeout', altrimenti vince la risposta.
function world(server: Server, repo: SessionRepo | null = null) {
  const env = { urls: [] as string[], sleeps: [] as number[] }
  let expectTimeout = false
  let nowCalls = 0
  let failFrom = Infinity
  const clock: ClockPort = {
    now: async () => {
      if (++nowCalls >= failFrom) throw new Error('orologio')
      return NOW
    },
    sleep: ms => {
      env.sleeps.push(ms)
      if (!expectTimeout) return new Promise(() => {})
      expectTimeout = false
      return Promise.resolve()
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: (u: string) => {
      env.urls.push(u)
      const m = /\/banks\/([^/]+)\/operations\?status=failed&limit=(\d+)&offset=(\d+)$/.exec(u)
      if (!m) throw new Error(`URL inatteso: ${u}`)
      const r = server(m[1] as string, Number(m[3]), Number(m[2]))
      if (r === 'network') return Promise.reject(new Error('ECONNREFUSED'))
      if (r === 'timeout') {
        expectTimeout = true
        return new Promise<never>(() => {})
      }
      if ('status' in r) return Promise.resolve({ status: r.status, ok: r.status >= 200 && r.status < 300, text: r.text })
      return Promise.resolve({ status: 200, ok: true, text: JSON.stringify(r) })
    },
  }
  const session = { root: async () => '/w', repo: async () => repo, surfaces: async () => [] }
  const run = (extra: Record<string, unknown> = {}) =>
    failcheck({ http, clock, session }, resolveConfig({ failcheck_mode: 'shadow', ...extra }, undefined).config)
  // Dalla chiamata n di now() in poi l'orologio rifiuta (fetchWithin ripiega da solo).
  const clockFails = (n: number) => void (failFrom = n)
  return { env, run, clockFails }
}

// Solo il core (fuori da git auto vale il core): una pagina con questi record e nient'altro.
const onePage = (operations: Rec[]): Server => (_bank, offset) => (offset === 0 ? { operations, total: operations.length } : { operations: [] })
const lines = (text: string | undefined) => (text ?? '').split('\n')

const HEAD = '## ⚠️ Hindsight — anomalie rilevate'
const CRIT = "**Retain falliti: memoria NON salvata.** Questi contenuti non sono stati memorizzati e vanno ri-sottomessi (verifica prima il credito OpenAI se l'errore e' RateLimitError):"
const MAINT = '**Task di mantenimento falliti** (di norma si auto-recuperano, nessuna perdita di dati utente):'

describe('date (§7, punto 5)', () => {
  test('microsecondi, Z, offset e data senza offset letta come UTC', () => {
    expect(isoDate('2026-10-20T04:22:17.674782+00:00')).toBeCloseTo(Date.UTC(2026, 9, 20, 4, 22, 17, 674) + 0.782, 6)
    expect(isoDate('2026-10-20T04:22:17Z')).toBe(Date.UTC(2026, 9, 20, 4, 22, 17))
    expect(isoDate('2026-10-20T04:22:17.5')).toBe(Date.UTC(2026, 9, 20, 4, 22, 17, 500))
    expect(isoDate('2026-10-20T06:22:17+02:00')).toBe(Date.UTC(2026, 9, 20, 4, 22, 17))
    expect(isoDate('2026-10-20T01:22:17.123456789-03:00')).toBeCloseTo(Date.UTC(2026, 9, 20, 4, 22, 17, 123) + 0.456, 6)
  })

  test('anno a quattro cifre sotto 100 e frazione corta', () => {
    expect(new Date(isoDate('0099-11-20T08:00:00Z') ?? NaN).toISOString()).toBe('0099-11-20T08:00:00.000Z')
    expect(isoDate('2026-10-20T04:22:17.5Z')).toBe(Date.UTC(2026, 9, 20, 4, 22, 17, 500))
  })

  test('una stringa illeggibile vale come data assente', () => {
    for (const v of ['ieri', '2026-02-30T00:00:00Z', '2026-10-20T24:00:00Z', '2026-10-20 04:22:17', '2026-10-20T04:22:17+2:00', '2026-10-20', '', 123, null, undefined])
      expect(isoDate(v)).toBeUndefined()
  })
})

describe('pagine (§7, punti 2–3)', () => {
  test('una GET per pagina con status, limit e offset; offset cresce del numero dei record', async () => {
    const recs = Array.from({ length: 5 }, (_, i) => op(`2026-11-20T0${i}:00:00Z`))
    const { env, run } = world((_b, offset, limit) => ({ operations: recs.slice(offset, offset + limit), total: 5 }))
    const r = await run({ failcheck_page_limit: 2 })
    expect(env.urls).toEqual([0, 2, 4].map(k => `${BASE}/trinity-project/operations?status=failed&limit=2&offset=${k}`))
    expect(r?.event.banks).toEqual([{ bank: 'trinity-project', pages: 3, ops: 5 }])
    expect(r?.event.raw).toBe(5)
  })

  test('senza total il bank continua fino alla pagina vuota', async () => {
    const recs = Array.from({ length: 3 }, (_, i) => op(`2026-11-20T0${i}:00:00Z`))
    const { env, run } = world((_b, offset, limit) => ({ operations: recs.slice(offset, offset + limit) }))
    await run({ failcheck_page_limit: 2 })
    expect(env.urls.map(u => u.slice(u.lastIndexOf('=') + 1))).toEqual(['0', '2', '3'])
  })

  test('il primo record valido più vecchio del limite ferma il bank: quel record e i seguenti restano fuori', async () => {
    const page = [op('2026-11-20T08:00:00Z'), op('2026-11-19T09:59:59Z', 'retain'), op('2026-11-20T07:00:00Z')]
    const { env, run } = world(() => ({ operations: page, total: 100 }))
    const r = await run()
    expect(env.urls.length).toBe(1)
    expect(r?.event).toMatchObject({ raw: 1, fresh: 1, crit: 0, maint: 1 })
  })

  test('una frazione appena prima del limite ferma il bank, il limite esatto no', async () => {
    const { run } = world(onePage([op('2026-11-19T10:00:00Z'), op('2026-11-19T09:59:59.9999999Z'), op('2026-11-19T09:00:00Z')]))
    expect((await run())?.event).toMatchObject({ raw: 1, fresh: 1 })
  })

  // Con 0.333333 ore il limite cade a 09:40:00.0012: il confronto vale al microsecondo, anche nello stesso millisecondo.
  test('con una finestra in ore decimali un record appena dopo il limite resta e uno prima ferma il bank', async () => {
    const { run } = world(onePage([op('2026-11-20T09:40:00.001300Z'), op('2026-11-20T09:40:00.001100Z'), op('2026-11-20T09:30:00Z')]))
    expect((await run({ failcheck_window_hours: 0.333333 }))?.event).toMatchObject({ raw: 1, fresh: 1 })
  })

  test('tetto di 1000 per bank', async () => {
    const full = (limit: number) => ({ operations: Array.from({ length: limit }, () => op('2026-11-20T08:00:00Z')) })
    const { env, run } = world((_b, _o, limit) => full(limit))
    const r = await run({ failcheck_page_limit: 100 })
    expect(env.urls.map(u => u.slice(u.lastIndexOf('=') + 1))).toEqual(['0', '100', '200', '300', '400', '500', '600', '700', '800', '900'])
    expect(r?.event.banks[0]).toMatchObject({ pages: 10, ops: 1000 })
  })

  test('pagina vuota o lista operations assente: il bank si ferma senza errore', async () => {
    for (const reply of [{ operations: [] }, { total: 3 }]) {
      const { env, run } = world(() => reply)
      const r = await run()
      expect(env.urls.length).toBe(1)
      expect(r?.event.banks).toEqual([{ bank: 'trinity-project', pages: 1, ops: 0 }])
      expect(r?.event.outcome).toBe('none')
      expect(r?.event.text).toBeUndefined()
    }
  })

  test('failcheck_page_limit: 0 e i negativi valgono 1, un decimale vale la parte intera', async () => {
    for (const [limit, sent] of [[0, 1], [-5, 1], [2.7, 2], [0.4, 1]] as const) {
      const { env, run } = world(() => ({ operations: [] }))
      await run({ failcheck_page_limit: limit })
      expect(env.urls).toEqual([`${BASE}/trinity-project/operations?status=failed&limit=${sent}&offset=0`])
    }
  })

  test('scadenza di ogni pagina = failcheck_timeout in secondi', async () => {
    const { env, run } = world(() => 'timeout')
    const r = await run({ failcheck_timeout: 1.5 })
    expect(env.sleeps).toEqual([1500])
    expect(r?.event.banks).toEqual([{ bank: 'trinity-project', pages: 1, ops: 0, error: 'timeout' }])
  })
})

describe('bank (§7, punto 1) ed errori', () => {
  const repo = { root: '/w/proj', remote: 'git@github.com:ichelema/proj.git' }

  test('scrittura, poi lettura, senza doppioni; record uniti nell ordine dei bank', async () => {
    const { env, run } = world((b, offset) => offset > 0 ? { operations: [] } : { operations: [op(b === 'proj' ? '2026-11-20T08:00:00Z' : '2026-11-20T09:00:00Z', 'consolidation', b === 'proj' ? 'del progetto' : 'del core')] }, repo)
    const r = await run({ recall_banks: 'auto,core,auto' })
    // I bank vanno in parallelo: conta l ordine delle prime richieste e dei record, non l alternanza delle pagine.
    expect([...new Set(env.urls.map(u => u.slice(BASE.length + 1, u.indexOf('/operations'))))]).toEqual(['proj', 'trinity-project'])
    expect(r?.event.banks).toEqual([{ bank: 'proj', pages: 2, ops: 1 }, { bank: 'trinity-project', pages: 2, ops: 1 }])
    expect(lines(r?.event.text).slice(-2)).toEqual(['- consolidation [bank: proj, 08:00] — del progetto', '- consolidation [bank: trinity-project, 09:00] — del core'])
  })

  test('il nome nel testo e nel log è quello codificato, l ultimo pezzo dell URL', async () => {
    const { env, run } = world(onePage([op('2026-11-20T08:00:00Z')]))
    const r = await run({ retain_bank: 'mio bank', recall_banks: 'mio bank' })
    expect(env.urls[0]).toStartWith(`${BASE}/mio%20bank/operations?`)
    expect(r?.event.banks.map(b => b.bank)).toEqual(['mio%20bank'])
    expect(lines(r?.event.text).at(-1)).toBe('- consolidation [bank: mio%20bank, 08:00] — boom')
  })

  test('rete, stato 500, JSON non valido e JSON non oggetto fermano il loro bank; gli altri continuano', async () => {
    const replies: Record<string, Reply> = {
      a: 'network',
      b: { status: 500, text: 'boom' },
      c: { status: 200, text: 'non json' },
      d: { status: 200, text: '[1,2]' },
      e: { operations: [op('2026-11-20T08:00:00Z')] },
    }
    const { run } = world((b, offset) => (offset === 0 ? (replies[b] as Reply) : { operations: [] }))
    const r = await run({ retain_bank: 'a', recall_banks: 'b,c,d,e' })
    expect(r?.event.banks).toEqual([
      { bank: 'a', pages: 1, ops: 0, error: 'network' },
      { bank: 'b', pages: 1, ops: 0, error: 'status', status: 500 },
      { bank: 'c', pages: 1, ops: 0, error: 'json', status: 200 },
      { bank: 'd', pages: 1, ops: 0, error: 'not_object', status: 200 },
      { bank: 'e', pages: 2, ops: 1 },
    ])
    expect(r?.event.fresh).toBe(1)
  })

  test('un errore alla seconda pagina tiene i record già raccolti', async () => {
    const { run } = world((_b, offset) => (offset === 0 ? { operations: [op('2026-11-20T08:00:00Z')] } : { status: 503, text: '' }))
    const r = await run({ failcheck_page_limit: 1 })
    expect(r?.event.banks).toEqual([{ bank: 'trinity-project', pages: 2, ops: 1, error: 'status', status: 503 }])
    expect(r?.event.outcome).toBe('would_show')
  })

  test('uno slug con le credenziali del remote va nel log come segnaposto, come nell evento bank', async () => {
    const leaky = { root: '/w/proj', remote: 'https://host/ichelema/proj?token=segreto' }
    const { env, run } = world(onePage([op('2026-11-20T08:00:00Z')]), leaky)
    const r = await run({ retain_bank: 'auto', recall_banks: 'auto' })
    expect(env.urls[0]).toContain('/banks/proj%3Ftoken%3Dsegreto/operations')
    expect(JSON.stringify(r?.event)).not.toContain('segreto')
    expect(r?.event.banks[0]?.bank).toBe('[REDACTED]')
    expect(lines(r?.event.text).at(-1)).toBe('- consolidation [bank: [REDACTED], 08:00] — boom')
  })
})

describe('record (§7, punto 4)', () => {
  test('updated_at vecchio salta il record; updated_at illeggibile vale come assente', async () => {
    const { run } = world(onePage([
      op('2026-11-20T08:00:00Z', 'consolidation', 'saltato', '2026-11-19T09:00:00Z'),
      op('2026-11-20T07:00:00Z', 'consolidation', 'tenuto', '2026-11-20T09:00:00Z'),
      op('2026-11-20T06:00:00Z', 'consolidation', 'tenuto anche', 'mai'),
    ]))
    const r = await run()
    expect(r?.event).toMatchObject({ raw: 3, malformed: 0, fresh: 2 })
    expect(lines(r?.event.text).slice(-2).map(l => l.slice(l.indexOf('— ') + 2))).toEqual(['tenuto', 'tenuto anche'])
  })

  // §7, punto 3 alla lettera: la fermata sul created_at vecchio viene prima del filtro su updated_at.
  test('created_at vecchio ferma il bank anche con updated_at recente', async () => {
    const { run } = world(onePage([op('2026-11-18T08:00:00Z', 'retain', 'retry', '2026-11-20T09:00:00Z')]))
    const r = await run()
    expect(r?.event).toMatchObject({ raw: 0, fresh: 0, outcome: 'none' })
  })

  test('senza created_at o con una data illeggibile il record si salta, conta in malformed e non ferma il bank', async () => {
    const { env, run } = world((_b, offset) => (offset === 0
      ? { operations: [{ task_type: 'retain', error_message: 'x' }, op('ieri', 'retain'), op('2026-11-20T08:00:00Z')], total: 10 }
      : { operations: [] }))
    const r = await run()
    expect(env.urls.length).toBe(2)
    expect(r?.event).toMatchObject({ raw: 3, malformed: 2, fresh: 1, crit: 0, maint: 1 })
  })

  test('task_type assente o vuoto vale ?, errore dopo il trim, errore assente vuoto', async () => {
    const { run } = world(onePage([
      { created_at: '2026-11-20T08:00:00Z', error_message: '  \tspazi\n ' },
      op('2026-11-20T07:00:00Z', '', null),
    ]))
    const r = await run()
    expect(lines(r?.event.text).slice(-2)).toEqual(['- ? [bank: trinity-project, 08:00] — spazi', '- ? [bank: trinity-project, 07:00] — '])
  })

  test('errore tagliato ai primi 160 code point', async () => {
    const { run } = world(onePage([op('2026-11-20T08:00:00Z', 'consolidation', '😀'.repeat(200))]))
    const r = await run()
    expect(lines(r?.event.text).at(-1)).toBe(`- consolidation [bank: trinity-project, 08:00] — ${'😀'.repeat(160)}`)
  })
})

describe('gruppi e gravità (§7, punti 6 e 8)', () => {
  test('batch_retain e retain dello stesso evento danno una riga, con il batch_retain', async () => {
    const created = '2026-11-20T04:22:17.674782+00:00'
    const { run } = world(onePage([op(created, 'retain', 'figlio'), op(created, 'batch_retain', 'padre'), op(created, 'retain', 'altro')]))
    const r = await run()
    expect(r?.event).toMatchObject({ raw: 3, fresh: 1, crit: 1, maint: 0 })
    expect(lines(r?.event.text).at(-1)).toBe('- batch_retain [bank: trinity-project, 04:22] — padre')
  })

  test('a pari rango vince il primo; i gruppi stanno nell ordine della prima comparsa', async () => {
    const { run } = world(onePage([
      op('2026-11-20T08:00:00Z', 'consolidation', 'primo'),
      op('2026-11-20T07:00:00Z', 'retain', 'r'),
      op('2026-11-20T08:00:00Z', 'mental_model_refresh', 'secondo'),
      op('2026-11-20T07:00:00Z', 'batch_retain', 'b'),
    ]))
    const r = await run()
    expect(lines(r?.event.text)).toEqual([
      HEAD, '', CRIT, '- batch_retain [bank: trinity-project, 07:00] — b', '', MAINT, '- consolidation [bank: trinity-project, 08:00] — primo',
    ])
  })

  test('lo stesso created in due bank diversi dà due gruppi', async () => {
    const created = '2026-11-20T08:00:00Z'
    const { run } = world(() => ({ operations: [op(created, 'retain')] }), { root: '/w/proj', remote: 'git@github.com:ichelema/proj.git' })
    const r = await run()
    expect(r?.event).toMatchObject({ fresh: 2, crit: 2 })
  })
})

describe('testo (§8) ed evento (§11)', () => {
  test('vettore A2: solo P2', async () => {
    const { run } = world(onePage([op('2026-11-20T08:01:00Z', 'consolidation', 'boom')]))
    const r = await run()
    expect(lines(r?.event.text)).toEqual([HEAD, '', '', MAINT, '- consolidation [bank: trinity-project, 08:01] — boom'])
  })

  test('solo P1', async () => {
    const { run } = world(onePage([op('2026-11-20T04:22:17.674782+00:00', 'batch_retain', 'RuntimeError: Fact extraction failed')]))
    const r = await run()
    expect(r?.event.text).toBe(`${HEAD}\n\n${CRIT}\n- batch_retain [bank: trinity-project, 04:22] — RuntimeError: Fact extraction failed`)
  })

  test('P1 e P2: righe del server del vettore A1, senza le righe locali e P3 (ICH-245)', async () => {
    const { run } = world(onePage([
      op('2026-11-20T08:01:00Z', 'consolidation', 'boom'),
      op('2026-11-20T04:22:17.674782+00:00', 'batch_retain', 'RuntimeError: Fact extraction failed'),
    ]))
    const r = await run()
    expect(lines(r?.event.text)).toEqual([
      HEAD, '', CRIT, '- batch_retain [bank: trinity-project, 04:22] — RuntimeError: Fact extraction failed', '', MAINT, '- consolidation [bank: trinity-project, 08:01] — boom',
    ])
  })

  test('evento completo, senza testo quando non ci sono gruppi', async () => {
    const { run } = world(onePage([]))
    const r = await run()
    expect(r?.event).toEqual({ mode: 'shadow', banks: [{ bank: 'trinity-project', pages: 1, ops: 0 }], raw: 0, malformed: 0, fresh: 0, crit: 0, maint: 0, outcome: 'none', ms: 0 })
  })

  test('shadow senza stato: ogni controllo riporta tutte le anomalie della finestra', async () => {
    const { run } = world(onePage([op('2026-11-20T08:01:00Z')]))
    expect((await run())?.event.fresh).toBe(1)
    expect((await run())?.event.fresh).toBe(1)
  })

  test('live vale come shadow fino a ICH-244', async () => {
    const { run } = world(onePage([op('2026-11-20T08:01:00Z')]))
    const r = await run({ failcheck_mode: 'live' })
    expect(r?.event).toMatchObject({ mode: 'live', outcome: 'would_show' })
    expect(Object.keys(r ?? {})).toEqual(['event'])
  })

  test('con off nessuna richiesta e nessun evento', async () => {
    const { env, run } = world(onePage([op('2026-11-20T08:01:00Z')]))
    expect(await run({ failcheck_mode: 'off' })).toBeNull()
    expect(env.urls).toEqual([])
  })

  test('finestra = failcheck_window_hours', async () => {
    const { run } = world(onePage([op('2026-11-20T08:30:00Z'), op('2026-11-20T07:30:00Z')]))
    const r = await run({ failcheck_window_hours: 2 })
    expect(r?.event).toMatchObject({ raw: 1, fresh: 1 })
  })
})

describe('dati fuori contratto (review)', () => {
  test('operations presente ma non lista: errore format del bank, i record già raccolti restano e gli altri bank continuano', async () => {
    for (const bad of ['x', { unexpected: [] }, null]) {
      const { run } = world((b, offset) => (b === 'a' && offset > 0 ? { operations: bad } : offset > 0 ? { operations: [] } : { operations: [op('2026-11-20T08:00:00Z', 'retain', b)] }))
      const r = await run({ retain_bank: 'a', recall_banks: 'b', failcheck_page_limit: 1 })
      expect(r?.event.banks).toEqual([{ bank: 'a', pages: 2, ops: 1, error: 'format', status: 200 }, { bank: 'b', pages: 2, ops: 1 }])
      expect(r?.event).toMatchObject({ raw: 2, crit: 2 })
    }
  })

  test('un orologio che rifiuta solo alla fine non fa perdere il controllo', async () => {
    const { run, clockFails } = world(onePage([op('2026-11-20T08:00:00Z', 'retain')]))
    clockFails(2)
    const r = await run()
    expect(r?.event).toMatchObject({ raw: 1, crit: 1, outcome: 'would_show', ms: 0 })
  })

  // Fuori contratto: il server ignora limit (al massimo 100, ADR 0030) e manda un milione di record.
  test('una pagina da un milione di record non fa lanciare il controllo', async () => {
    const big = Array.from({ length: 1_000_000 }, () => op('2026-11-20T08:00:00Z'))
    const { run } = world((_b, offset) => (offset === 0 ? { operations: big } : { operations: [] }))
    const r = await run()
    expect(r?.event).toMatchObject({ raw: 1_000_000, fresh: 1 })
  })

  test('un task_type uguale a un nome di Object.prototype ha rango 9', async () => {
    const created = '2026-11-20T08:00:00Z'
    for (const t of ['constructor', '__proto__', 'toString']) {
      const { run } = world(onePage([op(created, t, 'x'), op(created, 'batch_retain', 'padre')]))
      const r = await run()
      expect(r?.event).toMatchObject({ fresh: 1, crit: 1, maint: 0 })
      expect(lines(r?.event.text).at(-1)).toBe('- batch_retain [bank: trinity-project, 08:00] — padre')
    }
  })
})

describe('redazione nel log (review)', () => {
  test('un token a cavallo dei 160 code point non lascia il suo inizio nel testo', async () => {
    const token = 'ghp_' + 'A'.repeat(36)
    const { run } = world(onePage([op('2026-11-20T08:00:00Z', 'consolidation', 'x'.repeat(149) + ' ' + token)]))
    const r = await run()
    const err = (lines(r?.event.text).at(-1) ?? '').split(' — ')[1] ?? ''
    expect(err).toBe('x'.repeat(149) + ' [REDACTED]')
    expect(r?.event.text).not.toContain('ghp_')
  })

  test('un nome di bank con un segreto che redact riconosce va nel log come segnaposto, anche codificato', async () => {
    const leaky = { root: '/w/proj', remote: 'https://host/ichelema/password=supersegreto123' }
    const { env, run } = world(onePage([op('2026-11-20T08:00:00Z')]), leaky)
    const r = await run({ retain_bank: 'auto', recall_banks: 'auto' })
    expect(env.urls[0]).toContain('/banks/password%3Dsupersegreto123/operations')
    expect(JSON.stringify(r?.event)).not.toContain('supersegreto123')
    expect(r?.event.banks[0]?.bank).toBe('[REDACTED]')
    expect(lines(r?.event.text).at(-1)).toBe('- consolidation [bank: [REDACTED], 08:00] — boom')
  })
})
