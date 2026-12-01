import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { GateOutcome } from '../../src/core/retain-gate'
import { confirmWithJev, JEV_QUESTIONS, JEV_STATE_NOTE, type JevConfig } from '../../src/core/retain-jev'
import type { ClockPort, HttpInit } from '../../src/ports/ports'

// Spec retain §9 e «Decisioni sui test», Jev: corpo della richiesta, i 12 casi di jev, Jev solo su retain, chiave vuota,
// la finestra di Jev per le 200 finestre di jev2. Porte finte, niente rete.

type Esito = Record<string, unknown> & { error: string | null }
type CasoJev = { nome: string; richiesta_jev: { url: string; timeout_s: number; body: { state: { window: string } } } | null; risposta_jev: unknown; esito: Esito }

const ROOT = new URL('../../../fixtures/', import.meta.url)
const VETTORI = JSON.parse(readFileSync(new URL('retain/vettori-legacy.json', ROOT), 'utf8'))
const COSTANTI = VETTORI.costanti
const JEV: { soglia: number; casi: CasoJev[] } = VETTORI.jev
const JEV2: { finestre: { id: string; sha256_finestra_jev: string }[] } = VETTORI.jev2

const CFG: JevConfig = { typesafe_api_key: ' ts-test ', retain_jev_enabled: true, retain_jev_threshold: 0.49, retain_jev_timeout: 5 }

type Reply = { status: number; text: string } | 'network' | 'timeout'
// Come nel test del gate: la fetch sposta l'orologio di `ms`, che diventa jev_latency_ms; lo sleep registra il timeout.
function world(reply: Reply, ms = 0) {
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const sleeps: number[] = []
  let t = 0
  const clock: ClockPort = {
    now: async () => t,
    sleep: ms => {
      sleeps.push(ms)
      return reply === 'timeout' ? Promise.resolve() : new Promise(() => {})
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      t += ms
      if (reply === 'network') return Promise.reject(new Error('rete giù'))
      if (reply === 'timeout') return new Promise<never>(() => {})
      return Promise.resolve({ ...reply, ok: reply.status >= 200 && reply.status < 300 })
    },
  }
  const confirm = (gate: GateOutcome, content = 'finestra', cfg: JevConfig = CFG) => confirmWithJev({ http, clock }, cfg, content, gate)
  return { confirm, calls, sleeps }
}

const GATE: GateOutcome = {
  action: 'retain',
  reason: 'environment_constraint',
  preview: 'La unit litellm va riaccesa a mano',
  context: 'VPS del progetto',
  durable_claims: ['La unit litellm va riaccesa a mano'],
  covered_by: [],
  duplicate_of: [],
  contradicted: [0],
  contradiction_reason: 'la unit ora è enabled',
  error: null,
  latency_ms: 7,
}
const NONE = { jev_score: null, jev_probs: {}, jev_latency_ms: null }
// Una risposta con le 10 chiavi: 0.1 dove p non dà un valore.
const answers = (p: Record<string, unknown>) => ({ answers: Object.fromEntries(Object.keys(JEV_QUESTIONS).map(k => [k, { noul: k in p ? p[k] : 0.1 }])) })
const reply = (o: unknown) => ({ status: 200, text: JSON.stringify(o) })

describe('costanti', () => {
  test('JEV_STATE_NOTE uguale carattere per carattere', () => {
    expect(JEV_STATE_NOTE).toBe(COSTANTI.JEV_STATE_NOTE)
  })

  test('JEV_QUESTIONS uguali, nello stesso ordine', () => {
    expect(JSON.stringify(JEV_QUESTIONS)).toBe(JSON.stringify(COSTANTI.JEV_QUESTIONS))
  })

  test('soglia del vettore uguale al default della config', () => {
    expect(JEV.soglia).toBe(0.49)
  })
})

describe('richiesta', () => {
  test('URL, header, corpo e timeout come richiesta_jev', async () => {
    const caso = JEV.casi.find(c => c.nome === 'sopra_soglia')
    const req = caso?.richiesta_jev
    if (!caso || !req) throw new Error('manca sopra_soglia')
    const w = world(reply(caso.risposta_jev))
    await w.confirm(GATE, req.body.state.window)
    expect(w.calls).toHaveLength(1)
    const [call] = w.calls
    expect(call?.url).toBe(req.url)
    expect(call?.url).toBe(COSTANTI.JEV_URL)
    expect(call?.init?.method).toBe('POST')
    expect(call?.init?.headers).toEqual({ Authorization: 'Bearer ts-test', 'Content-Type': 'application/json' })
    // Stesso corpo, con l'ordine delle chiavi e delle domande.
    expect(call?.init?.body).toBe(JSON.stringify(req.body))
    expect(w.sleeps).toEqual([req.timeout_s * 1000])
  })

  test('retain_jev_timeout in secondi', async () => {
    const w = world(reply(answers({})))
    await w.confirm(GATE, 'f', { ...CFG, retain_jev_timeout: 2.5 })
    expect(w.sleeps).toEqual([2500])
  })
})

// Errore esatto della mod dove il legacy dava il nome dell'eccezione Python (decisione 1 dell'utente su ICH-255).
const ERRORI: Record<string, string> = {
  chiave_core_assente: 'jev: format: core',
  probabilita_booleana: 'jev: format: ephemeral',
  probabilita_fuori_intervallo: 'jev: format: ephemeral',
  answers_assente: 'jev: format: answers',
  non_json: 'jev: json',
  http_500: 'jev: http 500',
}

describe('vettore jev', () => {
  test('12 casi', () => expect(JEV.casi).toHaveLength(12))
  for (const caso of JEV.casi)
    test(caso.nome, async () => {
      const { jev_score, jev_probs, error, ...verdetto } = caso.esito
      // Il verdetto del gate prima di Jev: retain con environment_constraint, o uncertain dove Jev non parte.
      const gate = { ...verdetto, ...(caso.richiesta_jev ? { action: 'retain', reason: 'environment_constraint' } : {}), error: null, latency_ms: 3 } as GateOutcome
      const r =
        caso.nome === 'http_500' ? { status: 500, text: '' }
        : typeof caso.risposta_jev === 'string' ? { status: 200, text: caso.risposta_jev }
        : reply(caso.risposta_jev)
      const w = world(r, 11)
      const out = await w.confirm(gate, caso.richiesta_jev?.body.state.window ?? 'finestra')
      expect(w.calls).toHaveLength(caso.richiesta_jev ? 1 : 0)
      const { latency_ms, jev_latency_ms, error: got, ...rest } = out
      expect(rest).toEqual({ ...verdetto, jev_score, jev_probs })
      expect(latency_ms).toBe(3)
      expect(jev_latency_ms).toBe(caso.richiesta_jev ? 11 : null)
      expect(got).toBe(ERRORI[caso.nome] ?? error)
    })
})

describe('quando parte', () => {
  for (const action of ['skip', 'uncertain'] as const)
    test(`${action}: nessuna richiesta, campi di Jev vuoti`, async () => {
      const w = world(reply(answers({})))
      const gate = { ...GATE, action, reason: action === 'skip' ? 'repo_recoverable' : 'borderline' }
      expect(await w.confirm(gate)).toEqual({ ...gate, ...NONE })
      expect(w.calls).toEqual([])
    })

  test('un errore del gate non chiama Jev', async () => {
    const w = world(reply(answers({})))
    const gate = { ...GATE, action: 'skip' as const, reason: 'gate_error', error: 'json' }
    expect(await w.confirm(gate)).toEqual({ ...gate, ...NONE })
    expect(w.calls).toEqual([])
  })

  test('retain_jev_enabled falso: il retain resta, nessuna richiesta', async () => {
    const w = world(reply(answers({})))
    expect(await w.confirm(GATE, 'f', { ...CFG, retain_jev_enabled: false })).toEqual({ ...GATE, ...NONE })
    expect(w.calls).toEqual([])
  })

  test('chiave vuota o di soli spazi: jev: missing_key, nessuna richiesta, il resto del verdetto resta', async () => {
    for (const key of ['', ' \t ']) {
      const w = world(reply(answers({})))
      const out = await w.confirm(GATE, 'f', { ...CFG, typesafe_api_key: key })
      expect(out).toEqual({ ...GATE, action: 'skip', reason: 'gate_error', error: 'jev: missing_key', ...NONE })
      expect([w.calls, w.sleeps]).toEqual([[], []])
    }
  })
})

describe('soglia e F1', () => {
  test('F1 = max(rc, da, ec) × (1 − ephemeral) × (1 − repo_recoverable); preview, context, claim e contraddizioni restano', async () => {
    const w = world(reply(answers({ root_cause_or_workaround: 0.2, discarded_approach: 0.6, environment_constraint: 0.4, ephemeral: 0.5, repo_recoverable: 0.5 })))
    const out = await w.confirm(GATE)
    expect(out.jev_score).toBe(0.6 * 0.5 * 0.5)
    expect(out).toMatchObject({ action: 'skip', reason: 'jev_rejected', preview: GATE.preview, context: GATE.context, durable_claims: GATE.durable_claims, contradicted: [0], contradiction_reason: GATE.contradiction_reason, error: null })
  })

  test('la soglia viene dalla config', async () => {
    const r = reply(answers({ root_cause_or_workaround: 0.6, ephemeral: 0, repo_recoverable: 0 }))
    expect((await world(r).confirm(GATE, 'f', { ...CFG, retain_jev_threshold: 0.6 })).action).toBe('retain')
    expect((await world(r).confirm(GATE, 'f', { ...CFG, retain_jev_threshold: 0.61 })).action).toBe('skip')
  })
})

describe('errori', () => {
  const cases: [string, Reply, string][] = [
    ['timeout', 'timeout', 'jev: timeout'],
    ['rete', 'network', 'jev: network'],
    ['http 401', { status: 401, text: 'no' }, 'jev: http 401'],
    ['corpo non oggetto', { status: 200, text: '[1]' }, 'jev: json'],
    ['answers lista', reply({ answers: [] }), 'jev: format: answers'],
    ['risposta non oggetto', reply({ answers: { ...answers({}).answers, core: 0.5 } }), 'jev: format: core'],
    ['noul stringa', reply(answers({ unverified: '0.5' })), 'jev: format: unverified'],
    ['noul negativo', reply(answers({ open_question: -0.01 })), 'jev: format: open_question'],
    ['la prima chiave nell ordine delle domande', reply(answers({ unverified: 2, durable_decision: null })), 'jev: format: durable_decision'],
  ]
  for (const [nome, r, error] of cases)
    test(nome, async () => {
      const out = await world(r, 4).confirm(GATE)
      expect(out).toEqual({ ...GATE, action: 'skip', reason: 'gate_error', error, ...NONE, jev_latency_ms: 4 })
    })
})

test('jev2: la finestra mandata a Jev è intera per le 200 finestre', async () => {
  const lines: string[] = readFileSync(new URL('jev2/windows.jsonl', ROOT), 'utf8').split('\n').filter((l: string) => l.trim() !== '')
  const content = new Map(lines.map(l => JSON.parse(l)).map((w: { id: string; content: string }) => [w.id, w.content]))
  expect(JEV2.finestre).toHaveLength(200)
  const w = world(reply(answers({})))
  const wrong: string[] = []
  for (const f of JEV2.finestre) {
    await w.confirm(GATE, content.get(f.id) ?? '')
    const sent = JSON.parse(w.calls.at(-1)?.init?.body ?? '{}').state?.window ?? ''
    if (createHash('sha256').update(sent, 'utf8').digest('hex') !== f.sha256_finestra_jev) wrong.push(f.id)
  }
  expect(wrong).toEqual([])
  expect(w.calls).toHaveLength(200)
})
