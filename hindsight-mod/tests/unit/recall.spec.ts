import { describe, expect, test } from 'bun:test'
import { bankUrl } from '../../src/core/banks'
import { type Config, resolveConfig } from '../../src/core/config'
import { recall, type RecallEvent, type RecallPorts } from '../../src/core/recall'
import { filterResults } from '../../src/core/recall-filter'
import type { ClockPort, ConsentAnswer, HttpInit, RecallMemory, SessionPort } from '../../src/ports/ports'

// Spec recall §2–§13, §15 e «Decisioni sui test», punto principale. I test prima del filtro lo spengono: il filtro, la
// scelta e il consenso hanno i loro gruppi dopo, più bank e reranker degradato in fondo.

const URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'
const ALTRO = 'http://127.0.0.1:8888/v1/default/banks/altro/memories/recall'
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
  const session: SessionPort = { root: async () => '/w', repo, surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
  const consent = { ask: () => Promise.reject(new Error('domanda inattesa')) }
  const run = (text: string, extra: Record<string, unknown> = {}) => logged({ http, clock, session, consent, degraded: async () => {} }, cfgOf(extra), text)
  const body = () => JSON.parse(calls[0]?.init?.body ?? 'null')
  return { calls, run, body }
}

const cfgOf = (extra: Record<string, unknown> = {}) =>
  resolveConfig({ recall_mode: 'shadow', recall_banks: 'core', recall_result_filter_enabled: false, ...extra }, undefined).config
// recall() con la porta del log: gli eventi nell'ordine di consegna, accanto al blocco.
type Logged = { block: string | null; events: RecallEvent[] } | null
async function logged(ports: Omit<RecallPorts, 'log'>, cfg: Config, text: string): Promise<Logged> {
  const events: RecallEvent[] = []
  const r = await recall({ ...ports, log: async e => void events.push(e) }, cfg, text)
  return r && { ...r, events }
}
const names = (r: Logged) => r?.events.map(e => e.name)
const event = (r: Logged, name: string) => r?.events.find(e => e.name === name)?.fields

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
  const idle = { classifier_candidates: null, classifier_model: null, classifier_latency_ms: null, classifier_error: null }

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
          ...idle,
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
    expect(event(r, 'recall')).toEqual({ mode: 'shadow', query: PROMPT, source: 'fresh', banks: ['trinity-project'], n_results: 0, routing, ...idle, injected: [], to_ask: [], outcome: 'none' })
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

  test('recall_mode live: mode live, injected e lo stesso blocco', async () => {
    const w = world(found({ text: 'a', type: 'world' }))
    const r = await w.run(PROMPT, { recall_mode: 'live' })
    expect(event(r, 'recall')).toMatchObject({ mode: 'live', outcome: 'injected' })
    expect(r?.block).toBe(`${HEADER}- (world) a${TRAILER}`)
  })
})

describe('quando non lavora', () => {
  test('recall_mode off: null e nessuna richiesta', async () => {
    const w = world()
    expect(await w.run(PROMPT, { recall_mode: 'off' })).toBeNull()
    expect(w.calls).toEqual([])
  })

  test('due bank di lettura: il recall lavora, una ricerca per bank', async () => {
    const w = world()
    const r = await w.run(PROMPT, { recall_banks: 'core,altro' })
    expect(w.calls.map(c => c.url)).toEqual([URL, ALTRO])
    expect(names(r)).toEqual(['recall'])
  })

  test('due bank di lettura con un prompt corto: recall_skip e nessuna richiesta', async () => {
    const w = world()
    const r = await w.run('a', { recall_banks: 'core,altro' })
    expect(w.calls).toEqual([])
    expect(r).toEqual({ block: null, events: [{ name: 'recall_skip', fields: { reason: 'prompt_too_short', prompt_len: 1 } }] })
  })

  test('con i bank di default e un repo diverso dal core i bank sono due: una ricerca per bank', async () => {
    const w = world(found(), async () => ({ root: '/altro', remote: 'git@github.com:x/altro.git' }))
    const r = await w.run(PROMPT, { recall_banks: 'auto,core' })
    expect(w.calls.map(c => c.url)).toEqual([ALTRO, URL])
    expect(event(r, 'recall')?.banks).toEqual(['altro', 'trinity-project'])
  })

  test('auto e core sullo stesso bank valgono un bank solo', async () => {
    const w = world(found(), async () => null)
    const r = await w.run(PROMPT, { recall_banks: 'auto,core' })
    expect(w.calls.map(c => c.url)).toEqual([URL])
    expect(names(r)).toEqual(['recall'])
  })
})

// Filtro (§10), scelta (§11) e consenso (§15). Anthropic, Hindsight e la domanda sono finti; l'orologio avanza solo con
// le risposte di Anthropic (120 ms) e con la domanda (1500 ms).

const ANTHROPIC = 'https://api.anthropic.com/v1/messages'
const KEY = 'sk-ant-prova'
// Testi del §10, scritti qui alla lettera: il test non li prende dal modulo.
const PROMPT_10 = `Classifica ogni memoria rispetto al prompt corrente. Valuta la sua utilità concreta, non la somiglianza di parole.

Livelli:
- high: contiene una decisione, preferenza, regola, configurazione, vincolo, causa/fix o fatto storico specifico e direttamente azionabile per il prompt. Potrebbe cambiare o rendere più sicura la risposta.
- medium: è plausibilmente utile, ma il collegamento non è abbastanza diretto o manca contesto per iniettarla senza chiedere all'utente.
- low: è generica, ridondante col prompt, tangenziale, non azionabile o irrilevante.

Regole:
1. Classifica ogni indice indipendentemente; restituisci esattamente una voce per indice.
2. Non alzare il livello per precauzione: medium esiste proprio per i dubbi.
3. Una memoria sullo stesso strumento ma su un problema diverso è low.
4. Una memoria mutabile ma specifica può essere high: verrà comunque verificata nel repository.
5. Non valutare se Hindsight avrebbe dovuto essere chiamato; valuta soltanto le memorie fornite.`
const ISTRUZIONE_10 = '\n\nReply with one JSON object and nothing else: no text before or after it, no code fences. The object must match this JSON Schema exactly: every listed property present, in the order listed, no other properties, values within the enums.\n'
const SCHEMA_10 = '{"type":"object","additionalProperties":false,"properties":{"classifications":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"index":{"type":"integer"},"confidence":{"type":"string","enum":["low","medium","high"]},"reason":{"type":"string","enum":["directly_actionable","generic_or_redundant","irrelevant","plausible_but_uncertain","specific_constraint","specific_history","specific_preference","tangential"]}},"required":["index","confidence","reason"]}}},"required":["classifications"]}'
const SYSTEM_10 = PROMPT_10 + ISTRUZIONE_10 + SCHEMA_10

type Answer = ConsentAnswer | Error
const mem = (text: string, reranker?: unknown, type: string | null = 'world') => ({ text, type, scores: { reranker } })
const c = (index: unknown, confidence: unknown, reason: unknown = 'directly_actionable') => ({ index, confidence, reason })
const message = (text: string, extra: Record<string, unknown> = {}): Reply =>
  ok({ id: 'msg_1', type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', ...extra })
const classified = (classifications: unknown) => message(JSON.stringify({ classifications }))

function fworld(hindsight: Reply, anthropic: Reply = classified([]), answer: Answer = 'yes') {
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const sleeps: number[] = []
  const asked: (readonly RecallMemory[])[] = []
  let t = NOW
  let timeout = false
  const clock: ClockPort = {
    now: async () => t,
    sleep: ms => {
      sleeps.push(ms)
      return timeout ? Promise.resolve() : new Promise(() => {})
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: async (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      const reply = url === ANTHROPIC ? anthropic : hindsight
      if (reply === 'network') throw new Error('ECONNREFUSED')
      if (reply === 'timeout') {
        timeout = true
        return new Promise<never>(() => {})
      }
      if (url === ANTHROPIC) t += 120
      return { status: reply.status, ok: reply.status >= 200 && reply.status < 300, text: reply.text }
    },
  }
  const session: SessionPort = { root: async () => '/w', repo: async () => ({ root: '/w', remote: null }), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
  const consent = {
    ask: async (memories: readonly RecallMemory[]) => {
      asked.push(memories)
      t += 1500
      if (answer instanceof Error) throw answer
      return answer
    },
  }
  const run = (extra: Record<string, unknown> = {}, text = PROMPT) =>
    logged({ http, clock, session, consent, degraded: async () => {} }, cfgOf({ recall_result_filter_enabled: true, anthropic_api_key: KEY, recall_max_results: 10, ...extra }), text)
  const claude = () => calls.filter(x => x.url === ANTHROPIC)
  const claudeBody = () => JSON.parse(claude()[0]?.init?.body ?? 'null')
  const hindsightBody = () => JSON.parse(calls.find(x => x.url === URL)?.init?.body ?? 'null')
  return { calls, sleeps, asked, run, claude, claudeBody, hindsightBody }
}

const routes = (r: Logged, field: 'injected' | 'to_ask') =>
  (event(r, 'recall')?.[field] as { route: string; text: string }[]).map(m => [m.route, m.text])
const lines = (...texts: string[]) => `${HEADER}${texts.map(x => `- (world) ${x}`).join('\n')}${TRAILER}`

describe('filtro: bypass e candidati', () => {
  test('reranker 0,8 esatto è bypass: nessun candidato, nessuna chiamata ad Anthropic', async () => {
    const w = fworld(found(mem('a', 0.8), mem('b', 0.95)))
    const r = await w.run()
    expect(w.claude()).toEqual([])
    expect(event(r, 'recall')).toMatchObject({
      routing: { bypass: 2, high: 0, medium: 0, low: 0, fail_open: 0 },
      classifier_candidates: null,
      classifier_model: null,
      classifier_latency_ms: null,
      classifier_error: null,
      injected: [{ route: 'bypass', type: 'world', text: 'a' }, { route: 'bypass', type: 'world', text: 'b' }],
      outcome: 'would_inject',
    })
    expect(r?.block).toBe(lines('a', 'b'))
  })

  test('0,79, true, Infinity, testo, null e scores assente sono candidati', async () => {
    const results = [
      '{"text":"a","type":"world","scores":{"reranker":0.79}}',
      '{"text":"b","type":"world","scores":{"reranker":true}}',
      '{"text":"c","type":"world","scores":{"reranker":1e999}}',
      '{"text":"d","type":"world","scores":{"reranker":"0.9"}}',
      '{"text":"e","type":"world","scores":{"reranker":null}}',
      '{"text":"f","type":"world"}',
      '{"text":"g","type":"world","scores":0.9}',
    ]
    const w = fworld({ status: 200, text: `{"results":[${results.join(',')}]}` }, classified([0, 1, 2, 3, 4, 5, 6].map(i => c(i, 'high'))))
    const r = await w.run()
    expect(w.claude().length).toBe(1)
    expect(w.claudeBody().messages[0].content).toBe(
      `## Prompt corrente\n${PROMPT}\n\n## Memorie da classificare\n[0] (world) a\n[1] (world) b\n[2] (world) c\n[3] (world) d\n[4] (world) e\n[5] (world) f\n[6] (world) g`,
    )
    expect(event(r, 'recall')?.routing).toEqual({ bypass: 0, high: 7, medium: 0, low: 0, fail_open: 0 })
  })

  test('NaN, -Infinity e false non sono bypass', async () => {
    const results = [mem('a', Number.NaN), mem('b', Number.NEGATIVE_INFINITY), mem('c', false)]
    const clock: ClockPort = { now: async () => NOW, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) }
    const calls: string[] = []
    const http = { fetch: async (url: string) => (calls.push(url), { status: 200, ok: true, text: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ classifications: [c(0, 'low'), c(1, 'low'), c(2, 'low')] }) }] }) }) }
    const f = await filterResults(http, clock, cfgOf({ recall_result_filter_enabled: true, anthropic_api_key: KEY }), PROMPT, results)
    expect(calls).toEqual([ANTHROPIC])
    expect(f.routing).toEqual({ bypass: 0, high: 0, medium: 0, low: 3, fail_open: 0 })
  })

  test('le etichette dei candidati sono 0..n-1 nell\'ordine dei risultati, anche con un bypass in mezzo (ADR 0039)', async () => {
    const w = fworld(found(mem('a', 0.1), mem('b', 0.9), mem('c', 0.2)), classified([c(0, 'high'), c(1, 'high')]))
    const r = await w.run()
    expect(w.claudeBody().messages[0].content).toEndWith('## Memorie da classificare\n[0] (world) a\n[1] (world) c')
    expect(routes(r, 'injected')).toEqual([['bypass', 'b'], ['classifier_high', 'a'], ['classifier_high', 'c']])
    expect(event(r, 'recall')?.classifier_candidates).toBe(2)
  })

  test('la soglia viene da recall_result_filter_threshold', async () => {
    const w = fworld(found(mem('a', 0.5), mem('b', 0.49)), classified([c(0, 'high')]))
    const r = await w.run({ recall_result_filter_threshold: 0.5 })
    expect(event(r, 'recall')?.routing).toEqual({ bypass: 1, high: 1, medium: 0, low: 0, fail_open: 0 })
  })

  test('filtro spento: nessuna chiamata e tutti filter_disabled', async () => {
    const w = fworld(found(mem('a', 0.1), mem('b', 0.9)))
    const r = await w.run({ recall_result_filter_enabled: false })
    expect(w.claude()).toEqual([])
    expect(routes(r, 'injected')).toEqual([['filter_disabled', 'a'], ['filter_disabled', 'b']])
    expect(event(r, 'recall')).toMatchObject({ routing: { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 0 }, classifier_candidates: null, classifier_model: null, classifier_error: null })
  })

  test('nessun risultato: nessuna chiamata e outcome none', async () => {
    const w = fworld(found())
    const r = await w.run()
    expect(w.claude()).toEqual([])
    expect(event(r, 'recall')).toMatchObject({ classifier_candidates: null, classifier_model: null, classifier_latency_ms: null, classifier_error: null, outcome: 'none' })
  })

  test('il filtro taglia prima: recall_max_results conta i risultati che vanno al filtro', async () => {
    const w = fworld(found(mem('a', 0.1), mem('b', 0.1), mem('c', 0.1)), classified([c(0, 'high'), c(1, 'high')]))
    const r = await w.run({ recall_max_results: 2 })
    expect(w.claudeBody().messages[0].content).toEndWith('[0] (world) a\n[1] (world) b')
    expect(event(r, 'recall')?.n_results).toBe(2)
  })
})

describe('filtro: richiesta', () => {
  test('URL, metodo, header e corpo uguali al §10, con type nullo, vuoto e assente', async () => {
    const w = fworld(found(mem('uno', 0.1), mem('due', 0.1, null), mem('tre', 0.1, ''), { text: 'quattro' }), classified([0, 1, 2, 3].map(i => c(i, 'low'))))
    await w.run()
    expect(w.claude().length).toBe(1)
    const call = w.claude()[0]
    expect(call?.url).toBe('https://api.anthropic.com/v1/messages')
    expect(call?.init?.method).toBe('POST')
    expect(call?.init?.headers).toEqual({ 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': KEY })
    const USER_10 = `## Prompt corrente\n${PROMPT}\n\n## Memorie da classificare\n[0] (world) uno\n[1] (?) due\n[2] (?) tre\n[3] (?) quattro`
    const body = w.claudeBody()
    expect(body.system).toBe(SYSTEM_10)
    expect(body.messages).toEqual([{ role: 'user', content: USER_10 }])
    expect(body).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: 4096,
      system: SYSTEM_10,
      messages: [{ role: 'user', content: USER_10 }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: JSON.parse(SCHEMA_10) } },
    })
    // Lo schema va nel corpo con le chiavi nell'ordine del §10.
    expect(call?.init?.body).toContain(`"schema":${SCHEMA_10}`)
    expect(SYSTEM_10.startsWith('Classifica ogni memoria rispetto al prompt corrente.')).toBe(true)
  })

  test('modello e timeout (in secondi) dalla config', async () => {
    const w = fworld(found(mem('a', 0.1)), classified([c(0, 'low')]))
    await w.run({ recall_result_filter_model: 'claude-altro', recall_result_filter_timeout: 2.5, recall_timeout: 4 })
    expect(w.claudeBody().model).toBe('claude-altro')
    expect(w.sleeps).toEqual([4000, 2500])
  })

  test('la chiave è anthropic_api_key di /config, senza spazi ai bordi', async () => {
    const w = fworld(found(mem('a', 0.1)), classified([c(0, 'low')]))
    await w.run({ anthropic_api_key: `  ${KEY}\n` })
    expect(w.claude()[0]?.init?.headers?.['x-api-key']).toBe(KEY)
  })

  test('la query di USER è quella del payload di Hindsight: redatta e tagliata', async () => {
    const w = fworld(found(mem('a', 0.1)), classified([c(0, 'low')]))
    await w.run({}, `${'a'.repeat(1484)} ghp_${'A1b2'.repeat(9)} ${'b'.repeat(20)}`)
    const query = w.hindsightBody().query
    expect(query).toContain('[REDACTED]')
    expect(w.claudeBody().messages[0].content).toBe(`## Prompt corrente\n${query}\n\n## Memorie da classificare\n[0] (world) a`)
  })

  test('tagli a 6000 code point per la query e a 3000 per il testo, senza togliere gli spazi', async () => {
    const text = `  ${'😀'.repeat(3500)}`
    const w = fworld(found(mem(text, 0.1)), classified([c(0, 'low')]))
    await w.run({ recall_max_prompt_chars: 7000 }, '😀'.repeat(6500))
    expect(w.hindsightBody().query).toBe('😀'.repeat(6500))
    expect(w.claudeBody().messages[0].content).toBe(`## Prompt corrente\n${'😀'.repeat(6000)}\n\n## Memorie da classificare\n[0] (world)   ${'😀'.repeat(2998)}`)
  })
})

describe('filtro: risposta valida', () => {
  test('voci in disordine: prima i bypass nell\'ordine dei risultati, poi gli high per indice; medium e low per indice', async () => {
    const results = [mem('r0', 0.1), mem('r1', 0.9), mem('r2', 0.1), mem('r3', 0.85), mem('r4', 0.1), mem('r5', 0.1)]
    const w = fworld(found(...results), classified([c(3, 'high', 'specific_history'), c(1, 'low', 'irrelevant'), c(2, 'medium', 'plausible_but_uncertain'), c(0, 'high')]))
    const r = await w.run()
    expect(event(r, 'recall')).toMatchObject({
      n_results: 6,
      routing: { bypass: 2, high: 2, medium: 1, low: 1, fail_open: 0 },
      classifier_candidates: 4,
      classifier_model: 'claude-haiku-5-5',
      classifier_latency_ms: 120,
      classifier_error: null,
      injected: [
        { route: 'bypass', type: 'world', text: 'r1' },
        { route: 'bypass', type: 'world', text: 'r3' },
        { route: 'classifier_high', type: 'world', text: 'r0', confidence: 'high', reason: 'directly_actionable' },
        { route: 'classifier_high', type: 'world', text: 'r5', confidence: 'high', reason: 'specific_history' },
      ],
      to_ask: [],
      outcome: 'would_inject',
    })
    expect(r?.block).toBe(lines('r1', 'r3', 'r0', 'r5'))
  })

  test('le voci bypass non hanno confidence né reason', async () => {
    const w = fworld(found(mem('a', 0.9), mem('b', 0.1)), classified([c(0, 'high')]))
    const r = await w.run()
    expect(event(r, 'recall')?.injected).toEqual([
      { route: 'bypass', type: 'world', text: 'a' },
      { route: 'classifier_high', type: 'world', text: 'b', confidence: 'high', reason: 'directly_actionable' },
    ])
  })

  test('sole medium e low: le medium da chiedere in ordine crescente di indice', async () => {
    const w = fworld(found(mem('m0', 0.1), mem('l1', 0.1), mem('m2', 0.1)), classified([c(2, 'medium'), c(1, 'low', 'tangential'), c(0, 'medium', 'plausible_but_uncertain')]))
    const r = await w.run()
    expect(event(r, 'recall')?.to_ask).toEqual([
      { route: 'classifier_medium', type: 'world', text: 'm0', confidence: 'medium', reason: 'plausible_but_uncertain' },
      { route: 'classifier_medium', type: 'world', text: 'm2', confidence: 'medium', reason: 'directly_actionable' },
    ])
    expect(event(r, 'recall')?.routing).toEqual({ bypass: 0, high: 0, medium: 2, low: 1, fail_open: 0 })
  })

  test('il testo è nel primo blocco di content con type text, anche dopo un blocco di altro tipo', async () => {
    const text = JSON.stringify({ classifications: [c(0, 'high')] })
    const w = fworld(found(mem('a', 0.1)), ok({ content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text }, { type: 'text', text: 'altro' }], stop_reason: 'end_turn' }))
    const r = await w.run()
    expect(routes(r, 'injected')).toEqual([['classifier_high', 'a']])
  })
})

describe('filtro: fail-open', () => {
  const RESULTS = found(mem('bypass', 0.9), mem('uno', 0.1), mem('due', 0.1))
  const good = [c(0, 'high'), c(1, 'low')]
  const valid = JSON.stringify({ classifications: good })
  const bad: [string, Reply, string][] = [
    ['indice doppio', classified([c(0, 'high'), c(0, 'low')]), 'json'],
    ['indice mancante', classified([c(0, 'high')]), 'json'],
    ['indice in più', classified([...good, c(2, 'high')]), 'json'],
    ['posizioni nei risultati al posto delle etichette', classified([c(1, 'high'), c(2, 'low')]), 'json'],
    ['indice booleano', classified([c(true, 'high'), c(1, 'low')]), 'json'],
    ['indice decimale', classified([c(0.5, 'high'), c(1, 'low')]), 'json'],
    ['indice testo', classified([c('0', 'high'), c(1, 'low')]), 'json'],
    ['confidence fuori enum', classified([c(0, 'very_high'), c(1, 'low')]), 'json'],
    ['reason fuori enum', classified([c(0, 'high', 'useful'), c(1, 'low')]), 'json'],
    ['proprietà in più nella voce', classified([{ ...c(0, 'high'), note: 'x' }, c(1, 'low')]), 'json'],
    ['proprietà mancante nella voce', classified([{ index: 0, confidence: 'high' }, c(1, 'low')]), 'json'],
    ['voce non oggetto', classified([0, c(1, 'low')]), 'json'],
    ['proprietà in più nell\'oggetto', message(JSON.stringify({ classifications: good, extra: 1 })), 'json'],
    ['classifications assente', message('{}'), 'json'],
    ['classifications non lista', message('{"classifications":{}}'), 'json'],
    ['testo JSON non oggetto', message('[]'), 'json'],
    ['refusal', message(valid, { stop_reason: 'refusal' }), 'refusal'],
    ['nessun blocco text', ok({ content: [{ type: 'thinking', thinking: valid }], stop_reason: 'end_turn' }), 'json'],
    ['content assente', ok({ stop_reason: 'end_turn' }), 'json'],
    ['text non stringa', ok({ content: [{ type: 'text', text: { classifications: good } }] }), 'json'],
    ['testo non JSON', message(`Ecco: ${valid}`), 'json'],
    ['testo in un code fence', message(`\`\`\`json\n${valid}\n\`\`\``), 'json'],
    ['corpo non JSON', { status: 200, text: '<html>' }, 'json'],
    ['corpo non oggetto', ok([]), 'json'],
    ['stato 400', { status: 400, text: valid }, 'http 400'],
    ['stato 529', { status: 529, text: '{}' }, 'http 529'],
    ['rete', 'network', 'network'],
    ['timeout', 'timeout', 'timeout'],
  ]
  const failOpen = {
    routing: { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 3 },
    injected: ['bypass', 'uno', 'due'].map(text => ({ route: 'fail_open', type: 'world', text })),
    to_ask: [],
    outcome: 'would_inject',
  }

  test('la risposta di controllo è valida', async () => {
    const w = fworld(RESULTS, classified(good))
    expect(event(await w.run(), 'recall')).toMatchObject({ routing: { bypass: 1, high: 1, low: 1 }, classifier_error: null })
  })

  for (const [name, reply, error] of bad)
    test(`${name}: tutti i risultati, bypass compresi, automatici con route fail_open e classifier_error ${error}`, async () => {
      const w = fworld(RESULTS, reply)
      const r = await w.run()
      expect(w.claude().length).toBe(1)
      expect(event(r, 'recall')).toMatchObject({ ...failOpen, classifier_candidates: 2, classifier_model: 'claude-haiku-5-5', classifier_error: error })
      expect(typeof event(r, 'recall')?.classifier_latency_ms).toBe('number')
      expect(r?.block).toBe(lines('bypass', 'uno', 'due'))
    })

  for (const key of ['', '   '])
    test(`chiave ${JSON.stringify(key)}: nessuna chiamata ad Anthropic, fail-open con missing_key`, async () => {
      const w = fworld(RESULTS, classified(good))
      const r = await w.run({ anthropic_api_key: key })
      expect(w.claude()).toEqual([])
      expect(event(r, 'recall')).toMatchObject({ ...failOpen, classifier_candidates: null, classifier_model: 'claude-haiku-5-5', classifier_latency_ms: null, classifier_error: 'missing_key' })
    })

  test('la latenza è quella della chiamata', async () => {
    const w = fworld(RESULTS, { status: 400, text: '{}' })
    expect(event(await w.run(), 'recall')?.classifier_latency_ms).toBe(120)
  })

  test('fail-open conta come high: con consent_recall_high ask la mod chiede tutti i risultati', async () => {
    const w = fworld(RESULTS, 'network', 'yes')
    const r = await w.run({ recall_mode: 'live', consent_recall_high: 'ask' })
    expect(w.asked.map(m => m.map(x => x.text))).toEqual([['bypass', 'uno', 'due']])
    expect(r?.block).toBe(lines('bypass', 'uno', 'due'))
  })

  test('filtro spento conta come high: con consent_recall_high ask la mod chiede', async () => {
    const w = fworld(RESULTS, classified(good), 'no')
    const r = await w.run({ recall_mode: 'live', consent_recall_high: 'ask', recall_result_filter_enabled: false })
    expect(w.asked.map(m => m.map(x => x.text))).toEqual([['bypass', 'uno', 'due']])
    expect(r?.block).toBeNull()
  })
})

describe('filtro: bypass in mezzo ai risultati (ICH-774, ADR 0039)', () => {
  // Cinque risultati con il bypass in posizione 1: i candidati a, c, d, e vanno al filtro come [0]..[3].
  const RESULTS = found(mem('a', 0.1), mem('b', 0.9), mem('c', 0.1), mem('d', 0.1), mem('e', 0.1))

  test('USER con le etichette 0..3; le voci in disordine tornano sui candidati giusti', async () => {
    const w = fworld(RESULTS, classified([c(3, 'high', 'specific_history'), c(2, 'medium', 'plausible_but_uncertain'), c(1, 'low', 'irrelevant'), c(0, 'high')]))
    const r = await w.run()
    expect(w.claudeBody().messages[0].content).toEndWith('## Memorie da classificare\n[0] (world) a\n[1] (world) c\n[2] (world) d\n[3] (world) e')
    expect(event(r, 'recall')).toMatchObject({ routing: { bypass: 1, high: 2, medium: 1, low: 1, fail_open: 0 }, classifier_candidates: 4, classifier_error: null })
    // Con automatici la medium cade (§11): la rimappatura si vede da routing e dagli high a ed e.
    expect(routes(r, 'injected')).toEqual([['bypass', 'b'], ['classifier_high', 'a'], ['classifier_high', 'e']])
  })

  test('la risposta rifiutata in ICH-774, con una voce inventata (0..4 per 4 candidati), resta json e fail-open', async () => {
    const w = fworld(RESULTS, classified([c(0, 'high'), c(1, 'low', 'irrelevant'), c(2, 'medium', 'plausible_but_uncertain'), c(3, 'medium', 'plausible_but_uncertain'), c(4, 'high')]))
    const r = await w.run()
    expect(event(r, 'recall')).toMatchObject({ routing: { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 5 }, classifier_candidates: 4, classifier_error: 'json' })
    expect(r?.block).toBe(lines('a', 'b', 'c', 'd', 'e'))
  })
})

describe('scelta', () => {
  // Un automatico (bypass) se auto, una medium se medium, sempre una low: il filtro classifica i candidati in ordine.
  function scenario(auto: boolean, medium: boolean, answer: Answer) {
    const results = [...(auto ? [mem('auto', 0.9)] : []), ...(medium ? [mem('medio', 0.1)] : []), mem('basso', 0.2)]
    const classifications = [...(medium ? [c(0, 'medium', 'plausible_but_uncertain')] : []), c(medium ? 1 : 0, 'low', 'irrelevant')]
    return fworld(found(...results), classified(classifications), answer)
  }
  // Attese del §11: con automatici decide consent_recall_high su di loro, con sole medium consent_recall_medium.
  const expected = (auto: boolean, medium: boolean, high: string, med: string) => {
    const pool = auto ? 'auto' : medium ? 'medio' : null
    const choice = auto ? high : medium ? med : 'drop'
    return { pool, use: choice === 'use', ask: choice === 'ask' }
  }

  for (const high of ['use', 'ask'])
    for (const med of ['ask', 'use', 'drop'])
      for (const auto of [true, false])
        for (const medium of [true, false]) {
          const { pool, use, ask } = expected(auto, medium, high, med)
          const label = `high ${high}, medium ${med}, automatici ${auto ? 'sì' : 'no'}, medium ${medium ? 'sì' : 'no'}`
          for (const answer of ['yes', 'no', 'timeout', 'no_ui'] as const)
            test(`live, ${label}, risposta ${answer}`, async () => {
              const w = scenario(auto, medium, answer)
              const r = await w.run({ recall_mode: 'live', consent_recall_high: high, consent_recall_medium: med })
              expect(w.asked.map(m => m.map(x => x.text))).toEqual(ask && pool ? [[pool]] : [])
              expect(r?.block).toBe(pool && (use || (ask && answer === 'yes')) ? lines(pool) : null)
              expect(names(r)).toEqual(ask ? ['recall', 'recall_consent'] : ['recall'])
              expect(event(r, 'recall')?.outcome).toBe(use ? 'injected' : ask ? 'asked' : 'dropped')
              expect(routes(r, 'injected').map(([, text]) => text)).toEqual(use && pool ? [pool] : [])
              expect(routes(r, 'to_ask').map(([, text]) => text)).toEqual(ask && pool ? [pool] : [])
              if (ask) expect(event(r, 'recall_consent')).toEqual({ n: 1, answer, wait_ms: 1500 })
            })
          test(`shadow, ${label}: la porta non viene mai chiamata`, async () => {
            const w = scenario(auto, medium, 'yes')
            const r = await w.run({ recall_mode: 'shadow', consent_recall_high: high, consent_recall_medium: med })
            expect(w.asked).toEqual([])
            expect(names(r)).toEqual(['recall'])
            expect(r?.block).toBe(use && pool ? lines(pool) : null)
            expect(event(r, 'recall')?.outcome).toBe(use ? 'would_inject' : ask ? 'would_ask' : 'dropped')
            expect(routes(r, 'injected').map(([, text]) => text)).toEqual(use && pool ? [pool] : [])
            expect(routes(r, 'to_ask').map(([, text]) => text)).toEqual(ask && pool ? [pool] : [])
          })
        }

  test('con automatici le medium cadono anche con consent_recall_high ask: la domanda ha solo gli automatici', async () => {
    const w = fworld(found(mem('a', 0.9), mem('m', 0.1), mem('h', 0.1)), classified([c(0, 'medium'), c(1, 'high')]), 'yes')
    const r = await w.run({ recall_mode: 'live', consent_recall_high: 'ask', consent_recall_medium: 'use' })
    expect(w.asked.map(m => m.map(x => x.text))).toEqual([['a', 'h']])
    expect(r?.block).toBe(lines('a', 'h'))
    expect(event(r, 'recall_consent')).toEqual({ n: 2, answer: 'yes', wait_ms: 1500 })
  })

  test('una medium con testo vuoto non va nella domanda ma conta in routing', async () => {
    const w = fworld(found(mem('  ', 0.1), mem('buona', 0.1)), classified([c(0, 'medium'), c(1, 'medium')]), 'yes')
    const r = await w.run({ recall_mode: 'live' })
    expect(w.asked.map(m => m.map(x => x.text))).toEqual([['buona']])
    expect(event(r, 'recall')).toMatchObject({ n_results: 2, routing: { medium: 2 }, outcome: 'asked' })
    expect(event(r, 'recall_consent')).toEqual({ n: 1, answer: 'yes', wait_ms: 1500 })
    expect(r?.block).toBe(lines('buona'))
  })

  test('medium tutte di testo vuoto: nessuna domanda, outcome dropped', async () => {
    const w = fworld(found(mem('', 0.1)), classified([c(0, 'medium')]), 'yes')
    const r = await w.run({ recall_mode: 'live' })
    expect(w.asked).toEqual([])
    expect(names(r)).toEqual(['recall'])
    expect(event(r, 'recall')?.outcome).toBe('dropped')
  })

  test('automatici tutti di testo vuoto: le medium cadono lo stesso', async () => {
    const w = fworld(found(mem(' ', 0.9), mem('m', 0.1)), classified([c(0, 'medium')]), 'yes')
    const r = await w.run({ recall_mode: 'live' })
    expect(w.asked).toEqual([])
    expect(event(r, 'recall')).toMatchObject({ injected: [], to_ask: [], outcome: 'dropped' })
    expect(r?.block).toBeNull()
  })
})

describe('log', () => {
  const SHADOW = { mode: 'shadow', query: PROMPT, source: 'fresh', banks: ['trinity-project'] }
  const FILTER = { classifier_model: 'claude-haiku-5-5', classifier_latency_ms: 120, classifier_error: null }

  test('shadow, would_ask: to_ask con route, type, testo, confidence e reason, e i campi del filtro', async () => {
    const w = fworld(found(mem('  medio  ', 0.1, null), { text: 'basso', scores: { reranker: 0.3 } }), classified([c(1, 'low', 'irrelevant'), c(0, 'medium', 'plausible_but_uncertain')]))
    const r = await w.run()
    expect(r).toEqual({
      block: null,
      events: [
        {
          name: 'recall',
          fields: {
            ...SHADOW,
            n_results: 2,
            routing: { bypass: 0, high: 0, medium: 1, low: 1, fail_open: 0 },
            classifier_candidates: 2,
            ...FILTER,
            injected: [],
            to_ask: [{ route: 'classifier_medium', type: null, text: 'medio', confidence: 'medium', reason: 'plausible_but_uncertain' }],
            outcome: 'would_ask',
          },
        },
      ],
    })
  })

  test('shadow, dropped: medium con consent_recall_medium drop', async () => {
    const w = fworld(found(mem('medio', 0.1)), classified([c(0, 'medium')]))
    const r = await w.run({ consent_recall_medium: 'drop' })
    expect(r?.events).toEqual([
      {
        name: 'recall',
        fields: { ...SHADOW, n_results: 1, routing: { bypass: 0, high: 0, medium: 1, low: 0, fail_open: 0 }, classifier_candidates: 1, ...FILTER, injected: [], to_ask: [], outcome: 'dropped' },
      },
    ])
  })

  test('shadow, dropped: sole low', async () => {
    const w = fworld(found(mem('basso', 0.1)), classified([c(0, 'low', 'tangential')]))
    const r = await w.run()
    expect(event(r, 'recall')).toMatchObject({ routing: { low: 1 }, injected: [], to_ask: [], outcome: 'dropped' })
  })

  test('live, injected: nessun recall_consent', async () => {
    const w = fworld(found(mem('a', 0.9), mem('b', 0.1)), classified([c(0, 'high', 'specific_constraint')]))
    const r = await w.run({ recall_mode: 'live' })
    expect(r?.events).toEqual([
      {
        name: 'recall',
        fields: {
          ...SHADOW,
          mode: 'live',
          n_results: 2,
          routing: { bypass: 1, high: 1, medium: 0, low: 0, fail_open: 0 },
          classifier_candidates: 1,
          ...FILTER,
          injected: [
            { route: 'bypass', type: 'world', text: 'a' },
            { route: 'classifier_high', type: 'world', text: 'b', confidence: 'high', reason: 'specific_constraint' },
          ],
          to_ask: [],
          outcome: 'injected',
        },
      },
    ])
    expect(r?.block).toBe(lines('a', 'b'))
  })

  test('live, asked: l\'evento recall prima, recall_consent dopo la risposta con n, answer e wait_ms', async () => {
    const w = fworld(found(mem('m', 0.1)), classified([c(0, 'medium')]), 'no')
    const r = await w.run({ recall_mode: 'live' })
    expect(r?.events).toEqual([
      {
        name: 'recall',
        fields: {
          ...SHADOW,
          mode: 'live',
          n_results: 1,
          routing: { bypass: 0, high: 0, medium: 1, low: 0, fail_open: 0 },
          classifier_candidates: 1,
          ...FILTER,
          injected: [],
          to_ask: [{ route: 'classifier_medium', type: 'world', text: 'm', confidence: 'medium', reason: 'directly_actionable' }],
          outcome: 'asked',
        },
      },
      { name: 'recall_consent', fields: { n: 1, answer: 'no', wait_ms: 1500 } },
    ])
    expect(r?.block).toBeNull()
  })

  // §15: un reload durante l'attesa non perde l'evento recall, perché la porta del log lo riceve prima della domanda.
  const liveWorld = (log: RecallPorts['log'], answer: ConsentAnswer = 'yes') => {
    const seen: string[] = []
    const clock: ClockPort = { now: async () => NOW, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) }
    const http = { fetch: async () => ({ status: 200, ok: true, text: JSON.stringify({ results: [{ text: 'a', type: 'world' }] }) }) }
    const session: SessionPort = { root: async () => '/w', repo: async () => ({ root: '/w', remote: null }), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
    const consent = { ask: async () => (seen.push('ask'), answer) }
    const ports: RecallPorts = { http, clock, session, consent, degraded: async () => {}, log: e => (seen.push(e.name), log(e)) }
    return { seen, run: () => recall(ports, cfgOf({ recall_mode: 'live', consent_recall_high: 'ask' }), PROMPT) }
  }

  test('live, asked: la porta del log riceve recall prima della domanda e recall_consent dopo', async () => {
    const w = liveWorld(async () => {})
    expect(await w.run()).toEqual({ block: lines('a') })
    expect(w.seen).toEqual(['recall', 'ask', 'recall_consent'])
  })

  test('live, una porta del log che rifiuta o lancia perde solo l\'evento: la domanda e il blocco restano', async () => {
    const rejects = liveWorld(() => Promise.reject(new Error('log rotto')))
    expect(await rejects.run()).toEqual({ block: lines('a') })
    expect(rejects.seen).toEqual(['recall', 'ask', 'recall_consent'])
    const throws = liveWorld(() => {
      throw new Error('log rotto')
    })
    expect(await throws.run()).toEqual({ block: lines('a') })
  })

  test('live, la porta della domanda che rifiuta: recall_error con la query e nessun blocco', async () => {
    const w = fworld(found(mem('m', 0.1)), classified([c(0, 'medium')]), new Error('pannello rotto'))
    const r = await w.run({ recall_mode: 'live' })
    expect(names(r)).toEqual(['recall', 'recall_error'])
    expect(event(r, 'recall_error')).toEqual({ query: PROMPT, error: 'pannello rotto' })
    expect(r?.block).toBeNull()
  })

  test('shadow con la stessa domanda: mai recall_consent', async () => {
    const w = fworld(found(mem('m', 0.1)), classified([c(0, 'medium')]), 'yes')
    const r = await w.run({ recall_mode: 'shadow' })
    expect(names(r)).toEqual(['recall'])
    expect(w.asked).toEqual([])
  })
})

// Più bank (§7), reranker degradato (§8) ed evento recall con più bank (§15). Il server finto risponde per URL. Una
// richiesta 'timeout' non risponde mai e il suo sleep finisce solo quando tutte le ricerche dei bank sono partite: con le
// ricerche in fila un bank lento terrebbe fermo il recall.

const VOYAGE = 'https://api.voyageai.com/v1/rerank'
const VKEY = 'pa-prova'
const TERZO = 'http://127.0.0.1:8888/v1/default/banks/terzo/memories/recall'
const hits = (...texts: string[]) => found(...texts.map(text => ({ text, type: 'world' })))
const ranked = (...pairs: [unknown, unknown][]) => ok({ object: 'list', data: pairs.map(([index, relevance_score]) => ({ relevance_score, index })) })

function mworld(replies: Record<string, Reply>, degraded: (messages: readonly string[]) => Promise<void> = async () => {}) {
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const sleeps: number[] = []
  const warned: (readonly string[])[] = []
  const banks = Object.keys(replies).filter(u => u !== VOYAGE && u !== ANTHROPIC)
  const started = () => banks.every(u => calls.some(x => x.url === u))
  const waiting: (() => void)[] = []
  let hang = false
  const clock: ClockPort = {
    now: async () => NOW,
    sleep: ms => {
      sleeps.push(ms)
      if (!hang) return new Promise(() => {})
      hang = false
      return started() ? Promise.resolve() : new Promise(resolve => waiting.push(resolve))
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: async (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      if (started()) for (const resolve of waiting.splice(0)) resolve()
      const reply = replies[url]
      if (reply === undefined || reply === 'network') throw new Error('ECONNREFUSED')
      if (reply === 'timeout') {
        hang = true
        return new Promise<never>(() => {})
      }
      return { status: reply.status, ok: reply.status >= 200 && reply.status < 300, text: reply.text }
    },
  }
  const session: SessionPort = { root: async () => '/w', repo: async () => ({ root: '/w', remote: null }), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
  const consent = { ask: () => Promise.reject(new Error('domanda inattesa')) }
  const port = (messages: readonly string[]) => (warned.push(messages), degraded(messages))
  const run = (extra: Record<string, unknown> = {}, text = PROMPT) =>
    logged({ http, clock, session, consent, degraded: port }, cfgOf({ recall_banks: 'core,altro', voyage_api_key: VKEY, ...extra }), text)
  const voyage = () => calls.filter(x => x.url === VOYAGE)
  const documents = () => JSON.parse(voyage()[0]?.init?.body ?? 'null')?.documents
  return { calls, sleeps, warned, run, voyage, documents }
}

// I risultati del recall: con il filtro spento entrano tutti, nell'ordine.
const got = (r: Logged) => (event(r, 'recall')?.injected as { text: string }[]).map(m => m.text)

describe('più bank: ricerche', () => {
  test('una ricerca per bank, nell\'ordine della config, con lo stesso payload', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b') })
    const r = await w.run({ recall_min_rerank_score: '' })
    const searches = w.calls.filter(x => x.url !== VOYAGE)
    expect(searches.map(x => x.url)).toEqual([URL, ALTRO])
    expect(searches[0]?.init).toEqual(searches[1]?.init)
    expect(JSON.parse(searches[0]?.init?.body ?? 'null')).toMatchObject({ query: PROMPT, budget: 'mid', min_scores: { reranker: 0.45 } })
    expect(event(r, 'recall')?.banks).toEqual(['trinity-project', 'altro'])
  })

  test('un bank lento va in timeout con recall_timeout e non tiene fermo l\'altro', async () => {
    const w = mworld({ [URL]: 'timeout', [ALTRO]: hits('a', 'b') })
    const r = await w.run({ recall_min_rerank_score: '', recall_timeout: 4 })
    expect(w.sleeps).toEqual([4000, 4000])
    expect(got(r)).toEqual(['a', 'b'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'single-source', per_bank_counts: { 'trinity-project': 0, altro: 2 } })
    expect(names(r)).toEqual(['recall'])
  })

  test('un bank giù e uno fuori formato danno una lista vuota, senza eventi', async () => {
    const w = mworld({ [URL]: 'network', [ALTRO]: ok({ results: 'x' }), [TERZO]: hits('a') })
    const r = await w.run({ recall_banks: 'core,altro,terzo', recall_min_rerank_score: '' })
    expect(names(r)).toEqual(['recall'])
    expect(got(r)).toEqual(['a'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'single-source', per_bank_counts: { 'trinity-project': 0, altro: 0, terzo: 1 } })
  })

  test('ogni lista si taglia a recall_per_bank_candidates; per_bank_counts conta dopo il taglio', async () => {
    const w = mworld({ [URL]: hits('c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'), [ALTRO]: hits('a0', 'a1'), [VOYAGE]: ranked() })
    const r = await w.run()
    expect(w.documents()).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'a0', 'a1'])
    expect(event(r, 'recall')?.per_bank_counts).toEqual({ 'trinity-project': 6, altro: 2 })
    const two = mworld({ [URL]: hits('c0', 'c1', 'c2'), [ALTRO]: hits('a0', 'a1', 'a2'), [VOYAGE]: ranked() })
    await two.run({ recall_per_bank_candidates: 2 })
    expect(two.documents()).toEqual(['c0', 'c1', 'a0', 'a1'])
  })

  test('un nome di bank nascosto nell\'evento bank resta nascosto in per_bank_counts', async () => {
    const remote = 'https://github.com/x/mio.git?token=abc'
    const slug = 'mio.git?token=abc'
    const mine = `${bankUrl('http://127.0.0.1:8888/v1/default', slug)}/memories/recall`
    const session: SessionPort = { root: async () => '/w', repo: async () => ({ root: '/w', remote }), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
    const clock: ClockPort = { now: async () => NOW, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) }
    const http = { fetch: async (url: string) => ({ status: 200, ok: true, text: JSON.stringify({ results: [{ text: url === mine ? 'a' : 'b' }] }) }) }
    const consent = { ask: () => Promise.reject(new Error('domanda inattesa')) }
    const r = await logged({ http, clock, session, consent, degraded: async () => {} }, cfgOf({ recall_banks: 'auto,core', recall_min_rerank_score: '' }), PROMPT)
    expect(got(r)).toEqual(['a', 'b'])
    expect(event(r, 'recall')).toMatchObject({ banks: ['[REDACTED]', 'trinity-project'], per_bank_counts: { '[REDACTED]': 1, 'trinity-project': 1 } })
    expect(JSON.stringify(r)).not.toContain('token=abc')
  })
})

describe('più bank: doppioni', () => {
  test('maiuscole e spazi Python diversi valgono lo stesso testo: vince il primo bank', async () => {
    const w = mworld({ [URL]: hits('Una  Memoria', 'x'), [ALTRO]: hits('una memoria\u0085', ' UNA\tmemoria\x1c', 'una﻿memoria', 'y'), [VOYAGE]: ranked() })
    const r = await w.run()
    // U+FEFF non è uno spazio per Python: quel testo è diverso.
    expect(w.documents()).toEqual(['Una  Memoria', 'x', 'una﻿memoria', 'y'])
    expect(event(r, 'recall')?.per_bank_counts).toEqual({ 'trinity-project': 2, altro: 4 })
  })

  test('un testo vuoto o di soli spazi Python si scarta', async () => {
    const w = mworld({ [URL]: hits('', '\x1c\x85 ', 'a'), [ALTRO]: hits('b'), [VOYAGE]: ranked() })
    const r = await w.run()
    expect(w.documents()).toEqual(['a', 'b'])
    expect(event(r, 'recall')?.per_bank_counts).toEqual({ 'trinity-project': 3, altro: 1 })
  })
})

describe('più bank: una sola fonte', () => {
  test('nessun candidato: merge none, nessun risultato e nessuna chiamata a Voyage; min_score solo con la soglia', async () => {
    const w = mworld({ [URL]: hits(' '), [ALTRO]: found(), [VOYAGE]: ranked() })
    const r = await w.run()
    expect(w.voyage()).toEqual([])
    expect(r?.block).toBeNull()
    expect(event(r, 'recall')).toMatchObject({ merge: 'none', min_score: 0.6, per_bank_counts: { 'trinity-project': 1, altro: 0 }, n_results: 0, outcome: 'none' })
    expect(event(r, 'recall')).not.toHaveProperty('min_score_filtered')
    expect(event(await w.run({ recall_min_rerank_score: '' }), 'recall')).not.toHaveProperty('min_score')
  })

  test('un solo bank con risultati e soglia spenta: single-source con i primi max_n, senza Voyage', async () => {
    const w = mworld({ [URL]: hits('a', 'b', 'c', 'd', 'e', 'f', 'g'), [ALTRO]: found(), [VOYAGE]: ranked() })
    const r = await w.run({ recall_min_rerank_score: '', recall_per_bank_candidates: 10 })
    expect(w.voyage()).toEqual([])
    expect(got(r)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'single-source', n_results: 5 })
  })

  test('un solo candidato da due bank (un doppione) e soglia spenta: single-source', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('A'), [VOYAGE]: ranked() })
    const r = await w.run({ recall_min_rerank_score: '' })
    expect(w.voyage()).toEqual([])
    expect(got(r)).toEqual(['a'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'single-source', per_bank_counts: { 'trinity-project': 1, altro: 1 } })
  })

  test('due bank con risultati prima dei doppioni, uno solo dopo: non è una sola fonte e il rerank parte senza soglia', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('A'), [VOYAGE]: ranked([1, 0.9], [0, 0.5]) })
    const r = await w.run({ recall_min_rerank_score: '' })
    expect(w.documents()).toEqual(['a', 'b'])
    expect(got(r)).toEqual(['b', 'a'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', per_bank_counts: { 'trinity-project': 2, altro: 1 } })
  })

  test('una sola fonte con la soglia: il rerank parte e la soglia vale', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: found(), [VOYAGE]: ranked([1, 0.9], [0, 0.5]) })
    const r = await w.run()
    expect(w.voyage().length).toBe(1)
    expect(got(r)).toEqual(['b'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', min_score: 0.6, min_score_filtered: 1 })
  })

  test('un solo candidato con la soglia: il rerank parte', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: found(), [VOYAGE]: ranked([0, 0.7]) })
    const r = await w.run()
    expect(w.documents()).toEqual(['a'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', min_score: 0.6, min_score_filtered: 0 })
  })
})

describe('più bank: rerank di Voyage', () => {
  test('URL, metodo, header e corpo esatti, con la query del payload di Hindsight e la chiave senza spazi', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: ranked([0, 0.9]) })
    await w.run({ voyage_api_key: `  ${VKEY}\n`, recall_rerank_timeout: 2.5 }, `${'a'.repeat(1484)} ghp_${'A1b2'.repeat(9)} ${'b'.repeat(20)}`)
    const query = JSON.parse(w.calls[0]?.init?.body ?? 'null').query
    expect(query).toContain('[REDACTED]')
    expect(w.voyage().length).toBe(1)
    const call = w.voyage()[0]
    expect(call?.init?.method).toBe('POST')
    expect(call?.init?.headers).toEqual({ 'Content-Type': 'application/json', Authorization: `Bearer ${VKEY}` })
    expect(call?.init?.body).toBe(`{"model":"rerank-2.5","query":${JSON.stringify(query)},"documents":["a","b"]}`)
    expect(w.sleeps).toEqual([10000, 10000, 2500])
  })

  test('ordine per relevance_score decrescente; a parità resta l\'ordine di data', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('c', 'd'), [VOYAGE]: ranked([2, 0.7], [1, 0.9], [0, 0.7], [3, 0.95]) })
    const r = await w.run({ recall_min_rerank_score: '' })
    expect(got(r)).toEqual(['d', 'b', 'c', 'a'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', n_results: 4 })
    expect(Object.keys(event(r, 'recall') ?? {}).filter(k => k.startsWith('min_score') || k === 'rerank_error')).toEqual([])
  })

  test('un index minore di 0 o non minore dei candidati si salta', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('c'), [VOYAGE]: ranked([-1, 0.99], [3, 0.98], [1, 0.9], [0, 0.5]) })
    const r = await w.run({ recall_min_rerank_score: '' })
    expect(got(r)).toEqual(['b', 'a'])
  })

  test('un index ripetuto vale solo la prima volta, col punteggio più alto; min_score_filtered lo conta', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('c'), [VOYAGE]: ranked([0, 0.7], [1, 0.8], [0, 0.9]) })
    const r = await w.run()
    expect(got(r)).toEqual(['a', 'b'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', min_score: 0.6, min_score_filtered: 1, n_results: 2 })
  })

  test('soglia 0,6: sotto si salta, 0,6 esatto resta; min_score_filtered conta soglia e indici', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('c', 'd'), [VOYAGE]: ranked([0, 0.9], [1, 0.6], [2, 0.59], [5, 0.99]) })
    const r = await w.run()
    expect(got(r)).toEqual(['a', 'b'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'voyage', min_score: 0.6, min_score_filtered: 2, n_results: 2 })
  })

  test('taglio a max_n dopo il rerank, che min_score_filtered non conta; max_n vuoto vale recall_max_results', async () => {
    const texts = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    const replies = { [URL]: hits(...texts.slice(0, 4)), [ALTRO]: hits(...texts.slice(4)), [VOYAGE]: ranked(...texts.map((_, i): [number, number] => [i, 0.9 - i / 100])) }
    const five = await mworld(replies).run()
    expect(got(five)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(event(five, 'recall')).toMatchObject({ n_results: 5, min_score: 0.6, min_score_filtered: 0 })
    expect(got(await mworld(replies).run({ recall_max_results_multibank: '2' }))).toEqual(['a', 'b'])
    expect(got(await mworld(replies).run({ recall_max_results_multibank: '', recall_max_results: 3 }))).toEqual(['a', 'b', 'c'])
  })
})

describe('più bank: rerank fallito', () => {
  test('con la soglia: nessun risultato, rerank-failed-min-score, e l\'errore senza il corpo', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: { status: 500, text: 'dettaglio segreto del server' } })
    const r = await w.run()
    expect(r?.block).toBeNull()
    expect(event(r, 'recall')).toMatchObject({ merge: 'rerank-failed-min-score', rerank_error: 'http 500', min_score: 0.6, n_results: 0, outcome: 'none' })
    expect('min_score_filtered' in (event(r, 'recall') ?? {})).toBe(false)
    expect(JSON.stringify(r)).not.toContain('segreto')
    expect(JSON.stringify(r)).not.toContain(VKEY)
  })

  test('senza soglia: alternanza dei bank, dopo i doppioni, fino a max_n', async () => {
    const replies = { [URL]: hits('a1', 'a2', 'a3'), [ALTRO]: hits('A1', 'b1'), [TERZO]: hits('c1', 'c2'), [VOYAGE]: 'network' as const }
    const r = await mworld(replies).run({ recall_banks: 'core,altro,terzo', recall_min_rerank_score: '' })
    expect(got(r)).toEqual(['a1', 'b1', 'c1', 'a2', 'c2'])
    expect(event(r, 'recall')).toMatchObject({ merge: 'interleave-fallback', rerank_error: 'network', n_results: 5 })
    expect(Object.keys(event(r, 'recall') ?? {}).filter(k => k.startsWith('min_score'))).toEqual([])
    const four = await mworld(replies).run({ recall_banks: 'core,altro,terzo', recall_min_rerank_score: '', recall_max_results_multibank: '4' })
    expect(got(four)).toEqual(['a1', 'b1', 'c1', 'a2'])
    const all = await mworld(replies).run({ recall_banks: 'core,altro,terzo', recall_min_rerank_score: '', recall_max_results_multibank: '9' })
    expect(got(all)).toEqual(['a1', 'b1', 'c1', 'a2', 'c2', 'a3'])
  })

  for (const key of ['', '   '])
    test(`chiave ${JSON.stringify(key)}: missing_key senza chiamata a Voyage`, async () => {
      const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: ranked([0, 0.9]) })
      const r = await w.run({ voyage_api_key: key })
      expect(w.voyage()).toEqual([])
      expect(event(r, 'recall')).toMatchObject({ merge: 'rerank-failed-min-score', rerank_error: 'missing_key', n_results: 0 })
    })

  const bad: [string, Reply, string][] = [
    ['data assente', ok({ object: 'list' }), 'json'],
    ['data non lista', ok({ data: {} }), 'json'],
    ['corpo non oggetto', ok([]), 'json'],
    ['voce non oggetto', ok({ data: [1] }), 'json'],
    ['voce null', ok({ data: [null] }), 'json'],
    ['index booleano', ranked([true, 0.9]), 'json'],
    ['index decimale', ranked([0.5, 0.9]), 'json'],
    ['index testo', ranked(['0', 0.9]), 'json'],
    ['relevance_score assente', ok({ data: [{ index: 0 }] }), 'json'],
    ['relevance_score stringa', ranked([0, '0.9']), 'json'],
    ['relevance_score booleano', ranked([0, true]), 'json'],
    ['una voce buona e una fuori formato', ranked([0, 0.9], [1, '0.8']), 'json'],
    ['JSON non valido', { status: 200, text: '<html>' }, 'json'],
    ['stato 500', { status: 500, text: '{"detail":"boom"}' }, 'http 500'],
    ['stato 429', { status: 429, text: '{}' }, 'http 429'],
    ['timeout', 'timeout', 'timeout'],
    ['rete', 'network', 'network'],
  ]
  for (const [name, reply, error] of bad)
    test(`${name}: rerank fallito con rerank_error ${error}`, async () => {
      const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: reply })
      const r = await w.run()
      expect(w.voyage().length).toBe(1)
      expect(event(r, 'recall')).toMatchObject({ merge: 'rerank-failed-min-score', rerank_error: error, n_results: 0 })
      const off = await mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: reply }).run({ recall_min_rerank_score: '' })
      expect(event(off, 'recall')).toMatchObject({ merge: 'interleave-fallback', rerank_error: error })
      expect(got(off)).toEqual(['a', 'b'])
    })
})

describe('reranker degradato', () => {
  const FAILED = 'rerank globale multi-bank fallito (http 500)'
  const RRF = 'risultati senza scores.reranker: reranker del server in fallback RRF'
  const plain = { [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: { status: 500, text: '' } }

  test('live, rerank fallito con risultati senza scores.reranker: i due messaggi in ordine, in una chiamata', async () => {
    const w = mworld(plain)
    await w.run({ recall_mode: 'live', recall_min_rerank_score: '' })
    expect(w.warned).toEqual([[FAILED, RRF]])
  })

  test('live, rerank fallito con la soglia: nessun risultato, solo il primo messaggio', async () => {
    const w = mworld(plain)
    await w.run({ recall_mode: 'live' })
    expect(w.warned).toEqual([[FAILED]])
  })

  test('live, un bank: solo il secondo messaggio, sulle memorie prima del taglio', async () => {
    const none = mworld({ [URL]: found({ text: 'a' }, { text: 'b', scores: { reranker: null } }, { text: 'c', scores: {} }, { text: 'd', scores: 0.9 }) })
    await none.run({ recall_mode: 'live', recall_banks: 'core' })
    expect(none.warned).toEqual([[RRF]])
    // La quarta memoria ha il punteggio e cade nel taglio a 3: nessun messaggio.
    const late = mworld({ [URL]: found({ text: 'a' }, { text: 'b' }, { text: 'c' }, { text: 'd', scores: { reranker: 0 } }) })
    await late.run({ recall_mode: 'live', recall_banks: 'core' })
    expect(late.warned).toEqual([])
  })

  test('nessun messaggio: nessuna chiamata', async () => {
    const empty = mworld({ [URL]: found() })
    await empty.run({ recall_mode: 'live', recall_banks: 'core' })
    expect(empty.warned).toEqual([])
    const scored = mworld({ [URL]: found({ text: 'a', scores: { reranker: 0.5 } }), [ALTRO]: hits('b'), [VOYAGE]: ranked([0, 0.9], [1, 0.8]) })
    await scored.run({ recall_mode: 'live' })
    expect(scored.warned).toEqual([])
  })

  test('shadow: nessuna chiamata', async () => {
    const w = mworld(plain)
    await w.run({ recall_min_rerank_score: '' })
    expect(w.warned).toEqual([])
  })

  test('una porta che rifiuta non cambia risultati ed eventi e non dà recall_error', async () => {
    const good = await mworld(plain).run({ recall_mode: 'live', recall_min_rerank_score: '' })
    const w = mworld(plain, () => Promise.reject(new Error('store giù')))
    const r = await w.run({ recall_mode: 'live', recall_min_rerank_score: '' })
    expect(w.warned).toEqual([[FAILED, RRF]])
    expect(r).toEqual(good)
    expect(names(r)).toEqual(['recall'])
    expect(r?.block).toBe(`${HEADER}- (world) a\n- (world) b${TRAILER}`)
  })
})

describe('evento recall con più bank', () => {
  const routing = { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 0 }
  const idle = { classifier_candidates: null, classifier_model: null, classifier_latency_ms: null, classifier_error: null }

  test('rerank con la soglia: merge, min_score, min_score_filtered e per_bank_counts', async () => {
    const w = mworld({ [URL]: hits('a'), [ALTRO]: hits('b'), [VOYAGE]: ranked([1, 0.9], [0, 0.1]) })
    const r = await w.run()
    expect(r?.events).toEqual([
      {
        name: 'recall',
        fields: {
          mode: 'shadow',
          query: PROMPT,
          source: 'fresh',
          banks: ['trinity-project', 'altro'],
          merge: 'voyage',
          min_score: 0.6,
          min_score_filtered: 1,
          per_bank_counts: { 'trinity-project': 1, altro: 1 },
          n_results: 1,
          routing,
          ...idle,
          injected: [{ route: 'filter_disabled', type: 'world', text: 'b' }],
          to_ask: [],
          outcome: 'would_inject',
        },
      },
    ])
  })

  test('single-source: né rerank_error né min_score né min_score_filtered', async () => {
    const r = await mworld({ [URL]: hits('a'), [ALTRO]: found() }).run({ recall_min_rerank_score: '' })
    const fields = event(r, 'recall') ?? {}
    expect(fields).toMatchObject({ merge: 'single-source', per_bank_counts: { 'trinity-project': 1, altro: 0 } })
    expect(['rerank_error', 'min_score', 'min_score_filtered'].filter(k => k in fields)).toEqual([])
  })

  test('un bank: nessun campo del §7', async () => {
    const r = await mworld({ [URL]: hits('a') }).run({ recall_banks: 'core' })
    const fields = event(r, 'recall') ?? {}
    expect(['merge', 'per_bank_counts', 'rerank_error', 'min_score', 'min_score_filtered'].filter(k => k in fields)).toEqual([])
  })

  test('il filtro, la scelta e il blocco lavorano sui risultati del §7', async () => {
    const w = mworld({ [URL]: hits('a', 'b'), [ALTRO]: hits('c'), [VOYAGE]: ranked([2, 0.9], [0, 0.8], [1, 0.7]), [ANTHROPIC]: classified([c(0, 'low'), c(1, 'high')]) })
    const r = await w.run({ recall_result_filter_enabled: true, anthropic_api_key: KEY, recall_max_results_multibank: '2' })
    expect(JSON.parse(w.calls.find(x => x.url === ANTHROPIC)?.init?.body ?? 'null').messages[0].content).toEndWith('[0] (world) c\n[1] (world) a')
    expect(event(r, 'recall')).toMatchObject({ n_results: 2, routing: { high: 1, low: 1 }, injected: [{ route: 'classifier_high', text: 'a' }] })
    expect(r?.block).toBe(`${HEADER}- (world) a${TRAILER}`)
  })
})
