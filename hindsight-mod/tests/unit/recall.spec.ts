import { describe, expect, test } from 'bun:test'
import { resolveConfig } from '../../src/core/config'
import { recall } from '../../src/core/recall'
import type { ClockPort, HttpInit, SessionPort } from '../../src/ports/ports'

// Spec recall §2–§6, §9–§11, §13, §15 e «Decisioni sui test», punto principale (un bank di lettura, filtro spento).

const URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'
const HEADER = '## Hindsight persistent memory (advisory, source: fresh)\n\n'
const TRAILER = '\n\nUse as consultative context. Verify mutable facts against the repo.'
const NOW = Date.UTC(2026, 10, 24, 9, 30, 15, 123)
const PROMPT = 'a'.repeat(24)
const cp = (s: string) => Array.from(s).length

// Una risposta del server finto: stato e corpo, oppure un errore di rete, oppure una richiesta che non risponde mai
// (con lo sleep del timeout che finisce subito).
type Reply = { status: number; text: string } | 'network' | 'timeout'
const ok = (body: unknown): Reply => ({ status: 200, text: JSON.stringify(body) })
const found = (...results: unknown[]) => ok({ results })

function world(reply: Reply = found(), repo: SessionPort['repo'] = async () => ({ root: '/w', remote: null }), now: ClockPort['now'] = async () => NOW) {
  const calls: { url: string; init: HttpInit | undefined }[] = []
  let timeout = false
  const clock: ClockPort = {
    now,
    sleep: () => (timeout ? Promise.resolve() : new Promise(() => {})),
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      if (reply === 'network') return Promise.reject(new Error('ECONNREFUSED'))
      if (reply === 'timeout') {
        timeout = true
        return new Promise<never>(() => {})
      }
      return Promise.resolve({ status: reply.status, ok: reply.status >= 200 && reply.status < 300, text: reply.text })
    },
  }
  const session: SessionPort = { root: async () => '/w', repo, surfaces: async () => [] }
  const run = (text: string, extra: Record<string, unknown> = {}) => recall({ http, clock, session }, cfgOf(extra), text)
  const body = () => JSON.parse(calls[0]?.init?.body ?? 'null')
  return { calls, run, body }
}

const cfgOf = (extra: Record<string, unknown> = {}) => resolveConfig({ recall_mode: 'shadow', recall_banks: 'core', ...extra }, undefined).config
const names = (r: Awaited<ReturnType<typeof recall>>) => r?.events.map(e => e.name)
const event = (r: Awaited<ReturnType<typeof recall>>, name: string) => r?.events.find(e => e.name === name)?.fields

describe('prompt', () => {
  test('23 code point: nessuna richiesta e recall_skip con la lunghezza', async () => {
    const w = world()
    const r = await w.run('a'.repeat(23))
    expect(w.calls).toEqual([])
    expect(r).toEqual({ block: null, events: [{ name: 'recall_skip', fields: { reason: 'prompt_too_short', prompt_len: 23 } }] })
  })

  test('24 code point: la richiesta parte', async () => {
    const w = world()
    await w.run(PROMPT)
    expect(w.calls.length).toBe(1)
  })

  test('un emoji conta come un carattere: 23 lettere e un emoji sono 24, 22 lettere e un emoji sono 23', async () => {
    const w = world()
    await w.run(`${'a'.repeat(23)}😀`)
    expect(w.calls.length).toBe(1)
    const s = world()
    const r = await s.run(`${'a'.repeat(22)}😀`)
    expect(s.calls).toEqual([])
    expect(event(r, 'recall_skip')).toEqual({ reason: 'prompt_too_short', prompt_len: 23 })
  })

  test('la soglia guarda il testo dopo il trim di Python: U+001C e U+0085 ai bordi si tolgono, U+FEFF resta', async () => {
    const s = world()
    const r = await s.run(`\x1c\x85 ${'a'.repeat(23)} \x85\x1c`)
    expect(s.calls).toEqual([])
    expect(event(r, 'recall_skip')).toEqual({ reason: 'prompt_too_short', prompt_len: 23 })
    const w = world()
    await w.run(`﻿${'a'.repeat(23)}`)
    expect(w.calls.length).toBe(1)
    expect(w.body().query).toBe(`﻿${'a'.repeat(23)}`)
  })

  test('la soglia guarda il testo prima della redazione', async () => {
    // Dopo la redazione il prompt ha 19 code point, prima 33: la soglia guarda il testo prima.
    const w = world()
    await w.run(`${'a'.repeat(5)} ghp_${'A1b2'.repeat(5)} xx`)
    expect(w.calls.length).toBe(1)
    expect(w.body().query).toBe(`aaaaa [REDACTED] xx`)
  })

  test('recall_min_prompt_chars 0: anche un prompt vuoto parte', async () => {
    const w = world()
    await w.run('', { recall_min_prompt_chars: 0 })
    expect(w.calls.length).toBe(1)
    expect(w.body().query).toBe('')
  })
})

describe('taglio', () => {
  test('1600 code point: recall_truncate prima di recall e query di 1500', async () => {
    const w = world()
    const r = await w.run('b'.repeat(1600))
    expect(names(r)).toEqual(['recall_truncate', 'recall'])
    expect(event(r, 'recall_truncate')).toEqual({ orig_len: 1600, max_chars: 1500 })
    expect(cp(w.body().query)).toBe(1500)
  })

  test('1500 code point: nessun taglio', async () => {
    const w = world()
    const r = await w.run('b'.repeat(1500))
    expect(names(r)).toEqual(['recall'])
    expect(cp(w.body().query)).toBe(1500)
  })

  test('il taglio conta code point, non unità UTF-16', async () => {
    const w = world()
    const r = await w.run('😀'.repeat(1600))
    expect(event(r, 'recall_truncate')).toEqual({ orig_len: 1600, max_chars: 1500 })
    expect(w.body().query).toBe('😀'.repeat(1500))
  })

  test('un token ghp_ a cavallo del 1500° code point si redige prima del taglio', async () => {
    const token = `ghp_${'A1b2'.repeat(9)}`
    const w = world()
    const r = await w.run(`${'a'.repeat(1484)} ${token} ${'b'.repeat(20)}`)
    const { query } = w.body()
    expect(query).not.toContain('ghp_')
    expect(query).toContain('[REDACTED]')
    expect(cp(query)).toBe(1500)
    // 1484 + 1 + 10 + 1 + 20 code point dopo la redazione, non 1545 prima.
    expect(event(r, 'recall_truncate')).toEqual({ orig_len: 1516, max_chars: 1500 })
  })

  test('la query del payload è quella dell\'evento recall', async () => {
    const w = world(found({ text: 'x', type: 'world' }))
    const r = await w.run(`${'a'.repeat(1484)} ghp_${'A1b2'.repeat(9)} ${'b'.repeat(20)}`)
    expect(event(r, 'recall')?.query).toBe(w.body().query)
  })

  test('recall_max_prompt_chars cambia il taglio', async () => {
    const w = world()
    const r = await w.run('b'.repeat(40), { recall_max_prompt_chars: 30 })
    expect(event(r, 'recall_truncate')).toEqual({ orig_len: 40, max_chars: 30 })
    expect(cp(w.body().query)).toBe(30)
  })
})

describe('payload', () => {
  test('con i default: indirizzo, metodo, intestazione e corpo esatti, senza limit', async () => {
    const w = world()
    await w.run(PROMPT)
    expect(w.calls.length).toBe(1)
    expect(w.calls[0]?.url).toBe(URL)
    expect(w.calls[0]?.init?.method).toBe('POST')
    expect(w.calls[0]?.init?.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(w.body()).toEqual({
      query: PROMPT,
      budget: 'mid',
      max_tokens: 2048,
      tags: ['claude-code'],
      tags_match: 'any',
      query_timestamp: '2026-11-24T09:30:15.123Z',
      types: ['observation', 'world', 'experience'],
      include: { entities: null },
      min_scores: { reranker: 0.45 },
    })
    expect('limit' in w.body()).toBe(false)
  })

  test('recall_types vuoto: types assente', async () => {
    const w = world()
    await w.run(PROMPT, { recall_types: '' })
    expect('types' in w.body()).toBe(false)
  })

  test('recall_include_entities vero: include assente', async () => {
    const w = world()
    await w.run(PROMPT, { recall_include_entities: true })
    expect('include' in w.body()).toBe(false)
  })

  test('budget, token, tag e confronto dei tag vengono dalla config', async () => {
    const w = world()
    await w.run(PROMPT, { recall_budget: 'high', recall_max_tokens: 512, recall_tags: 'a, b', recall_tags_match: 'all_strict' })
    expect(w.body()).toMatchObject({ budget: 'high', max_tokens: 512, tags: ['a', 'b'], tags_match: 'all_strict' })
  })

  test('min_scores: nessuna soglia, una, quattro nell\'ordine', async () => {
    const none = world()
    await none.run(PROMPT, { recall_min_reranker: '' })
    expect('min_scores' in none.body()).toBe(false)

    const one = world()
    await one.run(PROMPT, { recall_min_reranker: '0.6' })
    expect(one.body().min_scores).toEqual({ reranker: 0.6 })

    const four = world()
    await four.run(PROMPT, { recall_min_final: '0.4', recall_min_reranker: '0.3', recall_min_keyword: '0.2', recall_min_semantic: '0.1' })
    expect(four.body().min_scores).toEqual({ semantic: 0.1, keyword: 0.2, reranker: 0.3, final: 0.4 })
    expect(Object.keys(four.body().min_scores)).toEqual(['semantic', 'keyword', 'reranker', 'final'])
  })

  test('una soglia a 0 è una soglia', async () => {
    const w = world()
    await w.run(PROMPT, { recall_min_reranker: '0' })
    expect(w.body().min_scores).toEqual({ reranker: 0 })
  })
})

describe('un bank, risposta valida', () => {
  test('le memorie nell\'ordine del server, tagliate a recall_max_results (3 di default)', async () => {
    const w = world(found(...['uno', 'due', 'tre', 'quattro', 'cinque'].map(text => ({ text, type: 'world' }))))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) uno\n- (world) due\n- (world) tre${TRAILER}`)
    expect(event(r, 'recall')?.n_results).toBe(3)
  })

  test('recall_max_results cambia il taglio', async () => {
    const w = world(found(...['uno', 'due', 'tre'].map(text => ({ text, type: 'world' }))))
    const r = await w.run(PROMPT, { recall_max_results: 1 })
    expect(r?.block).toBe(`${HEADER}- (world) uno${TRAILER}`)
  })

  test('meno memorie del massimo: tutte', async () => {
    const w = world(found({ text: 'solo', type: 'world' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) solo${TRAILER}`)
    expect(event(r, 'recall')?.n_results).toBe(1)
  })
})

describe('errori di un bank', () => {
  const bad: [string, Reply, string][] = [
    ['stato 500', { status: 500, text: 'boom' }, 'http 500'],
    ['stato 404', { status: 404, text: '{"detail":"no"}' }, 'http 404'],
    ['rete', 'network', 'network'],
    ['timeout', 'timeout', 'timeout'],
    ['JSON non valido', { status: 200, text: 'non json' }, 'json'],
    ['corpo non oggetto (null)', ok(null), 'json'],
    ['corpo non oggetto (lista)', ok([]), 'json'],
    ['corpo non oggetto (testo)', ok('x'), 'json'],
    ['results assente', ok({}), 'json'],
    ['results non lista', ok({ results: 'x' }), 'json'],
    ['results oggetto', ok({ results: {} }), 'json'],
    ['memoria non oggetto', found('una memoria'), 'json'],
    ['memoria null', found(null), 'json'],
    ['memoria lista', found([]), 'json'],
    ['text assente', found({ type: 'world' }), 'json'],
    ['text non stringa', found({ text: 1 }), 'json'],
    ['type numero', found({ text: 'a', type: 1 }), 'json'],
    ['entities stringa', found({ text: 'a', entities: 'A' }), 'json'],
    ['entities con un non testo', found({ text: 'a', entities: ['A', 1] }), 'json'],
    ['una memoria buona e una fuori formato', found({ text: 'a' }, { text: 2 }), 'json'],
  ]
  for (const [name, reply, error] of bad)
    test(`${name}: nessun blocco, recall_error e nessun evento recall`, async () => {
      const w = world(reply)
      const r = await w.run(PROMPT)
      expect(r).toEqual({ block: null, events: [{ name: 'recall_error', fields: { query: PROMPT, error } }] })
    })

  test('un\'eccedenza oltre recall_max_results non salva una memoria fuori formato', async () => {
    const w = world(found(...Array.from({ length: 3 }, () => ({ text: 'a' })), { text: 5 }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBeNull()
    expect(names(r)).toEqual(['recall_error'])
  })
})

describe('errore fuori dalle porte', () => {
  test('session.repo che lancia in modo sincrono: recall_error senza query e nessun rifiuto', async () => {
    const w = world(found(), () => {
      throw new Error('git muto')
    })
    const r = await w.run(PROMPT)
    expect(w.calls).toEqual([])
    expect(r).toEqual({ block: null, events: [{ name: 'recall_error', fields: { error: 'git muto' } }] })
  })

  test('clock.now che rifiuta dopo la preparazione della query: recall_error con la query', async () => {
    const w = world(found(), undefined, () => Promise.reject(new Error('orologio rotto')))
    const r = await w.run(PROMPT)
    expect(w.calls).toEqual([])
    expect(r).toEqual({ block: null, events: [{ name: 'recall_error', fields: { query: PROMPT, error: 'orologio rotto' } }] })
  })

  test('un errore che non è un Error finisce come testo', async () => {
    const w = world(found(), () => {
      throw 'caduto'
    })
    const r = await w.run(PROMPT)
    expect(event(r, 'recall_error')).toEqual({ error: 'caduto' })
  })

  test('session.repo che rifiuta: la risoluzione ripiega sul core e il recall va', async () => {
    const w = world(found({ text: 'x', type: 'world' }), () => Promise.reject(new Error('git muto')))
    const r = await w.run(PROMPT)
    expect(w.calls.length).toBe(1)
    expect(names(r)).toEqual(['recall'])
  })
})

describe('blocco', () => {
  test('testo esatto, con type world, assente e null', async () => {
    const w = world(found({ text: 'a', type: 'world' }, { text: 'b' }, { text: 'c', type: null }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) a\n- (?) b\n- (None) c${TRAILER}`)
    expect(r?.block).toBe('## Hindsight persistent memory (advisory, source: fresh)\n\n- (world) a\n- (?) b\n- (None) c\n\nUse as consultative context. Verify mutable facts against the repo.')
  })

  test('type vuoto: parentesi vuote', async () => {
    const w = world(found({ text: 'x', type: '' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- () x${TRAILER}`)
  })

  test('entità: suffisso solo se non vuote', async () => {
    const w = world(found({ text: 'a', type: 'world', entities: ['A', 'B'] }, { text: 'b', type: 'world', entities: [] }, { text: 'c', type: 'world', entities: null }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) a  [entities: A, B]\n- (world) b\n- (world) c${TRAILER}`)
  })

  test('testo vuoto o di soli spazi: nessuna riga, le altre restano', async () => {
    const w = world(found({ text: '', type: 'world' }, { text: ' \t\n ', type: 'world' }, { text: 'buona', type: 'world' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) buona${TRAILER}`)
  })

  test('tutte vuote: nessun blocco', async () => {
    const w = world(found({ text: '', type: 'world' }, { text: '   ', type: 'world' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBeNull()
  })

  test('spazi ai bordi del testo come Python: U+001C e U+0085 tolti, U+FEFF tenuto', async () => {
    const w = world(found({ text: '\x1c\x85 a \x85\x1c', type: 'world' }, { text: '﻿b﻿', type: 'world' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBe(`${HEADER}- (world) a\n- (world) ﻿b﻿${TRAILER}`)
  })

  test('un testo con soli U+001C e U+0085 vale vuoto, uno con solo U+FEFF no', async () => {
    const w = world(found({ text: '\x1c\x85', type: 'world' }))
    expect((await w.run(PROMPT))?.block).toBeNull()
    const f = world(found({ text: '﻿', type: 'world' }))
    expect((await f.run(PROMPT))?.block).toBe(`${HEADER}- (world) ﻿${TRAILER}`)
  })
})

describe('evento recall', () => {
  const routing = { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 0 }

  test('campi esatti con memorie: would_inject', async () => {
    const w = world(found({ text: 'a', type: 'world' }, { text: 'b', type: 'experience' }))
    const r = await w.run(PROMPT)
    expect(r?.events).toEqual([
      {
        name: 'recall',
        fields: {
          mode: 'shadow',
          query: PROMPT,
          source: 'fresh',
          banks: ['trinity-project'],
          n_results: 2,
          routing,
          injected: [
            { route: 'filter_disabled', type: 'world', text: 'a' },
            { route: 'filter_disabled', type: 'experience', text: 'b' },
          ],
          to_ask: [],
          outcome: 'would_inject',
        },
      },
    ])
  })

  test('nessuna memoria: none', async () => {
    const w = world(found())
    const r = await w.run(PROMPT)
    expect(r?.block).toBeNull()
    expect(event(r, 'recall')).toEqual({ mode: 'shadow', query: PROMPT, source: 'fresh', banks: ['trinity-project'], n_results: 0, routing, injected: [], to_ask: [], outcome: 'none' })
  })

  test('memorie tutte di testo vuoto: dropped, con injected vuota', async () => {
    const w = world(found({ text: '', type: 'world' }, { text: '  ', type: 'world' }))
    const r = await w.run(PROMPT)
    expect(r?.block).toBeNull()
    expect(event(r, 'recall')).toMatchObject({ n_results: 2, injected: [], to_ask: [], outcome: 'dropped' })
  })

  test('il testo di injected ha i primi 300 code point dopo il trim', async () => {
    const text = `  ${'😀'.repeat(310)}  `
    const w = world(found({ text, type: 'world' }))
    const r = await w.run(PROMPT)
    const injected = event(r, 'recall')?.injected as { text: string }[]
    expect(injected[0]?.text).toBe('😀'.repeat(300))
    expect(r?.block).toContain('😀'.repeat(310))
  })

  test('type assente vale ? e null resta null', async () => {
    const w = world(found({ text: 'a' }, { text: 'b', type: null }, { text: 'c', type: '' }))
    const r = await w.run(PROMPT)
    expect(event(r, 'recall')?.injected).toEqual([
      { route: 'filter_disabled', type: '?', text: 'a' },
      { route: 'filter_disabled', type: null, text: 'b' },
      { route: 'filter_disabled', type: '', text: 'c' },
    ])
  })

  test('recall_mode live dà lo stesso mode shadow', async () => {
    const w = world(found({ text: 'a', type: 'world' }))
    const r = await w.run(PROMPT, { recall_mode: 'live' })
    expect(event(r, 'recall')?.mode).toBe('shadow')
    expect(r?.block).toBe(`${HEADER}- (world) a${TRAILER}`)
  })
})

describe('quando non lavora', () => {
  test('recall_mode off: null e nessuna richiesta', async () => {
    const w = world()
    expect(await w.run(PROMPT, { recall_mode: 'off' })).toBeNull()
    expect(w.calls).toEqual([])
  })

  test('due bank di lettura: null, nessuna richiesta e nessun evento', async () => {
    const w = world()
    expect(await w.run(PROMPT, { recall_banks: 'core,altro' })).toBeNull()
    expect(w.calls).toEqual([])
  })

  test('due bank di lettura con un prompt corto: null, senza recall_skip', async () => {
    const w = world()
    expect(await w.run('a', { recall_banks: 'core,altro' })).toBeNull()
  })

  test('con i bank di default e un repo diverso dal core i bank sono due: null', async () => {
    const w = world(found(), async () => ({ root: '/altro', remote: 'git@github.com:x/altro.git' }))
    expect(await w.run(PROMPT, { recall_banks: 'auto,core' })).toBeNull()
    expect(w.calls).toEqual([])
  })

  test('auto e core sullo stesso bank valgono un bank solo', async () => {
    const w = world(found(), async () => null)
    const r = await w.run(PROMPT, { recall_banks: 'auto,core' })
    expect(w.calls.map(c => c.url)).toEqual([URL])
    expect(names(r)).toEqual(['recall'])
  })
})
