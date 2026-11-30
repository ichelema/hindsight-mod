import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { type Candidate, candidateQuery, findCandidates } from '../../src/core/retain-candidates'
import type { Turn } from '../../src/core/retain-window'
import type { ClockPort, HttpInit } from '../../src/ports/ports'

// Spec retain §7 e «Decisioni sui test», candidati: i 9 casi di query_candidati e i 9 di candidati (richieste, timeout e
// lista finale, con l'orologio finto per la scadenza comune), poi le risposte fuori formato.

type Risposta = { a: string; risposta: unknown }
type Richiesta = { method: string; url: string; timeout_s: number; headers: Record<string, string>; body?: Record<string, unknown> }
type Caso = {
  nome: string
  bank: string[]
  query: string
  timeout_s: number
  orologio_passo_s: number
  risposte_finte: Risposta[]
  richieste: Richiesta[]
  candidati: Candidate[]
}

const FILE = new URL('../../../fixtures/retain/vettori-legacy.json', import.meta.url)
const VETTORI = JSON.parse(readFileSync(FILE, 'utf8'))
const QUERY: { nome: string; turns: Turn[]; query: string }[] = VETTORI.query_candidati
const CASI: Caso[] = VETTORI.candidati.casi
const API = 'http://127.0.0.1:9/v1/default'
const RECALL = (bank: string) => `/v1/default/banks/${bank}/memories/recall`
const LIST = (bank: string) => `/v1/default/banks/${bank}/memories/list`

// Server finto: per ogni path consuma le risposte di `risposte` nell'ordine; "HTTP 500" è un errore del server.
// Orologio finto con passo in secondi. Il vettore conta solo le letture del modulo («+4 s a ogni lettura»), mentre
// fetchWithin legge now() anche prima e dopo ogni richiesta: la fetch toglie il passo appena aggiunto dalla lettura di
// fetchWithin prima della richiesta, e la lettura dopo la richiesta non avanza. Così ogni richiesta lascia l'orologio
// com'era e solo le letture del modulo lo muovono. Lo sleep registra il timeout e non finisce mai: la fetch risponde
// sempre prima.
function world(risposte: readonly Risposta[], passo_s = 0, now?: ClockPort['now']) {
  const queue = [...risposte]
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const sleeps: number[] = []
  const passo = passo_s * 1000
  let t = 0
  let fermo = false
  const clock: ClockPort = {
    now:
      now ??
      (async () => {
        const v = t
        if (fermo) fermo = false
        else t += passo
        return v
      }),
    sleep: ms => {
      sleeps.push(ms)
      return new Promise(() => {})
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: async (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      t -= passo
      fermo = true
      const path = new URL(url).pathname
      const i = queue.findIndex(r => r.a === path)
      const r = i < 0 ? undefined : queue.splice(i, 1)[0]
      if (r === undefined) return { status: 404, ok: false, text: '' }
      if (r.risposta === 'HTTP 500') return { status: 500, ok: false, text: '' }
      return { status: 200, ok: true, text: JSON.stringify(r.risposta) }
    },
  }
  const run = (banks: readonly string[], query: string, timeout_s = 20) =>
    findCandidates({ http, clock }, { api_base: API, retain_gate_timeout: timeout_s }, banks, query)
  return { run, calls, sleeps, queue }
}

const lower = (h: Record<string, string>) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]))

test('i vettori hanno 9 casi ciascuno', () => {
  expect(QUERY).toHaveLength(9)
  expect(CASI).toHaveLength(9)
})

describe('vettore query_candidati', () => {
  for (const caso of QUERY)
    test(caso.nome, () => {
      expect(candidateQuery(caso.turns)).toBe(caso.query)
    })
})

describe('vettore candidati', () => {
  for (const caso of CASI)
    test(caso.nome, async () => {
      const w = world(caso.risposte_finte, caso.orologio_passo_s)
      const found = await w.run(caso.bank, caso.query, caso.timeout_s)
      const sent = w.calls.map((c, i) => ({
        method: c.init?.method,
        url: c.url,
        timeout_s: (w.sleeps[i] ?? NaN) / 1000,
        headers: lower(c.init?.headers ?? {}),
        body: c.init?.body === undefined ? undefined : JSON.parse(c.init.body),
      }))
      // Il legacy manda anche "limit": 8, che la mod non manda (§7 punto 2).
      const expected = caso.richieste.map(r => {
        const { limit: _, ...body } = r.body ?? {}
        return { ...r, headers: lower(r.headers), body: r.body === undefined ? undefined : body }
      })
      expect(sent).toEqual(expected)
      expect(found).toEqual(caso.candidati)
      expect(w.queue).toEqual([])
    })
})

describe('risposte fuori formato', () => {
  test('results non lista: lista vuota per quel bank, l\'altro conta', async () => {
    const w = world([
      { a: RECALL('a'), risposta: { results: { id: 'x', text: 'Fatto' } } },
      { a: RECALL('b'), risposta: { results: [{ id: 'b1', text: 'Fatto uno' }] } },
    ])
    expect(await w.run(['a', 'b'], 'q')).toEqual([{ id: 'b1', text: 'Fatto uno', document_id: null, bank: 'b' }])
  })

  test('memoria con id o text non stringa, o document_id numero: si salta, le altre restano', async () => {
    const results = [
      { id: 1, text: 'Fatto uno' },
      { id: 'a2', text: 2 },
      { id: 'a3', text: 'Fatto tre', document_id: 3 },
      'testo',
      { id: 'a4', text: 'Fatto quattro', document_id: null },
    ]
    const w = world([{ a: RECALL('a'), risposta: { results } }])
    expect(await w.run(['a'], 'q')).toEqual([{ id: 'a4', text: 'Fatto quattro', document_id: null, bank: 'a' }])
  })

  for (const [nome, list] of [
    ['total assente', { items: [{ id: 'f1', text: 'Fatto nuovo' }] }],
    ['total con decimali', { items: [{ id: 'f1', text: 'Fatto nuovo' }], total: 1.5 }],
    ['total booleano', { items: [{ id: 'f1', text: 'Fatto nuovo' }], total: true }],
    ['items non lista', { items: {}, total: 0 }],
  ] as const)
    test(`/memories/list con ${nome}: il documento resta com'era`, async () => {
      const w = world([
        { a: RECALL('a'), risposta: { results: [{ id: 'a1', text: 'Fatto D1', document_id: 'doc1' }] } },
        { a: LIST('a'), risposta: list },
      ])
      expect(await w.run(['a'], 'q')).toEqual([{ id: 'a1', text: 'Fatto D1', document_id: 'doc1', bank: 'a' }])
      expect(w.calls).toHaveLength(2)
    })

  test('fatto con id assente, text null o non oggetto: si salta, gli altri entrano', async () => {
    const items = [{ text: 'Senza id' }, { id: 'f2', text: null }, 'f3', { id: 'f4', text: 'Fatto quattro' }]
    const w = world([
      { a: RECALL('a'), risposta: { results: [{ id: 'a1', text: 'Fatto D1', document_id: 'doc1' }] } },
      { a: LIST('a'), risposta: { items, total: 4 } },
    ])
    expect(await w.run(['a'], 'q')).toEqual([
      { id: 'a1', text: 'Fatto D1', document_id: 'doc1', bank: 'a' },
      { id: 'f4', text: 'Fatto quattro', document_id: null, bank: 'a' },
    ])
  })
})

describe('completamento', () => {
  test('un orologio che rifiuta: nessuna GET e documento com\'era', async () => {
    const w = world([{ a: RECALL('a'), risposta: { results: [{ id: 'a1', text: 'Fatto D1', document_id: 'doc1' }] } }], 0, () =>
      Promise.reject(new Error('orologio')),
    )
    expect(await w.run(['a'], 'q')).toEqual([{ id: 'a1', text: 'Fatto D1', document_id: 'doc1', bank: 'a' }])
    expect(w.calls.map(c => c.url)).toEqual([`${API}/banks/a/memories/recall`])
  })

  test('id e chiavi dei candidati e dei fatti accettati contano come visti, anche dentro lo stesso documento', async () => {
    const w = world([
      { a: RECALL('a'), risposta: { results: [{ id: 'a1', text: 'Fatto D1', document_id: 'doc1' }, { id: 'a2', text: 'Fatto D2', document_id: 'doc2' }] } },
      {
        a: LIST('a'),
        risposta: {
          items: [
            { id: 'a2', text: 'Testo nuovo' },
            { id: 'f1', text: 'Fatto F1' },
            { id: 'f1', text: 'Fatto F1 bis' },
            { id: 'f9', text: 'fatto  f1' },
          ],
          total: 4,
        },
      },
      { a: LIST('a'), risposta: { items: [{ id: 'f1', text: 'Altro testo' }, { id: 'f2', text: 'FATTO F1' }, { id: 'f3', text: 'Fatto F3' }], total: 3 } },
    ])
    expect((await w.run(['a'], 'q')).map(c => c.id)).toEqual(['a1', 'f1', 'a2', 'f3'])
  })

  test('un documento oltre il tetto di 40 non consuma id e chiavi dei suoi fatti', async () => {
    const facts = (doc: string, n: number) => ({ items: Array.from({ length: n }, (_, i) => ({ id: `${doc}-${i}`, text: `Fatto ${doc} ${i}` })), total: n })
    const results = ['doc1', 'doc2', 'doc3'].map((doc, i) => ({ id: `a${i}`, text: `Candidato ${i}`, document_id: doc }))
    const w = world([
      { a: RECALL('a'), risposta: { results } },
      { a: LIST('a'), risposta: facts('doc1', 20) },
      { a: LIST('a'), risposta: facts('doc2', 20) },
      { a: LIST('a'), risposta: { items: [{ id: 'doc2-0', text: 'Fatto doc2 0' }], total: 1 } },
    ])
    const found = await w.run(['a'], 'q')
    expect(found).toHaveLength(24)
    expect(found.slice(21).map(c => c.id)).toEqual(['a1', 'a2', 'doc2-0'])
  })

  test('stesso document_id da due bank: un gruppo e una sola GET, sul bank del primo', async () => {
    const w = world([
      { a: RECALL('a'), risposta: { results: [{ id: 'a1', text: 'Fatto A', document_id: 'doc1' }, { id: 'a2', text: 'Fatto senza documento' }] } },
      { a: RECALL('b'), risposta: { results: [{ id: 'b1', text: 'Fatto B', document_id: 'doc1' }] } },
      { a: LIST('a'), risposta: { items: [{ id: 'f1', text: 'Fatto C', document_id: 'doc1' }], total: 1 } },
    ])
    expect(await w.run(['a', 'b'], 'q')).toEqual([
      { id: 'a1', text: 'Fatto A', document_id: 'doc1', bank: 'a' },
      { id: 'b1', text: 'Fatto B', document_id: 'doc1', bank: 'b' },
      { id: 'f1', text: 'Fatto C', document_id: 'doc1', bank: 'a' },
      { id: 'a2', text: 'Fatto senza documento', document_id: null, bank: 'a' },
    ])
    expect(w.calls.map(c => c.url)).toEqual([
      `${API}/banks/a/memories/recall`,
      `${API}/banks/b/memories/recall`,
      `${API}/banks/a/memories/list?document_id=doc1&state=valid&limit=21`,
    ])
  })
})
